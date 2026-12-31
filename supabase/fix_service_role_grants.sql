-- ============================================================================
-- FD Geospatial Store — grants for the server role used by the Paystack
-- Netlify Functions (service_role).
-- ----------------------------------------------------------------------------
-- Symptom: paystack-initialize returns
--     permission denied for table orders
-- even though the SUPABASE_SERVICE_ROLE_KEY is a valid secret key.
-- Cause:   a secret key resolves to the `service_role` Postgres role, which
--          bypasses RLS but STILL needs table GRANTs. orders / paystack_events
--          / product_downloads were never granted to service_role.
-- Run once in the Supabase SQL editor. Safe to re-run.
-- ============================================================================

grant usage on schema public to service_role;

-- orders: the functions insert pending orders, read them back, and the
-- finalize/fail RPCs update them.
grant select, insert, update on public.orders to service_role;

-- webhook idempotency ledger
grant select, insert, delete on public.paystack_events to service_role;

-- premium download URLs (paid-only, released by /api/paystack-download)
grant select on public.product_downloads to service_role;

-- the initializer reads the catalogue
grant select on public.products to service_role;
grant select on public.product_pages to service_role;