-- =============================================================================
-- MyExpenseView — Migration 0003
-- Adds:
--   1. Admin role, account approval status, phone number (private by default),
--      must_change_password, and synced email column on public.profiles
--   2. In-app notifications table (no email or SMS)
--   3. Password reset request tracking table (no email links, no OTP, no plaintext passwords)
--   4. Account activity logs table (for Admin Overview)
--   5. Safe privacy RPCs for friend search & username availability
--   6. Safe triggers for in-app social notifications & protecting admin profile fields
--   7. Read-only admin_get_database_stats() RPC
-- Fully idempotent & non-destructive — preserves ALL existing accounts and data.
-- Existing accounts are backfilled to account_status = 'approved'.
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. EXTEND public.profiles (NON-DESTRUCTIVE)
-- =============================================================================
alter table public.profiles
  add column if not exists email text,
  add column if not exists role text not null default 'user',
  add column if not exists account_status text not null default 'approved',
  add column if not exists approval_note text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists must_change_password boolean not null default false,
  add column if not exists phone_country_code text,
  add column if not exists phone_number text,
  add column if not exists phone_visible boolean not null default false;

-- Constraints (drop + re-add idempotently)
alter table public.profiles
  drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('user', 'admin'));

alter table public.profiles
  drop constraint if exists profiles_account_status_check;
alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('pending', 'approved', 'rejected'));

alter table public.profiles
  drop constraint if exists profiles_phone_digits_check;
alter table public.profiles
  add constraint profiles_phone_digits_check
  check (
    phone_number is null
    or phone_number ~ '^[0-9]{4,15}$'
  );

alter table public.profiles
  drop constraint if exists profiles_phone_country_code_check;
alter table public.profiles
  add constraint profiles_phone_country_code_check
  check (
    phone_country_code is null
    or phone_country_code ~ '^\+[0-9]{1,4}$'
  );

-- Backfill email from auth.users for existing accounts (preserves all data)
update public.profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id
  and (p.email is null or p.email <> lower(u.email))
  and u.email is not null;

-- Unique case-insensitive email index (one email = one account)
create unique index if not exists idx_profiles_email_unique
  on public.profiles (lower(email))
  where email is not null;

create index if not exists idx_profiles_account_status
  on public.profiles (account_status);

create index if not exists idx_profiles_role
  on public.profiles (role);

-- Helper: check if a user is an admin without RLS recursion
create or replace function public.is_admin(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_user_id
      and role = 'admin'
  );
$$;

-- Protect admin-managed columns from client self-escalation.
-- IMPORTANT: Intentionally SECURITY INVOKER (not DEFINER) so current_user
-- accurately reflects the caller ('authenticated', 'service_role', or 'postgres').
-- When handle_new_user() (SECURITY DEFINER) inserts a row, current_user is the
-- function owner ('postgres'/'supabase_admin'), so system provisioning succeeds.
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(
    auth.role(),
    current_setting('request.jwt.claim.role', true),
    ''
  );
  is_privileged boolean := (
    jwt_role = 'service_role'
    or current_user in ('postgres', 'supabase_admin')
    or public.is_admin(auth.uid())
  );
begin
  if not is_privileged then
    if tg_op = 'INSERT' then
      new.role := 'user';
      new.account_status := 'pending';
      new.approval_note := null;
      new.approved_at := null;
      new.approved_by := null;
      new.must_change_password := false;
      new.email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
    else
      new.role := old.role;
      new.account_status := old.account_status;
      new.approval_note := old.approval_note;
      new.approved_at := old.approved_at;
      new.approved_by := old.approved_by;
      new.email := old.email;
      -- Regular users may only clear must_change_password (true -> false), not force it
      if old.must_change_password = false then
        new.must_change_password := false;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_admin_fields on public.profiles;
create trigger trg_protect_profile_admin_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_admin_fields();

-- Tighten profiles SELECT RLS so phone_number, email, and approval metadata stay private.
-- Public profile lookups for friend search go through SECURITY DEFINER RPCs below.
drop policy if exists "Public profiles are readable by authenticated users" on public.profiles;
drop policy if exists "Users can read own profile or admin reads all" on public.profiles;
create policy "Users can read own profile or admin reads all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin(auth.uid()));

-- Keep insert/update policies intact; add admin update policy
drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile"
  on public.profiles for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- =============================================================================
-- 2. SAFE PUBLIC PROFILE RPCs (DO NOT EXPOSE PRIVATE PHONE OR EMAIL)
-- =============================================================================
create or replace function public.search_public_profiles(p_query text)
returns table (
  id uuid,
  display_name text,
  username text,
  avatar_url text
)
language sql
security definer
stable
set search_path = public
as $$
  select p.id, p.display_name, p.username, p.avatar_url
  from public.profiles p
  where auth.uid() is not null
    and p.id <> auth.uid()
    and p.account_status = 'approved'
    and p.username is not null
    and p.username ilike '%' || lower(trim(regexp_replace(coalesce(p_query, ''), '^@', ''))) || '%'
  order by p.username asc
  limit 10;
$$;

create or replace function public.get_public_profiles_by_ids(p_ids uuid[])
returns table (
  id uuid,
  display_name text,
  username text,
  avatar_url text,
  shared_phone text
)
language sql
security definer
stable
set search_path = public
as $$
  select
    p.id,
    p.display_name,
    p.username,
    p.avatar_url,
    case
      when p.phone_visible = true
        and p.phone_number is not null
        and exists (
          select 1 from public.friendships f
          where f.status = 'accepted'
            and (
              (f.requester_id = auth.uid() and f.receiver_id = p.id)
              or (f.receiver_id = auth.uid() and f.requester_id = p.id)
            )
        )
      then coalesce(p.phone_country_code, '') || ' ' || p.phone_number
      else null
    end as shared_phone
  from public.profiles p
  where auth.uid() is not null
    and p.id = any(p_ids);
$$;

create or replace function public.is_username_available(
  p_username text,
  p_exclude_id uuid default null
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select case
    when auth.uid() is null and coalesce(auth.role(), current_setting('request.jwt.claim.role', true), '') <> 'service_role'
      then false
    else not exists (
      select 1
      from public.profiles
      where username = lower(trim(regexp_replace(coalesce(p_username, ''), '^@', '')))
        and (p_exclude_id is null or id <> p_exclude_id)
    )
  end;
$$;

-- Restrict RPC execution strictly to authenticated users / service_role (no anon access)
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

revoke all on function public.search_public_profiles(text) from public, anon;
grant execute on function public.search_public_profiles(text) to authenticated, service_role;

revoke all on function public.get_public_profiles_by_ids(uuid[]) from public, anon;
grant execute on function public.get_public_profiles_by_ids(uuid[]) to authenticated, service_role;

revoke all on function public.is_username_available(text, uuid) from public, anon;
grant execute on function public.is_username_available(text, uuid) to authenticated, service_role;

-- =============================================================================
-- 3. NOTIFICATIONS TABLE (IN-APP ONLY — NO EMAIL, NO SMS)
-- =============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (
    category in (
      'friend_request',
      'friend_accepted',
      'shared_expense',
      'settlement',
      'account_approval',
      'password_reset',
      'admin_new_account',
      'admin_pending_approval',
      'admin_password_reset',
      'system'
    )
  ),
  title text not null,
  body text not null,
  href text,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read)
  where is_read = false;

alter table public.notifications enable row level security;

drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can update own notifications" on public.notifications;
create policy "Users can update own notifications"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own notifications" on public.notifications;
create policy "Users can delete own notifications"
  on public.notifications for delete
  to authenticated
  using (auth.uid() = user_id);

-- Limit authenticated updates strictly to read-state columns
revoke update on public.notifications from public, authenticated, anon;
grant update (is_read, read_at) on public.notifications to authenticated;

-- =============================================================================
-- 4. PASSWORD RESET REQUESTS (NO EMAIL LINKS, NO OTP, NO PLAINTEXT PASSWORDS)
-- =============================================================================
create table if not exists public.password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  email text not null,
  request_code text not null unique,
  reason text,
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'rejected', 'completed')
  ),
  ownership_verified boolean not null default false,
  admin_note text,
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_prr_status_created
  on public.password_reset_requests (status, created_at desc);

create index if not exists idx_prr_email
  on public.password_reset_requests (lower(email));

create index if not exists idx_prr_user
  on public.password_reset_requests (user_id);

drop trigger if exists set_prr_updated_at on public.password_reset_requests;
create trigger set_prr_updated_at
  before update on public.password_reset_requests
  for each row execute function public.handle_updated_at();

alter table public.password_reset_requests enable row level security;

drop policy if exists "Users can read own password reset requests" on public.password_reset_requests;
drop policy if exists "Admins can read password reset requests" on public.password_reset_requests;
create policy "Admins can read password reset requests"
  on public.password_reset_requests for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "Admins can update password reset requests" on public.password_reset_requests;
create policy "Admins can update password reset requests"
  on public.password_reset_requests for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- Remove table-level access first; column revokes cannot override a table grant.
revoke select on public.password_reset_requests from public, authenticated, anon;
grant select (
  id,
  user_id,
  email,
  request_code,
  reason,
  status,
  ownership_verified,
  admin_note,
  reset_token_expires_at,
  reviewed_by,
  reviewed_at,
  completed_at,
  created_at,
  updated_at
) on public.password_reset_requests to authenticated;

-- =============================================================================
-- 5. ACCOUNT ACTIVITY LOGS (ADMIN OVERVIEW AUDIT TRAIL — NO PASSWORDS)
-- =============================================================================
create table if not exists public.account_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  target_user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_created
  on public.account_activity_logs (created_at desc);

alter table public.account_activity_logs enable row level security;

drop policy if exists "Admins can read activity logs" on public.account_activity_logs;
create policy "Admins can read activity logs"
  on public.account_activity_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

-- =============================================================================
-- 6. IN-APP NOTIFICATION TRIGGERS FOR SOCIAL EVENTS
-- =============================================================================
create or replace function public.notify_on_friendship_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requester_name text;
  receiver_name text;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    select coalesce(nullif(trim(display_name), ''), username, 'A member')
      into requester_name
      from public.profiles where id = new.requester_id;
    insert into public.notifications (user_id, category, title, body, href, metadata)
    values (
      new.receiver_id,
      'friend_request',
      'New Friend Request',
      requester_name || ' sent you a friend request.',
      '/friends',
      jsonb_build_object('friendship_id', new.id, 'requester_id', new.requester_id)
    );
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    select coalesce(nullif(trim(display_name), ''), username, 'A member')
      into receiver_name
      from public.profiles where id = new.receiver_id;
    insert into public.notifications (user_id, category, title, body, href, metadata)
    values (
      new.requester_id,
      'friend_accepted',
      'Friend Request Accepted',
      receiver_name || ' accepted your friend request.',
      '/friends',
      jsonb_build_object('friendship_id', new.id, 'receiver_id', new.receiver_id)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists trg_notify_friendship on public.friendships;
create trigger trg_notify_friendship
  after insert or update on public.friendships
  for each row execute function public.notify_on_friendship_event();

create or replace function public.notify_on_shared_expense_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  se_creator uuid;
  se_title text;
  creator_name text;
begin
  if new.user_id is null then
    return new;
  end if;
  select creator_id, title into se_creator, se_title
    from public.shared_expenses where id = new.shared_expense_id;
  if se_creator is not null and new.user_id <> se_creator then
    select coalesce(nullif(trim(display_name), ''), username, 'A friend')
      into creator_name
      from public.profiles where id = se_creator;
    insert into public.notifications (user_id, category, title, body, href, metadata)
    values (
      new.user_id,
      'shared_expense',
      'Shared Expense Added',
      creator_name || ' added you to "' || coalesce(se_title, 'Shared Expense') || '" (share: ₹' || new.share_amount || ').',
      '/shared-expenses',
      jsonb_build_object('shared_expense_id', new.shared_expense_id, 'share_amount', new.share_amount)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists trg_notify_shared_participant on public.shared_expense_participants;
create trigger trg_notify_shared_participant
  after insert on public.shared_expense_participants
  for each row execute function public.notify_on_shared_expense_participant();

create or replace function public.notify_on_settlement_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  se_title text;
  target_user uuid;
  actor_name text;
begin
  select title into se_title from public.shared_expenses where id = new.shared_expense_id;

  if tg_op = 'INSERT' then
    if new.receiver_user_id is not null and new.receiver_user_id <> new.recorded_by_id then
      target_user := new.receiver_user_id;
    elsif new.payer_user_id is not null and new.payer_user_id <> new.recorded_by_id then
      target_user := new.payer_user_id;
    end if;

    if target_user is not null then
      select coalesce(nullif(trim(display_name), ''), username, 'A participant')
        into actor_name
        from public.profiles where id = new.recorded_by_id;
      insert into public.notifications (user_id, category, title, body, href, metadata)
      values (
        target_user,
        'settlement',
        case when new.status = 'pending_confirmation' then 'Settlement Needs Confirmation' else 'Settlement Recorded' end,
        actor_name || ' recorded a settlement of ₹' || new.amount || ' for "' || coalesce(se_title, 'Shared Expense') || '".',
        '/shared-expenses',
        jsonb_build_object('settlement_id', new.id, 'shared_expense_id', new.shared_expense_id, 'status', new.status)
      );
    end if;
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status in ('confirmed', 'rejected') then
    if new.recorded_by_id is not null and new.recorded_by_id is distinct from auth.uid() then
      insert into public.notifications (user_id, category, title, body, href, metadata)
      values (
        new.recorded_by_id,
        'settlement',
        case when new.status = 'confirmed' then 'Settlement Confirmed' else 'Settlement Rejected' end,
        'A settlement of ₹' || new.amount || ' for "' || coalesce(se_title, 'Shared Expense') || '" was ' || new.status || '.',
        '/shared-expenses',
        jsonb_build_object('settlement_id', new.id, 'shared_expense_id', new.shared_expense_id, 'status', new.status)
      );
    end if;
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists trg_notify_settlement on public.settlements;
create trigger trg_notify_settlement
  after insert or update on public.settlements
  for each row execute function public.notify_on_settlement_event();

-- =============================================================================
-- 7. UPDATE handle_new_user() TO SYNC EMAIL, PHONE & APPROVAL STATUS
--    Note: self-signups cannot elevate role to 'admin' via user metadata.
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
  raw_phone_code text;
  raw_phone_num text;
  raw_must_change boolean;
begin
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1),
    'Member'
  );
  raw_username := nullif(lower(trim(new.raw_user_meta_data ->> 'username')), '');
  raw_phone_code := nullif(trim(new.raw_user_meta_data ->> 'phone_country_code'), '');
  raw_phone_num := nullif(regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone_number', ''), '[^0-9]', '', 'g'), '');
  if raw_phone_num is not null and length(raw_phone_num) < 4 then
    raw_phone_num := null;
  end if;
  raw_must_change := coalesce((new.raw_user_meta_data ->> 'must_change_password')::boolean, false);

  insert into public.profiles (
    id,
    email,
    display_name,
    username,
    currency,
    theme,
    role,
    account_status,
    must_change_password,
    phone_country_code,
    phone_number,
    phone_visible
  )
  values (
    new.id,
    lower(new.email),
    base_name,
    raw_username,
    'INR',
    'lavender-blue',
    'user',
    'pending',
    raw_must_change,
    raw_phone_code,
    raw_phone_num,
    false
  )
  on conflict (id) do update
    set email = coalesce(public.profiles.email, lower(excluded.email));

  insert into public.categories (user_id, name, type, group_name, color, icon, sort_order)
  values
    -- Food
    (new.id, 'Food', 'expense', 'Food', '#f25f62', 'utensils', 0),
    (new.id, 'Groceries', 'expense', 'Food', '#ef6468', 'shopping-basket', 1),
    (new.id, 'Snacks', 'expense', 'Food', '#7c63f5', 'cookie', 2),
    (new.id, 'Tea & Coffee', 'expense', 'Food', '#c08457', 'coffee', 3),
    (new.id, 'Dining Out', 'expense', 'Food', '#f97316', 'chef-hat', 4),
    (new.id, 'Food Delivery', 'expense', 'Food', '#e11d48', 'bike', 5),
    -- Travel & Transport
    (new.id, 'Travel', 'expense', 'Travel & Transport', '#14b89a', 'compass', 6),
    (new.id, 'Fuel', 'expense', 'Travel & Transport', '#0ea5e9', 'fuel', 7),
    (new.id, 'Bus & Train', 'expense', 'Travel & Transport', '#06b6d4', 'train', 8),
    (new.id, 'Metro', 'expense', 'Travel & Transport', '#10b981', 'tram-front', 9),
    (new.id, 'Taxi & Auto', 'expense', 'Travel & Transport', '#f59e0b', 'car-taxi-front', 10),
    (new.id, 'Bike Maintenance', 'expense', 'Travel & Transport', '#64748b', 'wrench', 11),
    (new.id, 'Car Maintenance', 'expense', 'Travel & Transport', '#475569', 'wrench', 12),
    (new.id, 'Parking', 'expense', 'Travel & Transport', '#0891b2', 'car-taxi-front', 13),
    (new.id, 'Flights & Hotel', 'expense', 'Travel & Transport', '#3b82f6', 'plane', 14),
    -- Home & Bills
    (new.id, 'Rent', 'expense', 'Home & Bills', '#6366f1', 'home', 15),
    (new.id, 'Electricity', 'expense', 'Home & Bills', '#eab308', 'zap', 16),
    (new.id, 'Water', 'expense', 'Home & Bills', '#0ea5e9', 'receipt', 17),
    (new.id, 'Gas', 'expense', 'Home & Bills', '#f97316', 'zap', 18),
    (new.id, 'Internet', 'expense', 'Home & Bills', '#0284c7', 'wifi', 19),
    (new.id, 'Mobile Recharge', 'expense', 'Home & Bills', '#8b5cf6', 'smartphone', 20),
    (new.id, 'Home Maintenance', 'expense', 'Home & Bills', '#d97706', 'wrench', 21),
    (new.id, 'Household Items', 'expense', 'Home & Bills', '#b45309', 'sofa', 22),
    -- Personal
    (new.id, 'Shopping', 'expense', 'Personal', '#fbbf24', 'shopping-bag', 23),
    (new.id, 'Clothes', 'expense', 'Personal', '#f472b6', 'shopping-bag', 24),
    (new.id, 'Health', 'expense', 'Personal', '#ec4899', 'heart-pulse', 25),
    (new.id, 'Medicine', 'expense', 'Personal', '#db2777', 'heart-pulse', 26),
    (new.id, 'Gym', 'expense', 'Personal', '#14b8a6', 'dumbbell', 27),
    (new.id, 'Personal Care', 'expense', 'Personal', '#c084fc', 'heart-pulse', 28),
    (new.id, 'Education', 'expense', 'Personal', '#4f46e5', 'graduation-cap', 29),
    (new.id, 'Entertainment', 'expense', 'Personal', '#a855f7', 'film', 30),
    (new.id, 'Subscriptions', 'expense', 'Personal', '#0891b2', 'repeat', 31),
    (new.id, 'Gifts', 'expense', 'Personal', '#f43f5e', 'gift', 32),
    (new.id, 'Family Support', 'expense', 'Personal', '#0d9488', 'users', 33),
    (new.id, 'Others', 'expense', 'Personal', '#64748b', 'circle-ellipsis', 34),
    -- Income
    (new.id, 'Salary', 'income', 'Income', '#10b981', 'wallet', 0),
    (new.id, 'Money from Parents', 'income', 'Income', '#8b5cf6', 'users', 1),
    (new.id, 'Freelance', 'income', 'Income', '#06b6d4', 'laptop', 2),
    (new.id, 'Business', 'income', 'Income', '#6366f1', 'briefcase', 3),
    (new.id, 'Gift', 'income', 'Income', '#ec4899', 'gift', 4),
    (new.id, 'Refund', 'income', 'Income', '#f59e0b', 'rotate-ccw', 5),
    (new.id, 'Other', 'income', 'Income', '#14b8a6', 'coins', 6);

  return new;
end;
$$;

-- =============================================================================
-- 8. READ-ONLY ADMIN DATABASE USAGE RPC
-- =============================================================================
create or replace function public.admin_get_database_stats()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  jwt_role text := coalesce(
    auth.role(),
    current_setting('request.jwt.claim.role', true),
    ''
  );
  db_bytes bigint;
  db_pretty text;
  result jsonb;
begin
  if jwt_role <> 'service_role' and not public.is_admin(auth.uid()) then
    raise exception 'Unauthorized';
  end if;

  select pg_database_size(current_database()), pg_size_pretty(pg_database_size(current_database()))
    into db_bytes, db_pretty;

  result := jsonb_build_object(
    'database_size_bytes', db_bytes,
    'database_size_pretty', db_pretty,
    'table_counts', jsonb_build_object(
      'profiles', (select count(*) from public.profiles),
      'transactions', (select count(*) from public.transactions),
      'budgets', (select count(*) from public.budgets),
      'shared_expenses', (select count(*) from public.shared_expenses),
      'settlements', (select count(*) from public.settlements),
      'loans', (select count(*) from public.loans),
      'notifications', (select count(*) from public.notifications),
      'password_reset_requests', (select count(*) from public.password_reset_requests)
    )
  );
  return result;
end;
$$;

revoke all on function public.admin_get_database_stats() from public, anon, authenticated;
grant execute on function public.admin_get_database_stats() to service_role;
