-- ============================================================================
-- FD Geospatial Store — Supabase catalog schema + seed (FRESH START)
-- ----------------------------------------------------------------------------
-- Run this whole file once in the Supabase SQL editor. It drops and recreates
-- the catalog tables, so any existing product rows are replaced.
--
-- Tables (see guide/fd_store_product_tables_erd.html):
--   products, product_pages, product_specs, product_highlights,
--   product_screenshots, product_ratings, product_reviews, product_info
--
-- The storefront (js/supabase-config.js) reads these tables with the anon
-- (publishable) key, so every table has a public SELECT policy and no write
-- policy: edits happen from the dashboard or the service role only.
--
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
create type public.product_status as enum ('in_stock', 'low_stock', 'out_of_stock', 'archived');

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
  ('myPythonToolbox', 'myPythonToolbox', 'gis-tools', 0, 'Free', 'Custom Python geoprocessing toolbox designed for automating GIS and geospatial workflows.', 'in_stock', 999, 'Python Toolbox', 'PT', null, '2026-12-24T23:58:33.375137+00:00'),
  ('gpx-to-features-polygons', 'GPX-To-Features-Polygons-', 'gis-tools', 0, 'Free', 'Converts GPX track and waypoint files into structured polygon feature datasets for mapping and boundary analysis.', 'in_stock', 999, 'GIS Utility', 'GPX', null, '2026-12-24T23:58:33.375137+00:00'),
  ('geocoordtrans', 'GeoCoordTrans', 'coordinates', 0, 'Free', 'Geodetic coordinate transformation utility for converting spatial coordinates between reference systems.', 'in_stock', 999, 'Geodesy / Transform', 'GC', 'imgs/product-images/GeoCoordTrans/icon.png', '2026-12-24T23:58:33.375137+00:00'),
  ('coordinate-converter', 'Coordinate-Converter', 'coordinates', 0, 'Free', 'Lightweight coordinate converter for quick, accurate switching between common geographic and projected formats.', 'in_stock', 999, 'Survey Utility', 'CC', null, '2026-12-24T23:58:33.375137+00:00'),
  ('vectordataalgorithm', 'vectordataalgorithm', 'algorithms', 0, 'Free', 'Vector data algorithm repository focused on structured vector processing and computational geometry logic.', 'in_stock', 999, 'Algorithms', 'V', null, '2026-12-24T23:58:33.375137+00:00'),
  ('leica-ts15', 'Leica Viva TS15 Total Station', 'equipment', null, 'Request Quote', 'Robotic total station engineered for high-precision boundary demarcation, topographic surveys, and construction layout.', 'in_stock', 5, 'Total Station', 'TS15', null, '2026-12-24T23:58:33.375137+00:00'),
  ('leica-gs15', 'Leica Viva GS15 GNSS Receiver', 'equipment', null, 'Request Quote', 'Multi-frequency smart GNSS antenna for RTK surveying, geodetic control networks, and rapid field coordinate capture.', 'in_stock', 5, 'GNSS Receiver', 'GS15', null, '2026-12-24T23:58:33.375137+00:00'),
  ('survey-tripods', 'Survey Tripods', 'equipment', 2500, 'Request Quote', 'Heavy-duty aluminium and fiberglass tripods with wide-base legs and 5/8" x 11 mounting threads for total stations and GNSS receivers.', 'in_stock', 12, 'Field Accessories', 'TRP', null, '2026-12-24T23:58:33.375137+00:00'),
  ('survey-prisms', 'Optical Prisms & Tribrachs', 'equipment', 1800, 'Request Quote', 'Survey-grade glass prisms and optical tribrachs with quick-release fittings for high-precision distance measurement.', 'in_stock', 10, 'Field Accessories', 'PRS', null, '2026-12-24T23:58:33.375137+00:00'),
  ('survey-range-poles', 'Carbon-Fiber Range Poles', 'equipment', 4200, 'Request Quote', 'Graduated carbon-fiber range poles with 5/8" x 11 threads, telescopic sections and high-visibility markings for boundary and topographic work.', 'in_stock', 8, 'Field Accessories', 'RNG', null, '2026-12-24T23:58:33.375137+00:00'),
  ('garmin-gpsmap-66i', 'Garmin GPSMAP 66i', 'handheld-gps', null, 'Request Quote', 'Rugged handheld with multi-band GNSS accuracy, inReach satellite connectivity, built-in compass, and barometric altimeter.', 'in_stock', 5, 'Handheld GPS', '66i', null, '2026-12-24T23:58:33.375137+00:00'),
  ('garmin-etrex-10', 'Garmin eTrex 10', 'handheld-gps', null, 'Request Quote', 'Easy-to-use, high-sensitivity GPS receiver with long battery life built for reliable field reconnaissance and outdoor navigation.', 'in_stock', 5, 'Handheld GPS', 'e10', null, '2026-12-24T23:58:33.375137+00:00'),
  ('garmin-gpsmap-86sc', 'Garmin GPSMAP 86SC', 'handheld-gps', null, 'Request Quote', 'Water-resistant multi-GNSS handheld featuring an 8MP camera with auto geo-tagging, preloaded topo maps, and routing.', 'in_stock', 5, 'Handheld GPS', '86SC', null, '2026-12-24T23:58:33.375137+00:00'),
  ('garmin-gpsmap-86sci', 'Garmin GPSMAP 86SCi', 'handheld-gps', null, 'Request Quote', 'Rugged handheld with inReach satellite communication, two-way messaging, SOS alerts, weather updates, and location sharing.', 'in_stock', 5, 'Handheld GPS', '86SCi', null, '2026-12-24T23:58:33.375137+00:00'),
  ('dji-mini-se', 'DJI Mini SE', 'drones', null, 'Request Quote', 'Ultralight (< 249 g) folding drone with a 3-axis stabilized 12 MP / 2.7K camera, GPS + GLONASS positioning, and up to 30 minutes of flight time for aerial reconnaissance and site documentation.', 'in_stock', 5, 'Mapping / Recon Drone', 'MSE', null, '2026-12-24T23:58:33.375137+00:00');

insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url) values
  ('myPythonToolbox', 'banner-blue', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/myPythonToolbox/archive/refs/heads/main.zip'),
  ('gpx-to-features-polygons', 'banner-teal', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/GPX-To-Features-Polygons-/archive/refs/heads/main.zip'),
  ('geocoordtrans', 'banner-indigo', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/GeoCoordTrans/archive/refs/heads/main.zip'),
  ('coordinate-converter', 'banner-amber', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/Coordinate-Converter/archive/refs/heads/main.zip'),
  ('vectordataalgorithm', 'banner-green', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/umbrella487/vectordataalgorithm/archive/refs/heads/main.zip'),
  ('leica-ts15', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Leica%20Viva%20TS15%20Total%20Station'),
  ('leica-gs15', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Leica%20Viva%20GS15%20GNSS%20Receiver'),
  ('survey-tripods', 'banner-amber', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Survey%20Tripods'),
  ('survey-prisms', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs'),
  ('survey-range-poles', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Carbon-Fiber%20Range%20Poles'),
  ('garmin-gpsmap-66i', 'banner-green', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2066i'),
  ('garmin-etrex-10', 'banner-amber', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20eTrex%2010'),
  ('garmin-gpsmap-86sc', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2086SC'),
  ('garmin-gpsmap-86sci', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Garmin%20GPSMAP%2086SCi'),
  ('dji-mini-se', 'banner-indigo', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=DJI%20Mini%20SE');

-- product_specs
insert into public.product_specs (product_id, name, value, position) values
  ('myPythonToolbox', 'Size', '4.8 MB', 0),
  ('myPythonToolbox', 'Memory', '4 GB RAM minimum', 1),
  ('myPythonToolbox', 'Environment', 'Python 3.9+ (arcpy / geopandas optional)', 2),
  ('myPythonToolbox', 'OS / Platform', 'Windows 10 / 11 (64-bit) or Linux', 3),
  ('gpx-to-features-polygons', 'Size', '2.1 MB', 0),
  ('gpx-to-features-polygons', 'Memory', '2 GB RAM minimum', 1),
  ('gpx-to-features-polygons', 'Environment', 'Python 3.8+', 2),
  ('gpx-to-features-polygons', 'OS / Platform', 'Windows 10 / 11, macOS, or Linux', 3),
  ('geocoordtrans', 'Size', '3.4 MB', 0),
  ('geocoordtrans', 'Memory', '4 GB RAM minimum', 1),
  ('geocoordtrans', 'Environment', 'Python 3.9+ / PROJ-compatible', 2),
  ('geocoordtrans', 'OS / Platform', 'Windows 10 / 11 (64-bit)', 3),
  ('coordinate-converter', 'Size', '1.6 MB', 0),
  ('coordinate-converter', 'Memory', '2 GB RAM minimum', 1),
  ('coordinate-converter', 'Environment', 'Lightweight standalone / Python 3.8+', 2),
  ('coordinate-converter', 'OS / Platform', 'Windows 10 / 11', 3),
  ('vectordataalgorithm', 'Size', '2.9 MB', 0),
  ('vectordataalgorithm', 'Memory', '4 GB RAM minimum', 1),
  ('vectordataalgorithm', 'Environment', 'Python 3.9+', 2),
  ('vectordataalgorithm', 'OS / Platform', 'Windows 10 / 11, macOS, or Linux', 3),
  ('leica-ts15', 'Build', 'Weather-sealed IP55+ field chassis', 0),
  ('leica-ts15', 'Power', 'Li-Ion field battery pack + external power option', 1),
  ('leica-ts15', 'Memory', 'Onboard internal memory + removable media', 2),
  ('leica-ts15', 'Platform', 'Leica Captivate / Viva onboard firmware', 3),
  ('leica-gs15', 'Build', 'Ruggedized IP67/IP68 antenna housing', 0),
  ('leica-gs15', 'Power', 'Dual hot-swappable battery workflow', 1),
  ('leica-gs15', 'Memory', 'Onboard logging + external controller sync', 2),
  ('leica-gs15', 'Platform', 'Compatible with standard GNSS field controllers', 3),
  ('survey-tripods', 'Material', 'Aluminium / fiberglass field construction', 0),
  ('survey-tripods', 'Mount', '5/8" x 11 flat-head thread', 1),
  ('survey-tripods', 'Packaging', 'Padded carry bag included', 2),
  ('survey-prisms', 'Type', 'Glass survey prism with tribrach', 0),
  ('survey-prisms', 'Mount', '5/8" x 11 with quick-release base', 1),
  ('survey-prisms', 'Packaging', 'Hard carry case included', 2),
  ('survey-range-poles', 'Material', 'Graduated carbon fiber, telescopic', 0),
  ('survey-range-poles', 'Mount', '5/8" x 11 thread', 1),
  ('survey-range-poles', 'Packaging', 'Padded carry bag included', 2),
  ('garmin-gpsmap-66i', 'GNSS', 'Multi-band GNSS', 0),
  ('garmin-gpsmap-66i', 'Sensors', 'Compass & barometric altimeter', 1),
  ('garmin-gpsmap-66i', 'Durability', 'Water-rated rugged housing', 2),
  ('garmin-gpsmap-66i', 'Connectivity', 'inReach satellite communication', 3),
  ('garmin-etrex-10', 'Power', 'Extended battery life', 0),
  ('garmin-etrex-10', 'Best For', 'Field reconnaissance & outdoor navigation', 1),
  ('garmin-etrex-10', 'Receiver', 'High-sensitivity GPS', 2),
  ('garmin-gpsmap-86sc', 'GNSS', 'Multi-GNSS support', 0),
  ('garmin-gpsmap-86sc', 'Maps', 'Preloaded topo maps & routing', 1),
  ('garmin-gpsmap-86sc', 'Camera', '8MP with auto geo-tagging', 2),
  ('garmin-gpsmap-86sc', 'Durability', 'Rugged & water resistant', 3),
  ('garmin-gpsmap-86sci', 'Updates', 'Weather updates & location sharing', 0),
  ('garmin-gpsmap-86sci', 'Messaging', 'Two-way messaging & SOS alerts', 1),
  ('garmin-gpsmap-86sci', 'Durability', 'Rugged outdoor design', 2),
  ('garmin-gpsmap-86sci', 'Connectivity', 'inReach satellite communication', 3),
  ('dji-mini-se', 'GNSS', 'GPS + GLONASS', 0),
  ('dji-mini-se', 'Camera', '1/2.3" CMOS, 12 MP, 83° FOV (24 mm eq.), f/2.8', 1),
  ('dji-mini-se', 'Battery', '2250 mAh LiPo 2S (17.32 Wh)', 2),
  ('dji-mini-se', 'Stabilization', '3-axis mechanical gimbal (tilt, roll, pan)', 3),
  ('dji-mini-se', 'Takeoff Weight', '< 249 g (242 g standard)', 4),
  ('dji-mini-se', 'Max Flight Time', '30 minutes (windless conditions)', 5),
  ('dji-mini-se', 'Video Resolution', '2.7K (2720×1530) @ 24/25/30 fps, FHD @ up to 60 fps', 6),
  ('dji-mini-se', 'Video Transmission', 'Enhanced Wi-Fi, 720p/30fps up to 4 km (FCC)', 7),
  ('dji-mini-se', 'Max Wind Resistance', '8.5–10.5 m/s (Scale 5)', 8);

-- product_highlights
insert into public.product_highlights (product_id, position, body) values
  ('myPythonToolbox', 0, 'Ready-to-run Python scripts'),
  ('myPythonToolbox', 1, 'Direct ZIP download without GitHub setup'),
  ('myPythonToolbox', 2, 'Structured for field-to-office workflows'),
  ('gpx-to-features-polygons', 0, 'Converts GPX tracks to polygons'),
  ('gpx-to-features-polygons', 1, 'Preserves timestamps and names'),
  ('gpx-to-features-polygons', 2, 'No cloud upload required'),
  ('geocoordtrans', 0, 'Batch coordinate transformation'),
  ('geocoordtrans', 1, 'Datum & projection consistency'),
  ('geocoordtrans', 2, 'Audit-friendly CSV/table output'),
  ('coordinate-converter', 0, 'DMS / DD / Grid conversion'),
  ('coordinate-converter', 1, 'Minimal footprint'),
  ('coordinate-converter', 2, 'Fast batch formatting'),
  ('vectordataalgorithm', 0, 'Vector geometry routines'),
  ('vectordataalgorithm', 1, 'Readable reference code'),
  ('vectordataalgorithm', 2, 'Easy integration into GIS tools'),
  ('leica-ts15', 0, 'Boundary demarcation & layout'),
  ('leica-ts15', 1, 'High-precision angle/distance capture'),
  ('leica-ts15', 2, 'Quote-based procurement'),
  ('leica-gs15', 0, 'Static & RTK surveying'),
  ('leica-gs15', 1, 'Geodetic control support'),
  ('leica-gs15', 2, 'Quote-based procurement'),
  ('survey-tripods', 0, 'Heavy-duty aluminium & fiberglass build'),
  ('survey-tripods', 1, 'Wide-base legs for unstable ground'),
  ('survey-tripods', 2, '5/8" x 11 thread fits total stations & GNSS'),
  ('survey-prisms', 0, 'Survey-grade glass optical prisms'),
  ('survey-prisms', 1, 'Quick-release tribrach fittings'),
  ('survey-prisms', 2, 'Reads reliably at long range'),
  ('survey-range-poles', 0, 'Telescopic carbon-fiber sections'),
  ('survey-range-poles', 1, 'High-visibility graduated markings'),
  ('survey-range-poles', 2, '5/8" x 11 thread for prisms & GNSS'),
  ('garmin-gpsmap-66i', 0, 'Multi-band GNSS for superior accuracy'),
  ('garmin-gpsmap-66i', 1, 'inReach technology for global connectivity'),
  ('garmin-gpsmap-66i', 2, 'Built-in compass, barometric altimeter & more'),
  ('garmin-gpsmap-66i', 3, 'Water-rated & built to last'),
  ('garmin-etrex-10', 0, 'Easy to use and reliable'),
  ('garmin-etrex-10', 1, 'High-sensitivity GPS receiver'),
  ('garmin-etrex-10', 2, 'Long battery life'),
  ('garmin-etrex-10', 3, 'Perfect for hiking, camping & outdoor adventures'),
  ('garmin-gpsmap-86sc', 0, '8MP camera with auto geo-tagging'),
  ('garmin-gpsmap-86sc', 1, 'Preloaded topo maps & routing'),
  ('garmin-gpsmap-86sc', 2, 'Multi-GNSS support for accurate tracking'),
  ('garmin-gpsmap-86sc', 3, 'Rugged & water resistant'),
  ('garmin-gpsmap-86sci', 0, 'inReach satellite communication'),
  ('garmin-gpsmap-86sci', 1, 'Two-way messaging & SOS alerts'),
  ('garmin-gpsmap-86sci', 2, 'Weather updates & location sharing'),
  ('garmin-gpsmap-86sci', 3, 'Stay connected anywhere'),
  ('dji-mini-se', 0, 'Ultralight under 249 g folding airframe'),
  ('dji-mini-se', 1, '3-axis gimbal with 12 MP stills & 2.7K/30fps video'),
  ('dji-mini-se', 2, 'Up to 30-minute flight time & Level 5 wind resistance'),
  ('dji-mini-se', 3, 'GPS + GLONASS + downward vision positioning'),
  ('dji-mini-se', 4, 'Enhanced Wi-Fi HD video transmission (up to 4 km FCC)'),
  ('dji-mini-se', 5, 'Managed via DJI Fly app (Android & iOS)');

-- product_screenshots
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('myPythonToolbox', 0, 'myPythonToolbox — Main Workspace', 'Overview interface and workflow controls', 'banner-blue', null),
  ('myPythonToolbox', 1, 'myPythonToolbox — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('myPythonToolbox', 2, 'myPythonToolbox — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('gpx-to-features-polygons', 0, 'GPX-To-Features-Polygons- — Main Workspace', 'Overview interface and workflow controls', 'banner-teal', null),
  ('gpx-to-features-polygons', 1, 'GPX-To-Features-Polygons- — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('gpx-to-features-polygons', 2, 'GPX-To-Features-Polygons- — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('geocoordtrans', 0, 'GeoCoordTrans — Main Workspace', 'Overview interface and workflow controls', 'banner-indigo', 'imgs/product-images/GeoCoordTrans/Screenshot 1.png'),
  ('geocoordtrans', 1, 'GeoCoordTrans — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', 'imgs/product-images/GeoCoordTrans/Screenshot 2.png'),
  ('geocoordtrans', 2, 'GeoCoordTrans — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', 'imgs/product-images/GeoCoordTrans/Screenshot 3.png'),
  ('coordinate-converter', 0, 'Coordinate-Converter — Main Workspace', 'Overview interface and workflow controls', 'banner-amber', null),
  ('coordinate-converter', 1, 'Coordinate-Converter — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('coordinate-converter', 2, 'Coordinate-Converter — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('vectordataalgorithm', 0, 'vectordataalgorithm — Main Workspace', 'Overview interface and workflow controls', 'banner-green', null),
  ('vectordataalgorithm', 1, 'vectordataalgorithm — Input & Parameters', 'Structured input fields and CRS/format options', 'banner-teal', null),
  ('vectordataalgorithm', 2, 'vectordataalgorithm — Output Preview', 'Clean, audit-ready geospatial output', 'banner-indigo', null),
  ('leica-ts15', 0, 'Leica Viva TS15 Total Station — Front View', 'Field-ready rugged hardware profile', 'banner-blue', null),
  ('leica-ts15', 1, 'Leica Viva TS15 Total Station — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('leica-ts15', 2, 'Leica Viva TS15 Total Station — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('leica-gs15', 0, 'Leica Viva GS15 GNSS Receiver — Front View', 'Field-ready rugged hardware profile', 'banner-teal', null),
  ('leica-gs15', 1, 'Leica Viva GS15 GNSS Receiver — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('leica-gs15', 2, 'Leica Viva GS15 GNSS Receiver — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('survey-tripods', 0, 'Survey Tripods — Field View', 'Rugged tripod set up on site', 'banner-amber', null),
  ('survey-tripods', 1, 'Survey Tripods — Leg & Base Detail', 'Wide-base legs and locking clamps', 'banner-amber', null),
  ('survey-tripods', 2, 'Survey Tripods — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null),
  ('survey-prisms', 0, 'Optical Prisms & Tribrachs — Prism Assembly', 'Glass prism mounted on tribrach', 'banner-blue', null),
  ('survey-prisms', 1, 'Optical Prisms & Tribrachs — Quick-Release Base', 'Quick-release fitting for fast setup', 'banner-blue', null),
  ('survey-prisms', 2, 'Optical Prisms & Tribrachs — Carry Case', 'Protective hard case', 'banner-green', null),
  ('survey-range-poles', 0, 'Carbon-Fiber Range Poles — Extended View', 'Telescopic pole fully extended', 'banner-teal', null),
  ('survey-range-poles', 1, 'Carbon-Fiber Range Poles — Graduated Markings', 'High-visibility measurement markings', 'banner-teal', null),
  ('survey-range-poles', 2, 'Carbon-Fiber Range Poles — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null),
  ('garmin-gpsmap-66i', 0, 'Garmin GPSMAP 66i — Front View', 'Field-ready rugged hardware profile', 'banner-green', null),
  ('garmin-gpsmap-66i', 1, 'Garmin GPSMAP 66i — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('garmin-gpsmap-66i', 2, 'Garmin GPSMAP 66i — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('garmin-etrex-10', 0, 'Garmin eTrex 10 — Front View', 'Field-ready rugged hardware profile', 'banner-amber', null),
  ('garmin-etrex-10', 1, 'Garmin eTrex 10 — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('garmin-etrex-10', 2, 'Garmin eTrex 10 — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('garmin-gpsmap-86sc', 0, 'Garmin GPSMAP 86SC — Front View', 'Field-ready rugged hardware profile', 'banner-teal', null),
  ('garmin-gpsmap-86sc', 1, 'Garmin GPSMAP 86SC — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('garmin-gpsmap-86sc', 2, 'Garmin GPSMAP 86SC — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('garmin-gpsmap-86sci', 0, 'Garmin GPSMAP 86SCi — Front View', 'Field-ready rugged hardware profile', 'banner-blue', null),
  ('garmin-gpsmap-86sci', 1, 'Garmin GPSMAP 86SCi — Display & Controls', 'High-contrast outdoor keypad and screen layout', 'banner-blue', null),
  ('garmin-gpsmap-86sci', 2, 'Garmin GPSMAP 86SCi — Field Kit', 'Standard accessories and carry protection', 'banner-green', null),
  ('dji-mini-se', 0, 'DJI Mini SE — Folded & Unfolded', 'Compact under-249 g airframe built for fast field deployment', 'banner-indigo', null),
  ('dji-mini-se', 1, 'DJI Mini SE — 3-Axis Gimbal Camera', '12 MP 1/2.3" CMOS sensor with 2.7K stabilized video', 'banner-blue', null),
  ('dji-mini-se', 2, 'DJI Mini SE — DJI Fly App', 'Live 720p/30fps telemetry and QuickShots flight modes', 'banner-teal', null);

-- product_ratings
insert into public.product_ratings (product_id, score, rating_count, distribution) values
  ('myPythonToolbox', 4.8, 24, '{82,12,4,2,0}'),
  ('gpx-to-features-polygons', 4.8, 24, '{82,12,4,2,0}'),
  ('geocoordtrans', 4.8, 24, '{82,12,4,2,0}'),
  ('coordinate-converter', 4.8, 24, '{82,12,4,2,0}'),
  ('vectordataalgorithm', 4.8, 24, '{82,12,4,2,0}'),
  ('leica-ts15', 4.9, 18, '{88,10,2,0,0}'),
  ('leica-gs15', 4.9, 18, '{88,10,2,0,0}'),
  ('survey-tripods', 4.8, 14, '{86,10,4,0,0}'),
  ('survey-prisms', 4.9, 11, '{90,9,1,0,0}'),
  ('survey-range-poles', 4.7, 9, '{80,15,5,0,0}'),
  ('garmin-gpsmap-66i', 4.9, 18, '{88,10,2,0,0}'),
  ('garmin-etrex-10', 4.9, 18, '{88,10,2,0,0}'),
  ('garmin-gpsmap-86sc', 4.9, 18, '{88,10,2,0,0}'),
  ('garmin-gpsmap-86sci', 4.9, 18, '{88,10,2,0,0}'),
  ('dji-mini-se', 4.8, 32, '{84,11,3,2,0}');

-- product_reviews (the featured review shown on each product page)
insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured) values
  ('myPythonToolbox', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'myPythonToolbox dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('gpx-to-features-polygons', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'GPX-To-Features-Polygons- dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('geocoordtrans', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'GeoCoordTrans dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('coordinate-converter', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'Coordinate-Converter dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('vectordataalgorithm', 'Survey & GIS Field Team', '2026-11-18', 5, 'Reliable and saves hours in the office', 'vectordataalgorithm dropped straight into our workflow with zero cloud setup and produced clean, verifiable results.', true),
  ('leica-ts15', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Leica Viva TS15 Total Station. Battery life and build quality hold up well in daily survey work.', true),
  ('leica-gs15', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Leica Viva GS15 GNSS Receiver. Battery life and build quality hold up well in daily survey work.', true),
  ('survey-tripods', 'Francis D. — Field Crew', '2026-11-29', 5, 'Stable on rough ground', 'Solid legs that stay locked on uneven terrain. Carry bag is a nice touch for daily moves between stations.', true),
  ('survey-prisms', 'Francis D. — Field Crew', '2026-11-29', 5, 'Clear readings at range', 'Prism assembly is well made and the quick-release base speeds up setup on boundary work.', true),
  ('survey-range-poles', 'Francis D. — Field Crew', '2026-12-02', 5, 'Light and easy to read', 'Carbon-fiber poles are light to carry all day and the markings are easy to read in bright sun.', true),
  ('garmin-gpsmap-66i', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 66i. Battery life and build quality hold up well in daily survey work.', true),
  ('garmin-etrex-10', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin eTrex 10. Battery life and build quality hold up well in daily survey work.', true),
  ('garmin-gpsmap-86sc', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 86SC. Battery life and build quality hold up well in daily survey work.', true),
  ('garmin-gpsmap-86sci', 'Francis D. — Field Crew', '2026-11-29', 5, 'Built for demanding field conditions', 'Dependable performance on site with the Garmin GPSMAP 86SCi. Battery life and build quality hold up well in daily survey work.', true),
  ('dji-mini-se', 'Francis D. — Field Crew', '2026-12-10', 5, 'Lightweight, dependable site recon drone', 'Easy to carry alongside total station and GNSS gear. Quick deployment and stable 2.7K footage for site inspections and boundary overviews.', true);

-- product_info (additional information boxes)
insert into public.product_info (product_id, label, value, position) values
  ('myPythonToolbox', 'Support', 'contact.html?item=myPythonToolbox', 0),
  ('myPythonToolbox', 'Publisher', 'FD Geospatial Store', 1),
  ('myPythonToolbox', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('myPythonToolbox', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('myPythonToolbox', 'Last Updated', '2026-12-01', 4),
  ('myPythonToolbox', 'Release Date', '2026-10-15', 5),
  ('myPythonToolbox', 'Approximate Size', '4.8 MB', 6),
  ('myPythonToolbox', 'Supported Languages', 'English', 7),
  ('gpx-to-features-polygons', 'Support', 'contact.html?item=GPX-To-Features-Polygons-', 0),
  ('gpx-to-features-polygons', 'Publisher', 'FD Geospatial Store', 1),
  ('gpx-to-features-polygons', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('gpx-to-features-polygons', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('gpx-to-features-polygons', 'Last Updated', '2026-12-01', 4),
  ('gpx-to-features-polygons', 'Release Date', '2026-10-15', 5),
  ('gpx-to-features-polygons', 'Approximate Size', '2.1 MB', 6),
  ('gpx-to-features-polygons', 'Supported Languages', 'English', 7),
  ('geocoordtrans', 'Support', 'contact.html?item=GeoCoordTrans', 0),
  ('geocoordtrans', 'Publisher', 'FD Geospatial Store', 1),
  ('geocoordtrans', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('geocoordtrans', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('geocoordtrans', 'Last Updated', '2026-12-01', 4),
  ('geocoordtrans', 'Release Date', '2026-10-15', 5),
  ('geocoordtrans', 'Approximate Size', '3.4 MB', 6),
  ('geocoordtrans', 'Supported Languages', 'English', 7),
  ('coordinate-converter', 'Support', 'contact.html?item=Coordinate-Converter', 0),
  ('coordinate-converter', 'Publisher', 'FD Geospatial Store', 1),
  ('coordinate-converter', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('coordinate-converter', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('coordinate-converter', 'Last Updated', '2026-12-01', 4),
  ('coordinate-converter', 'Release Date', '2026-10-15', 5),
  ('coordinate-converter', 'Approximate Size', '1.6 MB', 6),
  ('coordinate-converter', 'Supported Languages', 'English', 7),
  ('vectordataalgorithm', 'Support', 'contact.html?item=vectordataalgorithm', 0),
  ('vectordataalgorithm', 'Publisher', 'FD Geospatial Store', 1),
  ('vectordataalgorithm', 'Capabilities', 'Offline processing, batch operations, export-ready output', 2),
  ('vectordataalgorithm', 'Installation', 'Extract ZIP and run locally — no installer required', 3),
  ('vectordataalgorithm', 'Last Updated', '2026-12-01', 4),
  ('vectordataalgorithm', 'Release Date', '2026-10-15', 5),
  ('vectordataalgorithm', 'Approximate Size', '2.9 MB', 6),
  ('vectordataalgorithm', 'Supported Languages', 'English', 7),
  ('leica-ts15', 'Support', 'contact.html?item=Leica%20Viva%20TS15%20Total%20Station', 0),
  ('leica-ts15', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('leica-ts15', 'Availability', 'In Stock / Quote on Request', 2),
  ('leica-ts15', 'Capabilities', 'Boundary demarcation & layout, High-precision angle/distance capture', 3),
  ('leica-ts15', 'Last Updated', '2026-12-01', 4),
  ('leica-ts15', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('leica-ts15', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('leica-ts15', 'Supported Languages', 'English', 7),
  ('leica-gs15', 'Support', 'contact.html?item=Leica%20Viva%20GS15%20GNSS%20Receiver', 0),
  ('leica-gs15', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('leica-gs15', 'Availability', 'In Stock / Quote on Request', 2),
  ('leica-gs15', 'Capabilities', 'Static & RTK surveying, Geodetic control support', 3),
  ('leica-gs15', 'Last Updated', '2026-12-01', 4),
  ('leica-gs15', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('leica-gs15', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('leica-gs15', 'Supported Languages', 'English', 7),
  ('survey-tripods', 'Support', 'contact.html?item=Survey%20Tripods', 0),
  ('survey-tripods', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-tripods', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-tripods', 'Capabilities', 'Heavy-duty aluminium & fiberglass build, Wide-base legs', 3),
  ('survey-tripods', 'Last Updated', '2026-12-01', 4),
  ('survey-tripods', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-tripods', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-tripods', 'Supported Languages', 'English', 7),
  ('survey-prisms', 'Support', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs', 0),
  ('survey-prisms', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-prisms', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-prisms', 'Capabilities', 'Survey-grade glass prisms, Quick-release tribrach fittings', 3),
  ('survey-prisms', 'Last Updated', '2026-12-01', 4),
  ('survey-prisms', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-prisms', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-prisms', 'Supported Languages', 'English', 7),
  ('survey-range-poles', 'Support', 'contact.html?item=Carbon-Fiber%20Range%20Poles', 0),
  ('survey-range-poles', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-range-poles', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-range-poles', 'Capabilities', 'Telescopic carbon-fiber sections, High-visibility graduated markings', 3),
  ('survey-range-poles', 'Last Updated', '2026-12-01', 4),
  ('survey-range-poles', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-range-poles', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-range-poles', 'Supported Languages', 'English', 7),
  ('garmin-gpsmap-66i', 'Support', 'contact.html?item=Garmin%20GPSMAP%2066i', 0),
  ('garmin-gpsmap-66i', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('garmin-gpsmap-66i', 'Availability', 'In Stock / Quote on Request', 2),
  ('garmin-gpsmap-66i', 'Capabilities', 'Multi-band GNSS for superior accuracy, inReach technology for global connectivity', 3),
  ('garmin-gpsmap-66i', 'Last Updated', '2026-12-01', 4),
  ('garmin-gpsmap-66i', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('garmin-gpsmap-66i', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('garmin-gpsmap-66i', 'Supported Languages', 'English', 7),
  ('garmin-etrex-10', 'Support', 'contact.html?item=Garmin%20eTrex%2010', 0),
  ('garmin-etrex-10', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('garmin-etrex-10', 'Availability', 'In Stock / Quote on Request', 2),
  ('garmin-etrex-10', 'Capabilities', 'Easy to use and reliable, High-sensitivity GPS receiver', 3),
  ('garmin-etrex-10', 'Last Updated', '2026-12-01', 4),
  ('garmin-etrex-10', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('garmin-etrex-10', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('garmin-etrex-10', 'Supported Languages', 'English', 7),
  ('garmin-gpsmap-86sc', 'Support', 'contact.html?item=Garmin%20GPSMAP%2086SC', 0),
  ('garmin-gpsmap-86sc', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('garmin-gpsmap-86sc', 'Availability', 'In Stock / Quote on Request', 2),
  ('garmin-gpsmap-86sc', 'Capabilities', '8MP camera with auto geo-tagging, Preloaded topo maps & routing', 3),
  ('garmin-gpsmap-86sc', 'Last Updated', '2026-12-01', 4),
  ('garmin-gpsmap-86sc', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('garmin-gpsmap-86sc', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('garmin-gpsmap-86sc', 'Supported Languages', 'English', 7),
  ('garmin-gpsmap-86sci', 'Support', 'contact.html?item=Garmin%20GPSMAP%2086SCi', 0),
  ('garmin-gpsmap-86sci', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('garmin-gpsmap-86sci', 'Availability', 'In Stock / Quote on Request', 2),
  ('garmin-gpsmap-86sci', 'Capabilities', 'inReach satellite communication, Two-way messaging & SOS alerts', 3),
  ('garmin-gpsmap-86sci', 'Last Updated', '2026-12-01', 4),
  ('garmin-gpsmap-86sci', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('garmin-gpsmap-86sci', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('garmin-gpsmap-86sci', 'Supported Languages', 'English', 7),
  ('dji-mini-se', 'Support', 'contact.html?item=DJI%20Mini%20SE', 0),
  ('dji-mini-se', 'Setup Notes', 'Requires DJI Fly app (iOS v10.0+ / Android v6.0+); UHS-I Speed Class 3 microSD', 1),
  ('dji-mini-se', 'Availability', 'In Stock / Quote on Request', 2),
  ('dji-mini-se', 'Capabilities', '2.7K aerial video, 12 MP stills, GPS + downward vision hovering', 3),
  ('dji-mini-se', 'Last Updated', '2026-12-21', 4),
  ('dji-mini-se', 'Folded Dimensions', '138 × 81 × 58 mm (L×W×H)', 5),
  ('dji-mini-se', 'Publisher / Brand', 'DJI', 6),
  ('dji-mini-se', 'Supported Languages', 'English', 7);

commit;
