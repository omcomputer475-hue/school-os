-- SchoolOS (Orlixa Labs) — Supabase PostgreSQL Schema & Security Migration
-- Target Market: Nepal | Timezone: Asia/Kathmandu | Currency: NPR | Calendar: BS + AD
-- Run this migration inside your Supabase SQL Editor when connecting your own Supabase project.

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. CORE SCHOOL CONFIGURATION & BRANDING
-- ============================================================================
create table if not exists school_profile (
  id uuid primary key default gen_random_uuid(),
  official_name text not null,
  short_name text not null default '',
  registration_number text not null default '',
  school_code text not null default '',
  pan_number text,
  school_type text not null default 'Institutional / Private',
  school_level text not null default 'Nursery - Grade 12',
  province text not null default '',
  district text not null default '',
  municipality text not null default '',
  ward_number text not null default '',
  full_address text not null default '',
  phone text not null default '',
  alt_phone text,
  email text not null default '',
  website text,
  established_date text,
  principal_name text not null default '',
  description text default '',
  setup_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists school_branding (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references school_profile(id) on delete cascade,
  logo_url text,
  cover_image_url text,
  principal_signature_url text,
  authorized_signature_url text,
  stamp_url text,
  primary_color text not null default '#1D4ED8',
  secondary_color text not null default '#0284C7',
  background_color text not null default '#F4F7FB',
  header_style text not null default 'classic',
  footer_text text not null default 'Powered by SchoolOS · Orlixa Labs',
  logo_position text not null default 'left',
  calendar_preference text not null default 'BS',
  language text not null default 'en',
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 2. AUTHENTICATION, ROLES & AUDIT LOGS
-- ============================================================================
create table if not exists roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text default '',
  permissions jsonb not null default '{}'::jsonb,
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists user_profiles (
  id uuid primary key, -- matches auth.users(id) in Supabase Auth
  full_name text not null,
  email text not null unique,
  phone text,
  role_slug text not null references roles(slug),
  department text,
  linked_student_ids uuid[] default '{}',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  user_name text not null,
  role_slug text not null,
  module text not null,
  action text not null,
  record_id text,
  summary text not null,
  previous_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_created_at on audit_logs(created_at desc);

-- Atomic Document Sequence Counter (INV-2084-0001, RCP-2084-0001, TC-2084-0001, etc.)
create table if not exists document_sequences (
  series_key text not null,
  fiscal_bs_year text not null,
  last_number integer not null default 0,
  primary key (series_key, fiscal_bs_year)
);

create or replace function next_document_number(p_series text, p_bs_year text)
returns text
language plpgsql
security definer
as $$
declare
  v_next integer;
begin
  insert into document_sequences(series_key, fiscal_bs_year, last_number)
  values (p_series, p_bs_year, 1)
  on conflict (series_key, fiscal_bs_year)
  do update set last_number = document_sequences.last_number + 1
  returning last_number into v_next;

  return p_series || '-' || p_bs_year || '-' || lpad(v_next::text, 4, '0');
end;
$$;

-- ============================================================================
-- 3. ACADEMICS
-- ============================================================================
create table if not exists academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, -- e.g. '2083/2084'
  start_date_ad date not null,
  end_date_ad date not null,
  start_date_bs text not null,
  end_date_bs text not null,
  is_current boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  display_order integer not null default 0,
  capacity integer not null default 40,
  created_at timestamptz not null default now()
);

create table if not exists sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  name text not null,
  class_teacher_id uuid,
  capacity integer not null default 40,
  unique(class_id, name)
);

create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  name text not null,
  code text not null,
  subject_type text not null default 'Core',
  full_marks numeric(6,2) not null default 100,
  pass_marks numeric(6,2) not null default 40,
  theory_marks numeric(6,2) not null default 75,
  practical_marks numeric(6,2) not null default 25,
  teacher_id uuid
);

-- ============================================================================
-- 4. STUDENTS, TEACHERS & STAFF
-- ============================================================================
create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique,
  admission_number text not null unique,
  roll_number integer not null default 1,
  full_name text not null,
  gender text not null default 'Male',
  dob_ad date,
  dob_bs text,
  blood_group text,
  nationality text not null default 'Nepali',
  religion text,
  photo_url text,
  province text default '',
  district text default '',
  municipality text default '',
  ward_number text default '',
  address text default '',
  father_name text default '',
  mother_name text default '',
  guardian_name text default '',
  guardian_phone text default '',
  guardian_email text,
  guardian_relation text default 'Father',
  emergency_contact text,
  previous_school text,
  admission_date_ad date not null default current_date,
  admission_date_bs text,
  academic_year_id uuid references academic_years(id),
  class_id uuid references classes(id),
  section_id uuid references sections(id),
  status text not null default 'Active',
  leaving_date_ad date,
  leaving_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_students_class on students(class_id, section_id);
create index if not exists idx_students_status on students(status);

create table if not exists staff_members (
  id uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  kind text not null check (kind in ('teacher', 'staff')),
  full_name text not null,
  gender text default 'Male',
  dob_bs text,
  phone text not null default '',
  email text,
  address text,
  photo_url text,
  qualification text,
  specialization text,
  department text default 'Academics',
  position text not null default 'Teacher',
  employment_type text not null default 'Full-Time',
  joining_date_ad date not null default current_date,
  basic_salary numeric(12,2) not null default 0,
  allowances numeric(12,2) not null default 0,
  status text not null default 'Active',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 5. ATTENDANCE, TIMETABLE, HOMEWORK & EXAMINATIONS
-- ============================================================================
create table if not exists attendance_records (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('student', 'teacher', 'staff')),
  entity_id uuid not null,
  class_id uuid,
  date_ad date not null,
  date_bs text,
  status text not null check (status in ('Present', 'Absent', 'Late', 'Leave', 'Holiday')),
  remarks text,
  recorded_by uuid,
  unique(entity_type, entity_id, date_ad)
);

create table if not exists examinations (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid references academic_years(id),
  name text not null,
  exam_type text not null,
  start_date_bs text,
  end_date_bs text,
  status text not null default 'Draft',
  created_at timestamptz not null default now()
);

create table if not exists marks (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references examinations(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  theory_obtained numeric(6,2) not null default 0,
  practical_obtained numeric(6,2) not null default 0,
  total_obtained numeric(6,2) not null default 0,
  remarks text,
  updated_at timestamptz not null default now(),
  unique(examination_id, student_id, subject_id)
);

-- ============================================================================
-- 6. FEE MANAGEMENT (AUTOMATIC BILLING & LEDGER)
-- ============================================================================
create table if not exists fee_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  frequency text not null default 'Monthly',
  is_mandatory boolean not null default true
);

create table if not exists fee_structures (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid references academic_years(id),
  class_id uuid not null references classes(id) on delete cascade,
  category_id uuid not null references fee_categories(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  due_day integer not null default 15,
  unique(academic_year_id, class_id, category_id)
);

create table if not exists fee_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  student_id uuid not null references students(id),
  academic_year_id uuid references academic_years(id),
  class_id uuid references classes(id),
  billing_period text not null, -- e.g. '2083-Baishakh' or 'Admission'
  idempotency_key text not null unique,
  issue_date_ad date not null default current_date,
  issue_date_bs text,
  due_date_ad date,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  fine numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  paid_amount numeric(12,2) not null default 0,
  status text not null default 'Unpaid',
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists fee_payments (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  student_id uuid not null references students(id),
  invoice_id uuid references fee_invoices(id),
  amount numeric(12,2) not null check (amount > 0),
  discount numeric(12,2) not null default 0,
  payment_method text not null default 'Cash',
  account_id uuid,
  payment_date_ad date not null default current_date,
  payment_date_bs text,
  is_advance boolean not null default false,
  reference_no text,
  remarks text,
  received_by uuid,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 7. DOUBLE-ENTRY ACCOUNTING & EXPENSE MANAGEMENT
-- ============================================================================
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  account_type text not null check (account_type in ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
  is_cash_or_bank boolean not null default false,
  opening_balance numeric(14,2) not null default 0,
  current_balance numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists journal_entries (
  id uuid primary key default gen_random_uuid(),
  voucher_number text not null unique,
  voucher_type text not null,
  entry_date_ad date not null default current_date,
  entry_date_bs text,
  description text not null,
  reference_module text,
  reference_id text,
  status text not null default 'Posted',
  reversal_of_id uuid references journal_entries(id),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists journal_entry_lines (
  id uuid primary key default gen_random_uuid(),
  journal_entry_id uuid not null references journal_entries(id) on delete cascade,
  account_id uuid not null references accounts(id),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  memo text
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  expense_number text not null unique,
  title text not null,
  category text not null,
  amount numeric(12,2) not null check (amount > 0),
  expense_date_ad date not null default current_date,
  expense_date_bs text,
  vendor text not null default '',
  payment_method text not null default 'Cash',
  payment_account_id uuid references accounts(id),
  bill_number text,
  receipt_url text,
  description text,
  approval_status text not null default 'Pending' check (approval_status in ('Draft', 'Pending', 'Approved', 'Rejected')),
  journal_entry_id uuid references journal_entries(id),
  created_by uuid,
  approved_by uuid,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 8. CERTIFICATES, TC, LIBRARY, TRANSPORT, INVENTORY & NOTICES
-- ============================================================================
create table if not exists issued_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_number text not null unique,
  certificate_type text not null, -- 'TC', 'Character', 'Study', 'Bonafide', 'Achievement'
  student_id uuid not null references students(id),
  issue_date_ad date not null default current_date,
  issue_date_bs text,
  status text not null default 'Issued', -- 'Draft', 'Approved', 'Issued', 'Cancelled'
  is_duplicate boolean not null default false,
  cancellation_reason text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists library_books (
  id uuid primary key default gen_random_uuid(),
  book_code text not null unique,
  isbn text,
  title text not null,
  author text not null,
  publisher text,
  category text,
  quantity integer not null default 1,
  available_copies integer not null default 1,
  shelf_location text
);

create table if not exists transport_routes (
  id uuid primary key default gen_random_uuid(),
  route_name text not null,
  vehicle_number text not null,
  driver_name text not null,
  driver_phone text,
  monthly_fee numeric(10,2) not null default 0,
  stops jsonb not null default '[]'::jsonb
);

create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  item_code text not null unique,
  name text not null,
  category text not null,
  unit text not null default 'pcs',
  quantity integer not null default 0,
  min_stock integer not null default 5,
  unit_price numeric(12,2) not null default 0,
  location text
);

create table if not exists notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'All',
  publish_date_bs text,
  expires_at date,
  is_pinned boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 9. ROW LEVEL SECURITY (RLS) BASELINE POLICIES
-- ============================================================================
alter table school_profile enable row level security;
alter table school_branding enable row level security;
alter table user_profiles enable row level security;
alter table students enable row level security;
alter table fee_invoices enable row level security;
alter table fee_payments enable row level security;
alter table expenses enable row level security;
alter table journal_entries enable row level security;
alter table issued_certificates enable row level security;
alter table audit_logs enable row level security;

-- Authenticated users can read school branding/profile; privileged writes go via server service role.
create policy "Authenticated can read school profile"
  on school_profile for select to authenticated using (true);

create policy "Authenticated can read school branding"
  on school_branding for select to authenticated using (true);

create policy "Users can read own profile"
  on user_profiles for select to authenticated using (id = auth.uid());

-- Storage Buckets (run in Supabase Dashboard -> Storage or via SQL if storage schema enabled)
-- Private buckets: school-branding, student-photos, student-documents, staff-documents,
-- fee-receipts, expense-bills, purchase-documents, generated-documents, certificates, notice-attachments.
