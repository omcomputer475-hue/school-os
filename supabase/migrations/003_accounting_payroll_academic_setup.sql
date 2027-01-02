-- SchoolOS Complete Accounting, Fee Ledger, Payroll & Academic Setup Migration
-- Idempotent migration: safe to run multiple times without deleting existing data.

-- 1) Dynamic Examination Configuration per Academic Year
create table if not exists public.examination_configurations (
  id text primary key,
  academic_year_id text not null references public.academic_years(id) on delete cascade,
  name text not null,
  exam_order integer not null default 1,
  start_date_ad text default '',
  end_date_ad text default '',
  start_date_bs text default '',
  end_date_bs text default '',
  result_publish_date_ad text default '',
  result_publish_date_bs text default '',
  status text not null default 'Scheduled' check (status in ('Scheduled', 'Ongoing', 'Completed', 'Published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_exam_configs_ay on public.examination_configurations(academic_year_id, exam_order);

-- 2) Student Annual Fee Plans
create table if not exists public.student_annual_fee_plans (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  academic_year_id text not null references public.academic_years(id) on delete cascade,
  annual_total_fee numeric(12,2) not null default 0,
  previous_year_due numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  adjustment_amount numeric(12,2) not null default 0,
  adjustment_note text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, academic_year_id)
);
create index if not exists idx_student_fee_plans_student on public.student_annual_fee_plans(student_id);

-- 3) Examination-wise Fee Installments
create table if not exists public.student_exam_installments (
  id text primary key,
  fee_plan_id text not null references public.student_annual_fee_plans(id) on delete cascade,
  exam_config_id text not null,
  exam_name text not null,
  installment_order integer not null default 1,
  amount numeric(12,2) not null default 0,
  paid_amount numeric(12,2) not null default 0,
  due_date_ad text default '',
  due_date_bs text default '',
  status text not null default 'Unpaid' check (status in ('Paid', 'Unpaid', 'Partial', 'Overdue', 'Pending'))
);
create index if not exists idx_student_installments_plan on public.student_exam_installments(fee_plan_id, installment_order);

-- 4) Student Individual Fee Ledger (immutable entries + reversals)
create table if not exists public.student_fee_ledger (
  id text primary key,
  date_ad text not null,
  date_bs text not null,
  invoice_number text not null default '',
  student_id text not null references public.students(id) on delete restrict,
  academic_year_id text not null,
  examination_id text,
  exam_name text,
  particulars text not null,
  entry_type text not null check (entry_type in ('FEE_CHARGE', 'PAYMENT', 'DISCOUNT', 'PREVIOUS_DUE', 'ADVANCE', 'ADJUSTMENT', 'REVERSAL')),
  debit numeric(12,2) not null default 0,
  credit numeric(12,2) not null default 0,
  balance_after numeric(12,2) not null default 0,
  payment_method text,
  reference_no text,
  source_id text,
  is_reversed boolean not null default false,
  reversal_of_id text,
  created_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_student_fee_ledger_student_date on public.student_fee_ledger(student_id, date_ad);
create index if not exists idx_student_fee_ledger_ay on public.student_fee_ledger(academic_year_id);

-- 5) Family Accounts & Family Members
create table if not exists public.families (
  id text primary key,
  family_code text not null unique,
  parent_name text not null,
  contact_number text not null default '',
  email text default '',
  address text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id text not null references public.families(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  primary key (family_id, student_id)
);
create index if not exists idx_family_members_student on public.family_members(student_id);

-- 6) Teacher Salary Ledger & Individual Salary Payments
alter table if exists public.staff
  add column if not exists previous_salary_due numeric(12,2) not null default 0,
  add column if not exists opening_advance numeric(12,2) not null default 0;

create table if not exists public.teacher_salary_ledger (
  id text primary key,
  staff_id text not null references public.staff(id) on delete restrict,
  academic_year_id text,
  entry_date_ad text not null,
  entry_date_bs text not null,
  salary_month text not null,
  entry_type text not null check (entry_type in ('SALARY_EARNED', 'SALARY_PAYMENT', 'ADVANCE', 'ADJUSTMENT', 'PREVIOUS_DUE', 'REVERSAL')),
  voucher_number text,
  description text not null,
  monthly_salary_snapshot numeric(12,2),
  previous_due_snapshot numeric(12,2),
  advance_amount numeric(12,2),
  adjustment_amount numeric(12,2),
  debit numeric(12,2) not null default 0,
  credit numeric(12,2) not null default 0,
  payable_after numeric(12,2) not null default 0,
  payment_method text,
  account_id text,
  reference_no text,
  remarks text,
  journal_entry_id text,
  is_reversed boolean not null default false,
  reversal_of_id text,
  created_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_teacher_salary_ledger_staff on public.teacher_salary_ledger(staff_id, entry_date_ad);
create index if not exists idx_teacher_salary_ledger_voucher on public.teacher_salary_ledger(voucher_number);

-- 7) Other School Income Register
create table if not exists public.other_incomes (
  id text primary key,
  income_number text not null unique,
  title text not null,
  category text not null default 'Other Income',
  amount numeric(12,2) not null check (amount > 0),
  income_date_ad text not null,
  income_date_bs text not null,
  received_from text default '',
  payment_method text not null default 'Cash',
  account_id text not null default 'acc-1001',
  reference_no text default '',
  description text default '',
  journal_entry_id text,
  created_by text not null,
  created_at timestamptz not null default now()
);

-- 8) Audit Log Snapshot Columns
alter table if exists public.audit_logs
  add column if not exists previous_value text,
  add column if not exists updated_value text,
  add column if not exists approved_by text;

-- 9) Fee Payments Extension Columns
alter table if exists public.fee_payments
  add column if not exists academic_year_id text,
  add column if not exists examination_id text,
  add column if not exists exam_name text,
  add column if not exists family_id text,
  add column if not exists idempotency_key text,
  add column if not exists is_reversed boolean not null default false,
  add column if not exists reversal_of_id text;

-- Enable Row-Level Security (server uses service_role key; clients cannot bypass backend RBAC)
alter table public.examination_configurations enable row level security;
alter table public.student_annual_fee_plans enable row level security;
alter table public.student_exam_installments enable row level security;
alter table public.student_fee_ledger enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.teacher_salary_ledger enable row level security;
alter table public.other_incomes enable row level security;
