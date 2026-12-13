"""Boundary tests for OpenAICompletionsEngine against a real local mock HTTP/SSE server."""

from __future__ import annotations

import json
import math
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from engine_openai import OpenAICompletionsEngine, _normalize_top_logprobs  # noqa: E402
from params import SampleParams  # noqa: E402


class _MockCompletionsHandler(BaseHTTPRequestHandler):
    """Minimal mock server implementing GET /v1/models and POST /v1/completions (JSON + SSE)."""

    received_auth: list[str | None] = []
    received_prompts: list[str] = []
    use_llama_list_format: bool = False

    def log_message(self, format, *args):  # noqa: A002
        return  # Keep test output clean

    def do_GET(self):
        if self.path == "/v1/models":
            self.received_auth.append(self.headers.get("Authorization"))
            payload = {"data": [{"id": "mock-llama-base"}]}
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        self.send_error(404)

    def do_POST(self):
        if self.path != "/v1/completions":
            self.send_error(404)
            return

        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        self.received_prompts.append(body.get("prompt", ""))

        top_lp_obj = (
            [
                {"token": " dark", "logprob": math.log(0.6)},
                {"token": " bright", "logprob": math.log(0.3)},
                {"token": " cold", "logprob": math.log(0.1)},
            ]
            if self.use_llama_list_format
            else {
                " dark": math.log(0.6),
                " bright": math.log(0.3),
                " cold": math.log(0.1),
            }
        )

        if body.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            tokens = [" dark", " sky"]
            max_toks = int(body.get("max_tokens", 2))
            for idx, tok in enumerate(tokens[:max_toks]):
                chunk = {
                    "choices": [
                        {
                            "text": tok,
                            "finish_reason": "length" if idx == min(len(tokens), max_toks) - 1 else None,
                            "logprobs": {
                                "tokens": [tok],
                                "token_logprobs": [math.log(0.6)],
                                "top_logprobs": [top_lp_obj],
                            },
                        }
                    ]
                }
                self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode("utf-8"))
                self.wfile.flush()
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
            return

        payload = {
            "choices": [
                {
                    "text": " dark sky",
                    "finish_reason": "length",
                    "logprobs": {
                        "tokens": [" dark", " sky"],
                        "token_logprobs": [math.log(0.6), math.log(0.5)],
                        "top_logprobs": [top_lp_obj, top_lp_obj],
                    },
                }
            ]
        }
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class TestOpenAICompletionsEngine(unittest.TestCase):
    def setUp(self):
        _MockCompletionsHandler.received_auth = []
        _MockCompletionsHandler.received_prompts = []
        _MockCompletionsHandler.use_llama_list_format = False
        try:
            self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _MockCompletionsHandler)
        except PermissionError:
            self.skipTest("Localhost socket binding disallowed in restricted sandbox")
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.api_base = f"http://127.0.0.1:{self.port}/v1"

    def tearDown(self):
        if hasattr(self, "httpd"):
            self.httpd.shutdown()
            self.httpd.server_close()

    def test_load_model_autodetects_model_and_sends_auth(self):
        eng = OpenAICompletionsEngine(api_base=self.api_base, api_key="secret-token")
        eng.load_model()
        status = eng.get_status()
        self.assertEqual(status["status"], "ready")
        self.assertEqual(status["modelId"], "mock-llama-base")
        self.assertEqual(status["backend"], "openai-http")
        self.assertFalse(status["capabilities"]["loopControl"])
        self.assertIn("Bearer secret-token", _MockCompletionsHandler.received_auth)

    def test_probe_handles_both_openai_dict_and_llama_list_logprobs(self):
        eng = OpenAICompletionsEngine(api_base=self.api_base, model_id="mock-llama-base")
        eng.status = "ready"

        res_dict = eng.probe_next_tokens("The night was", top_k=5, loop_lens=False)
        self.assertEqual(res_dict["topK"][0]["text"], " dark")
        self.assertAlmostEqual(res_dict["topK"][0]["prob"], 0.6, places=2)
        self.assertGreater(res_dict["entropy"], 0.5)

        _MockCompletionsHandler.use_llama_list_format = True
        res_list = eng.probe_next_tokens("The night was", top_k=5, loop_lens=True)
        self.assertIn("passes", res_list)
        self.assertEqual(len(res_list["passes"]), 1)
        self.assertEqual(res_list["passes"][0]["topK"][0]["text"], " dark")

    def test_parallel_streaming_and_forced_first_token_text(self):
        eng = OpenAICompletionsEngine(api_base=self.api_base, model_id="mock-llama-base")
        eng.status = "ready"

        params = SampleParams(
            n=2,
            max_tokens=3,
            temperature=0.8,
            forced_first_token_text=" silver",
        )
        events = list(eng.generate_branches_stream("Under the", params, threading.Event()))
        types = [ev["type"] for ev in events]
        self.assertEqual(types[0], "meta")
        self.assertEqual(types[-1], "done")

        step_items = [it for ev in events if ev["type"] == "step" for it in ev["items"]]
        b0_text = "".join(it["text"] for it in step_items if it["branchIndex"] == 0)
        b1_text = "".join(it["text"] for it in step_items if it["branchIndex"] == 1)
        self.assertEqual(b0_text, " silver dark sky")
        self.assertEqual(b1_text, " silver dark sky")
        self.assertTrue(all(p == "Under the silver" for p in _MockCompletionsHandler.received_prompts))

    def test_horizon_cone_and_loop_diff_not_implemented(self):
        eng = OpenAICompletionsEngine(api_base=self.api_base, model_id="mock-llama-base")
        eng.status = "ready"

        horizon = eng.compute_horizon("Under the", k=2, rollout_tokens=2)
        self.assertEqual(len(horizon["items"]), 2)
        self.assertIsNone(horizon["klBits"])

        cone = eng.compute_cone("Under the", depth=2, max_children=2)
        self.assertGreaterEqual(len(cone["children"]), 1)

        with self.assertRaises(NotImplementedError):
            eng.compute_loop_diff("Under the", [1, 2])


class TestLogprobsNormalizationUnit(unittest.TestCase):
    def test_normalize_top_logprobs_deduplicates_and_sorts(self):
        raw = [
            {"token": " b", "logprob": -2.0},
            {"token": " a", "logprob": -0.5},
            {"token": " a", "logprob": -0.5},
        ]
        out = _normalize_top_logprobs(raw, " a", -0.5, top_k=5)
        self.assertEqual([x["text"] for x in out], [" a", " b"])


if __name__ == "__main__":
    unittest.main()
