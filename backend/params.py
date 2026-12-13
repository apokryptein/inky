"""Shared engine contract, capabilities, and sampling parameters for Inky."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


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
