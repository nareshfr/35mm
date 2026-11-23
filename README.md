# 35mm

A personal multi-media archive for **Movies, Shows, Books, and Manga** — built with an editorial cinema aesthetic, 3D taste visualization, friend compatibility, and exportable 9:16 Wrap stories.

## Features
- **Multi-Media Library & Progress Tracking** — Track movies, TV seasons/episodes, books, and manga with quick-step controls, inline search (`/watched`, `/watchlist`, `/rate`), and `@user` search.
- **3D Taste Galaxy** — Interactive WebGL force-directed constellation mapping your watched movies and shows by shared genres.
- **Taste Fusion** — Compare taste compatibility with friends using genre cosine similarity, format breakdowns, and shared vs. contrasting picks.
- **Monthly & Yearly Wrap Studio** — Generate editorial 9:16 Instagram Story graphics (`1080×1920` PNG) with custom zine templates and up to a 3×3 poster grid.
- **Interactive 3D Auth Sphere & WebGL Reel** — Drag-to-spin WebGL2 archive sphere and smooth infinite carousel for completed titles.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS
- **3D & WebGL:** Three.js (`react-force-graph-3d`), OGL, custom WebGL2 shaders, HTML5 Canvas
- **Data & Media Resolution:** TMDB API, Trakt API v2, Jikan / AniList, Google Books / Open Library

## Getting Started

1. Clone the repository and install dependencies:
   ```bash
   git clone <your-repo-url>
   cd 35mm
   npm install
