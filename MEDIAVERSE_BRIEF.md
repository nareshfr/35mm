# MEDIAVERSE
## Master Project Brief — Product Vision, Features, UI/UX & Development Requirements

### 1. PROJECT OVERVIEW

**Project Name:** MediaVerse  
**Project Title:** MediaVerse: A Cross-Media Tracking and Behavioural Analytics Platform.

MediaVerse is a web-based platform that allows users to track, organize, explore and analyse their entertainment consumption across multiple forms of media.

Users should be able to maintain a unified personal library of:
- Movies
- TV shows and series
- Books
- Manga

However, MediaVerse is not supposed to be just another watchlist or media-tracking application.

Its main identity is built around understanding a user's entertainment preferences and visualizing their media taste through behavioural analytics.

The three major differentiating concepts are:

1. **Taste DNA** — Understanding an individual's media preferences.
2. **Taste Fusion** — Comparing the entertainment preferences of two users.
3. **Taste Galaxy** — An interactive visualization of a user's media universe.

AI-powered recommendations are secondary. The main focus is media tracking, behavioural analytics, personal taste discovery and social taste comparison.

---

### 2. CORE FUNCTIONALITIES

#### A. Media Search & Discovery

Users should be able to search across supported media types using one global search bar.

Search results should display:
- Poster or cover image
- Title
- Release year or publication year
- Media type
- Genres
- Short description
- Relevant metadata

Users should be able to open a media detail page and add that title to their personal library.

The intended flow is:

Search → Select a title → View details → Add to Library → Choose status and rating.

Use external metadata APIs rather than manually creating media records.

TMDB can be used for movies and television shows. Suitable APIs for books and manga should be evaluated separately.

#### B. My Library

This is the central media-tracking section.

Users should be able to organize their saved media into:

- All Media
- Movies
- TV Shows
- Books
- Manga

Each media entry should support the following statuses:

- Completed
- Currently Watching / Reading
- Planned
- Dropped

Users should be able to:
- Add and remove media.
- Update their current status.
- Rate completed or experienced media.
- Add reviews or personal notes.
- Track episode, chapter or page progress where applicable.
- Mark favourites.
- View their saved media in poster or cover-based layouts.
- Sort and filter their library.

Use appropriate progress units for each media type. For example, episodes for TV shows, chapters for manga and pages for books.

Library category controls should be compact tabs or pill-shaped filters within the page. Do not create another full navigation bar inside the Library.

#### C. Taste DNA — Personal Preference Analytics

Taste DNA is one of the central features of MediaVerse.

It should analyse what a user enjoys rather than simply counting how much media they consume.

For example:
A user might watch many comedy movies but consistently give higher ratings to thrillers and science fiction. Taste DNA should reflect those preferences rather than simply identifying comedy as their favourite genre based on viewing volume.

Possible analytics include:

- Genre preference scores.
- Favourite genres.
- Preferred media types.
- Average ratings by genre.
- Rating distribution.
- Preference patterns.
- Changes in taste over time.
- Favourite titles and creators where reliable data is available.

Use meaningful visualizations such as radar charts, bar charts and preference distributions.

Taste DNA should have its own detailed section accessible from the user's Profile.

Avoid assigning arbitrary personality labels or making unsupported psychological conclusions.

#### D. Taste Fusion — Comparing Two Users

Taste Fusion is the social and analytical comparison feature of MediaVerse.

It allows two users to compare their entertainment preferences and discover how similar or different their tastes are.

The comparison should prominently display:

**1. Taste Match Percentage**
- A clear overall compatibility score.
- Calculated using normalized preference vectors and cosine similarity or another justified similarity method.
- The score should be based on actual preference data, not arbitrary values.
- Indicate when either user has insufficient ratings or library data.

**2. Comparative Genre Analysis**
- Compare genre preference scores.
- Show which genres both users enjoy.
- Highlight genres where their preferences differ.
- Use radar charts or comparative bar charts.

**3. Shared Favourites**
- Identify titles both users have rated highly.
- Display their respective ratings.
- Highlight common favourites across movies, shows, books and manga.

**4. Contrasting Tastes**
- Show titles or genres where their ratings differ significantly.
- Identify genres one user enjoys more than the other.
- Highlight interesting differences without treating them as negative.

**5. Media Preference Comparison**
- Compare preferences across movies, TV shows, books and manga.
- Show differences in consumption and rating behaviour.

Taste Fusion should have a dedicated, detailed comparison page.

The comparison should feel interactive and visually engaging, not like a basic statistics table.

#### E. Taste Galaxy — Interactive Media Universe

Taste Galaxy is another signature feature of MediaVerse.

It should visually represent a user's tracked media as an interactive universe.

Concept:
- Each title is represented as a node or celestial object.
- Similar titles should be positioned near one another.
- Related genres or preference clusters can form recognizable groups.
- Different media types can be distinguished visually.
- Clicking a node should reveal the corresponding media details.

Possible interactions:
- Zoom and pan.
- Rotate if using a 3D implementation.
- Filter by genre.
- Filter by media type.
- Select individual titles.
- Explore clusters of related content.

The placement of titles should have a meaningful relationship to their metadata or preference similarity. Avoid random decorative stars with no underlying logic.

A simplified but functional 2D version is acceptable for the initial MVP. A more advanced 3D implementation can be developed later.

#### F. Statistics & Wrapped

Users should be able to understand their consumption patterns through monthly and yearly statistics.

Possible statistics:
- Movies completed.
- Shows and episodes watched.
- Books completed.
- Manga chapters read.
- Time spent watching, where reliable duration data exists.
- Favourite genres.
- Highest-rated titles.
- Average ratings.
- Monthly and yearly activity trends.

Wrapped should turn these statistics into attractive, shareable recap cards.

Avoid duplicating all statistics on the Home page. The Home page should provide previews, while detailed analytics belong in the Profile.

---

### 3. FRIENDS & USER PROFILES

Friends is a primary section, not an activity feed.

It should allow users to discover friends, view their profiles and compare their media preferences.

#### Friends Page

Possible elements:
- Friends list.
- Friend search.
- Friend profile cards.
- Taste Match percentages.
- Shared interests.
- Suggested friends, if sufficient data exists.

#### Individual Friend Profile

Friend profiles should have a design language similar to the user's own profile.

However, the friend's profile should prominently highlight the relationship between the two users.

Include:
- Profile image and username.
- A prominent Taste Match percentage.
- Shared favourites.
- Favourite genres.
- Media statistics.
- Recent media activity, subject to privacy settings.
- Taste DNA comparison preview.
- A clear action to open the full Taste Fusion comparison.

#### My Profile

The user's own profile should act as their personal media identity.

Possible sections:
- Profile image, username and bio.
- Total library statistics.
- Monthly and yearly overview.
- Favourite media.
- Recently completed titles.
- Media history.
- Taste DNA.
- Detailed statistics.
- Wrapped.
- Taste Galaxy preview.

Taste DNA, Statistics and Wrapped should be accessible through profile subpages or dedicated sections rather than forcing everything into one extremely long page.

Friends and Profile should share a consistent visual structure, but their information hierarchy should differ.

---

### 4. HOME PAGE

The Home page should act as a personalized dashboard.

It should provide a quick overview of the user's media universe.

Suggested layout:

1. Personalized greeting and global search.
2. Continue Watching / Reading.
3. Library Overview with media counts.
4. Recently Added.
5. Taste DNA preview showing the user's leading genres.
6. Monthly Highlights.

Keep the Home page concise and visually engaging.

Do not turn it into a generic streaming-service homepage filled with recommendation carousels.

The main purpose is to help users understand and continue their own media journey.

---

### 5. PRIMARY NAVIGATION

MediaVerse is primarily a web application, so prioritize a desktop-first responsive layout.

The five primary sections are:

1. Home
2. My Library
3. Friends
4. Taste Galaxy
5. Profile

**Desktop navigation:**
- Use a slim, floating vertical sidebar on the left.
- It should be icon-based, with tooltips or labels on hover.
- It may be collapsible if needed.
- Avoid a large permanent sidebar that consumes too much content space.

**Top navigation/header:**
- Brand/logo on the left.
- Global search bar positioned precisely in the horizontal centre.
- Notifications and user profile on the right.
- The search bar should remain visually central regardless of the widths of the left and right sections.

**Mobile navigation:**
- Use a five-icon floating bottom navigation bar.
- Adapt the global search bar to a full-width search field below the header.

**Important navigation rule:**
Do not create two competing global navigation bars.

The Library may contain its own compact category chips and status filters, but these should remain local page controls rather than a second full navbar.

There must not be a separate Add button in the primary navigation. Users add media through global search and media detail pages.

---

### 6. VISUAL IDENTITY & DESIGN DIRECTION

The design should feel premium, cinematic, sophisticated and immersive.

The interface should look like a carefully designed entertainment analytics product, not a generic AI-generated dashboard.

#### Core Colour Palette

Use the following reference palette:

**Carbon Black**
- HEX: #1A1919
- Primary application background.

**Amaranth**
- HEX: #6E1E3B
- Primary accent, active states, buttons and highlights.

**Bone**
- HEX: #E8DFD0
- Primary text, selected icons and light details.

Additional supporting colours:
- Muted Bone: #B5AAA5
- Card Background: #252122
- Soft Rose Highlight: #D9A0B4

Use a restrained gradient from deep Amaranth into Carbon Black for atmospheric backgrounds.

Do not use bright purple as the primary accent. The original violet theme should be replaced with the Amaranth palette.

#### Frosted Glass / Glassmorphism

Use subtle frosted-glass styling for:
- Top navigation.
- Search bar.
- Floating sidebar.
- Mobile bottom navigation.
- Selected overlays and popovers.

Visual characteristics:
- Translucent backgrounds.
- Subtle Bone-coloured borders.
- Backdrop blur.
- Soft shadows.
- Controlled transparency.

The glass effect should be visible without making navigation difficult to read.

Use `backdrop-blur` rather than blurring the navigation element itself.

Avoid applying glassmorphism to every card and section. Use it selectively.

#### Typography

Use clean, modern typography.

Prefer:
- Clear visual hierarchy.
- Strong headings.
- Comfortable body text.
- Restrained use of uppercase labels.
- Consistent spacing.

#### Components

Use:
- Rounded but not excessively pill-shaped cards.
- Clean poster and cover layouts.
- Subtle hover interactions.
- Smooth transitions.
- Restrained gradients.
- Consistent iconography.
- Meaningful data visualizations.

Media posters and cover images should remain prominent.

---

### 7. TECHNOLOGY STACK

The intended technical foundation:

**Frontend**
- React
- Vite
- Tailwind CSS
- React Router
- Lucide React icons

**Backend**
- Python
- FastAPI
- PostgreSQL

**Analytics / Data Processing**
- Pandas
- NumPy
- scikit-learn

**Visualization**
- Recharts for statistical charts.
- Three.js / React Three Fiber for an advanced Taste Galaxy, if practical.

**External Data**
- TMDB for movie and TV metadata.
- Appropriate book and manga metadata APIs.

Keep the architecture modular so the frontend, backend and analytics can evolve independently.

Do not introduce unnecessary services or libraries without explaining why they are needed.

---

### 8. DEVELOPMENT PRIORITIES

This is a college mini-project with limited development time.

The goal is to create a functional and demonstrable MVP, not a production-scale social platform.

Suggested implementation priorities:

**Phase 1 — Application Foundation**
- React and Vite setup.
- Global theme and reusable components.
- Five-page navigation.
- Responsive layout.
- Global media search.

**Phase 2 — Media Tracking**
- API integration.
- Media details.
- Add to Library.
- Status management.
- Ratings and favourites.
- Persistent storage.

**Phase 3 — Personal Analytics**
- Library statistics.
- Taste DNA.
- Genre preference calculations.
- Basic visualizations.

**Phase 4 — Social Comparison**
- Friends and friend profiles.
- Taste Match calculation.
- Shared favourites.
- Contrasting tastes.
- Full Taste Fusion page.

**Phase 5 — Taste Galaxy**
- Media nodes.
- Similarity-based grouping.
- Filters and interactions.
- Basic 2D implementation first.

**Phase 6 — Polish**
- Monthly/yearly Wrapped.
- Responsive refinements.
- Testing.
- Bug fixes.
- Project presentation.

AI-powered suggestions should remain secondary and should not take priority over the signature features.

---

### 9. IMPORTANT PRODUCT DESIGN RULES

- Do not turn MediaVerse into a Netflix clone.
- Do not make it a generic movie recommendation website.
- Do not reduce the project to basic CRUD operations.
- Do not add features just because they look impressive in a design reference.
- Do not invent analytics without meaningful data behind them.
- Do not show a Taste Match score when there is insufficient data.
- Do not overwhelm users with charts on every page.
- Do not duplicate Home, Library and Profile content.
- Do not create unnecessary navigation bars.
- Do not sacrifice usability for animations.
- Do not make the Galaxy purely decorative.
- Keep the application coherent across all five primary sections.

The distinguishing value of MediaVerse should be its ability to track cross-media consumption and transform that data into meaningful personal and social insights.

---

### 10. HOW THE AI CODING ASSISTANT SHOULD WORK

I am a third-year Information Science and Engineering student learning full-stack development.

I am using AI-assisted development, but I also want to understand the code rather than blindly copy and paste it.

Follow these instructions:

1. Inspect the existing project files before making changes.
2. Do not recreate or overwrite the project from scratch.
3. Preserve the existing React, Vite and Tailwind setup.
4. Work incrementally, one feature at a time.
5. Before providing code, explain what the component or functionality does.
6. Mention the exact file path that needs to be created or modified.
7. Provide complete code for the requested file when necessary.
8. Explain unfamiliar React concepts such as components, props, state, effects, hooks and routing in beginner-friendly language.
9. Prefer reusable components over repetitive code.
10. Keep the folder structure clean and modular.
11. Do not introduce unnecessary dependencies.
12. Explain errors and debugging steps instead of simply replacing large portions of code.
13. Use realistic data and meaningful functionality rather than decorative placeholder dashboards.
14. Clearly distinguish implemented features from mockups and planned features.
15. Ask before making major architectural or scope changes.

I want to learn React, API integration, backend development, database design and the basic mathematics behind our analytics while building the actual project.

Do not attempt to implement the entire application in one response. Guide the development step by step, test each milestone and then proceed to the next.

---

### FINAL PRODUCT VISION

MediaVerse should feel like a personal universe of everything a user watches and reads.

It should answer three important questions:

1. **What have I consumed?** — Cross-media tracking and Library.
2. **What do I actually enjoy?** — Taste DNA and behavioural analytics.
3. **How does my taste compare with others?** — Friends and Taste Fusion.

Taste Galaxy brings these ideas together through an immersive visual representation of the user's media universe.

The final application should combine the functionality of a personal media tracker, the insight of an analytics platform and the social discovery of a taste-comparison network.

Build it with a distinctive visual identity, meaningful functionality and a clear technical foundation.
