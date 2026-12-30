#!/usr/bin/env python3
"""Validate the checked-in 2024 ELPS legal-text snapshot; no network or outdated §74.4 rebuild.

The source is the official TEA Chapter 120, Subchapter B rule and TXEL figures
§120.20(e)(2) / §120.21(e)(2), linked in src/data/elps.json. To refresh, review
the adopted rules and figures, update the snapshot with exact source references,
and run this validator and the I Will widget tests. Selected figure examples
are deliberately labelled as such, not the complete content-area matrices.
"""
import json
from collections import Counter
from pathlib import Path

data = json.loads((Path(__file__).resolve().parent.parent / "src/data/elps.json").read_text(encoding="utf-8"))
bands = {"K-3": "120.20", "4-12": "120.21"}
domains = {"listening": (1, 6), "speaking": (2, 6), "reading": (3, 8), "writing": (4, 6)}
levels = ["preProduction", "beginning", "intermediate", "highIntermediate", "advanced"]
expected_ids = set()
for band, sec in bands.items():
    for domain, (number, count) in domains.items():
        entries = [x for x in data["items"] if x["band"] == band and x["domain"] == domain]
        assert len(entries) == count, (band, domain, len(entries))
        for letter in "ABCDEFGH"[:count]:
            code = f"{number}{letter}"
            expected_ids.add(f"{sec}:{code}")
            item = next(x for x in entries if x["id"] == f"{sec}:{code}")
            assert item["code"] == f"ELPS {code}"
            assert item["cite"] == f"19 TAC §{sec}(d)({number})({letter})"
            assert item["iwill"].startswith("I will ")
            assert item["text"] and item["iwill"].endswith(".")
assert len(data["items"]) == len(expected_ids) == 52
assert {x["id"] for x in data["items"]} == expected_ids
assert [x["level"] for x in data["levels"]] == levels
assert Counter((x["band"], x["domain"], x["level"]) for x in data["plds"]) == Counter((b, d, l) for b in bands for d in domains for l in levels)
assert all(len(x["bullets"]) == 3 and x["url"].startswith("https://www.txel.org/") and "selected examples" in x["cite"] for x in data["plds"])
assert data["items"][0]["text"] == "distinguish sounds and intonation patterns by responding orally, in writing, or with gestures;"
assert data["sourceUrl"].startswith("https://tea.texas.gov/")
assert all("§74.4" not in x["cite"] for x in data["items"] + data["plds"])
print("Validated 52 expectations, 5 proficiency levels, 40 grade-band/domain descriptor selections.")
