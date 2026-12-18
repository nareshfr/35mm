-- Catalog attributes for cross-device comparisons. Existing library RLS applies.
alter table public.library_items
  add column if not exists taste_metadata jsonb;
