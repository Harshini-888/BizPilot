-- BizPilot database setup for Supabase
-- Run the complete script in Supabase Dashboard -> SQL Editor -> New query.
-- Each table is owned by one authenticated user. Row Level Security is enabled.

create extension if not exists pgcrypto;

create table if not exists public.products (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) <= 120),
  sku text default '',
  price numeric(12,2) not null default 0 check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null check (char_length(description) <= 140),
  category text not null default 'Other',
  amount numeric(12,2) not null check (amount >= 0),
  date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(customer_name) <= 100),
  customer_contact text default '',
  item text not null check (char_length(item) <= 160),
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'Pending' check (status in ('Pending','Completed','Cancelled')),
  date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists products_user_id_idx on public.products(user_id);
create index if not exists expenses_user_id_idx on public.expenses(user_id);
create index if not exists orders_user_id_idx on public.orders(user_id);

alter table public.products enable row level security;
alter table public.expenses enable row level security;
alter table public.orders enable row level security;

drop policy if exists "Users manage their own products" on public.products;
create policy "Users manage their own products" on public.products
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their own expenses" on public.expenses;
create policy "Users manage their own expenses" on public.expenses
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their own orders" on public.orders;
create policy "Users manage their own orders" on public.orders
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Do not create public read policies. Do not disable RLS.
