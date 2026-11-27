"""
35mm Structured Gemini Companion Agent

Uses `google-genai` (`gemini-2.5-flash`) with strict Pydantic JSON schemas
supporting multi-step actions, library-aware recommendations, and a 4-layer
failure guard that falls back cleanly to deterministic parsing on missing key,
rate limit (429), timeout (8s), or validation errors.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Literal, Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field

# Load environment from backend/.env first, then workspace root .env cleanly
_BACKEND_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _BACKEND_DIR.parent
load_dotenv(_BACKEND_DIR / ".env", override=False)
load_dotenv(_ROOT_DIR / ".env", override=False)

ActionType = Literal[
    "add_to_library",
    "mark_season_completed",
    "mark_completed",
    "rate_title",
    "navigate",
    "recommend",
    "chat",
]

MediaType = Literal["movie", "show", "book", "manga"]
StatusType = Literal["Planned", "In Progress", "Completed"]
PageType = Literal["home", "library", "friends", "galaxy", "fusion", "profile", "wrap"]


class AssistantAction(BaseModel):
    type: ActionType
    title: Optional[str] = None
    media_type: Optional[MediaType] = None
    status: Optional[StatusType] = None
    season: Optional[int] = Field(default=None, ge=1, le=50)
    rating: Optional[float] = Field(default=None, ge=0.5, le=5.0)
    target_page: Optional[PageType] = None
    friend_query: Optional[str] = None
    recommendations: List[str] = Field(default_factory=list)


class AssistantResponse(BaseModel):
    actions: List[AssistantAction] = Field(default_factory=list)
    reply: str = Field(default="", max_length=280)


class FriendSummary(BaseModel):
    name: Optional[str] = None
    handle: Optional[str] = None


class AssistantContext(BaseModel):
    top_genres: List[str] = Field(default_factory=list)
    library_titles: List[str] = Field(default_factory=list)
    friends: List[FriendSummary] = Field(default_factory=list)


_AGENT_SYSTEM_INSTRUCTION = """You are the 35mm cinema & reading archive companion.
Return ONLY valid JSON matching AssistantResponse: { "actions": [...], "reply": "..." }.

Supported action types:
1. "add_to_library": add a title (default status="Planned" unless specified). Set "title", optional "media_type", "status".
2. "mark_season_completed": user finished/watched a specific TV season (e.g. "S2 of Dark done", "finished Season 1 of Severance"). Set "title", "season" (int), "media_type"="show".
3. "mark_completed": user finished/watched a movie, book, manga, or whole show without season number. Set "title", optional "media_type".
4. "rate_title": user rates a title (scale 0.5 to 5.0). Set "title" and "rating". If user says "finished S2 of Dark, rate it 4.9", emit TWO actions: mark_season_completed (title="Dark", season=2) AND rate_title (title="Dark", rating=4.9).
5. "navigate": open a page ("home", "library", "friends", "galaxy", "fusion", "profile", "wrap"). For "compare taste with X" or "blend with X", set "target_page"="fusion" and "friend_query"=X.
6. "recommend": ALWAYS use type="recommend" whenever the user asks for suggestions/recommendations ("suggest...", "recommend...", "what should I watch...", "what should I read...", "similar to...", "like ..."). NEVER use type="chat" for recommendation requests.
   You MUST populate "recommendations": ["Exact Title 1", "Exact Title 2", "Exact Title 3"] (2-3 real canonical titles, strictly excluding ALL titles listed in user's library_titles).
   Set optional "media_type" ("movie" | "show" | "book" | "manga") if user requested a specific format.
7. "chat": concise conversational reply ONLY when no library/navigation/recommendation action applies.

Multi-title rule: ALWAYS split multi-title requests into separate sequential actions—one action per title.
Example: "add chennai express and laila majnu to watchlist" -> two actions:
  { "type": "add_to_library", "title": "Chennai Express", "status": "Planned" },
  { "type": "add_to_library", "title": "Laila Majnu", "status": "Planned" }
Do the same when marking or rating multiple titles in one message.

Keep "reply" crisp, friendly, and 1 sentence max (under 140 chars)."""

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


def _split_multi_titles(raw_titles: str) -> List[str]:
    return [
        t.strip()
        for t in re.split(r"\s*(?:,|\band\b)\s*", raw_titles or "", flags=re.IGNORECASE)
        if t.strip()
    ]


def _fallback_parse(message: str, context: Optional[AssistantContext] = None) -> AssistantResponse:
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

    if _is_recommend_intent(clean):
        return _pick_curated_recommendations(clean, context)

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
    nav_map: List[tuple[tuple[str, ...], PageType, str]] = [
        (("3d galaxy", "taste galaxy", "galaxy"), "galaxy", "3D Galaxy"),
        (("taste fusion", "fusion", "blend"), "fusion", "Taste Fusion"),
        (("my library", "library", "watchlist", "shelf", "shelves"), "library", "Library"),
        (("friends", "circle", "community"), "friends", "Friends"),
        (("2026 wrap", "wrap studio", "year in review", "wrap"), "wrap", "2026 Wrap"),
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
    genres = ", ".join(ctx.top_genres[:8]) if ctx.top_genres else "None yet"
    titles = ", ".join(ctx.library_titles[:60]) if ctx.library_titles else "Empty"
    friends = (
        ", ".join(
            f"{f.name or ''} ({f.handle or ''})".strip()
            for f in ctx.friends[:25]
            if f.name or f.handle
        )
        or "None"
    )
    return (
        f"User context:\n"
        f"- Top genres: {genres}\n"
        f"- User library_titles (exclude from recommendations): {titles}\n"
        f"- Friends: {friends}\n\n"
        f"User message: {message}"
    )


def _is_rate_limit_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 429:
        return True
    msg = str(exc).lower()
    return "429" in msg or "resource_exhausted" in msg or "rate limit" in msg or "quota" in msg


def _generate_with_model(client: Any, types_mod: Any, model_name: str, prompt: str) -> AssistantResponse:
    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types_mod.GenerateContentConfig(
            system_instruction=_AGENT_SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=AssistantResponse,
            temperature=0.2,
        ),
    )

    if getattr(response, "parsed", None) is not None:
        return AssistantResponse.model_validate(response.parsed)

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise ValueError("Empty model response")
    return AssistantResponse.model_validate_json(raw_text)


def _call_gemini_sync(api_key: str, prompt: str) -> AssistantResponse:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=7500),
    )
    try:
        return _generate_with_model(client, types, "gemini-2.5-flash", prompt)
    except Exception as exc:
        if _is_rate_limit_error(exc):
            return _generate_with_model(client, types, "gemini-2.5-flash-lite", prompt)
        raise


def _postprocess_agent_response(
    validated: AssistantResponse,
    clean_msg: str,
    context: Optional[AssistantContext],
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

    return AssistantResponse(actions=fixed_actions, reply=validated.reply)


def run_assistant_agent(
    message: str,
    context: Optional[AssistantContext] = None,
) -> Dict[str, Any]:
    """
    Runs structured Gemini agent (`gemini-2.5-flash`) with 4-layer failure guard:
    1. Missing GEMINI_API_KEY -> deterministic local fallback
    2. 8s execution timeout -> deterministic local fallback
    3. SDK / 429 rate-limit / network exception -> deterministic local fallback
    4. Strict Pydantic validation before returning
    """
    clean_msg = (message or "").strip()
    if not clean_msg:
        fallback = AssistantResponse(
            actions=[AssistantAction(type="chat")],
            reply="Ask 35mm to log a title, rate something, or suggest what to watch next.",
        )
        return fallback.model_dump()

    # Re-check dotenv lazily if env updated without restart; never overwrite real process env
    load_dotenv(_BACKEND_DIR / ".env", override=False)
    load_dotenv(_ROOT_DIR / ".env", override=False)
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()

    if not api_key:
        return _fallback_parse(clean_msg, context).model_dump()

    prompt = _format_user_prompt(clean_msg, context)
    try:
        future = _EXECUTOR.submit(_call_gemini_sync, api_key, prompt)
        validated = future.result(timeout=8.0)
        return _postprocess_agent_response(validated, clean_msg, context).model_dump()
    except FuturesTimeoutError:
        return _fallback_parse(clean_msg, context).model_dump()
    except Exception:
        # Catch 429 rate limits, invalid JSON, network errors safely without leaking API keys
        return _fallback_parse(clean_msg, context).model_dump()
