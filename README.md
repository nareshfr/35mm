<a href="https://35mm.social/">
  <img src="./public/og-image.png" alt="35MM — Movies, shows, books, and manga" width="100%" />
</a>

# 35mm

A personal archive for everything you watch and read. Track movies, shows, books, and manga, discover how your tastes connect, and find your next favorite with friends.

**[Open the live app → 35mm.social](https://35mm.social/)**

Explore with **Continue as Guest**, or create an account to save your library and connect with your circle.

## What you can do

- **Build your archive.** Keep planned, in-progress, and completed titles together. Rate what you finish, track TV seasons and episodes, and record completion dates with the detail you remember.
- **Bring your history along.** Import CSV exports from Netflix, Letterboxd, Goodreads, or a generic CSV. Netflix imports group episodes into shows and match them to season progress.
- **Explore your Taste Galaxy.** Turn your library into an interactive 3D constellation of titles and genres. See the connections behind your taste, alongside a genre spectrum on your profile.
- **Find something to enjoy together.** Taste Fusion compares two libraries, shows shared interests, and recommends a *Tonight’s Pick* based on both people’s tastes.
- **Make your own Wrap.** Revisit a month or a year in your archive, choose a story template, and export a 1080 × 1920 image to share.
- **Ask CinemaSprite.** The interactive companion helps you search, discover recommendations, update your library, and navigate the app through natural-language requests.
- **Keep up with your circle.** Follow friends, discover titles through their activity, pin your top three favorites, and choose a public or private profile.

Search brings together TMDB, Trakt, Jikan, Google Books, and Open Library. You can also find people with `@handle` and use commands such as `/watched`, `/watchlist`, and `/rate`.

## Architecture

[![Architecture diagram of nareshfr/35mm](https://gitdiagram.com/nareshfr/35mm/diagram.png)](https://gitdiagram.com/nareshfr/35mm?utm_source=readme&utm_medium=picture)

## Built with

| Area | Technology |
| --- | --- |
| Interface | React 19, Vite 8, Tailwind CSS 4, React Router, Lucide, Lenis |
| Motion and graphics | GSAP, Three.js, React Force Graph, OGL, HTML Canvas |
| Accounts and data | Supabase Auth, Postgres, Row Level Security, Storage |
| Taste engine | Python, FastAPI, scikit-learn, NumPy |
| Assistant | Groq, Gemini, and local command parsing |
| Media metadata | TMDB, Trakt, Jikan, Google Books, Open Library |

Taste Match compares completed and in-progress titles. It weighs shared titles, favorites and rating agreement alongside genre combinations, original languages, countries of origin, release decades, formats, keywords and creators. Missing metadata earns no points. Small samples reduce the score. The percentage is a heuristic, not a calibrated probability.

Apply `supabase/migrations/005_taste_metadata.sql` to retain catalog metadata across devices. Older schemas still accept library saves. Taste Fusion can look up a limited sample of older titles with TMDB IDs and cache the results in the browser session. Run `backend/.venv/bin/python backend/test_taste_comparison.py` to check the browser and Python scores against the same fixtures.

The 3D galaxy uses clustering to organize titles into constellations.

## Run locally

You’ll need Node.js and npm. The optional Python backend also needs Python and pip.

### Frontend

```bash
git clone https://github.com/nareshfr/35mm.git
cd 35mm
npm ci
cp .env.example .env
```

Fill in the values for the services you want to use in `.env`.

| Variable | Used for |
| --- | --- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase authentication and library sync |
| `VITE_TMDB_API_KEY` | Movie and TV metadata during local development |
| `VITE_TRAKT_CLIENT_ID` | Trakt metadata during local development |
| `VITE_PYTHON_API_URL` | Optional taste engine and assistant backend, such as `http://localhost:8000` |
| `GROQ_API_KEY` | Backend assistant’s primary model provider |
| `GEMINI_API_KEY` | Backend assistant’s fallback model provider |

For your own account and social data, create a Supabase project, apply the SQL migrations in `supabase/migrations/` in order, and configure the authentication providers you plan to use.

```bash
npm run dev
```

Open the local URL printed by Vite. Guest mode lets you explore the interface with demo data. Connected search, account sync, and backend features depend on the corresponding service configuration.

### Python backend

In a second terminal, from the repository root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

On Windows, activate the environment with `.venv\Scripts\activate`. Set `VITE_PYTHON_API_URL=http://localhost:8000` in the root `.env` and restart Vite to connect the frontend.

The backend exposes taste comparison, galaxy clustering, archetype, and assistant endpoints. It loads environment variables from `backend/.env` and the root `.env`. Keep Groq and Gemini keys on the server, without a `VITE_` prefix.

### Build and preview

```bash
npm run build
npm run preview
```

## Project layout

```text
src/
  pages/          Home, Library, Galaxy, Taste Fusion, profiles, and Wrap
  components/     Interface, carousels, drawers, and CinemaSprite
  services/       Search, library, social, authentication, and API clients
  utils/          CSV imports, graph builders, and story exporters
  data/           Guest demo data
backend/          FastAPI taste engine and assistant
api/              Deployment API handlers
supabase/         Database migrations and media proxy Edge Function
public/           Fonts, images, and brand assets
tests/            Browser tests
```

## Feedback and contributions

Found a bug or have an idea? [Open an issue](https://github.com/nareshfr/35mm/issues). Pull requests are welcome.

Media metadata and artwork come from their respective providers and rights holders.
