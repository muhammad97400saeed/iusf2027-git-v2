-- =====================================================================
-- IUSF 2027 — New order of the faculties (19 December 2026)
--   The faculty tabs, the faculty index, the home page and the forms list
--   the faculties by sort_order. New order:
--     1 Physical Therapy   2 Arts         3 Nursing    4 Computers & IT
--     5 Engineering        6 Business     7 Dentistry  8 Pharmacy
-- Changes the order only while all eight faculties still have the order the
-- seeder loaded (1 Computers & IT … 8 Arts), so an order set in the dashboard
-- is never overwritten. All eight change together or none does.
-- In a new, empty database it does nothing: the seeder loads the new order.
-- Idempotent: running it again changes nothing.
-- =====================================================================

with old_order(slug, sort_order) as (
  values ('computers-it', 1), ('engineering', 2), ('physical-therapy', 3), ('dentistry', 4),
         ('pharmacy', 5), ('nursing', 6), ('business-economics', 7), ('arts', 8)
),
new_order(slug, sort_order) as (
  values ('physical-therapy', 1), ('arts', 2), ('nursing', 3), ('computers-it', 4),
         ('engineering', 5), ('business-economics', 6), ('dentistry', 7), ('pharmacy', 8)
),
unchanged as (
  select count(*) = 8 as yes
    from public.faculties f
    join old_order o on o.slug = f.slug and o.sort_order = f.sort_order
)
update public.faculties f
   set sort_order = n.sort_order
  from new_order n, unchanged u
 where f.slug = n.slug
   and u.yes;
