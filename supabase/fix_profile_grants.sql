-- ============================================================================
-- FD Geospatial Store — fix missing table privileges for accounts
-- ----------------------------------------------------------------------------
-- Symptom: you sign in, the account page loads, but the profile fields are
-- empty even though the row exists in public.profiles.
-- Cause:   the tables were created without GRANTs, so PostgREST returns
--            42501 permission denied for table profiles
--          and the storefront shows an empty profile.
--
-- Run this once in the Supabase SQL editor. It is safe to re-run, and it does
-- not touch any data or the RLS policies.
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- profiles: a signed-in user may read, create and update their own row
grant select, insert, update on public.profiles to authenticated;

-- orders: a signed-in user may read and create their own orders (no update/delete)
grant select, insert on public.orders to authenticated;

-- Anonymous visitors get no access to either table (RLS blocks it anyway).
revoke all on public.profiles from anon;
revoke all on public.orders from anon;
