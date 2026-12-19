-- Display names without em dashes; the admin UI is the only reader of products.name.
update merqo.products p
set name = v.name
from (values
  ('qkit', 'QKit'),
  ('loopkit', 'LoopKit'),
  ('shopkit', 'ShopKit'),
  ('paykit', 'PayKit'),
  ('stockkit', 'StockKit'),
  ('reachkit', 'ReachKit'),
  ('printkit', 'PrintKit')
) as v(slug, name)
where p.slug = v.slug and p.name is distinct from v.name;
