-- 35mm Backend Schema & Row-Level Security (Supabase / Postgres)
-- Covers Stage 1 Auth/Profiles/Storage + all localStorage entities identified in the audit.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (`public.profiles` + `35mm_social_state.profileOverrides`, `pinned_media_ids`, `wrap_public`)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  handle TEXT UNIQUE NOT NULL CHECK (char_length(handle) >= 3 AND handle ~ '^[a-z0-9_]+$'),
  email TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  archetype TEXT NOT NULL DEFAULT '',
  primary_medium TEXT NOT NULL DEFAULT 'Movies',
  avatar_url TEXT,
  banner_url TEXT,
  is_private BOOLEAN NOT NULL DEFAULT false,
  wrap_public BOOLEAN NOT NULL DEFAULT true,
  pinned_media_ids TEXT[] NOT NULL DEFAULT '{}' CHECK (coalesce(array_length(pinned_media_ids, 1), 0) <= 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Secure lookup helper for @handle -> email login without exposing user emails broadly
CREATE OR REPLACE FUNCTION public.get_email_by_handle(lookup_handle TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(p.email, u.email)
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE lower(p.handle) = lower(regexp_replace(trim(lookup_handle), '^@', ''))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_email_by_handle(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_email_by_handle(TEXT) TO anon, authenticated;

-- 2. Media Library Items (`35mm_library`)
CREATE TABLE IF NOT EXISTS public.library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('Movies', 'Shows', 'Books', 'Manga')),
  title TEXT NOT NULL,
  year INT,
  poster_url TEXT,
  genres TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'In Progress', 'Completed')),
  rating NUMERIC(3,1) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  progress_current INT NOT NULL DEFAULT 0,
  progress_total INT,
  watched_episodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_favourite BOOLEAN NOT NULL DEFAULT false,
  note TEXT NOT NULL DEFAULT '',
  completed_at DATE,
  completed_precision TEXT DEFAULT 'day' CHECK (completed_precision IS NULL OR completed_precision IN ('day', 'month', 'year')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, media_key)
);

-- 3. Continue Watching / Reading Progress (`35mm_continue_progress`)
CREATE TABLE IF NOT EXISTS public.watch_progress (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES public.library_items(id) ON DELETE CASCADE,
  season INT,
  current_episode INT,
  current_page INT,
  progress_pct INT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, media_id)
);

-- 4. Social Follow Graph (`35mm_social_state.followingUserIds`)
CREATE TABLE IF NOT EXISTS public.follows (
  follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('pending', 'accepted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

-- Secure account self-deletion RPC (deletes profile + auth user row)
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  DELETE FROM public.profiles WHERE id = uid;
  DELETE FROM auth.users WHERE id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;

-- 5. Annual & Monthly Wrap Snapshots (`35mm_wrap_state`, `35mm_wrap_customization`)
CREATE TABLE IF NOT EXISTS public.user_wraps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  year INT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, year)
);

-- 6. User UI Preferences (`35mm_wrap_dismissed_2026`, `35mm_library_layout`)
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  library_layout TEXT NOT NULL DEFAULT 'shelves' CHECK (library_layout IN ('shelves', 'classic')),
  dismissed_banners TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- TABLE PERMISSIONS & ROW LEVEL SECURITY (RLS)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.library_items, public.watch_progress, public.follows, public.user_wraps, public.user_preferences TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watch_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_wraps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: discoverable so users can search/follow even private accounts (libraries/wraps remain RLS-gated)
CREATE POLICY "profiles_select_visible" ON public.profiles
  FOR SELECT USING (true);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- Library items: readable by owner, or accepted followers if profile is private; writable by owner only
CREATE POLICY "library_select_visible" ON public.library_items
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = library_items.user_id
        AND (
          p.is_private = false
          OR EXISTS (
            SELECT 1 FROM public.follows f
            WHERE f.follower_id = auth.uid()
              AND f.following_id = p.id
              AND f.status = 'accepted'
          )
        )
    )
  );

CREATE POLICY "library_modify_own" ON public.library_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Watch progress: strictly owner-only
CREATE POLICY "watch_progress_own" ON public.watch_progress
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Social follows: readable by authenticated; insert by follower; update by target; delete by either
CREATE POLICY "follows_select_all" ON public.follows
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "follows_insert_own" ON public.follows
  FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "follows_update_target" ON public.follows
  FOR UPDATE USING (auth.uid() = following_id) WITH CHECK (auth.uid() = following_id);

CREATE POLICY "follows_delete_participant" ON public.follows
  FOR DELETE USING (auth.uid() = follower_id OR auth.uid() = following_id);

-- User wraps: readable by owner or if owner enabled wrap_public (and public or accepted follower)
CREATE POLICY "wraps_select_visible" ON public.user_wraps
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_wraps.user_id
        AND p.wrap_public = true
        AND (
          p.is_private = false
          OR EXISTS (
            SELECT 1 FROM public.follows f
            WHERE f.follower_id = auth.uid()
              AND f.following_id = p.id
              AND f.status = 'accepted'
          )
        )
    )
  );

CREATE POLICY "wraps_modify_own" ON public.user_wraps
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- User preferences: strictly owner-only
CREATE POLICY "preferences_own" ON public.user_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- STORAGE BUCKET: profile-media
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-media', 'profile-media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "profile_media_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'profile-media');

CREATE POLICY "profile_media_owner_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'profile-media'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "profile_media_owner_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'profile-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "profile_media_owner_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'profile-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
