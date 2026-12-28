-- ============================================================================
-- FD Geospatial Store — customer accounts (Supabase Auth + profiles + orders)
-- ----------------------------------------------------------------------------
-- Run this once in the Supabase SQL editor. It is safe to re-run.
--
-- What it creates:
--   public.profiles  one row per auth user (id = auth.users.id), same fields
--                    the storefront checkout pre-fills from.
--   public.orders    one row per order placed by a signed-in customer.
--   public.handle_new_user()  trigger that inserts a profiles row when a user
--                    signs up (copies the display name if present).
--
-- Security model (Row Level Security):
--   * A user can only read/update their OWN profile.
--   * A user can only read/insert their OWN orders.
--   * The anon (publishable) key cannot read or write these tables.
--   * The catalog tables are untouched (still public read only).
--
-- Before running, check Supabase Dashboard → Authentication → Providers:
--   Email provider: enabled (email + password sign-in / sign-up).
--   Passkeys: enable "Passkeys" (Authentication → Passkeys / MFA) for
--   "Sign in with a passkey".  TOTP MFA is enabled per-user from the storefront
--   account page using auth.mfa.enroll() (needs MFA enabled in the dashboard).
--   Also add your production URL to Authentication → URL Configuration →
--   Redirect URLs so password-reset emails come back to the right page.
-- ============================================================================

-- --- profiles ---------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  full_name        text not null default '',
  email            text not null default '',
  phone            text not null default '',
  address          text not null default '',
  momo_number      text not null default '',
  momo_same_as_phone boolean not null default true,
  notes            text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- --- orders -----------------------------------------------------------------
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  order_ref      text not null,
  items          jsonb not null default '[]'::jsonb,
  total          numeric(12,2) not null default 0,
  currency       text not null default 'GHS',
  total_label    text not null default '',
  payment_method text not null default '',
  has_physical   boolean not null default false,
  address        text not null default '',
  notes          text not null default '',
  status         text not null default 'confirmed',
  created_at     timestamptz not null default now()
);

create index if not exists orders_user_id_idx on public.orders (user_id, created_at desc);

-- --- updated_at trigger -----------------------------------------------------
create or replace function public.touch_profile_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_profile_updated_at();

-- --- create a profile row on signup ----------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- --- Row Level Security -----------------------------------------------------
alter table public.profiles enable row level security;
alter table public.orders   enable row level security;

drop policy if exists "Users read own profile"   on public.profiles;
drop policy if exists "Users insert own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
drop policy if exists "Users read own orders"    on public.orders;
drop policy if exists "Users insert own orders"  on public.orders;

create policy "Users read own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid());

create policy "Users insert own profile"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

create policy "Users update own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Users read own orders"
  on public.orders for select to authenticated
  using (user_id = auth.uid());

create policy "Users insert own orders"
  on public.orders for insert to authenticated
  with check (user_id = auth.uid());

-- No update/delete policies on orders: customers cannot alter or erase
-- order history from the browser (admin/service role only).

-- --- Table privileges -------------------------------------------------------
-- RLS policies only decide WHICH rows a role sees; the role also needs GRANTs
-- on the table itself. Without these PostgREST answers
--   42501 permission denied for table profiles
-- and the account page shows an empty profile even though the row exists.
-- Anonymous access is never granted (RLS already blocks it).
grant usage on schema public to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;

grant select, insert on public.orders to authenticated;
