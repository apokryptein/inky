"""Shared engine contract, capabilities, and sampling parameters for Inky."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import math
import re
from typing import Any


_ABBREV_RE = re.compile(
    r"(?:^|[\s(\"'“‘])(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|No|Capt|Lt|Gen|Col|Sgt|Rev|Hon|vs|etc|e\.g|i\.e|[A-Z])\.$"
)
_SENTENCE_END_RE = re.compile(r"[.!?][\"”’'\)\]]*$")
_FORK_STOPWORDS = frozenset(
    {
        "the", "a", "an", "to", "of", "in", "on", "at", "for", "with", "and", "or", "but",
        "that", "this", "is", "was", "were", "be", "been", "it", "as", "by", "from", "into",
        "his", "her", "their", "my", "our", "your", "he", "she", "they", "we", "i", "you",
        "who", "which", "when", "where", "while", "if", "not", "so", "up", "out", "about",
        ",", ".", ";", ":", "—", "-", "?", "!", '"', "'", "“", "”", "’", "",
    }
)


def should_pause_before_fork(
    text_so_far: str,
    token_count: int,
    max_tokens: int,
    entropy_bits: float | None = None,
    top_candidates: list[dict[str, Any]] | None = None,
) -> str | None:
    """Entropix-style pre-commit crossroads check.

    Evaluated BEFORE committing the next token so the user's cursor lands right
    in front of a genuine, rare (~p96+) multi-way content choice rather than
    piling up on a percentage floor.
    """
    # Fixed small floor regardless of max_tokens (raising Length to 280 raises the
    # safety ceiling; it must NOT suppress real forks for the first 70 tokens).
    min_fork = min(16, max(4, max_tokens // 4))
    if token_count < min_fork:
        return None

    # Calibrated on 3,520 real Inkling-2-Mini-Base tokens (p95=6.16b, p98=7.11b):
    # only pause at genuinely wide-open decision points, not ordinary content words.
    if entropy_bits is None or entropy_bits < 6.4:
        return None

    raw_cands = [c for c in (top_candidates or []) if float(c.get("prob", 0.0)) > 1e-6]
    # Filter out bare-space / bare-newline tokenizer splits when evaluating word competition
    word_cands = [c for c in raw_cands if str(c.get("text", "")).strip()]
    if len(word_cands) < 2:
        return None

    top1 = float(word_cands[0].get("prob", 0.0))
    top2 = float(word_cands[1].get("prob", 0.0))
    if top1 > 0.28 or top2 < 0.05:
        return None

    # Avoid stopping mid-word: either text_so_far ends on whitespace/punctuation
    # or the top candidates start cleanly with a word/punctuation boundary.
    if text_so_far and text_so_far[-1].isalnum():
        boundary_ok = all(
            str(c.get("text", "")).startswith((" ", "\n", "\t", ".", ",", ";", ":", "?", "!", '"', "'", "—", "-"))
            for c in raw_cands[:2]
        )
        if not boundary_ok:
            return None

    # Prefer substantive story crossroads over syntactic glue ("the" / "a" / ",")
    top3_words = [str(c.get("text", "")).strip().lower() for c in word_cands[:3]]
    content_hits = sum(1 for w in top3_words if w not in _FORK_STOPWORDS and len(w) >= 2)
    if content_hits < 2:
        return None

    return "fork"


def should_stop_pacing(
    text: str,
    token_count: int,
    max_tokens: int,
    stop_mode: str,
    entropy_bits: float | None = None,
    top_probs: list[float] | None = None,
) -> str | None:
    """Decide whether a branch should stop early for structural or Entropix pacing.

    Returns finish reason ("natural" | "fork") or None to keep generating.
    """
    mode = (stop_mode or "exact").strip().lower()
    if mode == "exact" or token_count <= 0:
        return None

    if mode == "natural":
        min_para = max(14, int(max_tokens * 0.28))
        min_sent = max(18, int(max_tokens * 0.58))

        # Clean paragraph break once past minimum beat length
        if token_count >= min_para and text.rstrip(" \t").endswith("\n\n"):
            return "natural"

        # Clean sentence ending once approaching target scale
        if token_count >= min_sent:
            stripped = text.rstrip(" \t")
            if stripped and _SENTENCE_END_RE.search(stripped):
                # Ignore ellipses (...), decimals (3.5), and common abbreviations (Dr., Mr., etc.)
                core = stripped.rstrip("\"'”’)]")
                if core.endswith(".."):
                    return None
                if _ABBREV_RE.search(core):
                    return None
                return "natural"
        return None

    if mode == "fork":
        min_fork = max(14, int(max_tokens * 0.25))
        if token_count < min_fork:
            return None
        # Paragraph break is also a natural fork point
        if text.rstrip(" \t").endswith("\n\n"):
            return "fork"
        # Entropix-style crossroads: high entropy + real competition (or high varentropy)
        if entropy_bits is not None and entropy_bits >= 3.35:
            probs = [p for p in (top_probs or []) if p > 1e-6]
            top1 = probs[0] if probs else 0.0
            if top1 < 0.52:
                # Require either substantial competition (top2 >= 0.14) or elevated varentropy
                top2 = probs[1] if len(probs) > 1 else 0.0
                if top2 >= 0.14:
                    return "fork"
                if probs:
                    surps = [-math.log2(p) for p in probs]
                    mean_s = sum(p * s for p, s in zip(probs, surps)) / max(1e-6, sum(probs))
                    varentropy = sum(p * (s - mean_s) ** 2 for p, s in zip(probs, surps)) / max(1e-6, sum(probs))
                    if varentropy >= 1.25:
                        return "fork"
        return None

    return None


@dataclass(frozen=True)
class BackendCapabilities:
    """Explicit feature flags advertised by an inference backend via /api/status."""

    logprobs: bool = True
    loopControl: bool = False
    forcedFirstToken: bool = False
    prefixCache: bool = False

    def to_dict(self) -> dict[str, bool]:
        return asdict(self)


@dataclass
class SampleParams:
    n: int = 4
    max_tokens: int = 96
    temperature: float = 0.85
    top_p: float = 0.95
    min_p: float = 0.03
    top_k: int = 0
    repetition_penalty: float = 1.0
    top_logprobs: int = 10
    num_passes: int = 3
    loop_alpha: float = 0.0
    stop_strings: list[str] = field(default_factory=list)
    stop_mode: str = "natural"  # "natural" | "fork" | "exact"
    seed: int | None = None
    forced_first_token_id: int | None = None
    forced_first_token_text: str | None = None
    prepend_bos: bool = True


class NullPrefixCache:
    """No-op cache facade for remote/HTTP backends that manage caching server-side."""

    def clear(self) -> None:
        return None

    def __len__(self) -> int:
        return 0

    def total_bytes(self) -> int:
        return 0
