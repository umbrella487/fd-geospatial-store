-- 1) Core + page row
--   Product ids use an FD-#### sequence (FD-0001 .. FD-0015 are seeded; take the
--   next free number, e.g. FD-0016). Never use the product name as the id.
--   Equipment product: category 'equipment' (or 'handheld-gps' / 'drones'),
--   page back_page 'equipment.html', back_label 'Equipment'.
--   status values:
--     software:  'free' | 'premium' | 'archived'
--     equipment: 'in_stock' | 'pre_order' | 'out_of_stock' | 'archived'
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
values ('FD-0016', 'My New Equipment', 'equipment', null, 'Request Quote',
        'One-sentence description shown on the card and detail page.',
        'in_stock', 5, 'Total Station', 'MNE', 'imgs/product-images/MyNewEquipment/icon.png');

insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
values ('FD-0016', 'banner-blue', 'equipment.html', 'Equipment',
        'quote', 'Request Quote', 'contact.html?item=My%20New%20Equipment');

-- Digital solution example (free: download link; premium: use a price and status 'premium'):
-- insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
-- values ('FD-0017', 'My New Tool', 'gis-tools', 0, 'Free', 'One-sentence description.', 'free', 999, 'GIS Utility', 'MNT', 'imgs/product-images/MyNewTool/icon.png');
-- insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
-- values ('FD-0017', 'banner-teal', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/.../archive/refs/heads/main.zip');

-- 2) Specs (position = display order)
insert into public.product_specs (product_id, name, value, position) values
  ('FD-0016', 'Size', '2.0 MB', 0),
  ('FD-0016', 'Environment', 'Python 3.9+', 1);

-- 3) Highlights
insert into public.product_highlights (product_id, position, body) values
  ('FD-0016', 0, 'First highlight'),
  ('FD-0016', 1, 'Second highlight');

-- 4) Screenshots
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('FD-0016', 0, 'My New Equipment — Main View', 'Overview of the product', 'banner-blue', 'imgs/product-images/MyNewEquipment/Screenshot 1.png'),
  ('FD-0016', 1, 'My New Equipment — Detail', 'Detail view', 'banner-teal', null);

-- 5) Rating + featured review (optional)
insert into public.product_ratings (product_id, score, rating_count, distribution)
values ('FD-0016', 4.8, 12, '{75,17,8,0,0}');

insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured)
values ('FD-0016', 'Field Team', '2026-12-25', 5, 'Great equipment', 'Worked as described.', true);

-- 6) Additional info
insert into public.product_info (product_id, label, value, position) values
  ('FD-0016', 'Support', 'contact.html?item=My%20New%20Equipment', 0),
  ('FD-0016', 'Publisher', 'FD Geospatial Store', 1),
  ('FD-0016', 'Last Updated', '2026-12-25', 2);
