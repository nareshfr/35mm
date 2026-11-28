-- Add private gender field to public.profiles (never exposed in public social projections)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (
    gender IS NULL OR gender IN ('Prefer not to say', 'Male', 'Female', 'Non-binary')
  );
