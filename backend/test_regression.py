"""Regression tests for Inky security hardening and prefix-cache invariants."""

from __future__ import annotations

import asyncio
import os
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

# Prevent model auto-loading during unit tests
os.environ["INKLING_LAZY_LOAD"] = "1"
sys.path.insert(0, str(Path(__file__).parent))

import server  # noqa: E402


async def _asgi_get(app, raw_path: bytes, headers: list[tuple[bytes, bytes]] | None = None):
    """Minimal raw ASGI GET helper that preserves raw paths (e.g. //etc/hosts, %2f)."""
    from urllib.parse import unquote

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": unquote(raw_path.decode("latin1")),
        "raw_path": raw_path,
        "query_string": b"",
        "headers": headers or [],
        "client": ("127.0.0.1", 12345),
        "server": ("127.0.0.1", 8765),
    }
    status_code = 500
    resp_headers: dict[str, str] = {}
    chunks: list[bytes] = []

    sent_body = False
    disconnect = asyncio.Event()

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await disconnect.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
            for k, v in message.get("headers", []):
                resp_headers[k.decode("latin1").lower()] = v.decode("latin1")
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))
            if not message.get("more_body", False):
                disconnect.set()

    await app(scope, receive, send)
    return status_code, resp_headers, b"".join(chunks)


class TestSecurityRegression(unittest.TestCase):
    def test_serve_spa_blocks_absolute_and_traversal_paths(self):
        if not server.FRONTEND_DIST.exists():
            self.skipTest("frontend/dist not built")

        index_bytes = (server.FRONTEND_DIST / "index.html").read_bytes()

        for raw_path in (
            b"//etc/hosts",
            b"///etc/hosts",
            b"/..%2f..%2fREADME.md",
            b"/../../README.md",
            b"/../package.json",
            b"/%2e%2e/%2e%2e/README.md",
        ):
            status, _, body = asyncio.run(_asgi_get(server.app, raw_path))
            self.assertEqual(status, 200, f"Unexpected status for {raw_path!r}")
            self.assertEqual(
                body,
                index_bytes,
                f"Path traversal escaped dist/ for {raw_path!r}",
            )

    def test_serve_spa_still_serves_valid_dist_file(self):
        if not server.FRONTEND_DIST.exists():
            self.skipTest("frontend/dist not built")
        manifest = server.FRONTEND_DIST / "manifest.webmanifest"
        if not manifest.exists():
            self.skipTest("manifest.webmanifest not in dist")

        status, _, body = asyncio.run(_asgi_get(server.app, b"/manifest.webmanifest"))
        self.assertEqual(status, 200)
        self.assertEqual(body, manifest.read_bytes())

    def test_no_wildcard_cors_headers(self):
        status, headers, _ = asyncio.run(
            _asgi_get(
                server.app,
                b"/api/status",
                headers=[(b"origin", b"https://evil.example")],
            )
        )
        self.assertEqual(status, 200)
        self.assertNotIn("access-control-allow-origin", headers)
        self.assertNotIn("access-control-allow-credentials", headers)


class _FakeSingleCache:
    """Tracks the exact sequence of tokens ingested by a single cache slot."""

    def __init__(self, tokens: list[int] | None = None):
        self.tokens = list(tokens or [])

    @property
    def state(self):
        return self.tokens

    @classmethod
    def from_state(cls, state):
        return cls(list(state))

    @classmethod
    def merge(cls, caches):
        return _FakeBatchCache([list(c.tokens) for c in caches])


class _FakeBatchCache:
    def __init__(self, slot_tokens: list[list[int]]):
        self.slot_tokens = slot_tokens

    def extract(self, idx: int) -> _FakeSingleCache:
        return _FakeSingleCache(list(self.slot_tokens[idx]))


class TestBatchedEarlyFinishCacheInvariant(unittest.TestCase):
    def test_early_finished_branch_cache_matches_its_exact_tokens(self):
        import engine as eng_mod

        class FakeTokenizer:
            eos_token_id = 2

            def encode(self, text: str, add_special_tokens: bool = False):
                return [10, 11]

            def decode(self, ids: list[int]):
                return "".join(f"t{i}" for i in ids)

        class FakeModel:
            class args:
                class text:
                    loop_config = {"num_passes": 3}

            def __call__(self, x, cache):
                # Record ingested token IDs in each cache slot
                arr = x.tolist()
                batch_size = len(arr)
                if isinstance(cache[0], _FakeBatchCache):
                    for bi in range(batch_size):
                        cache[0].slot_tokens[bi].extend(arr[bi])
                else:
                    cache[0].tokens.extend(arr[0])

                # Return deterministic logits:
                # Branch 0 emits EOS (2) on step 2 (after ingesting 1 generated token)
                # Branch 1 continues emitting token 5 until max_tokens
                import mlx.core as mx

                vocab = 16
                rows = []
                for bi in range(batch_size):
                    row = [-10.0] * vocab
                    if bi == 0 and len(cache[0].slot_tokens[bi]) >= 3:
                        row[2] = 10.0  # EOS early!
                    else:
                        row[5] = 10.0
                    rows.append(row)
                return mx.array(rows, dtype=mx.float32)[:, None, :]

        e = eng_mod.InklingLoomEngine()
        e.status = "ready"
        e.model = FakeModel()
        e.tokenizer = FakeTokenizer()
        e.bos_token_id = 1

        import mlx.core as mx

        init_lp = mx.array([-10.0] * 16, dtype=mx.float32)
        init_lp = init_lp - mx.logsumexp(init_lp)
        # Force deterministic first token = 4 on both branches via greedy temperature=0
        init_rows = [-10.0] * 16
        init_rows[4] = 10.0
        init_lp = mx.array(init_rows, dtype=mx.float32)
        init_lp = init_lp - mx.logsumexp(init_lp)

        parent_cache = [_FakeSingleCache([1, 10, 11])]

        with (
            mock.patch.object(
                e,
                "_eval_last_token_logits",
                return_value=(init_lp, parent_cache, 0, 1.0),
            ),
            mock.patch.object(eng_mod.mx, "eval", return_value=None),
            mock.patch.object(eng_mod.mx, "clear_cache", return_value=None),
        ):
            params = eng_mod.SampleParams(n=2, max_tokens=6, temperature=0.0)
            events = list(e.generate_branches_stream("hi", params, threading.Event()))

        self.assertTrue(any(ev.get("type") == "done" for ev in events))

        # CRITICAL INVARIANT: Every cached entry's actual ingested token sequence
        # MUST exactly equal the token tuple key under which it was stored!
        self.assertGreaterEqual(len(e.prefix_cache._store), 2)
        for (_, key_tokens), cached_list in e.prefix_cache._store.items():
            ingested = tuple(cached_list[0].tokens)
            self.assertEqual(
                ingested,
                key_tokens,
                f"Corrupted cache: stored under {key_tokens} but cache actually ingested {ingested}",
            )


if __name__ == "__main__":
    unittest.main()
