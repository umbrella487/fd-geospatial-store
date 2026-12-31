-- ============================================================================
-- FD Geospatial Store — Paystack orders (pending / paid / failed)
-- ----------------------------------------------------------------------------
-- Run this once in the Supabase SQL editor AFTER status_labels_update.sql.
-- Safe to re-run (no tables are dropped, existing orders are kept).
--
-- What it changes:
--   orders
--     * user_id becomes nullable (guest checkout is allowed)
--     * paystack_reference  unique reference shared with Paystack
--     * paystack_channel    what Paystack reported: card / mobile_money
--     * paid_at             when the server verified the payment
--     * status              'pending' | 'paid' | 'failed' (old 'confirmed' -> 'paid')
--     * paystack_meta       jsonb: raw verification summary (id, channel, gateway_response)
--     * orders are written by the SERVER (Netlify Function, service role only);
--       the browser no longer inserts orders. Users can still READ their own.
--   paystack_events   idempotency ledger for the webhook (unique event id)
--   product_downloads premium download URLs, readable only by the service role
--
--   NOTE on the product_downloads table: premium software download links are
--   moved out of product_pages.action_url (which is publicly readable) so a
--   paid order is required to get them. Run the 3 INSERTs at the end after you
--   confirm your premium products.
-- ============================================================================

begin;

-- --- 1. orders: Paystack columns + status values ---------------------------
alter table public.orders alter column user_id drop not null;

alter table public.orders add column if not exists paystack_reference text;
alter table public.orders add column if not exists paystack_channel   text not null default '';
alter table public.orders add column if not exists paid_at            timestamptz;
alter table public.orders add column if not exists paystack_meta      jsonb not null default '{}'::jsonb;

-- old orders used 'confirmed' -> treat as paid (before the check constraint,
-- which would otherwise reject the existing 'confirmed' rows)
update public.orders set status = 'paid', paid_at = coalesce(paid_at, created_at)
where status = 'confirmed';

-- status: a text check constraint instead of the old free text default 'confirmed'
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending', 'paid', 'failed'));

alter table public.orders alter column status set default 'pending';

-- unique reference (per Paystack; the server generates it)
create unique index if not exists orders_paystack_reference_key
  on public.orders (paystack_reference)
  where paystack_reference is not null;

-- --- 2. orders: browser no longer inserts; server (service_role) does -----
drop policy if exists "Users insert own orders" on public.orders;

-- Users can read their own orders (including guest rows created with the same
-- signed-in user id). Guest orders have user_id = null and are not readable
-- by anyone through the anon/authenticated roles.
grant select on public.orders to authenticated;
revoke insert, update, delete on public.orders from authenticated;

-- --- 3. paystack_events: webhook idempotency ledger -----------------------
create table if not exists public.paystack_events (
  event_id    text primary key,              -- Paystack event id, e.g. 'evt_...'
  reference   text,
  event_type  text not null default '',
  received_at timestamptz not null default now(),
  payload     jsonb not null default '{}'::jsonb
);

alter table public.paystack_events enable row level security;
-- only the service role (which bypasses RLS) writes/reads this table

-- --- 4. product_downloads: premium download URLs, service-role only -------
create table if not exists public.product_downloads (
  product_id  text primary key references public.products(id) on delete cascade,
  download_url text not null,
  updated_at  timestamptz not null default now()
);

alter table public.product_downloads enable row level security;
-- no policies: anon/authenticated cannot read it; the server uses service_role

-- --- 5. move premium download URLs out of the public catalogue ------------
-- (product_pages.action_url is selected publicly by the storefront.
--  For premium software the URL must stop being publicly readable.)
insert into public.product_downloads (product_id, download_url)
select p.id, coalesce(nullif(pg.action_url, ''), '')
from public.products p
join public.product_pages pg on pg.product_id = p.id
where p.status = 'premium'
  and nullif(pg.action_url, '') is not null
on conflict (product_id) do update set download_url = excluded.download_url, updated_at = now();

update public.product_pages pg
set action_url = ''
from public.products p
where p.id = pg.product_id
  and p.status = 'premium';

-- --- 6. atomic payment finalisation (server calls this via service_role) ---
-- Transitions an order to 'paid' AT MOST ONCE and decrements equipment stock
-- for the items on that order. A duplicate webhook / verify call finds the
-- order already 'paid' and changes nothing (returns transitioned = false).
--
-- Order items are stored as:
--   [{ product_id, name, qty, unit_price, is_digital, pre_order }]
create or replace function public.finalize_order_payment(
  p_reference text,
  p_channel   text,
  p_meta      jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o       public.orders;
  item    jsonb;
  pid     text;
  qty     int;
  is_dig  boolean;
  is_pre  boolean;
begin
  -- one-time transition: only a non-paid order can become paid
  update public.orders
     set status = 'paid',
         paid_at = now(),
         paystack_channel = coalesce(nullif(p_channel, ''), paystack_channel),
         paystack_meta = coalesce(p_meta, '{}'::jsonb)
   where paystack_reference = p_reference
     and status <> 'paid'
  returning * into o;

  if not found then
    return jsonb_build_object('transitioned', false);
  end if;

  -- equipment stock: decrement once, only for non-digital, non-pre-order lines
  for item in select e from jsonb_array_elements(o.items) e
  loop
    pid    := item ->> 'product_id';
    qty    := coalesce((item ->> 'qty')::int, 0);
    is_dig := coalesce((item ->> 'is_digital')::boolean, false);
    is_pre := coalesce((item ->> 'pre_order')::boolean, false);
    if pid is not null and qty > 0 and not is_dig and not is_pre then
      update public.products
         set stock_qty = greatest(0, stock_qty - qty)
       where id = pid;
      -- the products_sync_status trigger flips stock_qty 0 -> out_of_stock
    end if;
  end loop;

  return jsonb_build_object('transitioned', true, 'order_ref', o.order_ref);
end;
$$;

-- Mark an order failed (only from pending; a paid order is never downgraded).
create or replace function public.fail_order_payment(
  p_reference text,
  p_meta      jsonb default '{}'::jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.orders
     set status = 'failed',
         paystack_meta = coalesce(p_meta, '{}'::jsonb)
   where paystack_reference = p_reference
     and status = 'pending';
  return found;
end;
$$;

-- Only the server (service_role) may execute these.
revoke all on function public.finalize_order_payment(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.fail_order_payment(text, jsonb) from public, anon, authenticated;
grant execute on function public.finalize_order_payment(text, text, jsonb) to service_role;
grant execute on function public.fail_order_payment(text, jsonb) to service_role;

-- --- 7. table grants for service_role --------------------------------------
-- A secret key resolves to the service_role Postgres role: it bypasses RLS but
-- STILL needs table GRANTs (otherwise: "permission denied for table orders").
grant usage on schema public to service_role;
grant select, insert, update on public.orders to service_role;
grant select, insert, delete on public.paystack_events to service_role;
grant select on public.product_downloads to service_role;
grant select on public.products to service_role;
grant select on public.product_pages to service_role;

commit;