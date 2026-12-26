-- 1) Core + page row
--   Equipment product: category 'equipment' (or 'handheld-gps' / 'drones'),
--   page back_page 'equipment.html', back_label 'Equipment'.
insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
values ('my-new-equipment', 'My New Equipment', 'equipment', null, 'Request Quote',
        'One-sentence description shown on the card and detail page.',
        'in_stock', 5, 'Total Station', 'MNE', 'imgs/product-images/MyNewEquipment/icon.png');

insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
values ('my-new-equipment', 'banner-blue', 'equipment.html', 'Equipment',
        'quote', 'Request Quote', 'contact.html?item=My%20New%20Equipment');

-- Digital solution example:
-- insert into public.products (id, name, category, price, label, summary, status, stock_qty, tag, icon, icon_image)
-- values ('my-new-tool', 'My New Tool', 'gis-tools', 0, 'Free', 'One-sentence description.', 'in_stock', 999, 'GIS Utility', 'MNT', 'imgs/product-images/MyNewTool/icon.png');
-- insert into public.product_pages (product_id, banner, back_page, back_label, action_type, action_label, action_url)
-- values ('my-new-tool', 'banner-teal', 'geospatial-solutions.html', 'Solutions', 'download', 'Download (Free)', 'https://github.com/.../archive/refs/heads/main.zip');

-- 2) Specs (position = display order)
insert into public.product_specs (product_id, name, value, position) values
  ('my-new-tool', 'Size', '2.0 MB', 0),
  ('my-new-tool', 'Environment', 'Python 3.9+', 1);

-- 3) Highlights
insert into public.product_highlights (product_id, position, body) values
  ('my-new-tool', 0, 'First highlight'),
  ('my-new-tool', 1, 'Second highlight');

-- 4) Screenshots
insert into public.product_screenshots (product_id, position, title, caption, style, image_url) values
  ('my-new-tool', 0, 'My New Tool — Main Window', 'Overview of the workspace', 'banner-teal', 'imgs/product-images/MyNewTool/Screenshot 1.png'),
  ('my-new-tool', 1, 'My New Tool — Output', 'Exported result', 'banner-indigo', null);

-- 5) Rating + featured review (optional)
insert into public.product_ratings (product_id, score, rating_count, distribution)
values ('my-new-tool', 4.8, 12, '{75,17,8,0,0}');

insert into public.product_reviews (product_id, author, review_date, stars, title, body, is_featured)
values ('my-new-tool', 'Field Team', '2026-12-25', 5, 'Great tool', 'Worked as described.', true);

-- 6) Additional info
insert into public.product_info (product_id, label, value, position) values
  ('my-new-tool', 'Support', 'contact.html?item=My%20New%20Tool', 0),
  ('my-new-tool', 'Publisher', 'FD Geospatial Store', 1),
  ('my-new-tool', 'Last Updated', '2026-12-25', 2);
