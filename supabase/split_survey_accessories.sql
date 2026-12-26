-- ============================================================================
-- Split the "Tripods, Prisms & Range Poles" bundle (survey-accessories) into
-- three individual equipment products, in place.
--
-- NOTE: superseded by schema_and_seed.sql (fresh start, FD-#### product ids).
-- This patch only applies to a database that still has the old slug ids.
-- For a fresh start, run schema_and_seed.sql instead.
-- ============================================================================
begin;

-- remove the bundle and all its child rows (FKs cascade)
delete from public.products where id = 'survey-accessories';

-- 1) Survey Tripods
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
values ('survey-tripods', 'Survey Tripods', 'equipment', 2500, 'Request Quote',
        'Heavy-duty aluminium and fiberglass tripods with wide-base legs and 5/8" x 11 mounting threads for total stations and GNSS receivers.',
        'in_stock', 12, 'Field Accessories', 'TRP', null);
insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
values ('survey-tripods', 'banner-amber', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Survey%20Tripods');
insert into public.product_specs (product_id, name, value, position) values
  ('survey-tripods', 'Material', 'Aluminium / fiberglass field construction', 0),
  ('survey-tripods', 'Mount', '5/8" x 11 flat-head thread', 1),
  ('survey-tripods', 'Packaging', 'Padded carry bag included', 2);
insert into public.product_highlights (product_id, position, body) values
  ('survey-tripods', 0, 'Heavy-duty aluminium & fiberglass build'),
  ('survey-tripods', 1, 'Wide-base legs for unstable ground'),
  ('survey-tripods', 2, '5/8" x 11 thread fits total stations & GNSS');
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('survey-tripods', 0, 'Survey Tripods — Field View', 'Rugged tripod set up on site', 'banner-amber', null),
  ('survey-tripods', 1, 'Survey Tripods — Leg & Base Detail', 'Wide-base legs and locking clamps', 'banner-amber', null),
  ('survey-tripods', 2, 'Survey Tripods — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null);
insert into public.product_ratings (product_id, score, rating_count, distribution)
values ('survey-tripods', 4.8, 14, '{86,10,4,0,0}');
insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured) values
  ('survey-tripods', 'Francis D. — Field Crew', '2026-11-29', 5, 'Stable on rough ground', 'Solid legs that stay locked on uneven terrain. Carry bag is a nice touch for daily moves between stations.', true);
insert into public.product_info (product_id, label, value, position) values
  ('survey-tripods', 'Support', 'contact.html?item=Survey%20Tripods', 0),
  ('survey-tripods', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-tripods', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-tripods', 'Capabilities', 'Heavy-duty aluminium & fiberglass build, Wide-base legs', 3),
  ('survey-tripods', 'Last Updated', '2026-12-01', 4),
  ('survey-tripods', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-tripods', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-tripods', 'Supported Languages', 'English', 7);

-- 2) Optical Prisms & Tribrachs
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
values ('survey-prisms', 'Optical Prisms & Tribrachs', 'equipment', 1800, 'Request Quote',
        'Survey-grade glass prisms and optical tribrachs with quick-release fittings for high-precision distance measurement.',
        'in_stock', 10, 'Field Accessories', 'PRS', null);
insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
values ('survey-prisms', 'banner-blue', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs');
insert into public.product_specs (product_id, name, value, position) values
  ('survey-prisms', 'Type', 'Glass survey prism with tribrach', 0),
  ('survey-prisms', 'Mount', '5/8" x 11 with quick-release base', 1),
  ('survey-prisms', 'Packaging', 'Hard carry case included', 2);
insert into public.product_highlights (product_id, position, body) values
  ('survey-prisms', 0, 'Survey-grade glass optical prisms'),
  ('survey-prisms', 1, 'Quick-release tribrach fittings'),
  ('survey-prisms', 2, 'Reads reliably at long range');
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('survey-prisms', 0, 'Optical Prisms & Tribrachs — Prism Assembly', 'Glass prism mounted on tribrach', 'banner-blue', null),
  ('survey-prisms', 1, 'Optical Prisms & Tribrachs — Quick-Release Base', 'Quick-release fitting for fast setup', 'banner-blue', null),
  ('survey-prisms', 2, 'Optical Prisms & Tribrachs — Carry Case', 'Protective hard case', 'banner-green', null);
insert into public.product_ratings (product_id, score, rating_count, distribution)
values ('survey-prisms', 4.9, 11, '{90,9,1,0,0}');
insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured) values
  ('survey-prisms', 'Francis D. — Field Crew', '2026-11-29', 5, 'Clear readings at range', 'Prism assembly is well made and the quick-release base speeds up setup on boundary work.', true);
insert into public.product_info (product_id, label, value, position) values
  ('survey-prisms', 'Support', 'contact.html?item=Optical%20Prisms%20%26%20Tribrachs', 0),
  ('survey-prisms', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-prisms', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-prisms', 'Capabilities', 'Survey-grade glass prisms, Quick-release tribrach fittings', 3),
  ('survey-prisms', 'Last Updated', '2026-12-01', 4),
  ('survey-prisms', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-prisms', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-prisms', 'Supported Languages', 'English', 7);

-- 3) Carbon-Fiber Range Poles
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
values ('survey-range-poles', 'Carbon-Fiber Range Poles', 'equipment', 4200, 'Request Quote',
        'Graduated carbon-fiber range poles with 5/8" x 11 threads, telescopic sections and high-visibility markings for boundary and topographic work.',
        'in_stock', 8, 'Field Accessories', 'RNG', null);
insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
values ('survey-range-poles', 'banner-teal', 'equipment.html', 'Equipment', 'quote', 'Request Quote', 'contact.html?item=Carbon-Fiber%20Range%20Poles');
insert into public.product_specs (product_id, name, value, position) values
  ('survey-range-poles', 'Material', 'Graduated carbon fiber, telescopic', 0),
  ('survey-range-poles', 'Mount', '5/8" x 11 thread', 1),
  ('survey-range-poles', 'Packaging', 'Padded carry bag included', 2);
insert into public.product_highlights (product_id, position, body) values
  ('survey-range-poles', 0, 'Telescopic carbon-fiber sections'),
  ('survey-range-poles', 1, 'High-visibility graduated markings'),
  ('survey-range-poles', 2, '5/8" x 11 thread for prisms & GNSS');
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('survey-range-poles', 0, 'Carbon-Fiber Range Poles — Extended View', 'Telescopic pole fully extended', 'banner-teal', null),
  ('survey-range-poles', 1, 'Carbon-Fiber Range Poles — Graduated Markings', 'High-visibility measurement markings', 'banner-teal', null),
  ('survey-range-poles', 2, 'Carbon-Fiber Range Poles — Carry Bag', 'Padded bag for transport and storage', 'banner-green', null);
insert into public.product_ratings (product_id, score, rating_count, distribution)
values ('survey-range-poles', 4.7, 9, '{80,15,5,0,0}');
insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured) values
  ('survey-range-poles', 'Francis D. — Field Crew', '2026-12-02', 5, 'Light and easy to read', 'Carbon-fiber poles are light to carry all day and the markings are easy to read in bright sun.', true);
insert into public.product_info (product_id, label, value, position) values
  ('survey-range-poles', 'Support', 'contact.html?item=Carbon-Fiber%20Range%20Poles', 0),
  ('survey-range-poles', 'Setup Notes', 'Delivered calibrated & inspected; quick-start guide included', 1),
  ('survey-range-poles', 'Availability', 'In Stock / Quote on Request', 2),
  ('survey-range-poles', 'Capabilities', 'Telescopic carbon-fiber sections, High-visibility graduated markings', 3),
  ('survey-range-poles', 'Last Updated', '2026-12-01', 4),
  ('survey-range-poles', 'Publisher / Brand', 'Survey Hardware Line', 5),
  ('survey-range-poles', 'Unit Weight / Size', 'Standard field kit packaging', 6),
  ('survey-range-poles', 'Supported Languages', 'English', 7);

commit;
