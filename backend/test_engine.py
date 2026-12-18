"""
Standalone verification suite for the 35mm Python ML Taste & Recommendation Engine.

Run from repository root:
  backend/.venv/bin/python backend/test_engine.py
"""

from __future__ import annotations

import math
import os
import sys
from typing import Any, Dict, List
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from taste_engine import classify_archetype, compute_galaxy_graph, compute_taste_fusion  # noqa: E402


def _make_item(
    idx: int,
    title: str,
    genres: List[str],
    category: str = "Movies",
    rating: float | None = 4.5,
    status: str = "Completed",
    favorite: bool = False,
) -> Dict[str, Any]:
    return {
        "id": f"item-{idx}",
        "title": title,
        "category": category,
        "genres": genres,
        "rating": rating,
        "status": status,
        "favorite": favorite,
        "year": 2020 + (idx % 5),
        "completedAt": "2026-11-10",
    }


def _scifi_drama_library(ratings: List[float] | None = None) -> List[Dict[str, Any]]:
    default_ratings = [4.9, 4.8, 4.7, 4.6, 4.5]
    r = ratings or default_ratings
    return [
        _make_item(1, "Interstellar", ["Sci-Fi", "Drama"], "Movies", r[0], favorite=True),
        _make_item(2, "Arrival", ["Sci-Fi", "Drama", "Mystery"], "Movies", r[1], favorite=True),
        _make_item(3, "Blade Runner 2049", ["Sci-Fi", "Drama", "Cyberpunk"], "Movies", r[2]),
        _make_item(4, "Ex Machina", ["Sci-Fi", "Drama", "Thriller"], "Movies", r[3]),
        _make_item(5, "Children of Men", ["Sci-Fi", "Drama"], "Movies", r[4]),
    ]


def test_identical_taste() -> str:
    """1. Identical Sci-Fi/Drama libraries score >= 88% overall match."""
    lib_a = _scifi_drama_library()
    lib_b = _scifi_drama_library()
    res = compute_taste_fusion(lib_a, lib_b, catalog_pool=[], user_a_name="Alice", user_b_name="Bob")
    pct = res["overallMatchPct"]
    assert pct >= 88, f"Expected identical Sci-Fi/Drama match >= 88%, got {pct}%"
    return f"overallMatchPct={pct}% (>= 88%)"


def test_opposite_taste() -> str:
    """2. Horror/Slasher-only vs Romance/Slice-of-Life-only score <= 35% overall match."""
    horror_user = [
        _make_item(10, "Halloween", ["Horror", "Slasher"], "Movies", 4.8),
        _make_item(11, "Scream", ["Horror", "Slasher"], "Movies", 4.7),
        _make_item(12, "Friday the 13th", ["Horror", "Slasher"], "Movies", 4.5),
        _make_item(13, "A Nightmare on Elm Street", ["Horror", "Slasher"], "Movies", 4.6),
        _make_item(14, "Terrifier", ["Horror", "Slasher"], "Movies", 4.4),
    ]
    romance_user = [
        _make_item(20, "Before Sunrise", ["Romance", "Slice-of-Life"], "Books", 4.9),
        _make_item(21, "Horimiya", ["Romance", "Slice-of-Life"], "Manga", 4.8),
        _make_item(22, "Kimi ni Todoke", ["Romance", "Slice-of-Life"], "Manga", 4.7),
        _make_item(23, "Past Lives", ["Romance", "Slice-of-Life"], "Movies", 4.9),
        _make_item(24, "Skip and Loafer", ["Romance", "Slice-of-Life"], "Manga", 4.6),
    ]
    res = compute_taste_fusion(horror_user, romance_user, catalog_pool=[])
    pct = res["overallMatchPct"]
    assert pct <= 35, f"Expected opposite taste match <= 35%, got {pct}%"

    # Also verify same-medium opposite taste (both Movies) stays <= 35%
    romance_movies = [
        _make_item(200 + i, it["title"], it["genres"], "Movies", it["rating"])
        for i, it in enumerate(romance_user)
    ]
    res_same_fmt = compute_taste_fusion(horror_user, romance_movies, catalog_pool=[])
    pct_same_fmt = res_same_fmt["overallMatchPct"]
    assert pct_same_fmt <= 35, f"Expected same-format opposite taste match <= 35%, got {pct_same_fmt}%"

    return f"cross-format={pct}%, same-format={pct_same_fmt}% (<= 35%)"


def test_rating_calibration() -> str:
    """3. Harsh (3.5-4.0) vs generous (4.5-5.0) calibrated raters on same 5 titles score >= 80%."""
    harsh_ratings = [3.5, 3.8, 3.6, 4.0, 3.9]
    generous_ratings = [4.5, 4.8, 4.7, 5.0, 4.9]
    user_a = _scifi_drama_library(harsh_ratings)
    user_b = _scifi_drama_library(generous_ratings)

    res = compute_taste_fusion(user_a, user_b, catalog_pool=[], user_a_name="Harsh", user_b_name="Generous")
    pct = res["overallMatchPct"]
    assert pct >= 80, f"Expected mean-centered calibrated match >= 80%, got {pct}%"
    return f"harsh=[3.5..4.0] vs generous=[4.5..5.0] -> overallMatchPct={pct}% (>= 80%)"


def test_tonights_pick_exclusion() -> str:
    """4. watchTogether / Tonight's Pick NEVER returns any title logged/completed by User A or User B."""
    user_a = [
        _make_item(30, "Interstellar", ["Sci-Fi", "Drama"], "Movies", 4.9, "Completed"),
        _make_item(31, "Dune: Part Two", ["Sci-Fi", "Adventure"], "Movies", 4.8, "Completed"),
    ]
    user_b = [
        _make_item(32, "Arrival", ["Sci-Fi", "Mystery"], "Movies", 4.9, "Completed"),
        _make_item(33, "Dune: Part Two", ["Sci-Fi", "Adventure"], "Movies", 4.7, "Completed"),
    ]
    catalog = [
        _make_item(30, "Interstellar", ["Sci-Fi", "Drama"], "Movies", None, "Planned"),
        _make_item(31, "  Dune: Part Two  ", ["Sci-Fi", "Adventure"], "Movies", None, "Planned"),
        _make_item(32, "Arrival", ["Sci-Fi", "Mystery"], "Movies", None, "Planned"),
        _make_item(34, "Annihilation", ["Sci-Fi", "Thriller"], "Movies", None, "Planned"),
        _make_item(35, "Solaris", ["Sci-Fi", "Drama"], "Movies", None, "Planned"),
        _make_item(36, "Dark", ["Sci-Fi", "Mystery"], "Shows", None, "Planned"),
    ]

    res = compute_taste_fusion(user_a, user_b, catalog_pool=catalog)
    watch_together = res["shelves"]["watchTogether"]
    seen_titles = {it["title"].lower().strip() for it in (user_a + user_b)}
    picked_titles = [it["title"].lower().strip() for it in watch_together]

    assert len(watch_together) > 0, "Expected at least 1 recommendation in watchTogether"
    overlap = seen_titles.intersection(picked_titles)
    assert not overlap, f"watchTogether leaked already-completed title(s): {sorted(overlap)}"

    return f"{len(watch_together)} Tonight's Picks returned; 0 seen/completed titles leaked ({[it['title'] for it in watch_together]})"


def _build_mixed_items(count: int) -> List[Dict[str, Any]]:
    genre_pool = [
        ["Sci-Fi", "Drama"],
        ["Cyberpunk", "Animation"],
        ["Mystery", "Thriller"],
        ["Crime", "Drama"],
        ["Dark Fantasy", "Action"],
    ]
    categories = ["Movies", "Shows", "Movies", "Shows", "Movies"]
    return [
        _make_item(
            idx=100 + i,
            title=f"Archive Title {i + 1}",
            genres=genre_pool[i % len(genre_pool)],
            category=categories[i % len(categories)],
            rating=round(3.8 + (i % 5) * 0.25, 2),
            status="Completed" if i % 2 == 0 else "Currently Watching",
            favorite=(i % 4 == 0),
        )
        for i in range(count)
    ]


def test_cold_start_and_galaxy_safety() -> str:
    """5. Edge-case sizes (0, 1, 3, 15) run cleanly with valid clusters & valid graph edges."""
    sizes = [0, 1, 3, 15]
    summary_parts: List[str] = []

    for n in sizes:
        items_a = _build_mixed_items(n)
        items_b = _build_mixed_items(max(0, n - 1)) if n > 0 else []

        # Taste Fusion checks (self-fusion + asymmetric cold-start)
        fusion_same = compute_taste_fusion(items_a, items_a, catalog_pool=_build_mixed_items(4))
        assert isinstance(fusion_same["overallMatchPct"], int)
        assert 0 <= fusion_same["overallMatchPct"] <= 100

        fusion_asym = compute_taste_fusion(items_a, items_b, catalog_pool=[])
        assert 0 <= fusion_asym["overallMatchPct"] <= 100

        # Archetype check
        arch = classify_archetype(items_a)
        assert isinstance(arch["archetype"], str) and len(arch["archetype"]) > 0

        # Galaxy K-Means & edge reference check
        planned = dict(_build_mixed_items(1)[0], id="planned", status="Planned", genres=["Unwatched"])
        galaxy = compute_galaxy_graph([*items_a, planned])
        assert all(node["id"] != "planned" for node in galaxy["nodes"])
        assert all(cluster["id"] != "Unwatched" for cluster in galaxy["genreClusters"])
        nodes = galaxy["nodes"]
        links = galaxy["links"]
        clusters = galaxy["genreClusters"]

        assert len(nodes) == n, f"Size {n}: expected {n} galaxy nodes, got {len(nodes)}"
        cluster_ids = {c["clusterId"] for c in clusters}
        node_ids = {nd["id"] for nd in nodes}

        for nd in nodes:
            assert nd["clusterId"] in cluster_ids, f"Invalid clusterId {nd['clusterId']} on node {nd['id']}"
            for coord in ("x", "y", "z", "targetX", "targetY", "targetZ"):
                assert math.isfinite(nd[coord]), f"Non-finite coordinate {coord} on node {nd['id']}"

        for lk in links:
            assert lk["source"] in node_ids, f"Link references missing source node {lk['source']}"
            assert lk["target"] in node_ids, f"Link references missing target node {lk['target']}"
            assert lk["source"] != lk["target"], f"Self-loop edge detected on {lk['source']}"

        summary_parts.append(f"n={n}(k={len(clusters)},links={len(links)})")

    return " ".join(summary_parts)


def test_fastapi_endpoints() -> str:
    """FastAPI endpoint verification (uses TestClient when available; falls back to Pydantic/handler invocation)."""
    sample_a = _scifi_drama_library()
    sample_b = _scifi_drama_library([4.4, 4.3, 4.2, 4.1, 4.0])

    try:
        from fastapi.testclient import TestClient
        from main import app

        client = TestClient(app)
        r_health = client.get("/health")
        assert r_health.status_code == 200 and r_health.json()["status"] == "ok", f"/health failed: {r_health.text}"

        r_fusion = client.post("/api/fusion", json={"user_a_items": sample_a, "user_b_items": sample_b})
        assert r_fusion.status_code == 200, f"/api/fusion status={r_fusion.status_code}"
        assert r_fusion.json()["overallMatchPct"] >= 88, f"/api/fusion match={r_fusion.json()['overallMatchPct']}"

        r_galaxy = client.post("/api/galaxy", json={"items": _build_mixed_items(15)})
        assert r_galaxy.status_code == 200 and len(r_galaxy.json()["nodes"]) == 15, "/api/galaxy mismatch"

        r_arch = client.post("/api/archetype", json={"items": sample_a})
        assert r_arch.status_code == 200 and bool(r_arch.json().get("archetype")), "/api/archetype missing archetype"

        return "4/4 FastAPI routes verified via TestClient (/health, /api/fusion, /api/galaxy, /api/archetype)"
    except (ImportError, RuntimeError) as exc:
        from main import (
            ArchetypeRequest,
            FusionRequest,
            GalaxyRequest,
            api_archetype,
            api_fusion,
            api_galaxy,
            health,
        )

        h_res = health()
        assert h_res["status"] == "ok", f"health() returned {h_res}"
        f_res = api_fusion(FusionRequest(user_a_items=sample_a, user_b_items=sample_b))
        assert f_res["overallMatchPct"] >= 88, f"api_fusion() match={f_res['overallMatchPct']}"
        g_res = api_galaxy(GalaxyRequest(items=_build_mixed_items(15)))
        assert len(g_res["nodes"]) == 15, f"api_galaxy() nodes={len(g_res['nodes'])}"
        a_res = api_archetype(ArchetypeRequest(items=sample_a))
        assert bool(a_res.get("archetype")), f"api_archetype() returned {a_res}"

        reason = str(exc).splitlines()[0]
        return f"TestClient skipped ({reason}); verified 4/4 FastAPI Pydantic handlers directly"


def test_assistant_and_hardening() -> str:
    """7. POST /api/assistant structured response, 422 validation bounds, 500 masking, and 429 rate limits."""
    from fastapi.testclient import TestClient
    from main import app, reset_rate_limits

    reset_rate_limits()
    client = TestClient(app)

    # Force deterministic offline fallback during tests so no external LLM calls happen
    with patch.dict(os.environ, {"GROQ_API_KEY": "", "GEMINI_API_KEY": ""}):
        # 1) Valid structured response with camelCase AssistantContext (verifies AliasChoices)
        r_ok = client.post(
            "/api/assistant",
            json={
                "message": "Add LOST to watchlist",
                "context": {
                    "lovedTitles": ["Dark"],
                    "dislikedTitles": [],
                    "topGenres": ["Mystery", "Sci-Fi"],
                    "libraryTitles": ["Dark", "Severance"],
                    "friends": [{"name": "Elena Vance", "handle": "elena"}],
                },
            },
        )
        assert r_ok.status_code == 200, f"/api/assistant failed: {r_ok.status_code} {r_ok.text}"
        body = r_ok.json()
        assert isinstance(body.get("actions"), list) and len(body["actions"]) == 1, f"Unexpected actions: {body}"
        assert body["actions"][0]["type"] == "add_to_library", f"Unexpected action type: {body['actions'][0]}"
        assert body["actions"][0]["title"] == "LOST", f"Unexpected title: {body['actions'][0]}"
        assert body["actions"][0]["status"] == "Planned", f"Unexpected status: {body['actions'][0]}"
        assert isinstance(body.get("reply"), str) and len(body["reply"]) > 0, f"Missing reply: {body}"
        assert body.get("source") in ("groq", "gemini", "fallback"), f"Unexpected source: {body}"

        # 2) Validation bounds (422)
        reset_rate_limits()
        r_long_msg = client.post("/api/assistant", json={"message": "x" * 601})
        assert r_long_msg.status_code == 422, f"Expected 422 for message > 600, got {r_long_msg.status_code}"

        r_lib_over = client.post(
            "/api/assistant",
            json={
                "message": "Add LOST to watchlist",
                "context": {"libraryTitles": [f"Title {i}" for i in range(201)]},
            },
        )
        assert r_lib_over.status_code == 422, f"Expected 422 for libraryTitles > 200, got {r_lib_over.status_code}"

        r_friends_over = client.post(
            "/api/assistant",
            json={
                "message": "Add LOST to watchlist",
                "context": {"friends": [{"name": f"Friend {i}", "handle": f"f{i}"} for i in range(101)]},
            },
        )
        assert r_friends_over.status_code == 422, f"Expected 422 for friends > 100, got {r_friends_over.status_code}"

        oversized_items = [{"id": f"x-{i}", "title": f"Item {i}"} for i in range(501)]
        assert client.post("/api/fusion", json={"user_a_items": oversized_items}).status_code == 422
        assert client.post("/api/galaxy", json={"items": oversized_items}).status_code == 422
        assert client.post("/api/archetype", json={"items": oversized_items}).status_code == 422

        # 3) 500 Computation error masking without leaking tracebacks
        reset_rate_limits()
        with patch("main.compute_taste_fusion", side_effect=RuntimeError("secret internal failure")):
            r_err_f = client.post("/api/fusion", json={"user_a_items": [], "user_b_items": []})
            assert r_err_f.status_code == 500 and r_err_f.json() == {"detail": "Computation error"}, r_err_f.text
        with patch("main.compute_galaxy_graph", side_effect=RuntimeError("secret internal failure")):
            r_err_g = client.post("/api/galaxy", json={"items": []})
            assert r_err_g.status_code == 500 and r_err_g.json() == {"detail": "Computation error"}, r_err_g.text
        with patch("main.classify_archetype", side_effect=RuntimeError("secret internal failure")):
            r_err_a = client.post("/api/archetype", json={"items": []})
            assert r_err_a.status_code == 500 and r_err_a.json() == {"detail": "Computation error"}, r_err_a.text

        # 4) Rate limiting: 20 req/60s on /api/assistant (429 on 21st) & X-Forwarded-For isolation
        reset_rate_limits()
        for i in range(20):
            resp = client.post(
                "/api/assistant",
                json={"message": "Add LOST to watchlist"},
                headers={"X-Forwarded-For": "203.0.113.10, 10.0.0.1"},
            )
            assert resp.status_code == 200, f"Request {i + 1}/20 failed with {resp.status_code}"

        r_blocked = client.post(
            "/api/assistant",
            json={"message": "Add LOST to watchlist"},
            headers={"X-Forwarded-For": "203.0.113.10"},
        )
        assert r_blocked.status_code == 429, f"Expected 429 on 21st /api/assistant request, got {r_blocked.status_code}"

        # Distinct IP should still pass; malformed X-Forwarded-For falls back to client.host safely
        r_other_ip = client.post(
            "/api/assistant",
            json={"message": "Add LOST to watchlist"},
            headers={"X-Forwarded-For": "198.51.100.42"},
        )
        assert r_other_ip.status_code == 200, f"Distinct IP blocked unexpectedly: {r_other_ip.status_code}"

        r_bad_xff = client.post(
            "/api/assistant",
            json={"message": "Add LOST to watchlist"},
            headers={"X-Forwarded-For": "not-an-ip"},
        )
        assert r_bad_xff.status_code == 200, f"Fallback client host blocked unexpectedly: {r_bad_xff.status_code}"

        # 5) Rate limiting: 60 req/60s on compute endpoint (/api/archetype)
        reset_rate_limits()
        for i in range(60):
            resp = client.post("/api/archetype", json={"items": []})
            assert resp.status_code == 200, f"/api/archetype {i + 1}/60 failed: {resp.status_code}"
        r_arch_429 = client.post("/api/archetype", json={"items": []})
        assert r_arch_429.status_code == 429, f"Expected 429 on 61st /api/archetype request, got {r_arch_429.status_code}"

    reset_rate_limits()
    return "POST /api/assistant structured response, 422 bounds, 500 masking, and 20/60s + 60/60s 429 limits verified"


def test_empty_library_fusion_returns_zero() -> str:
    non_empty = _scifi_drama_library()
    res_empty_user = compute_taste_fusion([], non_empty, non_empty)
    assert res_empty_user["overallMatchPct"] == 0, f"Expected 0%, got {res_empty_user['overallMatchPct']}"
    assert res_empty_user["matchPct"] == 0, f"Expected matchPct=0, got {res_empty_user.get('matchPct')}"
    assert res_empty_user["insufficientData"] is True, "Expected insufficientData=True when user library empty"
    for shelf_items in res_empty_user["shelves"].values():
        assert shelf_items == [], f"Expected empty shelves, got {shelf_items}"

    res_empty_friend = compute_taste_fusion(non_empty, [], non_empty)
    assert res_empty_friend["overallMatchPct"] == 0, f"Expected 0%, got {res_empty_friend['overallMatchPct']}"
    assert res_empty_friend["insufficientData"] is True, "Expected insufficientData=True when friend library empty"
    return "Empty user or friend archive returns 0%, insufficientData=True, empty shelves"


def test_assistant_rate_limit_honest_reply() -> str:
    from unittest.mock import patch
    import agent

    class RateLimitErr(Exception):
        status_code = 429

    class UnavailableErr(Exception):
        status_code = 503

    with patch.dict(os.environ, {"GROQ_API_KEY": "test-groq", "GEMINI_API_KEY": "test-gem"}, clear=False):
        with patch("agent.load_dotenv"), \
             patch("agent._call_groq_sync", side_effect=RateLimitErr("429 Too Many Requests")), \
             patch("agent._call_gemini_sync", side_effect=UnavailableErr("503 Service Unavailable")):
            rec_res = agent.run_assistant_agent("recommend me something dark")
            assert rec_res["source"] == "rate_limited", f"Expected rate_limited, got {rec_res}"
            assert rec_res["reply"] == "Too many requests right now — try again in a bit.", rec_res
            assert [a["type"] for a in rec_res["actions"]] == ["chat"], rec_res

            chat_res = agent.run_assistant_agent("why do people love interstellar?")
            assert chat_res["source"] == "rate_limited", f"Expected rate_limited, got {chat_res}"
            assert chat_res["reply"] == "Too many requests right now — try again in a bit.", chat_res
            assert [a["type"] for a in chat_res["actions"]] == ["chat"], chat_res

            cmd_res = agent.run_assistant_agent("Add LOST to watchlist")
            assert cmd_res["source"] == "fallback", f"Expected fallback for structured command, got {cmd_res}"
            assert cmd_res["actions"][0]["type"] == "add_to_library", cmd_res

    return "429/503 returns rate_limited honest reply for recs/chat while preserving structured commands"


def test_open_import_command() -> str:
    from unittest.mock import patch
    import agent

    with patch.dict(os.environ, {"GROQ_API_KEY": "", "GEMINI_API_KEY": ""}, clear=False):
        with patch("agent.load_dotenv"):
            netflix = agent.run_assistant_agent("I want to import from Netflix")
            assert netflix["actions"][0]["type"] == "open_import", netflix
            assert netflix["actions"][0]["platform"] == "netflix", netflix

            lbx = agent.run_assistant_agent("import my Letterboxd")
            assert lbx["actions"][0]["type"] == "open_import", lbx
            assert lbx["actions"][0]["platform"] == "letterboxd", lbx

            prime = agent.run_assistant_agent("how do I import Prime Video?")
            assert prime["actions"][0]["type"] == "open_import", prime
            assert prime["actions"][0]["platform"] == "prime", prime

            imdb = agent.run_assistant_agent("import from IMDb CSV")
            assert imdb["actions"][0]["type"] == "open_import", imdb
            assert imdb["actions"][0]["platform"] == "others", imdb

    return "open_import parses Netflix, Letterboxd, Prime Video, and Others/IMDb cleanly"


def main() -> int:
    checks = [
        ("1. Identical Taste Check (>= 88%)", test_identical_taste),
        ("2. Opposite Taste Check (<= 35%)", test_opposite_taste),
        ("3. Rating Calibration / Mean-Centering Check (>= 80%)", test_rating_calibration),
        ("4. Tonight's Pick Exclusion Check (0 completed leaks)", test_tonights_pick_exclusion),
        ("5. Cold-Start & Galaxy K-Means Safety (0, 1, 3, 15)", test_cold_start_and_galaxy_safety),
        ("6. FastAPI Endpoints (TestClient)", test_fastapi_endpoints),
        ("7. Assistant & API Hardening (422, 500, 429)", test_assistant_and_hardening),
        ("8. Empty-Library Fusion Zero State", test_empty_library_fusion_returns_zero),
        ("9. Assistant 429/503 Honest Rate-Limit Reply", test_assistant_rate_limit_honest_reply),
        ("10. Assistant open_import Command", test_open_import_command),
    ]

    failures = 0
    print("=== 35mm Python Taste Engine Verification ===")
    for label, fn in checks:
        try:
            detail = fn()
            status = "SKIP" if detail.startswith("SKIPPED") else "PASS"
            print(f"[{status}] {label} -> {detail}")
        except Exception as exc:
            failures += 1
            print(f"[FAIL] {label} -> {type(exc).__name__}: {exc}")

    print(f"Summary: {len(checks) - failures}/{len(checks)} passed/skipped, {failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
