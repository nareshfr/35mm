"""
35mm Structured Companion Agent

Uses Groq (`llama-3.3-70b-versatile`) as the primary LLM brain, falling back
to Gemini (`gemini-3.8-flash` / Flash cascade) and then deterministic local
regex parsing with strict Pydantic JSON validation across every path.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
import json
import os
from pathlib import Path
import re
import threading
import time
from typing import Any, Dict, List, Literal, Optional

from dotenv import load_dotenv
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

# Load environment from backend/.env first, then workspace root .env cleanly
_BACKEND_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _BACKEND_DIR.parent
load_dotenv(dotenv_path=_BACKEND_DIR / ".env", override=False)
load_dotenv(dotenv_path=_ROOT_DIR / ".env", override=False)
print("[35mm Agent] GROQ_API_KEY loaded:", bool(os.getenv("GROQ_API_KEY")))
print("[35mm Agent] GEMINI_API_KEY loaded:", bool(os.getenv("GEMINI_API_KEY")))

ActionType = Literal[
    "add_to_library",
    "mark_season_completed",
    "mark_completed",
    "rate_title",
    "navigate",
    "open_import",
    "recommend",
    "set_theme",
    "chat",
]

MediaType = Literal["movie", "show", "book", "manga"]
StatusType = Literal["Planned", "In Progress", "Completed"]
PageType = Literal["home", "library", "friends", "galaxy", "fusion", "profile", "wrap"]
ThemeChoiceType = Literal["dark", "light", "toggle"]
PlatformType = Literal["letterboxd", "netflix", "prime", "others"]


SourceType = Literal["groq", "gemini", "fallback", "rate_limited"]


_MEDIA_TYPE_ALIASES: Dict[str, MediaType] = {
    "movie": "movie",
    "film": "movie",
    "films": "movie",
    "movies": "movie",
    "cinema": "movie",
    "show": "show",
    "anime": "show",
    "series": "show",
    "tv": "show",
    "tv show": "show",
    "shows": "show",
    "kdrama": "show",
    "drama": "show",
    "book": "book",
    "novel": "book",
    "novels": "book",
    "books": "book",
    "manga": "manga",
    "manhwa": "manga",
    "manhua": "manga",
    "comics": "manga",
    "webtoon": "manga",
}


_PLATFORM_ALIASES: Dict[str, PlatformType] = {
    "letterboxd": "letterboxd",
    "netflix": "netflix",
    "prime": "prime",
    "prime video": "prime",
    "amazon prime": "prime",
    "amazon prime video": "prime",
    "amazon": "prime",
    "others": "others",
    "other": "others",
    "csv": "others",
    "imdb": "others",
    "goodreads": "others",
    "mal": "others",
    "myanimelist": "others",
    "trakt": "others",
}


class AssistantAction(BaseModel):
    type: ActionType
    title: Optional[str] = None
    media_type: Optional[MediaType] = None
    status: Optional[StatusType] = None
    season: Optional[int] = Field(default=None, ge=1, le=50)
    rating: Optional[float] = Field(default=None, ge=0.5, le=5.0)
    target_page: Optional[PageType] = None
    friend_query: Optional[str] = None
    theme: Optional[ThemeChoiceType] = None
    platform: Optional[PlatformType] = None
    recommendations: List[str] = Field(default_factory=list)

    @field_validator("platform", mode="before")
    @classmethod
    def _normalize_platform(cls, value: Any) -> Optional[PlatformType]:
        if value is None or not isinstance(value, str):
            return None
        key = re.sub(r"\s+", " ", value.strip().lower())
        return _PLATFORM_ALIASES.get(key)

    @field_validator("media_type", mode="before")
    @classmethod
    def _normalize_media_type(cls, value: Any) -> Optional[MediaType]:
        if value is None or not isinstance(value, str):
            return None
        key = re.sub(r"\s+", " ", value.strip().lower())
        return _MEDIA_TYPE_ALIASES.get(key)

    @field_validator("theme", mode="before")
    @classmethod
    def _normalize_theme(cls, value: Any) -> Optional[ThemeChoiceType]:
        if value is None or not isinstance(value, str):
            return None
        key = value.strip().lower()
        if key in ("dark", "night"):
            return "dark"
        if key in ("light", "day"):
            return "light"
        if key in ("toggle", "switch", "flip"):
            return "toggle"
        return None


class AssistantResponse(BaseModel):
    actions: List[AssistantAction] = Field(default_factory=list)
    reply: str = Field(default="", max_length=280)
    source: SourceType = "fallback"


class FriendSummary(BaseModel):
    name: Optional[str] = None
    handle: Optional[str] = None


class AssistantContext(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    loved_titles: List[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("lovedTitles", "loved_titles"),
    )
    disliked_titles: List[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("dislikedTitles", "disliked_titles"),
    )
    top_genres: List[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("topGenres", "top_genres"),
    )
    library_titles: List[str] = Field(
        default_factory=list,
        max_length=200,
        validation_alias=AliasChoices("libraryTitles", "library_titles"),
    )
    friends: List[FriendSummary] = Field(default_factory=list, max_length=100)


_AGENT_SYSTEM_INSTRUCTION = """You are the 35mm cinema & reading archive companion.
Return ONLY a valid JSON object matching this exact schema (no markdown, no extra keys):
{
  "actions": [
    {
      "type": "add_to_library | mark_season_completed | mark_completed | rate_title | navigate | open_import | recommend | set_theme | chat",
      "title": "string or null",
      "media_type": "movie | show | book | manga | null",
      "status": "Planned | In Progress | Completed | null",
      "season": "integer 1..50 or null",
      "rating": "number 0.5..5.0 or null",
      "target_page": "home | library | friends | galaxy | fusion | profile | wrap | null",
      "friend_query": "string or null",
      "theme": "dark | light | toggle | null",
      "platform": "letterboxd | netflix | prime | others | null",
      "recommendations": ["Exact Title 1", "Exact Title 2"]
    }
  ],
  "reply": "string (1 concise sentence under 140 chars)"
}

Supported action types:
1. "add_to_library": add a title (default status="Planned" unless specified). Set "title", optional "media_type", "status".
2. "mark_season_completed": user finished/watched a specific TV season (e.g. "S2 of Dark done", "finished Season 1 of Severance"). Set "title", "season" (int), "media_type"="show".
3. "mark_completed": user finished/watched a movie, book, manga, or whole show without season number. Set "title", optional "media_type".
4. "rate_title": user rates a title (scale 0.5 to 5.0). Set "title" and "rating". If user says "finished S2 of Dark, rate it 4.9", emit TWO actions: mark_season_completed (title="Dark", season=2) AND rate_title (title="Dark", rating=4.9).
5. "navigate": open a page ("home", "library", "friends", "galaxy", "fusion", "profile", "wrap"). For "compare taste with X" or "blend with X", set "target_page"="fusion" and "friend_query"=X.
6. "recommend": ALWAYS use type="recommend" whenever the user asks for suggestions/recommendations ("suggest...", "recommend...", "what should I watch...", "what should I read...", "similar to...", "like ..."). NEVER use type="chat" for recommendation requests.
   You MUST populate "recommendations": ["Exact Title 1", "Exact Title 2", "Exact Title 3"] (2-3 real canonical titles).
   Personalization rules:
   - Tailor picks directly to the user's `lovedTitles` and `topGenres` while strictly honoring ALL criteria in the user's query: language/industry (e.g. Bollywood/Hindi, Korean, Japanese, French), genre, mood/tone, runtime, and format/medium. Never default to generic Hollywood sci-fi when the user asks for a specific region, language, anime, or niche.
   - Steer away from vibes, tones, or pacing matching `dislikedTitles`.
   - NEVER recommend any title already present in `libraryTitles` / `library_titles` (check stripped titles cleanly, without ratings).
   - Write a sharp, personal 1-sentence `reply` (under 140 chars) explicitly referencing 1-2 of their actual `lovedTitles` when present (e.g., "Picked for your Dark & Interstellar vibe.").
   Set optional "media_type" ONLY to "movie" | "show" | "book" | "manga" (ALWAYS map anime / TV series / kdrama to "show", and manhwa / manhua / comics / webtoon to "manga").
   Apply the same media_type mapping ("anime"/TV series -> "show", manhwa/comics -> "manga") on add_to_library, mark_completed, mark_season_completed, and rate_title actions.
7. "set_theme": switch appearance mode ("turn to dark mode", "switch to light mode", "go light", "enable dark theme", "toggle theme"). Set "theme" to "dark", "light", or "toggle".
8. "open_import": user wants to import or migrate history, watchlist, or ratings from another service ("I want to import from Netflix", "import my Letterboxd", "how do I import Prime Video?", "import IMDb/Goodreads CSV"). Set "platform" to "letterboxd", "netflix", "prime", or "others" (or null if unspecified), and write a concise 1-sentence "reply" telling them the import modal is open and which file/setting to export.
9. "chat": concise conversational reply ONLY when no library/navigation/theme/import/recommendation action applies. Use "recommendations": [] for non-recommend actions.
   - Answer personal library/archive questions concretely using exact titles, ratings, and genre shares from `lovedTitles`, `dislikedTitles`, `topGenres`, and `libraryTitles` (e.g., "Your top-rated show is Dark (4.9★), followed by Breaking Bad (5.0★)."). NEVER use vague filler like "this is your most rated show" or "you have a few favorites".
   - For trivia or factual questions about movies, shows, actors, directors, or soundtracks, only state facts you are confident about — never guess or mix up shows, songs, or artists.

Multi-title rule: ALWAYS split multi-title requests into separate sequential actions—one action per title.
Example: "add chennai express and laila majnu to watchlist" -> two actions:
  { "type": "add_to_library", "title": "Chennai Express", "status": "Planned", "recommendations": [] },
  { "type": "add_to_library", "title": "Laila Majnu", "status": "Planned", "recommendations": [] }
Do the same when marking or rating multiple titles in one message.

Keep "reply" crisp and specific (1 sentence under 140 chars for actions/recommendations, up to 220 chars for factual "chat" answers)."""

_NUMBER_WORDS = {
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    "ten": "10",
}

_EXECUTOR = ThreadPoolExecutor(max_workers=4)


_CURATED_RECS: Dict[str, List[str]] = {
    "sci-fi": ["Ex Machina", "Children of Men", "Annihilation", "Moon", "Upgrade", "Looper"],
    "thriller": ["Prisoners", "Sicario", "Nightcrawler", "Zodiac", "Gone Girl"],
    "horror": ["Hereditary", "The Witch", "Talk to Me", "Get Out", "It Follows"],
    "drama": ["Whiplash", "Past Lives", "Parasite", "Tar", "Manchester by the Sea"],
    "romance": ["Past Lives", "Before Sunrise", "In the Mood for Love", "Portrait of a Lady on Fire"],
    "animation": ["Spirited Away", "Paprika", "Perfect Blue", "Princess Mononoke"],
    "show": ["Severance", "Mr. Robot", "Dark", "Chernobyl", "Mindhunter", "True Detective"],
    "book": ["Project Hail Mary", "Neuromancer", "Hyperion", "Piranesi", "Dune"],
    "manga": ["Monster", "20th Century Boys", "Pluto", "Vinland Saga", "Vagabond"],
    "default": ["Ex Machina", "Prisoners", "Children of Men", "Sicario", "Arrival"],
}


def _norm_title_key(raw: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[:\-–—'’`]", " ", (raw or "").lower())).strip()


def _is_recommend_intent(text: str) -> bool:
    return bool(
        re.search(
            r"\b(?:suggest|recommend|recommendations?|what\s+should\s+i\s+(?:watch|read)|what\s+to\s+(?:watch|read)|similar\s+to|movies?\s+like|shows?\s+like|picks?\s+for)\b",
            text or "",
            flags=re.IGNORECASE,
        )
    )


def _pick_curated_recommendations(message: str, context: Optional[AssistantContext]) -> AssistantResponse:
    low = (message or "").lower()
    watched = {_norm_title_key(t) for t in (context.library_titles if context else []) if t}

    media_type: Optional[MediaType] = None
    pool: List[str] = []
    if re.search(r"\bmanga\b", low):
        media_type = "manga"
        pool.extend(_CURATED_RECS["manga"])
    elif re.search(r"\b(?:book|books|novel|novels|read)\b", low):
        media_type = "book"
        pool.extend(_CURATED_RECS["book"])
    elif re.search(r"\b(?:show|shows|series|tv)\b", low):
        media_type = "show"
        pool.extend(_CURATED_RECS["show"])
    elif re.search(r"\b(?:movie|movies|film|films|cinema)\b", low):
        media_type = "movie"

    for genre_key in ("sci-fi", "thriller", "horror", "drama", "romance", "animation"):
        alias = "sci fi" if genre_key == "sci-fi" else genre_key
        if genre_key in low or alias in low or ("tense" in low and genre_key in ("sci-fi", "thriller")):
            pool.extend(_CURATED_RECS[genre_key])

    if not pool:
        pool.extend(_CURATED_RECS["default"])

    picks: List[str] = []
    seen = set()
    for title in pool:
        k = _norm_title_key(title)
        if k in seen or k in watched:
            continue
        seen.add(k)
        picks.append(title)
        if len(picks) >= 3:
            break

    if not picks:
        picks = [t for t in _CURATED_RECS["default"] if _norm_title_key(t) not in watched][:3] or ["Ex Machina", "Children of Men", "Moon"]

    return AssistantResponse(
        actions=[
            AssistantAction(
                type="recommend",
                media_type=media_type,
                recommendations=picks,
            )
        ],
        reply=f"Here are {len(picks)} picks you haven't logged yet.",
    )


def _detect_import_platform(text: str) -> tuple[Optional[PlatformType], str]:
    low = (text or "").lower()
    if re.search(r"\bletterboxd\b", low):
        return (
            "letterboxd",
            "Opened Letterboxd import — export your data from Letterboxd Settings → Data and drop the CSV here.",
        )
    if re.search(r"\bnetflix\b", low):
        return (
            "netflix",
            "Opened Netflix import — grab your Viewing Activity CSV from Netflix Account settings and drop it here.",
        )
    if re.search(r"\b(?:prime(?:\s+video)?|amazon)\b", low):
        return (
            "prime",
            "Opened Prime Video import — request your ViewingHistory CSV from Amazon Account and drop it here.",
        )
    if re.search(r"\b(?:imdb|goodreads|mal|myanimelist|trakt|csv|other|others)\b", low):
        return (
            "others",
            "Opened Others import — upload your IMDb, Goodreads, MAL, Trakt, or custom Title CSV here.",
        )
    return (
        None,
        "Opened library import — select a platform and drop your CSV file here.",
    )


def _split_multi_titles(raw_titles: str) -> List[str]:
    return [
        t.strip()
        for t in re.split(r"\s*(?:,|\band\b)\s*", raw_titles or "", flags=re.IGNORECASE)
        if t.strip()
    ]


def _fallback_parse(
    message: str,
    context: Optional[AssistantContext] = None,
    allow_recommendations: bool = True,
) -> AssistantResponse:
    """Deterministic local parser fallback when Gemini is unavailable, rate-limited, or times out."""
    clean = re.sub(r"\s+", " ", (message or "").strip()).rstrip(".!?")
    clean = re.sub(
        r"\bseason\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b",
        lambda m: f"season {_NUMBER_WORDS.get(m.group(1).lower(), m.group(1))}",
        clean,
        flags=re.IGNORECASE,
    )
    if not clean:
        return AssistantResponse(
            actions=[AssistantAction(type="chat")],
            reply="Try: 'Add LOST to watchlist' or 'Mark Stranger Things S2 done'",
        )

    if allow_recommendations and _is_recommend_intent(clean):
        return _pick_curated_recommendations(clean, context)

    # Theme switch ("turn to dark mode", "switch to light mode", "toggle theme")
    if re.search(
        r"\b(?:dark\s+(?:mode|theme)|turn\s+(?:to\s+|on\s+)?dark|switch\s+(?:to\s+)?dark|go\s+dark|make\s+it\s+dark)\b",
        clean,
        flags=re.IGNORECASE,
    ):
        return AssistantResponse(
            actions=[AssistantAction(type="set_theme", theme="dark")],
            reply="Switched to Dark mode.",
        )
    if re.search(
        r"\b(?:light\s+(?:mode|theme)|turn\s+(?:to\s+|on\s+)?light|switch\s+(?:to\s+)?light|go\s+light|make\s+it\s+light)\b",
        clean,
        flags=re.IGNORECASE,
    ):
        return AssistantResponse(
            actions=[AssistantAction(type="set_theme", theme="light")],
            reply="Switched to Light mode.",
        )
    if re.search(r"\b(?:toggle|switch|flip)\s+(?:the\s+)?(?:theme|mode)\b", clean, flags=re.IGNORECASE):
        return AssistantResponse(
            actions=[AssistantAction(type="set_theme", theme="toggle")],
            reply="Toggled theme mode.",
        )

    # Open CSV import modal (optional platform pre-selection)
    if re.search(
        r"\b(?:import|migrate|upload\s+(?:a\s+)?csv)\b",
        clean,
        flags=re.IGNORECASE,
    ):
        platform, import_reply = _detect_import_platform(clean)
        return AssistantResponse(
            actions=[AssistantAction(type="open_import", platform=platform)],
            reply=import_reply,
        )

    # Compare / blend taste with friend
    m_fusion = re.match(
        r"^(?:compare(?:\s+taste)?(?:\s+with)?|blend(?:\s+taste)?(?:\s+with)?|taste\s+fusion(?:\s+with)?|fusion(?:\s+with)?)\s+(@?[\w.\-\s]+)$",
        clean,
        flags=re.IGNORECASE,
    )
    if m_fusion:
        friend_q = m_fusion.group(1).strip()
        return AssistantResponse(
            actions=[
                AssistantAction(
                    type="navigate",
                    target_page="fusion",
                    friend_query=friend_q,
                )
            ],
            reply=f"Opening Taste Fusion with {friend_q}.",
        )

    # Navigation
    m_nav = re.match(
        r"^(?:open|go\s+to|show(?:\s+me)?|navigate\s+to|view|take\s+me\s+to)\s+(?:the\s+|my\s+)?(.+)$",
        clean,
        flags=re.IGNORECASE,
    )
    nav_target = (m_nav.group(1) if m_nav else clean).lower().strip()
    nav_target = re.sub(r"^\d{4} wrap$", "wrap", nav_target)
    nav_map: List[tuple[tuple[str, ...], PageType, str]] = [
        (("3d galaxy", "taste galaxy", "galaxy"), "galaxy", "3D Galaxy"),
        (("taste fusion", "fusion", "blend"), "fusion", "Taste Fusion"),
        (("my library", "library", "watchlist", "shelf", "shelves"), "library", "Library"),
        (("friends", "circle", "community"), "friends", "Friends"),
        (("wrap studio", "year in review", "wrap"), "wrap", "Wrap Studio"),
        (("my profile", "profile"), "profile", "Profile"),
        (("home", "feed"), "home", "Home"),
    ]
    for keys, page_id, label in nav_map:
        if any(nav_target == k or (m_nav and k in nav_target) for k in keys):
            return AssistantResponse(
                actions=[AssistantAction(type="navigate", target_page=page_id)],
                reply=f"Opened {label}.",
            )

    # Multi-title wrapper check before splitting clauses on 'and'
    m_multi_add = re.match(
        r"^(?:add\s+(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list|planned|queue|library)|(?:watchlist|plan(?:\s+to\s+watch)?)\s+(.+?))$",
        clean,
        flags=re.IGNORECASE,
    )
    if m_multi_add:
        raw_list = (m_multi_add.group(1) or m_multi_add.group(2) or "").strip()
        titles = _split_multi_titles(raw_list)
        if len(titles) >= 2:
            return AssistantResponse(
                actions=[
                    AssistantAction(type="add_to_library", title=t, status="Planned")
                    for t in titles
                ],
                reply=f"Added {len(titles)} titles to your 35mm Planned list.",
            )

    # Compound multi-clause split ("and" / "," / ";")
    parts = [p.strip() for p in re.split(r"\s*(?:,|;|\band\b)\s*", clean) if p.strip()]
    actions: List[AssistantAction] = []
    last_title: Optional[str] = None

    for part in parts:
        # Season completion A: "mark s2 of dark done" / "just finished s2 of dark"
        m_sa = re.match(
            r"^(?:(?:(?:i\s+)?just\s+)?(?:mark|set|log|finish|finished|complete|completed|watch|watched)\s+)?(?:season\s*|s)(\d{1,2})\s+(?:of\s+)?(.+?)(?:\s+(?:as\s+)?(?:completed|complete|watched|done|finished))?$",
            part,
            flags=re.IGNORECASE,
        )
        if m_sa:
            s_num = int(m_sa.group(1))
            t = re.sub(
                r"\s+(?:as\s+)?(?:completed|complete|watched|done|finished)$",
                "",
                m_sa.group(2),
                flags=re.IGNORECASE,
            ).strip()
            if s_num > 0 and t and not re.search(r"\bwatchlist\b", t, flags=re.IGNORECASE):
                last_title = t
                actions.append(
                    AssistantAction(
                        type="mark_season_completed",
                        title=t,
                        season=s_num,
                        media_type="show",
                        status="Completed",
                    )
                )
                continue

        # Season completion B: "mark stranger things s2 done"
        m_sb = re.match(
            r"^(?:(?:mark|set|log)\s+)?(.+?)\s+(?:season\s*|s)(\d{1,2})(?:\s+(?:as\s+)?(?:completed|complete|watched|done|finished))$",
            part,
            flags=re.IGNORECASE,
        )
        if m_sb:
            t = m_sb.group(1).strip()
            s_num = int(m_sb.group(2))
            if s_num > 0 and t:
                last_title = t
                actions.append(
                    AssistantAction(
                        type="mark_season_completed",
                        title=t,
                        season=s_num,
                        media_type="show",
                        status="Completed",
                    )
                )
                continue

        # Add to watchlist / planned
        m_add = re.match(
            r"^(?:add\s+(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list|planned|queue|library)|(?:watchlist|plan(?:\s+to\s+watch)?)\s+(.+?))$",
            part,
            flags=re.IGNORECASE,
        )
        if m_add:
            t = (m_add.group(1) or m_add.group(2) or "").strip()
            if t:
                last_title = t
                actions.append(
                    AssistantAction(type="add_to_library", title=t, status="Planned")
                )
                continue

        # Rate title (handles pronoun "it" referring back to last_title)
        m_rate = re.match(
            r"^(?:rate|give)\s+(.+?)\s+(?:a\s+|at\s+)?(\d(?:\.\d)?)(?:\s*\/\s*5|\s*stars?|\s*★)?$",
            part,
            flags=re.IGNORECASE,
        )
        if m_rate:
            t_raw = m_rate.group(1).strip()
            t = last_title if t_raw.lower() in ("it", "this", "that") and last_title else t_raw
            score = float(m_rate.group(2))
            if t and 0.5 <= score <= 5.0:
                last_title = t
                actions.append(
                    AssistantAction(
                        type="rate_title",
                        title=t,
                        rating=round(score, 1),
                    )
                )
                continue

        # Completed title
        m_done = re.match(
            r"^(?:(?:(?:i\s+)?just\s+)?(?:mark\s+)?(.+?)\s+(?:as\s+)?(?:watched|completed|complete|done|finished)|(?:(?:i\s+)?just\s+)?(?:finished|completed|watched)\s+(.+?))$",
            part,
            flags=re.IGNORECASE,
        )
        if m_done:
            t = (m_done.group(1) or m_done.group(2) or "").strip()
            t = re.sub(r"^(?:mark|set)\s+", "", t, flags=re.IGNORECASE).strip()
            if t and t.lower() not in ("it", "this", "that"):
                last_title = t
                actions.append(
                    AssistantAction(type="mark_completed", title=t, status="Completed")
                )
                continue

    if actions:
        return AssistantResponse(actions=actions, reply="Updated your 35mm archive.")

    return AssistantResponse(
        actions=[AssistantAction(type="chat")],
        reply="Try: 'Add LOST to watchlist' or 'Mark Stranger Things S2 done'",
    )


def _format_user_prompt(message: str, context: Optional[AssistantContext]) -> str:
    ctx = context or AssistantContext()
    loved = ", ".join(ctx.loved_titles[:8]) if ctx.loved_titles else "None yet"
    disliked = ", ".join(ctx.disliked_titles[:5]) if ctx.disliked_titles else "None"
    genres = ", ".join(ctx.top_genres[:8]) if ctx.top_genres else "None yet"
    titles = ", ".join(ctx.library_titles) if ctx.library_titles else "Empty"
    friends = (
        ", ".join(
            f"{f.name or ''} ({f.handle or ''})".strip()
            for f in ctx.friends[:25]
            if f.name or f.handle
        )
        or "None"
    )
    return (
        f"User Taste DNA context:\n"
        f"- lovedTitles (tailor picks to these & reference 1-2 in reply): {loved}\n"
        f"- dislikedTitles (steer away from these vibes): {disliked}\n"
        f"- topGenres: {genres}\n"
        f"- libraryTitles ({len(ctx.library_titles)} total logged; STRICTLY exclude all from recommendations): {titles}\n"
        f"- Friends: {friends}\n\n"
        f"User message: {message}"
    )


def _is_retryable_model_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code in (429, 503):
        return True
    msg = str(exc).lower()
    return (
        "429" in msg
        or "503" in msg
        or "resource_exhausted" in msg
        or "unavailable" in msg
        or "overloaded" in msg
        or "rate limit" in msg
        or "quota" in msg
    )


def _generate_with_model(client: Any, types_mod: Any, model_name: str, prompt: str) -> AssistantResponse:
    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types_mod.GenerateContentConfig(
            system_instruction=_AGENT_SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=AssistantResponse,
            temperature=0.3,
        ),
    )

    if getattr(response, "parsed", None) is not None:
        return AssistantResponse.model_validate(response.parsed)

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise ValueError("Empty model response")
    return AssistantResponse.model_validate_json(raw_text)


_FLASH_FALLBACK_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash-lite",
    "gemini-3.0-flash",
)

_GROQ_SKIP_TOKENS = ("whisper", "tts", "guard", "prompt-guard", "embed")
_GROQ_MODEL_LOCK = threading.Lock()
_CACHED_GROQ_MODEL: Optional[str] = None


def _rank_groq_model(model_id: str) -> tuple[int, int, str]:
    low = model_id.lower()

    # Prioritize large smart reasoning/flagship models BEFORE smaller fallbacks
    if any(tok in low for tok in ("70b", "120b", "maverick", "qwen-32b", "gpt-oss")):
        tier = 0
    elif any(tok in low for tok in ("scout", "32b")):
        tier = 1
    elif "8b" not in low:
        tier = 2
    else:
        tier = 3

    # Secondary family tie-breaker within the same size tier
    if "llama-4" in low or "llama4" in low:
        family_rank = 0
    elif "llama-3" in low or "llama3" in low:
        family_rank = 1
    elif "qwen" in low:
        family_rank = 2
    elif "gpt-oss" in low:
        family_rank = 3
    else:
        family_rank = 4

    return (tier, family_rank, low)


def get_groq_model(client: Any) -> str:
    """Inspects client.models.list().data once, caches and prints the best live chat model."""
    global _CACHED_GROQ_MODEL
    if _CACHED_GROQ_MODEL:
        return _CACHED_GROQ_MODEL

    with _GROQ_MODEL_LOCK:
        if _CACHED_GROQ_MODEL:
            return _CACHED_GROQ_MODEL

        listing = client.models.list()
        models_data = getattr(listing, "data", None) or []
        candidates: List[str] = []
        for entry in models_data:
            if isinstance(entry, dict):
                mid = (entry.get("id") or "").strip()
                active = entry.get("active", True)
            else:
                mid = (getattr(entry, "id", None) or "").strip()
                active = getattr(entry, "active", True)

            if not mid or active is False:
                continue
            low = mid.lower()
            if any(tok in low for tok in _GROQ_SKIP_TOKENS):
                continue
            candidates.append(mid)

        if not candidates:
            raise ValueError("No eligible Groq text-generation chat model found in models.list()")

        candidates.sort(key=_rank_groq_model)
        _CACHED_GROQ_MODEL = candidates[0]
        print("[35mm Agent] Using Groq model:", _CACHED_GROQ_MODEL)
        return _CACHED_GROQ_MODEL


def _warm_groq_model_on_startup() -> None:
    """Probe and print the active Groq model once on startup when GROQ_API_KEY is configured."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        return
    try:
        from groq import Groq

        client = Groq(api_key=api_key, timeout=5.0)
        get_groq_model(client)
    except Exception as exc:
        print("[35mm Agent] Groq startup model check skipped:", type(exc).__name__, exc)


if os.getenv("GROQ_API_KEY", "").strip() and "PYTEST_CURRENT_TEST" not in os.environ:
    threading.Thread(target=_warm_groq_model_on_startup, daemon=True).start()


def _is_not_found_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 404:
        return True
    msg = str(exc).lower()
    return "404" in msg or "not_found" in msg or "model_not_found" in msg


def _call_gemini_sync(api_key: str, prompt: str) -> AssistantResponse:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=15000),
    )
    try:
        return _generate_with_model(client, types, "gemini-3.8-flash", prompt)
    except Exception as exc:
        print("[35mm Agent] Gemini error (gemini-3.8-flash):", type(exc).__name__, exc)
        if not (_is_retryable_model_error(exc) or _is_not_found_error(exc)):
            raise

        last_exc: Exception = exc
        if _is_retryable_model_error(exc):
            # Brief 0.8s backoff and single retry on primary Gemini model for transient 429/503
            time.sleep(0.8)
            try:
                return _generate_with_model(client, types, "gemini-3.8-flash", prompt)
            except Exception as retry_exc:
                print("[35mm Agent] Gemini error (gemini-3.8-flash retry):", type(retry_exc).__name__, retry_exc)
                last_exc = retry_exc
                if not (_is_retryable_model_error(retry_exc) or _is_not_found_error(retry_exc)):
                    raise

        for fallback_model in _FLASH_FALLBACK_MODELS:
            try:
                return _generate_with_model(client, types, fallback_model, prompt)
            except Exception as fb_exc:
                print(f"[35mm Agent] Gemini error ({fallback_model}):", type(fb_exc).__name__, fb_exc)
                last_exc = fb_exc
                if not (_is_retryable_model_error(fb_exc) or _is_not_found_error(fb_exc)):
                    raise
        raise last_exc


def _call_groq_sync(api_key: str, prompt: str) -> AssistantResponse:
    from groq import Groq

    client = Groq(api_key=api_key, timeout=15.0)
    model_id = get_groq_model(client)
    completion = client.chat.completions.create(
        model=model_id,
        messages=[
            {"role": "system", "content": _AGENT_SYSTEM_INSTRUCTION},
            {"role": "user", "content": prompt},
        ],
        response_format={"type": "json_object"},
        temperature=0.3,
    )
    raw_text = (completion.choices[0].message.content or "").strip()
    if not raw_text:
        raise ValueError("Empty Groq response")
    data = json.loads(raw_text)
    if isinstance(data, dict):
        # Ignore any model-supplied source; stamped by _postprocess_agent_response
        data["source"] = "groq"
        if isinstance(data.get("actions"), list):
            for act in data["actions"]:
                if isinstance(act, dict) and act.get("recommendations") is None:
                    act["recommendations"] = []
    return AssistantResponse.model_validate(data)


def _postprocess_agent_response(
    validated: AssistantResponse,
    clean_msg: str,
    context: Optional[AssistantContext],
    source: SourceType = "gemini",
) -> AssistantResponse:
    watched = {_norm_title_key(t) for t in (context.library_titles if context else []) if t}
    fixed_actions: List[AssistantAction] = []

    for act in validated.actions:
        if act.recommendations:
            cleaned_recs = [
                r.strip()
                for r in act.recommendations
                if r and r.strip() and _norm_title_key(r) not in watched
            ][:3]
            act = act.model_copy(
                update={
                    "type": "recommend" if cleaned_recs else act.type,
                    "recommendations": cleaned_recs,
                }
            )
        fixed_actions.append(act)

    has_rec = any(a.type == "recommend" and len(a.recommendations) > 0 for a in fixed_actions)
    if _is_recommend_intent(clean_msg) and not has_rec:
        return _pick_curated_recommendations(clean_msg, context)

    return AssistantResponse(actions=fixed_actions, reply=validated.reply, source=source)


def run_assistant_agent(
    message: str,
    context: Optional[AssistantContext] = None,
) -> Dict[str, Any]:
    """
    Runs structured companion agent with multi-tier fallback:
    1. Groq (`llama-3.3-70b-versatile`) when GROQ_API_KEY is set
    2. Gemini (`gemini-3.8-flash` + Flash cascade) when GEMINI_API_KEY is set
    3. Deterministic local regex parser (`_fallback_parse`)
    """
    clean_msg = (message or "").strip()
    if not clean_msg:
        fallback = AssistantResponse(
            actions=[AssistantAction(type="chat")],
            reply="Ask 35mm to log a title, rate something, or suggest what to watch next.",
            source="fallback",
        )
        return fallback.model_dump()

    # Re-check dotenv lazily if env updated without restart; never overwrite real process env
    load_dotenv(dotenv_path=_BACKEND_DIR / ".env", override=False)
    load_dotenv(dotenv_path=_ROOT_DIR / ".env", override=False)
    groq_key = (os.getenv("GROQ_API_KEY") or "").strip()
    gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()

    prompt = _format_user_prompt(clean_msg, context)

    hit_rate_limit = False

    # 1. Primary: Groq (auto-selected live chat model)
    if groq_key:
        try:
            future = _EXECUTOR.submit(_call_groq_sync, groq_key, prompt)
            validated = future.result(timeout=18.0)
            return _postprocess_agent_response(validated, clean_msg, context, source="groq").model_dump()
        except FuturesTimeoutError as e:
            print("[35mm Agent] Groq error:", type(e).__name__, e)
        except Exception as e:
            if _is_retryable_model_error(e):
                hit_rate_limit = True
            print("[35mm Agent] Groq error:", type(e).__name__, e)

    # 2. Secondary: Gemini (gemini-3.8-flash -> gemini-3.5-flash-lite cascade, 15s HTTP timeout)
    if gemini_key:
        try:
            future = _EXECUTOR.submit(_call_gemini_sync, gemini_key, prompt)
            validated = future.result(timeout=25.0)
            return _postprocess_agent_response(validated, clean_msg, context, source="gemini").model_dump()
        except FuturesTimeoutError as e:
            print("[35mm Agent] Gemini error:", type(e).__name__, e)
        except Exception as e:
            if _is_retryable_model_error(e):
                hit_rate_limit = True
            print("[35mm Agent] Gemini error:", type(e).__name__, e)
    elif not groq_key:
        print("[35mm Agent] No GROQ_API_KEY or GEMINI_API_KEY set; using local parser")

    # 3. Deterministic local fallback (keep structured commands; do not fake recs on 429/503)
    if hit_rate_limit:
        structured = _fallback_parse(clean_msg, context, allow_recommendations=False)
        if any(act.type != "chat" for act in structured.actions):
            return structured.model_dump()
        return AssistantResponse(
            actions=[AssistantAction(type="chat")],
            reply="Too many requests right now — try again in a bit.",
            source="rate_limited",
        ).model_dump()

    return _fallback_parse(clean_msg, context).model_dump()
