-- 35mm Backend Schema & Row-Level Security (Supabase / Postgres)
-- Covers every client-side localStorage entity identified in the backend-readiness audit.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (`35mm_social_state.profileOverrides`, `35mm_pinned_favourites`, `35mm_wrap_privacy`)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL CHECK (char_length(username) >= 3 AND username ~ '^[a-z0-9_]+$'),
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  archetype TEXT NOT NULL DEFAULT '',
  primary_medium TEXT NOT NULL DEFAULT 'Movies',
  avatar_url TEXT,
  banner_url TEXT,
  is_private BOOLEAN NOT NULL DEFAULT false,
  is_wrap_public BOOLEAN NOT NULL DEFAULT true,
  pinned_favourites TEXT[] NOT NULL DEFAULT '{}' CHECK (coalesce(array_length(pinned_favourites, 1), 0) <= 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Media Library Items (`35mm_library`)
CREATE TABLE IF NOT EXISTS public.library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  trakt_id TEXT,
  tmdb_id TEXT,
  slug TEXT,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Movies', 'Shows', 'Books', 'Manga')),
  release_year INT,
  status TEXT NOT NULL CHECK (status IN ('Completed', 'Currently Watching', 'Currently Reading', 'Planned')),
  rating NUMERIC(2,1) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  season INT,
  current_episode INT,
  total_episodes INT,
  current_page INT,
  total_pages INT,
  progress_pct INT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  favorite BOOLEAN NOT NULL DEFAULT false,
  note TEXT NOT NULL DEFAULT '',
  genres TEXT[] NOT NULL DEFAULT '{}',
  poster_url TEXT,
  backdrop_url TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, category, external_id)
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
CREATE TABLE IF NOT EXISTS public.social_follows (
  follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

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
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watch_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_wraps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: public profiles or accepted followers can read; owner can insert/update
CREATE POLICY "profiles_select_visible" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id
    OR is_private = false
    OR EXISTS (
      SELECT 1 FROM public.social_follows f
      WHERE f.follower_id = auth.uid() AND f.following_id = profiles.id
    )
  );

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Library items: readable by owner, or followers if profile is public/followed; writable by owner only
CREATE POLICY "library_select_visible" ON public.library_items
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = library_items.user_id
        AND (
          p.is_private = false
          OR EXISTS (
            SELECT 1 FROM public.social_follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = p.id
          )
        )
    )
  );

CREATE POLICY "library_modify_own" ON public.library_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Watch progress: strictly owner-only
CREATE POLICY "watch_progress_own" ON public.watch_progress
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Social follows: readable by authenticated users; insert/delete by follower only
CREATE POLICY "follows_select_all" ON public.social_follows
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "follows_modify_own" ON public.social_follows
  FOR ALL USING (auth.uid() = follower_id) WITH CHECK (auth.uid() = follower_id);

-- User wraps: readable by owner or if owner enabled is_wrap_public (and not private)
CREATE POLICY "wraps_select_visible" ON public.user_wraps
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_wraps.user_id
        AND p.is_wrap_public = true
        AND (
          p.is_private = false
          OR EXISTS (
            SELECT 1 FROM public.social_follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = p.id
          )
        )
    )
  );

CREATE POLICY "wraps_modify_own" ON public.user_wraps
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- User preferences: strictly owner-only
CREATE POLICY "preferences_own" ON public.user_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
