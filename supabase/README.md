# Supabase Full Setup Guide — SchoolOS (Orlixa Labs)

SchoolOS supports **three seamless storage modes**:
1. **Local Mode (default)** — Instant local file persistence in `data/schoolos-store.json`.
2. **Supabase HTTPS API (recommended for cloud containers)** — Uses `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` over IPv4-compatible HTTPS (no direct IPv6 timeout issues!).
3. **Supabase PostgreSQL Direct / Session Pooler** — Uses `DATABASE_URL` (`*.pooler.supabase.com:5432` Session Pooler URI).

## Step-by-Step Setup

1. **Create or open your project** at [supabase.com](https://supabase.com).
2. **Run both SQL migrations** in Supabase Dashboard → **SQL Editor** (in order):
   - `supabase/migrations/001_schoolos_schema.sql`
   - `supabase/migrations/002_schoolos_complete_sync.sql`
   *(Migration 002 creates `schoolos_state`, adds sibling/deal/MPIN columns, enables RLS on all tables, and provisions all 10 private Storage buckets.)*
3. **Add Secrets** in AI Studio → **Settings → Secrets** (never paste secrets in chat or browser code):
   - `STORAGE_MODE` = `remote` *(optional — or switch in-app under Settings)*
   - `SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `SUPABASE_ANON_KEY` = your project anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = your project service role key *(server-side only)*
   - *(Optional)* `DATABASE_URL` = IPv4 **Session Pooler** URI from **Connect → Session pooler** (`*.pooler.supabase.com`).
4. **Restart the app** and open **Settings → Database & Supabase Setup** to verify green status and click **Push Local Data to Supabase**.
