"""Compatibility model mirrored in src/utils/tasteComparison.js for offline use."""

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

WEIGHTS = json.loads(Path(__file__).with_name("taste_weights.json").read_text())
ALIASES = {"sci fi": "sci-fi", "scifi": "sci-fi", "science fiction": "sci-fi",
           "hard science fiction": "hard sci-fi", "historical": "historical drama"}


def clean(value):
    return " ".join(str(value or "").lower().split())


def tags(value):
    values = value if isinstance(value, list) else [value]
    return {clean(v.get("name") if isinstance(v, dict) else v) for v in values} - {
        "", "unknown", "n/a", "und", "xx", "director"
    }


def format_of(item):
    raw = clean(item.get("category") or item.get("mediaType") or item.get("media_type"))
    if re.search("show|tv|series", raw):
        return "Shows"
    if "book" in raw:
        return "Books"
    if re.search("manga|comic|manhwa", raw):
        return "Manga"
    return "Movies"


def tmdb_id(item):
    key = item.get("mediaKey") or item.get("media_key") or item.get("id")
    match = re.search(r"(?:^|:)tmdb(?::(?:movie|show|tv):|-[ms]-)(\d+)$", str(key), re.I)
    value = match.group(1) if match else str(item.get("tmdbId") or "")
    return value if value.isdigit() else ""


def provider_key(item):
    tmdb = tmdb_id(item)
    if tmdb:
        return "tmdb:" + tmdb
    key = clean(item.get("mediaKey") or item.get("media_key"))
    return key if re.match(r"^(book|manga|trakt):.+", key) else ""


def rating(item):
    value = item.get("rating")
    return value if isinstance(value, (int, float)) and 0 < value <= 5 else None


def favorite(item):
    return bool(item.get("favorite") or item.get("is_favourite"))


def taste_items(items):
    unique = {}
    for item in items:
        title = clean(item.get("title"))
        if not title or re.search("planned|watchlist|wishlist|plan to", clean(item.get("status"))):
            continue
        key = format_of(item), provider_key(item) or (title, item.get("year"))
        if key not in unique or (rating(item) and not rating(unique[key])):
            unique[key] = item
    return list(unique.values())


def shared_pairs(a, b):
    by_id = {(format_of(i), provider_key(i)): i for i in b if provider_key(i)}
    pairs = []
    used = set()
    for i in a:
        j = by_id.get((format_of(i), provider_key(i)))
        if j:
            pairs.append((i, j))
            used.update([id(i), id(j)])

    def index(items):
        result = defaultdict(list)
        for item in items:
            if id(item) not in used:
                result[format_of(item), clean(item["title"])].append(item)
        return result

    def compatible(x, y):
        k, other = provider_key(x), provider_key(y)
        if k and other and k.split(":")[0] == other.split(":")[0]:
            return False
        return not x.get("year") or not y.get("year") or x["year"] == y["year"]

    right = index(b)
    for key, group in index(a).items():
        for i in group:
            matches = [j for j in right[key] if compatible(i, j)]
            if len(matches) == 1 and sum(compatible(x, matches[0]) for x in group) == 1:
                pairs.append((i, matches[0]))
    return pairs


def features(item):
    fmt = format_of(item)
    raw = tags(item.get("genres") or re.split("[,/]", item.get("genre") or ""))
    genres = sorted({ALIASES.get(g, g) for g in raw} - {"cinema", "movies", "shows", "books", "manga", "other"})[:16]
    languages = tags(item.get("originalLanguage") or item.get("original_language"))
    year = item.get("year") or 0
    return {
        "genres": genres,
        "combinations": [(g, h) for n, g in enumerate(genres) for h in genres[n+1:]],
        "formats": [fmt],
        "decades": [year // 10] if year >= 1800 else [],
        "languages": languages,
        "languageGenres": [(lang, fmt, g) for lang in languages for g in genres],
        "countries": tags(item.get("originCountries") or item.get("origin_country") or item.get("originCountry")),
        "themes": tags(item.get("keywords")),
        "creators": tags(item.get("creators") or item.get("directors") or item.get("authors") or item.get("author")),
    }


def profile(items):
    mass = defaultdict(Counter)
    total, counts = Counter(), Counter()
    for item in items:
        r = rating(item)
        weight = ((r / 4) ** 2 if r else 0.65) * (1.6 if favorite(item) else 1)
        if re.search("progress|watching|reading", clean(item.get("status"))):
            weight *= 0.55
        for key, values in features(item).items():
            if not values:
                continue
            counts[key] += 1
            total[key] += max(0.65, weight) if r and r <= 2 else weight
            for value in values:
                broad = key == "genres" and value in {"drama", "action", "comedy", "thriller"}
                mass[key][value] += weight * (0.65 if broad else 1) / len(values)
    return mass, total, counts


def compare_taste(a, b):
    if not a or not b:
        return None, [], {}
    left, total_a, count_a = profile(a)
    right, total_b, count_b = profile(b)
    pairs = shared_pairs(a, b)
    signals = {}
    indirect = 0
    for key, points in WEIGHTS.items():
        support = min(count_a[key], count_b[key], 5) / 5
        if not support:
            signals[key] = None
            continue
        similarity = sum(min(v / total_a[key], right[key][k] / total_b[key]) for k, v in left[key].items())
        indirect += points * similarity * math.sqrt(support)
        signals[key] = math.floor(100 * similarity + 0.5)

    gaps = [rating(x) - rating(y) for x, y in pairs if rating(x) and rating(y)]
    bias = max(-1, min(1, sum(gaps) / max(3, len(gaps))))
    conflict = sum(min(1, abs(d - bias) / 3) for d in gaps) / max(1, len(gaps))
    fav_pairs = [(x, y) for x, y in pairs if favorite(x) or favorite(y)]
    mismatch = sum(favorite(x) != favorite(y) for x, y in fav_pairs)
    agreement = (1 - 0.85 * conflict * len(gaps) / max(1, len(pairs))
                 - 0.15 * mismatch / max(1, len(fav_pairs)))
    expressed = sum(bool((rating(x) or favorite(x)) and (rating(y) or favorite(y))) for x, y in pairs)
    agreement *= 0.8 + 0.2 * expressed / max(1, len(pairs))
    coverage = len(pairs) / math.sqrt(len(a) * len(b))
    direct = coverage + (1 - coverage) * 0.55 * len(gaps) / (len(gaps) + 6)
    sample = min(len(a), len(b), 5)
    score = math.floor(indirect * (1 - direct) + (50 + 10 * sample) * direct * agreement + 0.5)
    languages = [count_a["languages"], count_b["languages"]]
    limited = sample < 5 or (not pairs and min(languages) < 3)
    return score, pairs, {
        "sharedTitleCount": len(pairs), "sharedRatingCount": len(gaps),
        "sharedFavoriteCount": len(fav_pairs) - mismatch,
        "avgRatingDelta": f"{sum(map(abs, gaps)) / len(gaps):.1f}★" if gaps else None,
        "titleCounts": [len(a), len(b)], "languageCounts": languages,
        "topLanguages": [sorted(p["languages"], key=lambda k: (-p["languages"][k], k))[:3] for p in (left, right)],
        "signals": signals, "confidence": "Limited" if limited else "High" if len(gaps) >= 5 else "Moderate",
    }
