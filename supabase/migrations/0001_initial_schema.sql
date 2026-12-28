-- =============================================================================
-- MyExpenseView — Stage 2 Complete Initial Schema
-- Run in Supabase SQL Editor or via `supabase db push`
-- Currency amounts use NUMERIC(12,2) to avoid floating-point errors.
-- =============================================================================

create extension if not exists "pgcrypto";

-- Helper: auto-update updated_at columns
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. PROFILES
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  username text unique check (
    username is null
    or (username = lower(username) and username ~ '^[a-z0-9_]{3,24}$')
  ),
  avatar_url text,
  currency text not null default 'INR',
  theme text not null default 'lavender-blue' check (
    theme in (
      'lavender-blue',
      'ocean-blue',
      'mint-fresh',
      'sunset',
      'midnight',
      'rose-gold'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 2. CATEGORIES (customizable per user; parent_id enables subcategories)
-- =============================================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  type text not null check (type in ('expense', 'income')),
  parent_id uuid references public.categories (id) on delete set null,
  color text not null default '#5b6be8',
  icon text not null default 'receipt',
  group_name text not null default 'Personal',
  created_at timestamptz not null default now()
);

create index if not exists idx_categories_user on public.categories (user_id);

-- =============================================================================
-- 3. SHARED EXPENSES (declared before transactions for FK reference)
-- =============================================================================
create table if not exists public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  total_amount numeric(12,2) not null check (total_amount > 0),
  category_id uuid references public.categories (id) on delete set null,
  paid_by_user_id uuid references public.profiles (id) on delete set null,
  paid_by_contact_id uuid,
  expense_date date not null default current_date,
  split_type text not null check (split_type in ('equal', 'custom')),
  note text,
  receipt_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_shared_expenses_updated_at on public.shared_expenses;
create trigger set_shared_expenses_updated_at
  before update on public.shared_expenses
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 4. TRANSACTIONS (personal income & expense entries)
-- =============================================================================
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12,2) not null check (amount > 0),
  category_id uuid references public.categories (id) on delete set null,
  subcategory text,
  transaction_date date not null default current_date,
  transaction_time time,
  payment_method text not null default 'UPI' check (
    payment_method in ('Cash', 'UPI', 'Debit Card', 'Credit Card', 'Bank Transfer', 'Other')
  ),
  description text not null,
  receipt_path text,
  shared_expense_id uuid references public.shared_expenses (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date
  on public.transactions (user_id, transaction_date desc);

drop trigger if exists set_transactions_updated_at on public.transactions;
create trigger set_transactions_updated_at
  before update on public.transactions
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 5. BUDGETS
-- =============================================================================
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade, -- null = overall monthly budget
  month int not null check (month between 1 and 12),
  year int not null check (year between 2000 and 2100),
  limit_amount numeric(12,2) not null check (limit_amount > 0),
  warning_threshold int not null default 80 check (warning_threshold between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_budgets_unique_cat
  on public.budgets (user_id, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid), month, year);

drop trigger if exists set_budgets_updated_at on public.budgets;
create trigger set_budgets_updated_at
  before update on public.budgets
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 6. FRIENDSHIPS (registered users)
-- =============================================================================
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  check (requester_id <> receiver_id),
  unique (requester_id, receiver_id)
);

-- =============================================================================
-- 7. CONTACTS (manual private contacts OR linked registered users)
-- =============================================================================
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  linked_user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  note text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_contacts_owner on public.contacts (owner_id);

alter table public.shared_expenses
  drop constraint if exists shared_expenses_paid_by_contact_fk;
alter table public.shared_expenses
  add constraint shared_expenses_paid_by_contact_fk
  foreign key (paid_by_contact_id) references public.contacts (id) on delete set null;

-- =============================================================================
-- 8. SHARED EXPENSE PARTICIPANTS
-- =============================================================================
create table if not exists public.shared_expense_participants (
  id uuid primary key default gen_random_uuid(),
  shared_expense_id uuid not null references public.shared_expenses (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  display_name text not null,
  share_amount numeric(12,2) not null check (share_amount >= 0),
  created_at timestamptz not null default now(),
  check (user_id is not null or contact_id is not null)
);

create index if not exists idx_sep_expense on public.shared_expense_participants (shared_expense_id);
create index if not exists idx_sep_user on public.shared_expense_participants (user_id);

-- =============================================================================
-- 9. SETTLEMENTS (partial payments + confirmation workflow)
-- =============================================================================
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  shared_expense_id uuid not null references public.shared_expenses (id) on delete cascade,
  recorded_by_id uuid not null references public.profiles (id) on delete cascade,
  payer_user_id uuid references public.profiles (id) on delete set null,
  payer_contact_id uuid references public.contacts (id) on delete set null,
  receiver_user_id uuid references public.profiles (id) on delete set null,
  receiver_contact_id uuid references public.contacts (id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null default current_date,
  status text not null default 'confirmed' check (
    status in ('pending_confirmation', 'confirmed', 'rejected')
  ),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_settlements_expense on public.settlements (shared_expense_id);

-- =============================================================================
-- 10. LOANS (Money Lent & Money Borrowed — no due dates)
-- =============================================================================
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  linked_user_id uuid references public.profiles (id) on delete set null,
  contact_name text not null,
  type text not null check (type in ('lent', 'borrowed')),
  principal_amount numeric(12,2) not null check (principal_amount > 0),
  loan_date date not null default current_date,
  note text,
  status text not null default 'open' check (status in ('open', 'partially_repaid', 'settled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loans_owner on public.loans (owner_id);

drop trigger if exists set_loans_updated_at on public.loans;
create trigger set_loans_updated_at
  before update on public.loans
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 11. LOAN REPAYMENTS
-- =============================================================================
create table if not exists public.loan_repayments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_loan_repayments_loan on public.loan_repayments (loan_id);

-- =============================================================================
-- 12. RECURRING RULES
-- =============================================================================
create table if not exists public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  next_date date not null,
  last_generated_date date,
  transaction_template jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recurring_user_active
  on public.recurring_rules (user_id, active, next_date);

drop trigger if exists set_recurring_rules_updated_at on public.recurring_rules;
create trigger set_recurring_rules_updated_at
  before update on public.recurring_rules
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- AUTO-CREATE PROFILE + DEFAULT CATEGORIES ON SIGNUP
-- =============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
  raw_username text;
begin
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1),
    'Member'
  );
  raw_username := nullif(lower(trim(new.raw_user_meta_data ->> 'username')), '');

  insert into public.profiles (id, display_name, username, currency, theme)
  values (new.id, base_name, raw_username, 'INR', 'lavender-blue')
  on conflict (id) do nothing;

  insert into public.categories (user_id, name, type, group_name, color, icon)
  values
    -- Food
    (new.id, 'Food', 'expense', 'Food', '#f25f62', 'utensils'),
    (new.id, 'Groceries', 'expense', 'Food', '#ef6468', 'shopping-basket'),
    (new.id, 'Snacks', 'expense', 'Food', '#7c63f5', 'cookie'),
    (new.id, 'Tea & Coffee', 'expense', 'Food', '#c08457', 'coffee'),
    (new.id, 'Dining Out', 'expense', 'Food', '#f97316', 'chef-hat'),
    (new.id, 'Food Delivery', 'expense', 'Food', '#e11d48', 'bike'),
    -- Travel & Transport
    (new.id, 'Travel', 'expense', 'Travel & Transport', '#14b89a', 'compass'),
    (new.id, 'Fuel', 'expense', 'Travel & Transport', '#0ea5e9', 'fuel'),
    (new.id, 'Bus & Train', 'expense', 'Travel & Transport', '#06b6d4', 'train'),
    (new.id, 'Metro', 'expense', 'Travel & Transport', '#10b981', 'tram-front'),
    (new.id, 'Taxi & Auto', 'expense', 'Travel & Transport', '#f59e0b', 'car-taxi-front'),
    (new.id, 'Bike Maintenance', 'expense', 'Travel & Transport', '#64748b', 'wrench'),
    (new.id, 'Car Maintenance', 'expense', 'Travel & Transport', '#475569', 'wrench'),
    (new.id, 'Parking', 'expense', 'Travel & Transport', '#0891b2', 'car-taxi-front'),
    (new.id, 'Flights & Hotel', 'expense', 'Travel & Transport', '#3b82f6', 'plane'),
    -- Home & Bills
    (new.id, 'Rent', 'expense', 'Home & Bills', '#6366f1', 'home'),
    (new.id, 'Electricity', 'expense', 'Home & Bills', '#eab308', 'zap'),
    (new.id, 'Water', 'expense', 'Home & Bills', '#0ea5e9', 'receipt'),
    (new.id, 'Gas', 'expense', 'Home & Bills', '#f97316', 'zap'),
    (new.id, 'Internet', 'expense', 'Home & Bills', '#0284c7', 'wifi'),
    (new.id, 'Mobile Recharge', 'expense', 'Home & Bills', '#8b5cf6', 'smartphone'),
    (new.id, 'Home Maintenance', 'expense', 'Home & Bills', '#d97706', 'wrench'),
    (new.id, 'Household Items', 'expense', 'Home & Bills', '#b45309', 'sofa'),
    -- Personal
    (new.id, 'Shopping', 'expense', 'Personal', '#fbbf24', 'shopping-bag'),
    (new.id, 'Clothes', 'expense', 'Personal', '#f472b6', 'shopping-bag'),
    (new.id, 'Health', 'expense', 'Personal', '#ec4899', 'heart-pulse'),
    (new.id, 'Medicine', 'expense', 'Personal', '#db2777', 'heart-pulse'),
    (new.id, 'Gym', 'expense', 'Personal', '#14b8a6', 'dumbbell'),
    (new.id, 'Personal Care', 'expense', 'Personal', '#c084fc', 'heart-pulse'),
    (new.id, 'Education', 'expense', 'Personal', '#4f46e5', 'graduation-cap'),
    (new.id, 'Entertainment', 'expense', 'Personal', '#a855f7', 'film'),
    (new.id, 'Subscriptions', 'expense', 'Personal', '#0891b2', 'repeat'),
    (new.id, 'Gifts', 'expense', 'Personal', '#f43f5e', 'gift'),
    (new.id, 'Family Support', 'expense', 'Personal', '#0d9488', 'users'),
    (new.id, 'Others', 'expense', 'Personal', '#64748b', 'circle-ellipsis'),
    -- Income
    (new.id, 'Salary', 'income', 'Income', '#10b981', 'wallet'),
    (new.id, 'Freelance', 'income', 'Income', '#06b6d4', 'laptop'),
    (new.id, 'Business', 'income', 'Income', '#6366f1', 'briefcase'),
    (new.id, 'Gift', 'income', 'Income', '#ec4899', 'gift'),
    (new.id, 'Refund', 'income', 'Income', '#f59e0b', 'rotate-ccw'),
    (new.id, 'Other', 'income', 'Income', '#14b8a6', 'coins');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.friendships enable row level security;
alter table public.contacts enable row level security;
alter table public.shared_expenses enable row level security;
alter table public.shared_expense_participants enable row level security;
alter table public.settlements enable row level security;
alter table public.loans enable row level security;
alter table public.loan_repayments enable row level security;
alter table public.recurring_rules enable row level security;

-- Public basic profile view (NO private financial records exposed)
create policy "Public profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Categories: strictly owner
create policy "Categories owner full access"
  on public.categories for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Transactions: strictly owner
create policy "Transactions owner full access"
  on public.transactions for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Budgets: strictly owner
create policy "Budgets owner full access"
  on public.budgets for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Friendships: visible to requester or receiver
create policy "Friendships participants can read"
  on public.friendships for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = receiver_id);

create policy "Users can send friend requests"
  on public.friendships for insert
  to authenticated
  with check (auth.uid() = requester_id);

create policy "Receiver can update friendship status"
  on public.friendships for update
  to authenticated
  using (auth.uid() = receiver_id or auth.uid() = requester_id)
  with check (auth.uid() = receiver_id or auth.uid() = requester_id);

create policy "Participants can delete friendship"
  on public.friendships for delete
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = receiver_id);

-- Contacts: strictly private to owner
create policy "Contacts strictly private to owner"
  on public.contacts for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Helper to check shared expense access without RLS recursion
create or replace function public.can_view_shared_expense(p_expense_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.shared_expenses se
    where se.id = p_expense_id and se.creator_id = p_user_id
  )
  or exists (
    select 1 from public.shared_expense_participants sep
    where sep.shared_expense_id = p_expense_id and sep.user_id = p_user_id
  );
$$;

create policy "Shared expenses viewable by creator and participants"
  on public.shared_expenses for select
  to authenticated
  using (public.can_view_shared_expense(id, auth.uid()));

create policy "Shared expenses creator insert"
  on public.shared_expenses for insert
  to authenticated
  with check (auth.uid() = creator_id);

create policy "Shared expenses creator update"
  on public.shared_expenses for update
  to authenticated
  using (auth.uid() = creator_id)
  with check (auth.uid() = creator_id);

create policy "Shared expenses creator delete"
  on public.shared_expenses for delete
  to authenticated
  using (auth.uid() = creator_id);

create policy "Shared expense participants read"
  on public.shared_expense_participants for select
  to authenticated
  using (public.can_view_shared_expense(shared_expense_id, auth.uid()));

create policy "Shared expense participants managed by creator"
  on public.shared_expense_participants for all
  to authenticated
  using (
    exists (
      select 1 from public.shared_expenses se
      where se.id = shared_expense_id and se.creator_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shared_expenses se
      where se.id = shared_expense_id and se.creator_id = auth.uid()
    )
  );

create policy "Settlements readable by expense participants"
  on public.settlements for select
  to authenticated
  using (public.can_view_shared_expense(shared_expense_id, auth.uid()));

create policy "Settlements insertable by expense participants"
  on public.settlements for insert
  to authenticated
  with check (
    public.can_view_shared_expense(shared_expense_id, auth.uid())
    and auth.uid() = recorded_by_id
  );

create policy "Settlements updatable by receiver or creator"
  on public.settlements for update
  to authenticated
  using (
    auth.uid() = receiver_user_id
    or exists (
      select 1 from public.shared_expenses se
      where se.id = shared_expense_id and se.creator_id = auth.uid()
    )
  );

-- Loans & repayments: strictly owner
create policy "Loans owner full access"
  on public.loans for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Loan repayments owner full access"
  on public.loan_repayments for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Recurring rules: strictly owner
create policy "Recurring rules owner full access"
  on public.recurring_rules for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- STORAGE BUCKETS (avatars & receipts)
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- Avatars policies: anyone can read; owner manages folder <user_id>/*
drop policy if exists "Avatar images are publicly readable" on storage.objects;
create policy "Avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Receipts policies: strictly owner folder <user_id>/*
drop policy if exists "Users can read their own receipts" on storage.objects;
create policy "Users can read their own receipts"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload their own receipts" on storage.objects;
create policy "Users can upload their own receipts"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own receipts" on storage.objects;
create policy "Users can delete their own receipts"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
