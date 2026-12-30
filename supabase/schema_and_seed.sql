- ============================================================================
-- FD Geospatial Store — Supabase catalog schema + seed (FRESH START)
-- ----------------------------------------------------------------------------
-- Run this whole file once in the Supabase SQL editor. It drops and recreates
-- the catalog tables, so any existing product rows are replaced.
--
-- Tables:
--   products, product_pages, product_specs, product_highlights,
--   product_screenshots, product_ratings, product_reviews, product_info
--
-- The storefront (js/supabase-config.js) reads these tables with the anon
-- (publishable) key, so every table has a public SELECT policy and no write
-- policy: edits happen from the dashboard or the service role only.
--
-- Product ids are FD-0001 .. FD-0015 (sequence, not product names).
-- status is kept in sync with stock_qty by a trigger: stock_qty <= 0 forces
-- out_of_stock, restocking out_of_stock flips back to in_stock. 'archived',
-- 'pre_order' (equipment) and 'free' / 'premium' (software) are manual states
-- and are left alone.
-- Naming (2026-12): the survey-hardware page was renamed Instruments ->
-- Equipment. Hardware products use category 'equipment' (was 'instruments')
-- and back_page 'equipment.html' / back_label 'Equipment'.
-- ============================================================================

-- --- Fresh start: drop old catalog objects ---------------------------------
drop table if exists
  public.product_info,
  public.product_reviews,
  public.product_ratings,
  public.product_screenshots,
  public.product_highlights,
  public.product_specs,
  public.product_pages,
  public.products
  cascade;

drop type if exists public.product_status cascade;

-- --- Types -----------------------------------------------------------------
-- Status drives the badge and the button shown for a product:
--   Software (is_digital):   free      -> "Free" badge + Download
--                            premium   -> "Premium" badge + price + Buy
--                            archived  -> hidden in catalogue, "Discontinued" page
--   Equipment (!is_digital): in_stock  -> "In Stock" + Add to Cart
--                            pre_order -> "Pre-Order" + Pre-Order (marked in cart)
--                            out_of_stock -> "Out of Stock", button disabled
--                            archived  -> hidden in catalogue, "Discontinued" page
create type public.product_status as enum ('free', 'premium', 'in_stock', 'pre_order', 'out_of_stock', 'archived');

-- --- Tables ----------------------------------------------------------------
create table public.products (
  id          text primary key,
  name        text not null,
  category    text not null,
  price       numeric(12,2),                       -- null = quote-only
  label       text,                                -- "Free" / "Request Quote"
  summary     text,
  status      public.product_status not null default 'in_stock',
  stock_qty   int not null default 0,
  tag         text,
  icon        text,                                -- 1-3 letter tile fallback
  icon_image  text,                                -- optional image path, e.g. imgs/product-images/...
  updated_at  timestamptz not null default now()
);

create table public.product_pages (
  product_id   text primary key references public.products(id) on delete cascade,
  banner       text not null default 'banner-blue',
  back_page    text not null default 'equipment.html',
  back_label   text not null default 'Equipment',
  action_type  text not null default 'quote',      -- 'quote' | 'download' | 'buy'
  action_label text not null default 'Request Quote',
  action_url   text not null default ''
);

create table public.product_specs (
  product_id text not null references public.products(id) on delete cascade,
  name       text not null,
  value      text not null,
  position   int not null default 0,
  primary key (product_id, name)
);

create table public.product_highlights (
  product_id text not null references public.products(id) on delete cascade,
  position   int not null,
  body       text not null,
  primary key (product_id, position)
);

create table public.product_screenshots (
  product_id text not null references public.products(id) on delete cascade,
  position   int not null,
  title      text not null default '',
  caption    text not null default '',
  style      text not null default 'banner-blue',
  image_url  text,                                 -- optional image path, e.g. imgs/product-images/...
  primary key (product_id, position)
);

create table public.product_ratings (
  product_id    text primary key references public.products(id) on delete cascade,
  score         numeric(2,1) not null check (score >= 0 and score <= 5),
  rating_count  int not null default 0,
  distribution  int[] not null default '{0,0,0,0,0}'  -- 5-star to 1-star percentages
);

create table public.product_reviews (
  id           bigint generated always as identity primary key,
  product_id   text not null references public.products(id) on delete cascade,
  author       text not null,
  review_date  date not null default current_date,
  stars        int not null check (stars between 1 and 5),
  title        text not null default '',
  body         text not null default '',
  is_featured  boolean not null default false
);

create index product_reviews_product_id_idx on public.product_reviews (product_id);

create table public.product_info (
  product_id text not null references public.products(id) on delete cascade,
  label      text not null,
  value      text not null,
  position   int not null default 0,
  primary key (product_id, label)
);

-- --- updated_at trigger ----------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- --- stock_qty -> status sync ----------------------------------------------
-- Keeps equipment status honest: stock_qty <= 0 means out_of_stock, and
-- restocking flips out_of_stock back to in_stock. 'pre_order' and 'archived'
-- are manual states and are never overridden; software statuses (free,
-- premium) are managed by the catalogue, not by stock.
create or replace function public.sync_product_status()
returns trigger
language plpgsql
as $$
begin
  if new.status in ('archived', 'pre_order', 'free', 'premium') then
    return new;
  end if;

  if new.stock_qty is null or new.stock_qty <= 0 then
    new.status := 'out_of_stock';
  elsif new.status = 'out_of_stock' then
    -- restocked (or an insert that claimed out_of_stock with stock on hand)
    new.status := 'in_stock';
  end if;

  return new;
end;
$$;

create trigger products_sync_status
  before insert or update on public.products
  for each row execute function public.sync_product_status();

-- --- Row Level Security (public read, no client writes) --------------------
alter table public.products            enable row level security;
alter table public.product_pages       enable row level security;
alter table public.product_specs       enable row level security;
alter table public.product_highlights  enable row level security;
alter table public.product_screenshots enable row level security;
alter table public.product_ratings     enable row level security;
alter table public.product_reviews     enable row level security;
alter table public.product_info        enable row level security;

create policy "Catalog is publicly readable" on public.products            for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_pages       for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_specs       for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_highlights  for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_screenshots for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_ratings     for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_reviews     for select to anon, authenticated using (true);
create policy "Catalog is publicly readable" on public.product_info        for select to anon, authenticated using (true);

grant select on
  public.products,
  public.product_pages,
  public.product_specs,
  public.product_highlights,
  public.product_screenshots,
  public.product_ratings,
  public.product_reviews,
  public.product_info
  to anon, authenticated;

-- ============================================================================
-- SEED DATA
-- ============================================================================
begin;

-- products + product_pages
--   categories: gis-tools | coordinates | algorithms (Solutions)
--               equipment | handheld-gps | drones      (Equipment)
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image, updated_at) values
  ('FD-0001', 'vectordataalgorithm', 'algorithms', 0.00, 'Free', 'Vector data algorithm repository focused on structured vector processing and computational geometry logic.', 'free', 999, 'Algorithms', 'V', null, '2026-12-24T23:58:33.375137+00:00'),
  ('FD-0002', 'Coordinate-Converter', 'coordinates', 1000.00, 'Free', 'Lightweight coordinate converter for quick, accurate switching between common geographic and projected formats.', 'premium', 999, 'Survey Utility', 'CC', null, '2026-12-26T00:39:15.714921+00:00'),
  ('FD-0003', 'GeoCoordTrans', 'coordinates', 1800.00, 'Free', 'Geodetic coordinate transformation utility for converting spatial coordinates between reference systems.', 'premium', 999, 'Geodesy / Transform', 'GC', 'imgs/product-images/GeoCoordTrans/icon.png', '2026-12-26T00:39:40.319755+00:00'),
  ('FD-0004', 'GPX-To-Features-Polygons-', 'gis-tools', 1000.00, 'Free', 'Converts GPX track and waypoint files into structured polygon feature datasets for mapping and boundary analysis.', 'premium', 999, 'GIS Utility', 'GPX', null, '2026-12-26T00:39:46.755262+00:00'),
  ('FD-0005', 'myPythonToolbox', 'gis-tools', 1500.00, 'Free', 'Custom Python geoprocessing toolbox designed for automating GIS and geospatial workflows.', 'premium', 999, 'Python Toolbox', 'PT', null, '2026-12-26T00:40:11.025371+00:00'),
  ('FD-0006', 'Leica Viva TS15 Total Station', 'equipment', 17000.00, 'Request Quote', 'Robotic total station engineered for high-precision boundary demarcation, topographic surveys, and construction layout.', 'in_stock', 5, 'Total Station', 'TS15', null, '2026-12-26T00:40:07.02939+00:00'),
  ('FD-0007', 'Leica Viva GS15 GNSS Receiver', 'equipment', 18500.00, 'Request Quote', 'Multi-frequency smart GNSS antenna for RTK surveying, geodetic control networks, and rapid field coordinate capture.', 'in_stock', 5, 'GNSS Receiver', 'GS15', null, '2026-12-26T00:40:03.588398+00:00'),
  ('FD-0008', 'Survey Tripods', 'equipment', 2500.00, 'Request Quote', 'Heavy-duty aluminium and fiberglass tripods with wide-base legs and 5/8" x 11 mounting threads for total stations and GNSS receivers.', 'in_stock', 12, 'Field Accessories', 'TRP', null, '2026-12-24T23:58:33.375137+00:00'),
  ('FD-0009', 'Optical Prisms & Tribrachs', 'equipment', 1800.00, 'Request Quote', 'Survey-grade glass prisms and optical tribrachs with quick-release fittings for high-precision distance measurement.', 'in_stock', 10, 'Field Accessories', 'PRS', null, '2026-12-24T23:58:33.375137+00:00'),
  ('FD-0010', 'Carbon-Fiber Range Poles', 'equipment', 4200.00, 'Request Quote', 'Graduated carbon-fiber range poles with 5/8" x 11 threads, telescopic sections and high-visibility markings for boundary and topographic work.', 'in_stock', 8, 'Field Accessories', 'RNG', null, '2026-12-24T23:58:33.375137+00:00'),
  ('FD-0011', 'Garmin eTrex 10', 'handheld-gps', 1500.00, 'Request Quote', 'Easy-to-use, high-sensitivity GPS receiver with long battery life built for reliable field reconnaissance and outdoor navigation.', 'in_stock', 5, 'Handheld GPS', 'e10', null, '2026-12-26T00:39:23.86264+00:00'),
  ('FD-0012', 'Garmin GPSMAP 66i', 'handheld-gps', 1800.00, 'Request Quote', 'Rugged handheld with multi-band GNSS accuracy, inReach satellite connectivity, built-in compass, and barometric altimeter.', 'in_stock', 5, 'Handheld GPS', '66i', null, '2026-12-26T00:39:27.42429+00:00'),
  ('FD-0013', 'Garmin GPSMAP 86SC', 'handheld-gps', 1700.00, 'Request Quote', 'Water-resistant multi-GNSS handheld featuring an 8MP camera with auto geo-tagging, preloaded topo maps, and routing.', 'in_stock', 5, 'Handheld GPS', '86SC', null, '2026-12-26T00:39:32.498915+00:00'),
  ('FD-0014', 'Garmin GPSMAP 86SCi', 'handheld-gps', 1500.00, 'Request Quote', 'Rugged handheld with inReach satellite communication, two-way messaging, SOS alerts, weather updates, and location sharing.', 'in_stock', 5, 'Handheld GPS', '86SCi', null, '2026-12-26T00:39:35.502837+00:00'),
  ('FD-0015', 'DJI Mini SE', 'drones', 25000.00, 'Request Quote', 'Ultralight (< 249 g) folding drone with a 3-axis stabilized 12 MP / 2.7K camera, GPS + GLONASS positioning, and up to 30 minutes of flight time for aerial reconnaissance and site documentation.', 'in_stock', 5, 'Mapping / Recon Drone', 'MSE', null, '2026-12-26T00:39:19.927436+00:00');

insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url) values
  ('FD-0005', 'banner-blue', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/myPythonToolbox/archive/refs/heads/main.zip'),
  ('FD-0004', 'banner-teal', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/GPX-To-Features-Polygons-/archive/refs/heads/main.zip'),
  ('FD-0003', 'banner-indigo', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/GeoCoordTrans/archive/refs/heads/main.zip'),
  ('FD-0002', 'banner-amber', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/Coordinate-Converter/archive/refs/heads/main.zip'),
  ('FD-0001', 'banner-green', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/vectordataalgorithm/archive/refs/heads/main.zip'),
  ('FD-0006', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Leica%20Viva%20TS15%20Total%20Station'),
  ('FD-0007', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Leica%20Viva%20GS15%20GNSS%20Receiver'),
  ('FD-0008', 'banner-amber', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Survey%20Tripods'),
  ('FD-0009', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs'),
  ('FD-0010', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Carbon-Fiber%20Range%20Poles'),
  ('FD-0012', 'banner-green', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2066i'),
  ('FD-0011', 'banner-amber', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20eTrex%2010'),
  ('FD-0013', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2086SC'),
  ('FD-0014', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2086SCi'),
  ('FD-0015', 'banner-indigo', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=DJI%20Mini%20SE');

-- product_specs
insert into public.product_specs (product_id, name, value, position) values
  ('FD-0005', 'Size', '4.8 MB', 0),
  ('FD-0005', 'Memory', '4 GB RAM minimum', 1),
  ('FD-0005', 'Environment', 'Python 3.9+ (arcpy / geopandas optional)', 2),
  ('FD-0005', 'OS / Platform', 'Windows 10 / 11 (64-bit) or Linux', 3),
  ('FD-0004', 'Size', '2.1 MB', 0),
  ('FD-0004', 'Memory', '2 GB RAM minimum', 1),
  ('FD-0004', 'Environment', 'Python 3.8+', 2),
  ('FD-0004', 'OS / Platform', 'Windows 10 / 11, macOS, or Linux', 3),
  ('FD-0003', 'Size', '3.4 MB', 0),
  ('FD-0003', 'Memory', '4 GB RAM minimum', 1),
  ('FD-0003', 'Environment', 'Python 3.9+ / PROJ-compatible', 2),
  ('FD-0003', 'OS / Platform', 'Windows 10 / 11 (64-bit)', 3),
  ('FD-0002', 'Size', '1.6 MB', 0),
  ('FD-0002', 'Memory', '2 GB RAM minimum', 1),
  ('FD-0002', 'Environment', 'Lightweight standalone / Python 3.8+', 2),
  ('FD-0002', 'OS / Platform', 'Windows 10 / 11', 3),
  ('FD-0001', 'Size', '2.9 MB', 0),
  ('FD-0001', 'Memory', '4 GB RAM minimum', 1),
  ('FD-0001', 'Environment', 'Python 3.9+', 2),
  ('FD-0001', 'OS / Platform', 'Windows 10 / 11, macOS, or Linux', 3),
  ('FD-0006', 'Build', 'Weather-sealed IP55+ field chassis', 0),
  ('FD-0006', 'Power', 'Li-Ion field battery pack + external power option', 1),
  ('FD-0006', 'Memory', 'Onboard internal memory + removable media', 2),
  ('FD-0006', 'Platform', 'Leica Captivate / Viva onboard firmware', 3),
  ('FD-0007', 'Build', 'Ruggedized IP67/IP68 antenna housing', 0),
  ('FD-0007', 'Power', 'Dual hot-swappable battery workflow', 1),
  ('FD-0007', 'Memory', 'Onboard logging + external controller sync', 2),
  ('FD-0007', 'Platform', 'Compatible with standard GNSS field controllers', 3),
  ('FD-0008', 'Material', 'Aluminium / fiberglass field construction', 0),
  ('FD-0008', 'Mount', '5/8" x 11 flat-head thread', 1),
  ('FD-0008', 'Packaging', 'Padded carry bag included', 2),
  ('FD-0009', 'Type', 'Glass survey prism with tribrach', 0),
  ('FD-0009', 'Mount', '5/8" x 11 with quick-release base', 1),
  ('FD-0009', 'Packaging', 'Hard carry case included', 2),
  ('FD-0010', 'Material', 'Graduated carbon fiber, telescopic', 0),
  ('FD-0010', 'Mount', '5/8" x 11 thread', 1),
  ('FD-0010', 'Packaging', 'Padded carry bag included', 2),
  ('FD-0012', 'GNSS', 'Multi-band GNSS', 0),
  ('FD-0012', 'Sensors', 'Compass & barometric altimeter', 1),
  ('FD-0012', 'Durability', 'Water-rated rugged housing', 2),
  ('FD-0012', 'Connectivity', 'inReach satellite communication', 3),
  ('FD-0011', 'Power', 'Extended battery life', 0),
  ('FD-0011', 'Best For', 'Field reconnaissance & outdoor navigation', 1),
  ('FD-0011', 'Receiver', 'High-sensitivity GPS', 2),
  ('FD-0013', 'GNSS', 'Multi-GNSS support', 0),
  ('FD-0013', 'Maps', 'Preloaded topo maps & routing', 1),
  ('FD-0013', 'Camera', '8MP with auto geo-tagging', 2),
  ('FD-0013', 'Durability', 'Rugged & water resistant', 3),
  ('FD-0014', 'Updates', 'Weather updates & location sharing', 0),
  ('FD-0014', 'Messaging', 'Two-way messaging & SOS alerts', 1),
  ('FD-0014', 'Durability', 'Rugged outdoor design', 2),
  ('FD-0014', 'Connectivity', 'inReach satellite communication', 3),
  ('FD-0015', 'GNSS', 'GPS + GLONASS', 0),
  ('FD-0015', 'Camera', '1/2.3" CMOS, 12 MP, 83° FOV (24 mm eq.), f/2.8', 1),
  ('FD-0015', 'Battery', '2250 mAh LiPo 2S (17.32 Wh)', 2),
  ('FD-0015', 'Stabilization', '3-axis mechanical gimbal (tilt, roll, pan)', 3),
  ('FD-0015', 'Takeoff Weight', '< 249 g (242 g standard)', 4),
  ('FD-0015', 'Max Flight Time', '30 minutes (windless conditions)', 5),
  ('FD-0015', 'Video Resolution', '2.7K (2720×1530) @ 24/25/30 fps, FHD @ up to 60 fps', 6),
  ('FD-0015', 'Video Transmission', 'Enhanced Wi-Fi, 720p/30fps up to 4 km (FCC)', 7),
  ('FD-0015', 'Max Wind Resistance', '8.5–10.5 m/s (Scale 5)', 8);

-- product_highlights
insert into public.product_highlights (product_id, position, body) values
  ('FD-0005', 0, 'Ready-to-run Python scripts'),
  ('FD-0005', 1, 'Direct ZIP download without GitHub setup'),
  ('FD-0005', 2, 'Structured for field-to-office workflows'),
  ('FD-0004', 0, 'Converts GPX tracks to polygons'),
  ('FD-0004', 1, 'Preserves timestamps and names'),
  ('FD-0004', 2, 'No cloud upload required'),
  ('FD-0003', 0, 'Batch coordinate transformation'),
  ('FD-0003', 1, 'Datum & projection consistency'),
  ('FD-0003', 2, 'Audit-friendly CSV/table output'),
  ('FD-0002', 0, 'DMS / DD / Grid conversion'),
  ('FD-0002', 1, 'Minimal footprint'),
  ('FD-0002', 2, 'Fast batch formatting'),
  ('FD-0001', 0, 'Vector geometry routines'),
  ('FD-0001', 1, 'Readable reference code'),
  ('FD-0001', 2, 'Easy integration into GIS tools'),
  ('FD-0006', 0, 'Boundary demarcation & layout'),
  ('FD-0006', 1, 'High-precision angle/distance capture'),
  ('FD-0006', 2, 'Quote-based procurement'),
  ('FD-0007', 0, 'Static & RTK surveying'),
  ('FD-0007', 1, 'Geodetic control support'),
  ('FD-0007', 2, 'Quote-based procurement'),
  ('FD-0008', 0, 'Heavy-duty aluminium & fiberglass build'),
  ('FD-0008', 1, 'Wide-base legs for unstable ground'),
  ('FD-0008', 2, '5/8" x 11 thread fits total stations & GNSS'),
  ('FD-0009', 0, 'Survey-grade glass optical prisms'),
  ('FD-0009', 1, 'Quick-release tribrach fittings'),
  ('FD-0009', 2, 'Reads reliably at long range'),
  ('FD-0010', 0, 'Telescopic carbon-fiber sections'),
  ('FD-0010', 1, 'High-visibility graduated markings'),
  ('FD-0010', 2, '5/8" x 11 thread for prisms & GNSS'),
  ('FD-0012', 0, 'Multi-band GNSS for superior accuracy'),
  ('FD-0012', 1, 'inReach technology for global connectivity'),
  ('FD-0012', 2, 'Built-in compass, barometric altimeter & more'),
  ('FD-0012', 3, 'Water-rated & built to last'),
  ('FD-0011', 0, 'Easy to use and reliable'),
  ('FD-0011', 1, 'High-sensitivity GPS receiver'),
  ('FD-0011', 2, 'Long battery life'),
  ('FD-0011', 3, 'Perfect for hiking, camping & outdoor adventures'),
  ('FD-0013', 0, '8MP camera with auto geo-tagging'),
  ('FD-0013', 1, 'Preloaded topo maps & routing'),
  ('FD-0013', 2, 'Multi-GNSS support for accurate tracking'),
  ('FD-0013', 3, 'Rugged & water resistant'),
  ('FD-0014', 0, 'inReach satellite communication'),
  ('FD-0014', 1, 'Two-way messaging & SOS alerts'),
  ('FD-0014', 2, 'Weather updates & location sharing'),
  ('FD-0014', 3, 'Stay connected anywhere'),
  ('FD-0015', 0, 'Ultralight under 249 g folding airframe'),
  ('FD-0015', 1, '3-axis gimbal with 12 MP stills & 2.7K/30fps video'),
  ('FD-0015', 2, 'Up to 30-minute flight time & Level 5 wind resistance'),
  ('FD-0015', 3, 'GPS + GLONASS + downward vision positioning'),
  ('FD-0015', 4, 'Enhanced Wi-Fi HD video transmission (up to 4 km FCC)'),
  ('FD-0015', 5, 'Managed via DJI Fly app (Android & iOS)');

-- product_screenshots
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('FD-0005', 0, 'myPythonToolbox — Main Workspace', 'Overview interface and workflow controls', 'banner-blue', null),
  ('FD-0005', 1, 'myPythonToolbox — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('FD-0005', 2, 'myPythonToolbox — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('FD-0004', 0, 'GPX-To-Features-Polygons- — Main Workspace', 'Overview interface and workflow controls', 'banner-teal', null),
  ('FD-0004', 1, 'GPX-To-Features-Polygons- — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('FD-0004', 2, 'GPX-To-Features-Polygons- — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('FD-0003', 0, 'GeoCoordTrans — Main Workspace', 'Overview interface and workflow controls', 'banner-indigo', 'imgs/product-images/GeoCoordTrans/Screenshot 1.png'),
  ('FD-0003', 1, 'GeoCoordTrans — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', 'imgs/product-images/GeoCoordTrans/Screenshot 2.png'),
  ('FD-0003', 2, 'GeoCoordTrans — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', 'imgs/product-images/GeoCoordTrans/Screenshot 3.png'),
  ('FD-0002', 0, 'Coordinate-Converter — Main Workspace', 'Overview interface and workflow controls', 'banner-amber', null),
  ('FD-0002', 1, 'Coordinate-Converter — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('FD-0002', 2, 'Coordinate-Converter — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('FD-0001', 0, 'vectordataalgorithm — Main Workspace', 'Overview interface and workflow controls', 'banner-green', null),
  ('FD-0001', 1, 'vectordataalgorithm — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('FD-0001', 2, 'vectordataalgorithm — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('FD-0006', 0, 'Leica Viva TS15 Total Station — Front View', 'Field-ready rugged hardware profile', 'banner-blue', null),
  ('FD-0006', 1, 'Leica Viva TS15 Total Station — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0006', 2, 'Leica Viva TS15 Total Station — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0007', 0, 'Leica Viva GS15 GNSS Receiver — Front View', 'Field-ready rugged hardware profile', 'banner-teal', null),
  ('FD-0007', 1, 'Leica Viva GS15 GNSS Receiver — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0007', 2, 'Leica Viva GS15 GNSS Receiver — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0008', 0, 'Survey Tripods — Field View', 'Rugged tripod set up on site', 'banner-amber', null),
  ('FD-0008', 1, 'Survey Tripods — Leg & Base Detail', 'Wide-base legs and locking clamps', 'banner-amber', null),
  ('FD-0008', 2, 'Survey Tripods — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null),
  ('FD-0009', 0, 'Optical Prisms & Tribrachs — Prism Assembly', 'Glass prism mounted on tribrach', 'banner-blue', null),
  ('FD-0009', 1, 'Optical Prisms & Tribrachs — Quick-Release Base', 'Quick-release fitting for fast setup', 'banner-blue', null),
  ('FD-0009', 2, 'Optical Prisms & Tribrachs — Carry Case', 'Protective hard case', 'banner-green', null),
  ('FD-0010', 0, 'Carbon-Fiber Range Poles — Extended View', 'Telescopic pole fully extended', 'banner-teal', null),
  ('FD-0010', 1, 'Carbon-Fiber Range Poles — Graduated Markings', 'High-visibility measurement markings', 'banner-teal', null),
  ('FD-0010', 2, 'Carbon-Fiber Range Poles — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null),
  ('FD-0012', 0, 'Garmin GPSMAP 66i — Front View', 'Field-ready rugged hardware profile', 'banner-green', null),
  ('FD-0012', 1, 'Garmin GPSMAP 66i — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0012', 2, 'Garmin GPSMAP 66i — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0011', 0, 'Garmin eTrex 10 — Front View', 'Field-ready rugged hardware profile', 'banner-amber', null),
  ('FD-0011', 1, 'Garmin eTrex 10 — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0011', 2, 'Garmin eTrex 10 — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0013', 0, 'Garmin GPSMAP 86SC — Front View', 'Field-ready rugged hardware profile', 'banner-teal', null),
  ('FD-0013', 1, 'Garmin GPSMAP 86SC — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0013', 2, 'Garmin GPSMAP 86SC — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0014', 0, 'Garmin GPSMAP 86SCi — Front View', 'Field-ready rugged hardware profile', 'banner-blue', null),
  ('FD-0014', 1, 'Garmin GPSMAP 86SCi — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('FD-0014', 2, 'Garmin GPSMAP 86SCi — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('FD-0015', 0, 'DJI Mini SE — Folded & Unfolded', 'Compact under-249 g airframe built for fast field deployment', 'banner-indigo', null),
  ('FD-0015', 1, 'DJI Mini SE — 3-Axis Gimbal Camera', '12 MP 1/2.3" CMOS sensor with 2.7K stabilized video', 'banner-blue', null),
  ('FD-0015', 2, 'DJI Mini SE — DJI Fly App', 'Live 720p/30fps telemetry and QuickShots flight modes', 'banner-teal', null);

-- product_ratings
insert into public.product_ratings (product_id, score, rating_count, distribution) values
  ('FD-0005', 4.8, 24, '{82,12,4,2,0}'),
  ('FD-0004', 4.8, 24, '{82,12,4,2,0}'),
  ('FD-0003', 4.8, 24, '{82,12,4,2,0}'),
  ('FD-0002', 4.8, 24, '{82,12,4,2,0}'),
  ('FD-0001', 4.8, 24, '{82,12,4,2,0}'),
  ('FD-0006', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0007', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0008', 4.8, 14, '{86,10,4,0,0}'),
  ('FD-0009', 4.9, 11, '{90,9,1,0,0}'),
  ('FD-0010', 4.7, 9, '{80,15,5,0,0}'),
  ('FD-0012', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0011', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0013', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0014', 4.9, 18, '{88,10,2,0,0}'),
  ('FD-0015', 4.8, 32, '{84,11,3,2,0}');

-- product_reviews (the featured review shown on each product page)
insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured) values
  ('FD-0005', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'myPythonToolbox dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('FD-0004', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'GPX-To-Features-Polygons- dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('FD-0003', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'GeoCoordTrans dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('FD-0002', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'Coordinate-Converter dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('FD-0001', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'vectordataalgorithm dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('FD-0006', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Leica Viva TS15 Total Station. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0007', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Leica Viva GS15 GNSS Receiver. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0008', 'Francis D. — Field Crew', '2026-11-29', 5, 'Stable on rough ground', 'Solid legs that stay locked on uneven terrain. Carry bag is a nice touch for daily moves between stations.', true),
  ('FD-0009', 'Francis D. — Field Crew', '2026-11-29', 5, 'Clear readings at range', 'Prism assembly is well made and the quick-release base speeds up setup on boundary work.', true),
  ('FD-0010', 'Francis D. — Field Crew', '2026-12-02', 5, 'Light and easy to read', 'Carbon-fiber poles are light to carry all day and the markings are easy to read in bright sun.', true),
  ('FD-0012', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 66i. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0011', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin eTrex 10. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0013', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 86SC. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0014', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 86SCi. Battery life and build quality hold up well in daily survey work.', true),
  ('FD-0015', 'Francis D. — Field Crew', '2026-12-10', 5, 'Lightweight, dependable site recon drone', 'Easy to carry alongside total station and GNSS gear. Quick deployment and stable 2.7K footage for site inspections and boundary overviews.', true);

-- product_info (additional information boxes)
insert into public.product_info (product_id, label, value, position) values
  ('FD-0005', 'Support', 'contact.html?item=myPythonToolbox', 0),
  ('FD-0005', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0005', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('FD-0005', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('FD-0005', 'Last Updated', '2026-12-01', 4),
  ('FD-0005', 'Release Date', '2026-10-15', 5),
  ('FD-0005', 'Approximate Size', '4.8 MB', 6),
  ('FD-0005', 'Supported Languages', 'English', 7),
  ('FD-0004', 'Support', 'contact.html?item=GPX-To-Features-Polygons-', 0),
  ('FD-0004', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0004', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('FD-0004', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('FD-0004', 'Last Updated', '2026-12-01', 4),
  ('FD-0004', 'Release Date', '2026-10-15', 5),
  ('FD-0004', 'Approximate Size', '2.1 MB', 6),
  ('FD-0004', 'Supported Languages', 'English', 7),
  ('FD-0003', 'Support', 'contact.html?item=GeoCoordTrans', 0),
  ('FD-0003', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0003', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('FD-0003', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('FD-0003', 'Last Updated', '2026-12-01', 4),
  ('FD-0003', 'Release Date', '2026-10-15', 5),
  ('FD-0003', 'Approximate Size', '3.4 MB', 6),
  ('FD-0003', 'Supported Languages', 'English', 7),
  ('FD-0002', 'Support', 'contact.html?item=Coordinate-Converter', 0),
  ('FD-0002', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0002', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('FD-0002', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('FD-0002', 'Last Updated', '2026-12-01', 4),
  ('FD-0002', 'Release Date', '2026-10-15', 5),
  ('FD-0002', 'Approximate Size', '1.6 MB', 6),
  ('FD-0002', 'Supported Languages', 'English', 7),
  ('FD-0001', 'Support', 'contact.html?item=vectordataalgorithm', 0),
  ('FD-0001', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0001', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('FD-0001', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('FD-0001', 'Last Updated', '2026-12-01', 4),
  ('FD-0001', 'Release Date', '2026-10-15', 5),
  ('FD-0001', 'Approximate Size', '2.9 MB', 6),
  ('FD-0001', 'Supported Languages', 'English', 7),
  ('FD-0006', 'Support', 'contact.html?item=Leica%20Viva%20TS15%20Total%20Station', 0),
  ('FD-0006', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0006', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0006', 'Capabilities', 'Boundary demarcation & layout, High-precision angle/distance capture', 3),
  ('FD-0006', 'Last Updated', '2026-12-01', 4),
  ('FD-0006', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0006', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0006', 'Supported Languages', 'English', 7),
  ('FD-0007', 'Support', 'contact.html?item=Leica%20Viva%20GS15%20GNSS%20Receiver', 0),
  ('FD-0007', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0007', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0007', 'Capabilities', 'Static & RTK surveying, Geodetic control support', 3),
  ('FD-0007', 'Last Updated', '2026-12-01', 4),
  ('FD-0007', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0007', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0007', 'Supported Languages', 'English', 7),
  ('FD-0008', 'Support', 'contact.html?item=Survey%20Tripods', 0),
  ('FD-0008', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0008', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0008', 'Capabilities', 'Heavy-duty aluminium & fiberglass build, Wide-base legs', 3),
  ('FD-0008', 'Last Updated', '2026-12-01', 4),
  ('FD-0008', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0008', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0008', 'Supported Languages', 'English', 7),
  ('FD-0009', 'Support', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs', 0),
  ('FD-0009', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0009', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0009', 'Capabilities', 'Survey-grade glass prisms, Quick-release tribrach fittings', 3),
  ('FD-0009', 'Last Updated', '2026-12-01', 4),
  ('FD-0009', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0009', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0009', 'Supported Languages', 'English', 7),
  ('FD-0010', 'Support', 'contact.html?item=Carbon-Fiber%20Range%20Poles', 0),
  ('FD-0010', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0010', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0010', 'Capabilities', 'Telescopic carbon-fiber sections, High-visibility graduated markings', 3),
  ('FD-0010', 'Last Updated', '2026-12-01', 4),
  ('FD-0010', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0010', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0010', 'Supported Languages', 'English', 7),
  ('FD-0012', 'Support', 'contact.html?item=Garmin%20GPSMAP%2066i', 0),
  ('FD-0012', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0012', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0012', 'Capabilities', 'Multi-band GNSS for superior accuracy, inReach technology for global connectivity', 3),
  ('FD-0012', 'Last Updated', '2026-12-01', 4),
  ('FD-0012', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0012', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0012', 'Supported Languages', 'English', 7),
  ('FD-0011', 'Support', 'contact.html?item=Garmin%20eTrex%2010', 0),
  ('FD-0011', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0011', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0011', 'Capabilities', 'Easy to use and reliable, High-sensitivity GPS receiver', 3),
  ('FD-0011', 'Last Updated', '2026-12-01', 4),
  ('FD-0011', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0011', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0011', 'Supported Languages', 'English', 7),
  ('FD-0013', 'Support', 'contact.html?item=Garmin%20GPSMAP%2086SC', 0),
  ('FD-0013', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0013', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0013', 'Capabilities', '8MP camera with auto geo-tagging, Preloaded topo maps & routing', 3),
  ('FD-0013', 'Last Updated', '2026-12-01', 4),
  ('FD-0013', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0013', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0013', 'Supported Languages', 'English', 7),
  ('FD-0014', 'Support', 'contact.html?item=Garmin%20GPSMAP%2086SCi', 0),
  ('FD-0014', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('FD-0014', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0014', 'Capabilities', 'inReach satellite communication, Two-way messaging & SOS alerts', 3),
  ('FD-0014', 'Last Updated', '2026-12-01', 4),
  ('FD-0014', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('FD-0014', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('FD-0014', 'Supported Languages', 'English', 7),
  ('FD-0015', 'Support', 'contact.html?item=DJI%20Mini%20SE', 0),
  ('FD-0015', 'Setup Notes', 'Requires DJI Fly app (iOS v10.0+ / Android v6.0+); UHS-I Speed Class 3 microSD', 1),
  ('FD-0015', 'Availability', 'In Stock / Quote on Request', 2),
  ('FD-0015', 'Capabilities', '2.7K aerial video, 12 MP stills, GPS + downward vision hovering', 3),
  ('FD-0015', 'Last Updated', '2026-12-21', 4),
  ('FD-0015', 'Folded Dimensions', '138 × 81 × 58 mm (L×W×H)', 5),
  ('FD-0015', 'Publisher / Brand', 'DJI', 6),
  ('FD-0015', 'Supported Languages', 'English', 7);

-- safety net: the products_sync_status trigger already ran on the inserts above,
-- this repairs any row that skipped it (stock_qty <= 0 must be out_of_stock)
update public.products set status = 'out_of_stock'
where stock_qty <= 0 and status <> 'archived' and status <> 'out_of_stock';

commit;
