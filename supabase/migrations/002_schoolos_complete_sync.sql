-- SchoolOS (Orlixa Labs) — Complete Supabase Sync, Security & Feature Migration (002)
-- Run this in Supabase Dashboard → SQL Editor (safe to re-run; fully idempotent).

-- ============================================================================
-- 1. APP STATE SNAPSHOT TABLE (Used for instant full-ERP sync & HTTPS REST API)
-- ============================================================================
create table if not exists public.schoolos_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.schoolos_state enable row level security;

-- Block all direct anon/authenticated browser access to schoolos_state;
-- all reads/writes happen server-side via service_role or DATABASE_URL.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'schoolos_state' and policyname = 'No direct client access to schoolos_state'
  ) then
    create policy "No direct client access to schoolos_state"
      on public.schoolos_state for all to anon, authenticated using (false) with check (false);
  end if;
end $$;

-- ============================================================================
-- 2. LATEST SCHOOLOS COLUMNS (Siblings up to 5, Yearly Guardian Deal, MPIN)
-- ============================================================================
alter table if exists public.students
  add column if not exists sibling_ids uuid[] not null default '{}',
  add column if not exists sibling_relation_note text not null default '',
  add column if not exists yearly_guardian_deal jsonb;

alter table if exists public.user_profiles
  add column if not exists mpin_hash text,
  add column if not exists mpin_failed_attempts integer not null default 0,
  add column if not exists mpin_locked_until timestamptz;

-- Ensure maximum 5 explicit sibling links at database level
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'students') then
    if not exists (select 1 from pg_constraint where conname = 'students_max_5_siblings') then
      alter table public.students
        add constraint students_max_5_siblings check (cardinality(sibling_ids) <= 5);
    end if;
  end if;
end $$;

-- ============================================================================
-- 3. ENABLE ROW LEVEL SECURITY ON ALL REMAINING RELATIONAL TABLES
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'roles', 'document_sequences', 'academic_years', 'classes', 'sections',
    'subjects', 'staff_members', 'attendance_records', 'examinations', 'marks',
    'fee_categories', 'fee_structures', 'accounts', 'journal_entry_lines',
    'library_books', 'transport_routes', 'inventory_items', 'notices',
    'school_profile', 'school_branding', 'user_profiles', 'students',
    'fee_invoices', 'fee_payments', 'expenses', 'journal_entries',
    'issued_certificates', 'audit_logs'
  ] loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = tbl) then
      execute format('alter table public.%I enable row level security;', tbl);
    end if;
  end loop;
end $$;

-- ============================================================================
-- 4. CREATE PRIVATE SUPABASE STORAGE BUCKETS (Idempotent)
-- ============================================================================
insert into storage.buckets (id, name, public)
values
  ('school-branding', 'school-branding', false),
  ('student-photos', 'student-photos', false),
  ('student-documents', 'student-documents', false),
  ('staff-documents', 'staff-documents', false),
  ('fee-receipts', 'fee-receipts', false),
  ('expense-bills', 'expense-bills', false),
  ('purchase-documents', 'purchase-documents', false),
  ('generated-documents', 'generated-documents', false),
  ('certificates', 'certificates', false),
  ('notice-attachments', 'notice-attachments', false)
on conflict (id) do nothing;

-- Helpful index on updated_at for sync checks
create index if not exists idx_schoolos_state_updated_at on public.schoolos_state(updated_at desc);
