"""Run with backend/.venv/bin/python backend/test_taste_comparison.py from the project root."""

import json
import subprocess
import unittest
from pathlib import Path

from taste_engine import compute_taste_fusion


def library(prefix, languages, countries):
    # Deliberately hold genres, years and formats constant to isolate language/origin.
    genres = [["Drama", "Crime"], ["Action", "Thriller"], ["Romance", "Drama"]]
    return [
        dict(title=f"{prefix} {n}", category="Shows" if n % 2 else "Movies",
             genres=genres[n % 3], year=2018 + n, status="Completed",
             originalLanguage=languages[n % len(languages)],
             originCountries=[countries[n % len(countries)]], rating=3 + n % 3)
        for n in range(9)
    ]


SOUTH = library("A", ["ta", "te", "ml", "kn"], ["IN"])
MIXED = library("B", ["en", "ko", "ja"], ["US", "KR", "JP"])
SIMILAR = library("C", ["ta", "te", "ml", "kn"], ["IN"])


def score(a, b):
    return compute_taste_fusion(a, b)["overallMatchPct"]


class TasteComparisonTest(unittest.TestCase):
    def test_same_genres_different_languages(self):
        different = score(SOUTH, MIXED)
        similar = score(SOUTH, SIMILAR)
        self.assertLess(different, 45)
        self.assertGreater(similar, different + 20)
        self.assertGreater(score(SOUTH, SOUTH), similar)
        self.assertEqual(different, score(MIXED[::-1], SOUTH))
        self.assertEqual(different, compute_taste_fusion(SOUTH, MIXED, SIMILAR)["overallMatchPct"])

    def test_rating_disagreement_and_favorites(self):
        a = [dict(i, rating=5 if n % 2 else 1) for n, i in enumerate(SOUTH)]
        b = [dict(i, rating=6 - i["rating"]) for i in a]
        self.assertLess(score(a, b), 30)
        self.assertLess(score(a, [dict(i, favorite=True) for i in a]), score(a, a))
        disliked = [dict(i, rating=1) for i in SIMILAR]
        self.assertLess(score(SOUTH, disliked), score(SOUTH, SIMILAR) / 2)
        unrated = [dict(i, rating=None) for i in a]
        result = compute_taste_fusion(a, unrated)
        self.assertEqual(result["explainability"]["sharedRatingCount"], 0)
        self.assertFalse(result["shelves"]["mutualFavorites"])
        self.assertFalse(result["shelves"]["biggestDisagreements"])
        self.assertLess(result["overallMatchPct"], score(a, a))

    def test_identity_and_status(self):
        planned = [dict(i, status="Planned") for i in MIXED]
        self.assertTrue(compute_taste_fusion(planned, planned)["insufficientData"])
        self.assertEqual(score(SOUTH, MIXED), score(SOUTH + planned + SOUTH, MIXED))
        original = dict(SOUTH[0], mediaKey="tmdb:movie:1")
        for change in [dict(year=1980, mediaKey=None), dict(category="Shows"), dict(mediaKey="tmdb:movie:2")]:
            res = compute_taste_fusion([original], [{**original, **change}])
            self.assertEqual(res["explainability"]["sharedTitleCount"], 0)
        translated = dict(original, title="Localized title")
        res = compute_taste_fusion([original], [translated])
        self.assertEqual(res["explainability"]["sharedTitleCount"], 1)
        self.assertEqual(res["explainability"]["confidence"], "Limited")
        self.assertLess(res["overallMatchPct"], 75)

    def test_sparse_metadata_and_specific_interests(self):
        left = [dict(i, keywords=["heist"], creators=["A"]) for i in SOUTH]
        aligned = [dict(i, keywords=["heist"], creators=["A"]) for i in SIMILAR]
        other = [dict(i, keywords=["politics"], creators=["B"]) for i in SIMILAR]
        self.assertGreater(score(left, aligned), score(left, other))
        sparse = [dict(i, originalLanguage=None, originCountries=[], genres=[]) for i in SOUTH]
        res = compute_taste_fusion(sparse, MIXED)
        self.assertIsNone(res["explainability"]["signals"]["languages"])
        self.assertEqual(res["explainability"]["confidence"], "Limited")
        self.assertLess(res["overallMatchPct"], 15)

    def test_browser_backend_parity(self):
        cases = [(SOUTH, MIXED), (SOUTH, SIMILAR), (SOUTH, SOUTH), (SOUTH[:2], MIXED),
                 (SOUTH, [dict(i, rating=6-i["rating"], favorite=True) for i in SOUTH]),
                 ([dict(i, status="Planned") for i in SOUTH], MIXED),
                 ([dict(i, keywords=["heist"], creators=["Someone"]) for i in SOUTH],
                  [dict(i, keywords=["heist"], creators=["Someone"]) for i in SIMILAR])]
        script = """
          import {compareTaste, formats, formatOf, tasteItems} from './src/utils/tasteComparison.js';
          import {readFileSync} from 'node:fs';
          console.log(JSON.stringify(JSON.parse(readFileSync(0, 'utf8')).map(([x,y]) => {
            const a = tasteItems(x), b = tasteItems(y);
            const {score, evidence} = compareTaste(a,b);
            return [score ?? 0, Object.fromEntries(formats.map(f => [f,
              compareTaste(a.filter(i => formatOf(i)===f), b.filter(i => formatOf(i)===f)).score])),
              evidence?.sharedRatingCount ?? 0];
          })));
        """
        actual = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e", script], text=True,
            cwd=Path(__file__).resolve().parents[1], input=json.dumps(cases)))
        for (a, b), browser in zip(cases, actual, strict=True):
            res = compute_taste_fusion(a, b)
            self.assertEqual(browser, [res["overallMatchPct"], res["formatMatches"],
                                       res["explainability"].get("sharedRatingCount", 0)])


if __name__ == "__main__":
    unittest.main()
