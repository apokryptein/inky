"""Property-based adversarial falsifier against live Inkling-2-Mini-Base (or any running Inky server).

Run anytime against a running local server (`./start.sh`):
  backend/.venv/bin/python backend/tests/property_falsify_live.py

Exits non-zero if ANY property invariant is violated across:
- P1: Fork cross-genre (fiction, dialogue, python_code, poetry, essay), cross-model (0.5x/1.0x/1.5x), and length-scale invariance (160/280/512)
- P2: Natural pacing across prose, dialogue quote balance (prompt + branch), and indented code
- P3: Odds highlight Tufte data-ink coverage (target 5..42% on prose, never 65% visual noise)
"""
from __future__ import annotations
import json
import math
import statistics
import sys
import urllib.request
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from params import should_pause_before_fork, should_stop_pacing  # noqa: E402

BASE = "http://127.0.0.1:8765"

GENRES = [
    ("fiction", "At half past four, before the first watch-bell could ring, the harbor fog swallowed every bell along the breakwater. Dr. Ellis tightened his coat and"),
    ("dialogue", '"You brought the wrong ledger," Captain Voss said, sliding the brass key back across the table. "Tell me where the real one is, or'),
    ("python_code", "def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:\n    \"\"\"Merge overlapping inclusive intervals and return them sorted.\"\"\"\n    if not intervals:\n        return []\n"),
    ("poetry", "Salt on the iron hinge,\nthree lanterns guttering along the quay,\nand under the tide-line"),
    ("essay", "Most software interfaces fail not because they lack features, but because their internal state model contradicts physical intuition. Consider how"),
]


def stream_gen(prompt: str, max_tokens: int = 220, n: int = 4) -> list[list[dict]]:
    req = urllib.request.Request(
        f"{BASE}/api/generate",
        data=json.dumps({
            "prompt": prompt,
            "n": n,
            "maxTokens": max_tokens,
            "temperature": 0.85,
            "minP": 0.03,
            "numPasses": 3,
            "stopMode": "exact",
            "topLogprobs": 10,
        }).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    branches: list[list[dict]] = [[] for _ in range(n)]
    with urllib.request.urlopen(req, timeout=240) as resp:
        ev = None
        for raw in resp:
            line = raw.decode("utf-8").strip()
            if not line:
                continue
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:") and ev == "step":
                parsed = json.loads(line[5:].strip())
                for it in parsed.get("items", []):
                    branches[it["branchIndex"]].append(it)
    return branches


def scale_token_stream(toks: list[dict], ent_scale: float) -> list[dict]:
    out = []
    for tk in toks:
        cands = tk.get("topK") or []
        if not cands:
            out.append(tk)
            continue
        scaled_lps = [float(c["logprob"]) / ent_scale for c in cands]
        m = max(scaled_lps)
        exps = [math.exp(max(-40.0, lp - m)) for lp in scaled_lps]
        tot = sum(exps) or 1.0
        raw_top_sum = sum(float(c["prob"]) for c in cands)
        scaled_top_sum = min(0.995, max(0.2, raw_top_sum ** (1.0 / ent_scale)))
        new_cands = []
        for c, e in zip(cands, exps):
            p = (e / tot) * scaled_top_sum
            new_cands.append({"id": c["id"], "text": c["text"], "prob": p, "logprob": math.log(max(1e-9, p))})
        out.append({**tk, "entropy": float(tk["entropy"]) * ent_scale, "topK": new_cands})
    return out


def has_unclosed_quote(full_text: str) -> bool:
    return (full_text.count('"') % 2 == 1) or (full_text.count("“") > full_text.count("”"))


def main() -> int:
    counterexamples: list[dict[str, str]] = []
    corpus: dict[str, tuple[str, list[list[dict]]]] = {}

    print("Collecting 5 genres x 4 branches x 220 tokens from live Inkling-2-Mini-Base...")
    for genre, prompt in GENRES:
        branches = stream_gen(prompt, max_tokens=220, n=4)
        corpus[genre] = (prompt, branches)
        hs = sorted(float(t["entropy"]) for b in branches for t in b)
        print(f"  {genre:12s}: N={len(hs):4d} tok | H p50={hs[len(hs)//2]:.2f}b, p95={hs[int(len(hs)*0.95)]:.2f}b")

    # P1: Fork cross-genre, cross-model, and length-scale invariance
    print("\n=== P1: FORK INVARIANCE (self-calibrating z-score + competition ratio) ===")
    for genre, (_, branches) in corpus.items():
        stops, caps = [], 0
        for toks in branches:
            txt, hist, hit = "", [], None
            for idx, tk in enumerate(toks):
                if should_pause_before_fork(txt, idx, 280, tk["entropy"], tk.get("topK"), hist):
                    hit = idx
                    break
                txt += tk["text"]
                hist.append(float(tk["entropy"]))
            if hit is None:
                # Only count as cap if the model actually reached the 220-token ceiling (not natural EOS!)
                if len(toks) >= 220:
                    caps += 1
                stops.append(len(toks))
            else:
                stops.append(hit)
        bad = caps >= 2
        print(f"  {'FAIL' if bad else 'PASS':4s} Fork@280 [{genre:12s}]: stops={stops}, caps={caps}/4")
        if bad:
            counterexamples.append({"property": "P1-Fork-Genre", "finding": f"{genre}: caps={caps}/4, stops={stops}"})

    prose_branches = corpus["fiction"][1] + corpus["dialogue"][1] + corpus["essay"][1]
    for scale_label, scale_val in [("0.5x_sharp_model", 0.5), ("1.0x_inkling", 1.0), ("1.5x_flat_model", 1.5)]:
        stops, caps, floor_pileups = [], 0, 0
        for toks in prose_branches:
            stoks = scale_token_stream(toks, scale_val)
            txt, hist, hit = "", [], None
            for idx, tk in enumerate(stoks):
                if should_pause_before_fork(txt, idx, 280, tk["entropy"], tk.get("topK"), hist):
                    hit = idx
                    break
                txt += tk["text"]
                hist.append(float(tk["entropy"]))
            if hit is None:
                caps += 1
                stops.append(len(stoks))
            else:
                stops.append(hit)
                if hit <= 20:
                    floor_pileups += 1
        bad = caps > 3 or floor_pileups > 6
        print(f"  {'FAIL' if bad else 'PASS':4s} Fork@280 [{scale_label:16s}]: med={statistics.median(stops):5.1f}, caps={caps}/12, near_floor(<=20)={floor_pileups}/12")
        if bad:
            counterexamples.append({"property": "P1-Fork-CrossModel", "finding": f"{scale_label}: caps={caps}/12, floor_pileups={floor_pileups}/12, med={statistics.median(stops):.1f}"})

    length_drift = 0
    for toks in prose_branches:
        def run_for(m: int):
            txt, hist = "", []
            for idx, tk in enumerate(toks[:m]):
                if should_pause_before_fork(txt, idx, m, tk["entropy"], tk.get("topK"), hist):
                    return idx
                txt += tk["text"]
                hist.append(float(tk["entropy"]))
            return None
        s160, s280, s512 = run_for(160), run_for(280), run_for(512)
        if s160 is not None and (s160 != s280 or s280 != s512):
            length_drift += 1
    print(f"  {'FAIL' if length_drift else 'PASS':4s} Fork Length-Scale Invariance (160 vs 280 vs 512): drift={length_drift}/12")
    if length_drift:
        counterexamples.append({"property": "P1-Fork-LengthInvariance", "finding": f"drift={length_drift}/12"})

    # P2: Natural pacing across prose, dialogue quotes (combined prompt+branch), and Python code
    print("\n=== P2: NATURAL PACING (code-aware + quote-balanced across prompt+branch) ===")
    for max_t in [72, 220]:
        for genre, (prompt, branches) in corpus.items():
            stops, caps, unclosed = [], 0, 0
            for toks in branches:
                txt, hit = "", None
                for step, tk in enumerate(toks[:max_t], start=1):
                    txt += tk["text"]
                    if should_stop_pacing(txt, step, max_t, "natural", prompt_text=prompt):
                        hit = (step, txt)
                        break
                if hit is None:
                    # Only count as cap if the branch reached max_t without finishing naturally via EOS
                    if len(toks) >= max_t:
                        caps += 1
                    stops.append(min(max_t, len(toks)))
                else:
                    stops.append(hit[0])
                    if genre == "dialogue" and has_unclosed_quote(prompt + hit[1]):
                        unclosed += 1
            bad = caps >= 2 or unclosed >= 2
            print(f"  {'FAIL' if bad else 'PASS':4s} Natural@{max_t:3d} [{genre:12s}]: stops={stops}, caps={caps}/4, unclosed_quote={unclosed}/4")
            if bad:
                counterexamples.append({"property": f"P2-Natural@{max_t}", "finding": f"{genre}: caps={caps}/4, unclosed_quote={unclosed}/4, stops={stops}"})

    # P3: Calibrated Odds highlight coverage (p < 0.25 soft, p < 0.06 red) + effective choices 2^H
    print("\n=== P3: ODDS HIGHLIGHT DATA-INK RATIO & EFFECTIVE CHOICES (2^H) ===")
    for genre, (_, branches) in corpus.items():
        all_t = [t for b in branches for t in b]
        n_t = len(all_t)
        lit = sum(1 for t in all_t if t["prob"] < 0.25)
        red = sum(1 for t in all_t if t["prob"] < 0.06)
        eff_med = statistics.median(2.0 ** float(t["entropy"]) for t in all_t)
        bad = (lit / n_t) > 0.42 or (red / n_t) > 0.20
        print(f"  {'FAIL' if bad else 'PASS':4s} [{genre:12s}] Odds lit={lit*100/n_t:4.1f}% (red={red*100/n_t:4.1f}%), median effective choices={eff_med:.1f}")
        if bad:
            counterexamples.append({"property": "P3-Odds-DataInk", "finding": f"{genre}: lit={lit*100/n_t:.1f}%, red={red*100/n_t:.1f}%"})

    print(f"\nTOTAL LIVE-MODEL COUNTEREXAMPLES: {len(counterexamples)}")
    for i, c in enumerate(counterexamples, 1):
        print(f"  {i}. [{c['property']}] {c['finding']}")
    return 1 if counterexamples else 0


if __name__ == "__main__":
    raise SystemExit(main())
