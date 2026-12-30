-- ============================================================================
-- FD Geospatial Store — status labels update (in-place migration)
-- ----------------------------------------------------------------------------
-- Adds the new status values used by the storefront:
--   Software:  free, premium, archived
--   Equipment: in_stock, pre_order, out_of_stock, archived
--
-- Run this once in the Supabase SQL editor. Safe to re-run.
-- It only touches the enum type, the sync trigger and the status data; it does
-- not drop or recreate any tables, so existing orders/products are kept.
--
-- NOTE on Postgres enums: a value added with ALTER TYPE ... ADD VALUE cannot be
-- used until that transaction commits (error 55P04). The Supabase SQL editor runs
-- a multi-statement script as one transaction, so this file ends that transaction
-- with an explicit `commit;` after the ALTER TYPE lines — the statements after it
-- then run in their own transactions and can use the new values.
--
-- If you prefer, you can run "Part 1" and "Part 2" as two separate queries
-- (each in its own SQL editor tab). Either way works; do not remove the commit;
-- if you paste the whole file at once.
-- Alternatively add the three values by hand in Dashboard → Database → Types →
-- product_status and run only Part 2.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Part 1 — enrol the new enum values (do not use the new values before commit)
-- ---------------------------------------------------------------------------
alter type public.product_status add value if not exists 'free';
alter type public.product_status add value if not exists 'premium';
alter type public.product_status add value if not exists 'pre_order';

commit;

-- ---------------------------------------------------------------------------
-- Part 2 — trigger + data update (new enum values are committed, usable now)
-- ---------------------------------------------------------------------------

-- Status trigger: out_of_stock only applies to stock-managed equipment.
-- free / premium (software) and pre_order / archived (manual) are preserved.
create or replace function public.sync_product_status()
returns trigger
language plpgsql
as $$
begin
  if new.status::text in ('archived', 'pre_order', 'free', 'premium') then
    return new;
  end if;

  if new.stock_qty is null or new.stock_qty <= 0 then
    new.status := 'out_of_stock';
  elsif new.status = 'out_of_stock' then
    new.status := 'in_stock';
  end if;

  return new;
end;
$$;

drop trigger if exists products_sync_status on public.products;
create trigger products_sync_status
  before insert or update on public.products
  for each row execute function public.sync_product_status();

-- Set the current software products to their new statuses (their action in
-- product_pages is 'download', so they are free / premium rather than stock).
-- price = 0 (or null) -> free ; a price -> premium.
update public.products
set status = case
  when price is null or price <= 0 then 'free'::public.product_status
  else 'premium'::public.product_status
end
where category in ('gis-tools', 'coordinates', 'algorithms')
  and coalesce(status::text, '') <> 'archived';