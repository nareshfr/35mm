# 35mm

A full-stack multi-media archive for **Movies, TV Shows, Books, and Manga** — combining an editorial cinema interface with 3D taste visualization, machine-learning friend compatibility, and exportable 9:16 stories.

## Features
- **Multi-Media Archive & Tracking** — Track Movies, TV Seasons & Episodes, Books, and Manga across Grouped Shelves (*In Progress*, *Planned*, *Completed*), flexible completion dates (`Day`, `Month & Year`, or `Year`), `/` slash commands, and `@handle` search.
- **Taste Fusion (ML Compatibility)** — Powered by a Python `scikit-learn` engine combining **TF-IDF genre weighting**, **mean-centered rating correlation**, **recency decay**, and **joint-affinity ranking** (*Tonight's Pick*), complete with shareable 9:16 Blend stories.
- **3D Taste Galaxy & Taste DNA** — Interactive WebGL force-directed constellation (`ForceGraph3D` + `KMeans` clustering) paired with a 35mm Spectrum Strip & Ranked Genre Ledger on user profiles.
- **Monthly & Yearly Wrap Studio** — Generates dynamic period recaps and custom `1080×1920` PNG stories (supporting up to a 3×3 poster grid and native mobile Web Share).
- **Social Graph & Privacy** — Real multi-user Profiles, custom cover banners, Pinned Top 3 favourites, Follow / Private Account Follow Requests, *From Your Circle* feeds, and *Watched By* friend indicators secured with Postgres Row Level Security (RLS).

## Architecture & Tech Stack
- **Frontend:** React, Vite, Tailwind CSS
- **3D & Graphics:** Three.js (`react-force-graph-3d`), OGL, custom WebGL2 shaders, HTML5 Canvas (`1080×1920` export)
- **Database, Auth & Storage:** Supabase (PostgreSQL, Row Level Security, Auth, Storage)
- **ML & Recommendation Service:** Python, FastAPI, `scikit-learn` (TF-IDF, Cosine Similarity, K-Means), NumPy
- **Media Metadata APIs:** TMDB, Trakt v2, Jikan / AniList, Google Books / Open Library

## Project Structure
```text
35mm/
├── src/          # React frontend (pages, components, WebGL views, services)
├── backend/      # Python FastAPI + scikit-learn taste & clustering engine
└── vercel.json   # SPA routing configuration
