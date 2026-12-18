"""
35mm Taste & Recommendation Engine (scikit-learn + NumPy)

Provides:
- TF-IDF genre weighting with mean-centered rating normalization and exponential recency decay
- Multi-signal Taste Fusion compatibility scoring, balanced joint recommendations, and hot-take deltas
- 3D Taste Galaxy similarity graph + KMeans constellation clustering
- Data-driven user Taste Archetype classification
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import math
import re
from typing import Any, Dict, List, Optional, Tuple

if __package__:
    from .taste_comparison import compare_taste, format_of, taste_items
else:
    from taste_comparison import compare_taste, format_of, taste_items

import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

# Canonical genre normalization aligned with frontend `src/services/tasteFusionEngine.js`
GENRE_MAP: Dict[str, str] = {
    "science fiction": "Sci-Fi",
    "sci-fi": "Sci-Fi",
    "hard sci-fi": "Hard Sci-Fi",
    "hard science fiction": "Hard Sci-Fi",
    "psychological thriller": "Psychological Thriller",
    "thriller": "Thriller",
    "mystery": "Mystery",
    "crime": "Crime",
    "cyberpunk": "Cyberpunk",
    "dark fantasy": "Dark Fantasy",
    "fantasy": "Fantasy",
    "dystopian": "Dystopian",
    "drama": "Drama",
    "historical drama": "Historical Drama",
    "historical": "Historical Drama",
    "action": "Action",
    "adventure": "Adventure",
    "animation": "Animation",
    "anime": "Animation",
    "biography": "Biography",
    "neo-noir": "Neo-Noir",
    "speculative fiction": "Speculative Fiction",
    "cosmic horror": "Cosmic Horror",
}

FORMATS: Tuple[str, ...] = ("Movies", "Shows", "Books", "Manga")

TOP_GENRE_COLORS: Dict[str, Dict[str, str]] = {
    "Sci-Fi": {
        "fill": "rgba(56, 189, 248, 0.18)",
        "stroke": "#38bdf8",
        "glow": "rgba(56, 189, 248, 0.75)",
        "glowHalf": "rgba(56, 189, 248, 0.25)",
    },
    "Drama": {
        "fill": "rgba(244, 63, 94, 0.18)",
        "stroke": "#f43f5e",
        "glow": "rgba(244, 63, 94, 0.75)",
        "glowHalf": "rgba(244, 63, 94, 0.25)",
    },
    "Mystery": {
        "fill": "rgba(168, 85, 247, 0.18)",
        "stroke": "#a855f7",
        "glow": "rgba(168, 85, 247, 0.75)",
        "glowHalf": "rgba(168, 85, 247, 0.25)",
    },
    "Crime": {
        "fill": "rgba(250, 204, 21, 0.16)",
        "stroke": "#facc15",
        "glow": "rgba(250, 204, 21, 0.75)",
        "glowHalf": "rgba(250, 204, 21, 0.22)",
    },
    "Animation": {
        "fill": "rgba(52, 211, 153, 0.18)",
        "stroke": "#34d399",
        "glow": "rgba(52, 211, 153, 0.75)",
        "glowHalf": "rgba(52, 211, 153, 0.25)",
    },
    "Thriller": {
        "fill": "rgba(251, 146, 60, 0.18)",
        "stroke": "#fb923c",
        "glow": "rgba(251, 146, 60, 0.75)",
        "glowHalf": "rgba(251, 146, 60, 0.25)",
    },
    "Action": {
        "fill": "rgba(239, 68, 68, 0.18)",
        "stroke": "#ef4444",
        "glow": "rgba(239, 68, 68, 0.75)",
        "glowHalf": "rgba(239, 68, 68, 0.25)",
    },
    "Adventure": {
        "fill": "rgba(20, 184, 166, 0.18)",
        "stroke": "#14b8a6",
        "glow": "rgba(20, 184, 166, 0.75)",
        "glowHalf": "rgba(20, 184, 166, 0.25)",
    },
    "Fantasy": {
        "fill": "rgba(192, 132, 252, 0.18)",
        "stroke": "#c084fc",
        "glow": "rgba(192, 132, 252, 0.75)",
        "glowHalf": "rgba(192, 132, 252, 0.25)",
    },
    "Comedy": {
        "fill": "rgba(253, 224, 71, 0.18)",
        "stroke": "#fde047",
        "glow": "rgba(253, 224, 71, 0.75)",
        "glowHalf": "rgba(253, 224, 71, 0.22)",
    },
}

DEFAULT_COLOR_SPEC: Dict[str, str] = {
    "fill": "rgba(148, 163, 184, 0.16)",
    "stroke": "#94a3b8",
    "glow": "rgba(148, 163, 184, 0.7)",
    "glowHalf": "rgba(148, 163, 184, 0.22)",
}


def normalize_genre(raw: Optional[str]) -> str:
    if not raw or not isinstance(raw, str):
        return "Drama"
    cleaned = raw.strip()
    if not cleaned:
        return "Drama"
    lower = cleaned.lower()
    if lower in GENRE_MAP:
        return GENRE_MAP[lower]
    return " ".join(word.capitalize() for word in cleaned.split())


def normalize_format(item: Dict[str, Any]) -> str:
    raw = str(item.get("category") or item.get("media_type") or item.get("mediaType") or "Movies").lower()
    if "show" in raw or "tv" in raw or "series" in raw:
        return "Shows"
    if "book" in raw:
        return "Books"
    if "manga" in raw:
        return "Manga"
    return "Movies"


def _extract_genres(item: Dict[str, Any], *, fallback: bool = True) -> List[str]:
    raw_genres = item.get("genres")
    tokens: List[str] = []
    if isinstance(raw_genres, list) and len(raw_genres) > 0:
        tokens = [str(g) for g in raw_genres if g]
    elif isinstance(item.get("genre"), str) and item["genre"].strip():
        tokens = [g.strip() for g in item["genre"].replace("/", ",").split(",") if g.strip()]

    if not tokens:
        tokens = ["Drama"] if fallback else []

    # Deduplicate while preserving order
    seen = set()
    normalized: List[str] = []
    for tok in tokens:
        norm = normalize_genre(tok)
        if norm not in seen:
            seen.add(norm)
            normalized.append(norm)
    return normalized


def _get_numeric_rating(item: Dict[str, Any]) -> Optional[float]:
    val = item.get("rating")
    if val is None:
        return None
    try:
        r = float(val)
        return r if r > 0 else None
    except (TypeError, ValueError):
        return None


def _parse_days_ago(item: Dict[str, Any], now: Optional[datetime] = None) -> float:
    raw_date = item.get("completedAt") or item.get("completed_at") or item.get("updatedAt") or item.get("updated_at")
    if not raw_date or not isinstance(raw_date, str):
        return 0.0

    ref_now = now or datetime.now(timezone.utc)
    cleaned = raw_date.strip()
    try:
        if len(cleaned) == 10 and cleaned[4] == "-":
            parsed = datetime.strptime(cleaned, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        else:
            parsed = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
        delta_days = (ref_now - parsed).total_seconds() / 86400.0
        return max(0.0, float(delta_days))
    except Exception:
        return 0.0


def _identity_analyzer(doc: List[str]) -> List[str]:
    return doc


def _build_weighted_user_vector(
    items: List[Dict[str, Any]],
    vectorizer: TfidfVectorizer,
    now: Optional[datetime] = None,
    fallback: bool = True,
) -> Tuple[np.ndarray, Dict[str, float], float]:
    """
    Computes an L2-normalized TF-IDF user taste vector weighted by:
    - Mean-centered rating normalization: (1 + 0.5 * (rating - user_mean))
    - Exponential recency decay: exp(-0.002 * days_ago)
    Also returns a dict of genre -> weighted TF-IDF score and user mean rating.
    """
    vocab = vectorizer.get_feature_names_out()
    n_features = len(vocab)

    if not items or n_features == 0:
        return np.zeros((1, n_features), dtype=np.float64), {}, 4.0

    rated = [r for r in (_get_numeric_rating(it) for it in items) if r is not None]
    user_mean = float(np.mean(rated)) if rated else 4.0

    docs = [_extract_genres(it, fallback=fallback) for it in items]
    mat = vectorizer.transform(docs).toarray()

    weights = np.zeros(len(items), dtype=np.float64)
    for idx, it in enumerate(items):
        r = _get_numeric_rating(it)
        effective_r = r if r is not None else user_mean
        rating_factor = max(0.2, 1.0 + 0.5 * (effective_r - user_mean))
        days_ago = _parse_days_ago(it, now=now)
        recency_factor = math.exp(-0.002 * days_ago)
        completion_bonus = 1.15 if str(it.get("status", "")).lower() == "completed" else 1.0
        weights[idx] = rating_factor * recency_factor * completion_bonus

    raw_weighted = (mat * weights[:, None]).sum(axis=0)
    genre_weights = {
        str(vocab[j]): float(raw_weighted[j])
        for j in range(n_features)
        if raw_weighted[j] > 0
    }

    norm = float(np.linalg.norm(raw_weighted))
    unit_vec = (raw_weighted / norm) if norm > 1e-12 else np.zeros(n_features, dtype=np.float64)
    return unit_vec.reshape(1, -1), genre_weights, user_mean


def _generate_fusion_archetype(genre1: str, genre2: str) -> str:
    g1 = (genre1 or "").lower()
    g2 = (genre2 or "").lower()
    combined = f"{g1} {g2}"

    if "sci-fi" in combined and "thriller" in combined:
        return "The Cerebral Sci-Fi Duo"
    if "cyberpunk" in combined and "fantasy" in combined:
        return "Grimdark Cyber Syndicate"
    if "hard sci-fi" in combined or "speculative" in combined:
        return "Cosmic Speculation Architects"
    if "historical" in combined and "drama" in combined:
        return "Period Cinema Connoisseurs"
    if "crime" in combined or "mystery" in combined or "neo-noir" in combined:
        return "Midnight Noir Investigators"
    if "animation" in combined:
        return "Kinetic Sakuga Devotees"
    if "action" in combined or "adventure" in combined:
        return "High-Octane Worldbuilders"
    return f"{genre1 or 'Auteur'} & {genre2 or 'Visionary'} Curators"


def compute_taste_fusion(
    user_a_items: List[Dict[str, Any]],
    user_b_items: List[Dict[str, Any]],
    catalog_pool: Optional[List[Dict[str, Any]]] = None,
    user_a_name: str = "You",
    user_b_name: str = "Friend",
) -> Dict[str, Any]:
    """
    Computes multi-signal compatibility, per-format scores, balanced joint recommendations,
    and hot-take rating gaps using TF-IDF + mean-centered ratings + recency decay.
    """
    now = datetime.now(timezone.utc)
    items_a = taste_items(user_a_items or [])
    items_b = taste_items(user_b_items or [])
    catalog = list(catalog_pool or [])

    if len(items_a) == 0 or len(items_b) == 0:
        return {
            "overallMatchPct": 0,
            "matchPct": 0,
            "insufficientData": True,
            "formatMatches": {fmt: None for fmt in FORMATS},
            "fusionArchetype": "Archive Pending",
            "plainLanguageSummary": "Both people need a completed or in-progress title to compare taste.",
            "radarData": [],
            "alignmentBreakdown": {
                "topSharedGenres": [],
                "topDivergentGenre": None,
            },
            "shelves": {
                "watchTogether": [],
                "stealFromFriend": [],
                "youLoveFriendHasntSeen": [],
                "mutualFavorites": [],
                "biggestDisagreements": [],
            },
            "explainability": {
                "sharedTitleCount": 0,
                "topSharedGenre": None,
                "avgRatingDelta": None,
                "formulaDescription": "Planned titles are excluded.",
            },
            "engine": "python-sklearn",
        }

    # Deduplicate catalog titles for recommendations
    dedupe_catalog: Dict[str, Dict[str, Any]] = {}
    for item in catalog:
        t_key = str(item.get("title") or "").lower().strip()
        if t_key and t_key not in dedupe_catalog:
            dedupe_catalog[t_key] = item
    clean_catalog = list(dedupe_catalog.values())

    corpus_docs = [_extract_genres(it, fallback=False) for it in (items_a + items_b + clean_catalog)]
    if not any(corpus_docs):
        corpus_docs = [["__empty__"]]

    vectorizer = TfidfVectorizer(
        analyzer=_identity_analyzer,
        lowercase=False,
        min_df=1,
        sublinear_tf=True,
    )
    vectorizer.fit(corpus_docs)

    vec_a, weights_a, _ = _build_weighted_user_vector(items_a, vectorizer, now=now, fallback=False)
    vec_b, weights_b, _ = _build_weighted_user_vector(items_b, vectorizer, now=now, fallback=False)

    overall_match_pct, pairs, evidence = compare_taste(items_a, items_b)
    format_matches = {
        fmt: compare_taste([i for i in items_a if format_of(i) == fmt],
                           [i for i in items_b if format_of(i) == fmt])[0]
        for fmt in FORMATS
    }
    mutual_logged = []
    for u_item, f_item in pairs:
        ur, fr = _get_numeric_rating(u_item), _get_numeric_rating(f_item)
        if ur is not None and fr is not None:
            mutual_logged.append({**u_item, "userRating": ur, "friendRating": fr,
                                  "delta": round(abs(ur - fr), 1)})

    # 5. Radar Chart & Top Shared vs. Divergent Genres
    all_genres = sorted(set(weights_a.keys()) | set(weights_b.keys()))

    scored_genres = []
    for g in all_genres:
        ua = weights_a.get(g, 0.0)
        fb = weights_b.get(g, 0.0)
        scored_genres.append({
            "genre": g,
            "u": ua,
            "f": fb,
            "combined": (ua * fb * 2.0) + (ua + fb),
        })
    scored_genres.sort(key=lambda x: x["combined"], reverse=True)
    top6 = scored_genres[:6]

    max_u = max([x["u"] for x in top6] + [1e-6])
    max_f = max([x["f"] for x in top6] + [1e-6])

    radar_data = []
    for x in top6:
        u_score = int(min(100, max(0, round((x["u"] / max_u) * 98.0))))
        f_score = int(min(100, max(0, round((x["f"] / max_f) * 98.0))))
        radar_data.append({
            "genre": x["genre"],
            "userScore": u_score,
            "friendScore": f_score,
            "delta": abs(u_score - f_score),
        })

    sorted_shared = sorted(
        [g for g in radar_data if g["userScore"] and g["friendScore"]],
        key=lambda x: (x["userScore"] + x["friendScore"]) - x["delta"] * 0.8,
        reverse=True,
    )
    top_shared_genres = [
        {**item, "matchPct": 100 - item["delta"]}
        for item in sorted_shared[:3]
    ]

    primary_shared_name = top_shared_genres[0]["genre"].lower() if top_shared_genres else ""
    secondary_shared_name = top_shared_genres[1]["genre"].lower() if len(top_shared_genres) > 1 else ""

    divergent_candidates = [
        item for item in radar_data
        if item["genre"].lower() not in (primary_shared_name, secondary_shared_name)
    ]
    if not divergent_candidates:
        divergent_candidates = [
            item for item in radar_data if item["genre"].lower() != primary_shared_name
        ]
    divergent_candidates.sort(key=lambda x: x["delta"], reverse=True)

    top_divergent_genre = None
    if divergent_candidates and divergent_candidates[0]["delta"]:
        div_item = divergent_candidates[0]
        top_divergent_genre = {**div_item, "divergencePct": div_item["delta"]}

    top_g1 = top_shared_genres[0]["genre"] if len(top_shared_genres) > 0 else "Cinema"
    top_g2 = top_shared_genres[1]["genre"] if len(top_shared_genres) > 1 else "Drama"
    fusion_archetype = _generate_fusion_archetype(top_g1, top_g2)

    plain_summary = (f"{len(pairs)} titles in common, {evidence['sharedRatingCount']} rated by both."
                     if pairs else "No shared titles yet. This estimate uses patterns across both libraries.")

    # 6. Actionable Shelves & Balanced Joint Recommendations
    titles_a = {str(it.get("title") or "").lower().strip() for it in user_a_items}
    titles_b = {str(it.get("title") or "").lower().strip() for it in user_b_items}

    unwatched_candidates = [
        item for item in clean_catalog
        if str(item.get("title") or "").lower().strip() not in titles_a
        and str(item.get("title") or "").lower().strip() not in titles_b
    ]

    watch_together: List[Dict[str, Any]] = []
    if unwatched_candidates:
        cand_mat = vectorizer.transform([_extract_genres(it, fallback=False) for it in unwatched_candidates])
        has_a = float(np.linalg.norm(vec_a)) > 0
        has_b = float(np.linalg.norm(vec_b)) > 0
        aff_a_arr = (
            cosine_similarity(cand_mat, vec_a).ravel()
            if has_a
            else np.zeros(len(unwatched_candidates))
        )
        aff_b_arr = (
            cosine_similarity(cand_mat, vec_b).ravel()
            if has_b
            else np.zeros(len(unwatched_candidates))
        )
        joint_scores = 0.5 * aff_a_arr + 0.5 * aff_b_arr - 0.5 * np.abs(aff_a_arr - aff_b_arr)
        order = np.argsort(-joint_scores)
        for idx in order[:12]:
            score = float(joint_scores[idx])
            if score <= 0:
                break
            item = unwatched_candidates[int(idx)]
            fit_pct = int(round(100 * min(1.0, max(0.0, score))))
            watch_together.append({**item, "fusionFitPct": fit_pct})

    # Steal from Friend
    steal_candidates = [
        it for it in items_b
        if str(it.get("title") or "").lower().strip() not in titles_a and _get_numeric_rating(it)
    ]
    steal_candidates.sort(
        key=lambda it: (
            _get_numeric_rating(it) or 4.5,
            -_parse_days_ago(it, now=now),
        ),
        reverse=True,
    )
    steal_from_friend = [
        {**it, "friendRating": f"{_get_numeric_rating(it):.1f}"}
        for it in steal_candidates[:12]
    ]

    # You Love, Friend Hasn't Seen
    you_love_candidates = [
        it for it in items_a
        if str(it.get("title") or "").lower().strip() not in titles_b
        and (_get_numeric_rating(it) or 0.0) >= 4.0
    ]
    you_love_candidates.sort(key=lambda it: _get_numeric_rating(it) or 4.5, reverse=True)
    you_love_unseen = [
        {**it, "userRating": round(_get_numeric_rating(it) or 4.5, 1)}
        for it in you_love_candidates[:12]
    ]

    # Both Loved vs Hot Takes (>= 0.5★ gap)
    mutual_favorites = [
        m for m in mutual_logged
        if m["userRating"] >= 4.0 and m["friendRating"] >= 4.0 and m["delta"] <= 0.6
    ]
    mutual_favorites.sort(
        key=lambda m: (m["userRating"] + m["friendRating"]),
        reverse=True,
    )
    mutual_favorites = mutual_favorites[:12]

    mutual_fav_titles = {str(m.get("title") or "").lower().strip() for m in mutual_favorites}
    hot_takes = [
        m for m in mutual_logged
        if m["delta"] >= 0.5 and str(m.get("title") or "").lower().strip() not in mutual_fav_titles
    ]
    hot_takes.sort(key=lambda m: m["delta"], reverse=True)
    hot_takes = hot_takes[:12]

    return {
        "overallMatchPct": overall_match_pct,
        "matchPct": overall_match_pct,
        "insufficientData": False,
        "formatMatches": format_matches,
        "fusionArchetype": fusion_archetype,
        "plainLanguageSummary": plain_summary,
        "radarData": radar_data,
        "alignmentBreakdown": {
            "topSharedGenres": top_shared_genres,
            "topDivergentGenre": top_divergent_genre,
        },
        "shelves": {
            "watchTogether": watch_together,
            "stealFromFriend": steal_from_friend,
            "youLoveFriendHasntSeen": you_love_unseen,
            "mutualFavorites": mutual_favorites,
            "biggestDisagreements": hot_takes,
        },
        "explainability": {
            **evidence,
            "topSharedGenre": top_g1 if top_shared_genres else None,
            "formulaDescription": "Shared titles, ratings and favorites plus genre combinations, original languages, countries, themes, creators, release decades and formats.",
        },
        "engine": "python-sklearn",
    }


def _deterministic_jitter(key: str) -> Tuple[float, float, float]:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    u1 = int.from_bytes(digest[0:4], "big") / 0xFFFFFFFF
    u2 = int.from_bytes(digest[4:8], "big") / 0xFFFFFFFF
    u3 = int.from_bytes(digest[8:12], "big") / 0xFFFFFFFF
    return u1, u2, u3


def compute_galaxy_graph(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Builds a 3D constellation graph from Movies & Shows using:
    - TfidfVectorizer over normalized genres + medium tag
    - Pairwise cosine similarity edges (>= 0.28, top 3 neighbors per node)
    - KMeans clustering (k = min(6, max(2, len(items) // 4))) on TF-IDF matrix
    """
    filtered = [
        it for it in (items or [])
        if normalize_format(it) in ("Movies", "Shows")
        and re.sub(r"[\s_-]+", "", str(it.get("status") or "").lower()) in {
            "completed", "watched", "finished", "inprogress", "watching", "reading",
            "currentlywatching", "currentlyreading",
        }
    ]

    if not filtered:
        return {
            "nodes": [],
            "links": [],
            "genreClusters": [],
            "engine": "python-sklearn",
        }

    docs: List[List[str]] = []
    norm_genres_list: List[List[str]] = []
    for it in filtered:
        genres = _extract_genres(it)
        fmt_tag = "__fmt_show" if normalize_format(it) == "Shows" else "__fmt_movie"
        norm_genres_list.append(genres)
        docs.append(genres + [fmt_tag])

    vectorizer = TfidfVectorizer(analyzer=_identity_analyzer, lowercase=False, min_df=1)
    tfidf_matrix = vectorizer.fit_transform(docs)
    feature_names = vectorizer.get_feature_names_out()

    # Pairwise cosine similarity matrix
    sim_matrix = cosine_similarity(tfidf_matrix)

    # Dynamic KMeans clustering
    n_items = len(filtered)
    if n_items < 2:
        k = 1
        labels = np.zeros(n_items, dtype=int)
        centroids = tfidf_matrix.toarray()
    else:
        k = min(6, max(2, n_items // 4))
        k = min(k, n_items)
        km = KMeans(n_clusters=k, random_state=42, n_init="auto")
        labels = km.fit_predict(tfidf_matrix)
        centroids = km.cluster_centers_

    # Name each KMeans cluster from its top centroid TF-IDF genre feature
    genre_feature_indices = [
        idx for idx, name in enumerate(feature_names) if not str(name).startswith("__fmt_")
    ]
    used_names = set()
    cluster_names: Dict[int, str] = {}
    for cid in range(k):
        centroid_vec = centroids[cid]
        ranked_idx = sorted(
            genre_feature_indices,
            key=lambda idx: float(centroid_vec[idx]),
            reverse=True,
        )
        chosen = None
        for idx in ranked_idx:
            cand = str(feature_names[idx])
            if cand not in used_names:
                chosen = cand
                break
        if chosen is None and ranked_idx:
            chosen = str(feature_names[ranked_idx[0]])
        if chosen is None:
            chosen = f"Cluster {cid + 1}"
        used_names.add(chosen)
        cluster_names[cid] = chosen

    # Ellipsoid cluster anchors matching existing 3D Galaxy geometry
    radius_x, radius_y, radius_z = 220.0, 95.0, 110.0
    genre_clusters: List[Dict[str, Any]] = []
    cluster_map: Dict[int, Dict[str, Any]] = {}

    for cid in range(k):
        angle = (cid / max(1, k)) * 2.0 * math.pi - math.pi / 2.0
        cx = radius_x * math.cos(angle)
        cy = radius_y * math.sin(angle)
        cz = radius_z * math.sin(angle * 2.0)

        label_genre = cluster_names[cid]
        color_spec = TOP_GENRE_COLORS.get(label_genre, DEFAULT_COLOR_SPEC)
        count = int(np.sum(labels == cid))

        c_obj = {
            "id": label_genre,
            "clusterId": cid,
            "label": label_genre.upper(),
            "x": cx,
            "y": cy,
            "z": cz,
            "count": count,
            "fill": color_spec["fill"],
            "stroke": color_spec["stroke"],
            "glow": color_spec["glow"],
            "glowHalf": color_spec["glowHalf"],
        }
        genre_clusters.append(c_obj)
        cluster_map[cid] = c_obj

    # Build nodes placed around their assigned KMeans cluster centroid
    nodes: List[Dict[str, Any]] = []
    for i, item in enumerate(filtered):
        cid = int(labels[i])
        cluster = cluster_map[cid]
        item_type = "show" if normalize_format(item) == "Shows" else "movie"
        item_genres = norm_genres_list[i]
        primary_genre = cluster["id"]
        color_spec = TOP_GENRE_COLORS.get(primary_genre, DEFAULT_COLOR_SPEC)

        rating = _get_numeric_rating(item) or 4.5
        is_fav = bool(item.get("favorite") or item.get("is_favourite"))
        base_radius = 3.0 + max(0.0, (rating - 3.5) * 2.2)
        star_radius = max(base_radius, 5.8) if (is_fav or rating >= 4.9) else min(base_radius, 5.2)
        val = star_radius * 1.5

        node_id = str(item.get("id") or item.get("slug") or item.get("title") or f"node-{i}")
        u1, u2, u3 = _deterministic_jitter(node_id)
        theta = u1 * 2.0 * math.pi
        phi = (u2 - 0.5) * math.pi
        dist = 18.0 + u3 * 42.0

        nodes.append({
            "id": node_id,
            "clusterId": cid,
            "title": item.get("title") or "Untitled",
            "type": item_type,
            "genres": item_genres,
            "primaryGenre": primary_genre,
            "rating": rating,
            "status": item.get("status") or "Planned",
            "year": item.get("year") or datetime.now().year,
            "poster": item.get("poster") or item.get("poster_url"),
            "favorite": is_fav,
            "val": val,
            "starRadius": star_radius,
            "color": color_spec["stroke"],
            "glow": color_spec["glow"],
            "glowHalf": color_spec["glowHalf"],
            "fill": color_spec["fill"],
            "targetX": cluster["x"],
            "targetY": cluster["y"],
            "targetZ": cluster["z"],
            "x": cluster["x"] + dist * math.cos(phi) * math.cos(theta),
            "y": cluster["y"] + dist * 0.7 * math.sin(phi),
            "z": cluster["z"] + dist * math.cos(phi) * math.sin(theta),
        })

    # Build sparse constellation edges above cosine threshold >= 0.28 (top 3 neighbors per node)
    seen_pairs = set()
    links: List[Dict[str, Any]] = []
    for i in range(n_items):
        neighbors = [
            (j, float(sim_matrix[i, j]))
            for j in range(n_items)
            if j != i and float(sim_matrix[i, j]) >= 0.28
        ]
        neighbors.sort(key=lambda pair: pair[1], reverse=True)
        for j, sim_val in neighbors[:3]:
            id_a = nodes[i]["id"]
            id_b = nodes[j]["id"]
            pair_key = "---".join(sorted((id_a, id_b)))
            if pair_key not in seen_pairs:
                seen_pairs.add(pair_key)
                links.append({
                    "source": id_a,
                    "target": id_b,
                    "similarity": round(sim_val, 3),
                })

    return {
        "nodes": nodes,
        "links": links,
        "genreClusters": genre_clusters,
        "engine": "python-sklearn",
    }


def classify_archetype(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Classifies a user's personal Taste Archetype from their top TF-IDF genre signature
    and primary media format.
    """
    clean_items = list(items or [])
    if not clean_items:
        return {
            "archetype": "Cinephile Explorer",
            "description": "Log movies, shows, books, or manga to unlock your TF-IDF taste signature.",
            "topGenres": [],
            "primaryMedium": "Movies",
            "engine": "python-sklearn",
        }

    now = datetime.now(timezone.utc)
    docs = [_extract_genres(it) for it in clean_items]
    vectorizer = TfidfVectorizer(analyzer=_identity_analyzer, lowercase=False, min_df=1)
    vectorizer.fit(docs)

    _, genre_weights, _ = _build_weighted_user_vector(clean_items, vectorizer, now=now)
    sorted_genres = sorted(genre_weights.items(), key=lambda kv: kv[1], reverse=True)
    top_genres = [g for g, _ in sorted_genres[:3]]

    # Format weighting by rating & count
    fmt_scores: Dict[str, float] = {fmt: 0.0 for fmt in FORMATS}
    for it in clean_items:
        fmt = normalize_format(it)
        fmt_scores[fmt] += (_get_numeric_rating(it) or 4.0)
    primary_medium = max(fmt_scores.items(), key=lambda kv: kv[1])[0]

    g1 = top_genres[0] if len(top_genres) > 0 else "Drama"
    g2 = top_genres[1] if len(top_genres) > 1 else g1
    sig = f"{g1.lower()} {g2.lower()}"

    if "hard sci-fi" in sig or ("sci-fi" in sig and primary_medium == "Books"):
        archetype = "The Speculative Architect"
        desc = f"Anchored in {g1} systems and {g2.lower()} worldbuilding across {primary_medium.lower()}."
    elif "cyberpunk" in sig or ("sci-fi" in sig and "animation" in sig):
        archetype = "The Cybernetic Pioneer"
        desc = f"Drawn to kinetic {g1.lower()} visions and layered {g2.lower()} futures."
    elif "neo-noir" in sig or ("mystery" in sig and "thriller" in sig) or ("crime" in sig and "psychological" in sig):
        archetype = "The Neo-Noir Minimalist"
        desc = f"Gravitates toward {g1.lower()} tension, moral ambiguity, and slow-burn craft."
    elif "animation" in sig or primary_medium == "Manga":
        archetype = "The Kinetic Archivist"
        desc = f"Curates expressive {g1.lower()} storytelling with high emotional velocity."
    elif "sci-fi" in sig or "speculative" in sig:
        archetype = "The Celestial Theorist"
        desc = f"Balances conceptual {g1} with grounded {g2.lower()} character arcs."
    elif "historical" in sig or ("drama" in sig and primary_medium == "Movies"):
        archetype = "The Celluloid Purist"
        desc = f"Favors auteur-driven {g1.lower()} framing and character-study cinema."
    elif "fantasy" in sig or "dark fantasy" in sig:
        archetype = "The Mythic Cartographer"
        desc = f"Explores sprawling {g1.lower()} lore and atmospheric {g2.lower()} stakes."
    elif "horror" in sig or "cosmic horror" in sig:
        archetype = "The Midnight Auteur"
        desc = f"Attracted to uncanny {g1.lower()} dread and psychological atmospheres."
    else:
        medium_noun = {
            "Movies": "Cinephile",
            "Shows": "Series Curator",
            "Books": "Literary Archivist",
            "Manga": "Panel Connoisseur",
        }.get(primary_medium, "Archivist")
        archetype = f"The {g1} {medium_noun}"
        desc = f"Defined by high-affinity {g1.lower()} and {g2.lower()} selections."

    return {
        "archetype": archetype,
        "description": desc,
        "topGenres": top_genres,
        "primaryMedium": primary_medium,
        "engine": "python-sklearn",
    }
