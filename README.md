# 35mm

A full-stack multi-media archive for **Movies, TV Shows, Books, and Manga** — pairing an editorial cinema interface with 3D taste visualization, ML friend compatibility, exportable 9:16 stories, and an interactive AI companion.

---

## Features

- **Multi-Media Archive & Tracking**
  - Organize **Movies**, **Shows**, **Books**, and **Manga** across Grouped Shelves (*In Progress*, *Planned*, *Completed*).
  - Full **TV Season & Episode tracking** (`watched_episodes` per-season progress) and flexible completion dates (`Day`, `Month & Year`, or `Year`).
  - Progressive global search across **TMDB**, **Jikan v4** (Manga), and **Google Books / Open Library**, plus `@handle` user search and `/` slash commands (`/watched`, `/watchlist`, `/rate`).
  - Batch **CSV Import** for **Letterboxd**, **Netflix** (grouped shows with automatic TMDB season/episode matching and smart *In Progress* vs. *Completed* detection), **Goodreads**, and generic CSVs.

- **Taste Fusion & 3D Taste Galaxy**
  - Python `scikit-learn` ML engine combining **TF-IDF genre weighting**, **mean-centered rating correlation**, **exponential recency decay**, and **joint-affinity ranking** (*Tonight's Pick*).
  - Interactive **3D Taste Galaxy** (`ForceGraph3D` + Three.js + `KMeans` constellation clustering) paired with a **35mm Spectrum Strip** & Ranked Genre Ledger on user profiles.

- **Wrap Studio & Blend Stories**
  - Monthly and yearly recaps rendered across editorial templates (*Archive*, *Dusk*, *Zine*).
  - High-resolution **`1080×1920` Canvas PNG export** (supporting up to 3×3 poster grids and darkroom Blend stories) with native mobile Web Share API (`navigator.share`) and desktop download fallback.

- **35mm AI Companion (`CinemaSprite`)**
  - Custom 60fps 3D satin-clay HTML5 Canvas mascot featuring live pointer eye-tracking, morphing mobile dock integration, screen-flight choreography, and optional Web Speech Voice Mic.
  - Backed by a **Groq → Gemini → deterministic local parser** tool-calling pipeline that executes real library updates, navigation, theme toggles, and Taste-DNA-aware recommendations.

- **Social & Privacy**
  - Supabase **Google OAuth & Email/Handle Auth**, first-time onboarding, custom avatar/cover banner uploads, **Pinned Top 3** favourites, Private Account follow requests (`pending` / `accepted`), *From Your Circle* feeds, and *Watched By* friend badges enforced with Postgres **Row Level Security (RLS)**.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS v4, Lucide Icons, Lenis
- **3D, Shaders & Export:** Three.js (`react-force-graph-3d`, `CSS2DRenderer`), OGL (`FlexCarousel`), custom WebGL2 shaders (`InfiniteMenu`), HTML5 2D Canvas (`1080×1920` exporters & `CinemaSprite`)
- **Backend ML & AI Agent:** Python FastAPI, Uvicorn, `scikit-learn`, NumPy, Pydantic, `groq`, `google-genai`
- **Database, Auth & Edge Proxy:** Supabase (Postgres + RLS + RPCs + `profile-media` Storage + Deno `media-proxy` Edge Function)
- **External Media APIs:** TMDB v3, Trakt v2, Jikan v4, Google Books, Open Library

---

## Project Structure

```text
35mm/
├── src/
│   ├── pages/         # Route views (Home, Library, Friends, Galaxy, TasteFusion, Profile, WrapStudio, Login)
│   ├── components/    # UI shell, CinemaSprite, WebGL/OGL carousels, drawers, modals, Searchbar
│   ├── services/      # Supabase sync, auth, social graph, progressive search, Python ML/agent clients
│   ├── utils/         # 1080×1920 Canvas exporters, Netflix/Letterboxd/Goodreads CSV parser, graph builder
│   ├── lib/           # Supabase client, TMDB & Trakt helpers
│   └── data/          # Guest demo seed data
├── backend/
│   ├── main.py        # FastAPI endpoints (/health, /api/fusion, /api/galaxy, /api/archetype, /api/assistant)
│   ├── taste_engine.py# scikit-learn TF-IDF, cosine/Pearson fusion, KMeans galaxy clustering
│   ├── agent.py       # Groq -> Gemini -> regex tool-calling companion agent
│   └── test_engine.py # Taste engine & FastAPI hardening verification suite
├── supabase/
│   ├── migrations/    # Postgres tables, RLS policies, handle lookup & account deletion RPCs
│   └── functions/     # Deno Edge proxy for server-side TMDB & Trakt API keys
├── public/            # Static fonts, avatars, favicon, og-image.png (1200×630)
├── index.html         # Typography links, Open Graph, Twitter Card & theme-color meta tags
└── vercel.json        # SPA rewrite rules for client-side routes
```

---

## Local Development

```bash
# 1. Frontend
npm install
npm run dev

# 2. Python ML & Companion Backend (optional locally; frontend falls back cleanly if offline)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
