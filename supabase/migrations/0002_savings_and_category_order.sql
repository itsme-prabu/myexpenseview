-- =============================================================================
-- MyExpenseView — Migration 0002
-- Adds:
--   1. 'savings' transaction type (tracked separately from income & expenses)
--   2. categories.sort_order for drag-and-drop custom ordering
--   3. Default income category 'Money from Parents' for existing & new users
--   4. Strictly < 1 MB file size limit on the private 'receipts' storage bucket
-- Safe to re-run (idempotent) — preserves all existing user data.
-- =============================================================================

-- 1. Allow 'savings' in transactions.type
alter table public.transactions
  drop constraint if exists transactions_type_check;
alter table public.transactions
  add constraint transactions_type_check
  check (type in ('income', 'expense', 'savings'));

-- 2. Allow 'savings' in categories.type (optional future use)
alter table public.categories
  drop constraint if exists categories_type_check;
alter table public.categories
  add constraint categories_type_check
  check (type in ('expense', 'income', 'savings'));

-- 3. Add sort_order column to categories for custom drag-and-drop ordering
alter table public.categories
  add column if not exists sort_order integer not null default 0;

-- Backfill sort_order sequentially per (user_id, type) where all orders are still 0
with ranked as (
  select
    id,
    row_number() over (partition by user_id, type order by created_at asc, name asc) - 1 as rn
  from public.categories
)
update public.categories c
set sort_order = ranked.rn
from ranked
where c.id = ranked.id
  and not exists (
    select 1
    from public.categories c2
    where c2.user_id = c.user_id
      and c2.type = c.type
      and c2.sort_order <> 0
  );

create index if not exists idx_categories_user_type_order
  on public.categories (user_id, type, sort_order asc, name asc);

-- 4. Add 'Money from Parents' income category for existing users if missing
insert into public.categories (user_id, name, type, group_name, color, icon, sort_order)
select
  p.id,
  'Money from Parents',
  'income',
  'Income',
  '#8b5cf6',
  'users',
  coalesce(
    (select max(c.sort_order) + 1 from public.categories c where c.user_id = p.id and c.type = 'income'),
    0
  )
from public.profiles p
where not exists (
  select 1
  from public.categories c
  where c.user_id = p.id
    and c.type = 'income'
    and lower(c.name) = 'money from parents'
);

-- 5. Update handle_new_user() trigger so new accounts include 'Money from Parents' and sort_order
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

-- 6. Enforce strictly < 1 MB receipt size limit at the storage bucket level
update storage.buckets
set
  file_size_limit = 1048575,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
where id = 'receipts';
