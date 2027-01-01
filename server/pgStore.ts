import dns from 'node:dns';
import { Pool } from 'pg';
import type { SchoolDatabase } from './types.ts';

export type PostgresConnectionState = 'unconfigured' | 'connected' | 'fallback';

interface PostgresRuntimeStatus {
  configured: boolean;
  host: string;
  connectionState: PostgresConnectionState;
  isDirectSupabase: boolean;
  hint: string;
  lastError: string;
}

const DIRECT_SUPABASE_RE = /^db\..+\.supabase\.co$/i;
const COOLDOWN_MS = 5 * 60 * 1000;

let pool: Pool | null = null;
let poolUrlFingerprint = '';
let tableReady = false;
let connectionState: PostgresConnectionState = 'unconfigured';
let unavailableUntil = 0;
let lastError = '';
let lastHint = '';
let warningLoggedForCurrentWindow = false;
let localOnlyOverride = true;

export function setLocalOnlyMode(enabled: boolean): void {
  localOnlyOverride = enabled;
  if (enabled) {
    connectionState = 'unconfigured';
    unavailableUntil = 0;
    lastError = '';
    lastHint = '';
    warningLoggedForCurrentWindow = false;
    void disposePool();
  }
}

export function isLocalOnlyMode(): boolean {
  const envMode = process.env.STORAGE_MODE?.trim().toLowerCase();
  if (envMode === 'local') return true;
  if (envMode === 'remote' || envMode === 'postgres') return false;
  return localOnlyOverride;
}

function parseDatabaseUrl(): { raw: string; host: string; port: number; isDirectSupabase: boolean } | null {
  const raw = process.env.DATABASE_URL?.trim() || '';
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }
    const hostname = parsed.hostname;
    const port = Number(parsed.port || 5432);
    return {
      raw,
      host: parsed.host,
      port: Number.isFinite(port) ? port : 5432,
      isDirectSupabase: DIRECT_SUPABASE_RE.test(hostname),
    };
  } catch {
    return null;
  }
}

function buildHint(isDirectSupabase: boolean, errorMessage: string): string {
  const lower = errorMessage.toLowerCase();
  if (isDirectSupabase) {
    return 'This DATABASE_URL uses Supabase’s direct host (db.*.supabase.co), which is IPv6-only on most plans and often times out from cloud containers. Switch to the IPv4-compatible Session Pooler URI in Supabase Dashboard → Connect → Session pooler (*.pooler.supabase.com), and confirm your project is not paused.';
  }
  if (lower.includes('timeout') || lower.includes('etimedout') || lower.includes('enetunreach')) {
    return 'The database host timed out. Confirm your Supabase project is active (not paused) and use the Session Pooler URI (*.pooler.supabase.com) in Settings → Secrets as DATABASE_URL.';
  }
  if (lower.includes('password') || lower.includes('auth')) {
    return 'Database authentication failed. Verify the rotated password in your DATABASE_URL secret.';
  }
  if (lower.includes('ssl')) {
    return 'SSL negotiation failed with the database host. Verify the Supabase pooler connection string in DATABASE_URL.';
  }
  return 'Check that DATABASE_URL is a valid Supabase PostgreSQL Session Pooler URI and that the project is active.';
}

async function isIpv6OnlyHost(hostname: string): Promise<boolean> {
  try {
    const records = await dns.promises.lookup(hostname, { all: true });
    if (!records.length) return false;
    const hasV4 = records.some((r) => r.family === 4);
    const hasV6 = records.some((r) => r.family === 6);
    return hasV6 && !hasV4;
  } catch {
    return false;
  }
}

function markFallback(parsed: { host: string; isDirectSupabase: boolean }, reason: string): void {
  connectionState = 'fallback';
  unavailableUntil = Date.now() + COOLDOWN_MS;
  lastError = reason;
  lastHint = buildHint(parsed.isDirectSupabase, reason);
  if (!warningLoggedForCurrentWindow) {
    warningLoggedForCurrentWindow = true;
    console.warn(
      `SchoolOS database fallback: could not reach ${parsed.host} (${reason}). Using built-in server store. ${lastHint}`,
    );
  }
}

function markConnected(): void {
  connectionState = 'connected';
  unavailableUntil = 0;
  lastError = '';
  lastHint = '';
  warningLoggedForCurrentWindow = false;
}

async function disposePool(): Promise<void> {
  tableReady = false;
  if (pool) {
    const oldPool = pool;
    pool = null;
    poolUrlFingerprint = '';
    try {
      await oldPool.end();
    } catch {
      // Ignore shutdown errors on broken pool
    }
  }
}

function getPool(raw: string): Pool {
  if (pool && poolUrlFingerprint === raw) {
    return pool;
  }
  if (pool) {
    const oldPool = pool;
    pool = null;
    tableReady = false;
    void oldPool.end().catch(() => {});
  }
  const isLocal = raw.includes('localhost') || raw.includes('127.0.0.1');
  const nextPool = new Pool({
    connectionString: raw,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 12_000,
    query_timeout: 15_000,
    keepAlive: true,
  });
  nextPool.on('error', (err) => {
    const parsed = parseDatabaseUrl();
    if (parsed) {
      markFallback(parsed, err.message || 'Idle PostgreSQL client error');
    }
  });
  pool = nextPool;
  poolUrlFingerprint = raw;
  return nextPool;
}

export function getPostgresStatus(): PostgresRuntimeStatus {
  if (isLocalOnlyMode()) {
    return {
      configured: false,
      host: '',
      connectionState: 'unconfigured',
      isDirectSupabase: false,
      hint: '',
      lastError: '',
    };
  }
  const parsed = parseDatabaseUrl();
  if (!parsed) {
    return {
      configured: false,
      host: '',
      connectionState: 'unconfigured',
      isDirectSupabase: false,
      hint: '',
      lastError: '',
    };
  }
  return {
    configured: true,
    host: parsed.host,
    connectionState: connectionState === 'unconfigured' ? 'fallback' : connectionState,
    isDirectSupabase: parsed.isDirectSupabase,
    hint: lastHint,
    lastError,
  };
}

async function ensureTable(p: Pool): Promise<void> {
  if (tableReady) return;
  await p.query(`
    create table if not exists schoolos_state (
      id text primary key,
      data jsonb not null,
      updated_at timestamptz not null default now()
    );
  `);
  tableReady = true;
}

export async function loadDbFromPostgres(options?: { force?: boolean }): Promise<SchoolDatabase | null> {
  if (isLocalOnlyMode() && !options?.force) {
    connectionState = 'unconfigured';
    return null;
  }
  const parsed = parseDatabaseUrl();
  if (!parsed) {
    connectionState = 'unconfigured';
    return null;
  }
  if (!options?.force && unavailableUntil > Date.now()) {
    return null;
  }
  // Fast pre-flight check: avoid hanging on IPv6-only Supabase direct hosts when no IPv4 route exists
  if (parsed.isDirectSupabase) {
    const u = new URL(parsed.raw);
    const v6Only = await isIpv6OnlyHost(u.hostname);
    if (v6Only && !options?.force) {
      // Still attempt a short probe? Usually IPv6-only fails immediately or times out in IPv4 containers.
      markFallback(parsed, 'IPv6-only direct Supabase host detected (no IPv4 DNS record)');
      return null;
    }
  }
  const p = getPool(parsed.raw);
  try {
    await ensureTable(p);
    const res = await p.query<{ data: SchoolDatabase }>(
      'select data from schoolos_state where id = $1 limit 1',
      ['primary'],
    );
    markConnected();
    return res.rows[0]?.data || null;
  } catch (err) {
    markFallback(parsed, (err as Error).message || 'Connection failed');
    return null;
  }
}

export async function saveDbToPostgres(db: SchoolDatabase): Promise<boolean> {
  if (isLocalOnlyMode()) return false;
  const parsed = parseDatabaseUrl();
  if (!parsed) return false;
  if (unavailableUntil > Date.now()) {
    return false;
  }
  const p = getPool(parsed.raw);
  try {
    await ensureTable(p);
    await p.query(
      `insert into schoolos_state (id, data, updated_at)
       values ($1, $2::jsonb, now())
       on conflict (id) do update
       set data = excluded.data, updated_at = now()`,
      ['primary', JSON.stringify(db)],
    );
    markConnected();
    return true;
  } catch (err) {
    markFallback(parsed, (err as Error).message || 'Write failed');
    return false;
  }
}

export async function retryPostgresConnection(currentDb: SchoolDatabase): Promise<{
  ok: boolean;
  remoteDb: SchoolDatabase | null;
  status: PostgresRuntimeStatus;
}> {
  unavailableUntil = 0;
  warningLoggedForCurrentWindow = false;
  await disposePool();

  const parsed = parseDatabaseUrl();
  if (!parsed) {
    return { ok: false, remoteDb: null, status: getPostgresStatus() };
  }

  const remote = await loadDbFromPostgres({ force: true });
  if (connectionState === 'connected') {
    if (!remote) {
      await saveDbToPostgres(currentDb);
    }
    return { ok: true, remoteDb: remote, status: getPostgresStatus() };
  }
  return { ok: false, remoteDb: null, status: getPostgresStatus() };
}
