-- Allow Guest Mode (anon) read-only access to public social data only.
-- Private profiles (`is_private = true`), private wraps, and pending requests stay hidden.

GRANT SELECT ON public.library_items, public.follows, public.user_wraps TO anon;

DROP POLICY IF EXISTS "library_select_anon_public" ON public.library_items;
CREATE POLICY "library_select_anon_public" ON public.library_items
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = library_items.user_id
        AND p.is_private = false
    )
  );

DROP POLICY IF EXISTS "follows_select_anon_accepted" ON public.follows;
CREATE POLICY "follows_select_anon_accepted" ON public.follows
  FOR SELECT TO anon
  USING (status = 'accepted');

DROP POLICY IF EXISTS "wraps_select_anon_public" ON public.user_wraps;
CREATE POLICY "wraps_select_anon_public" ON public.user_wraps
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_wraps.user_id
        AND p.is_private = false
        AND p.wrap_public = true
    )
  );
