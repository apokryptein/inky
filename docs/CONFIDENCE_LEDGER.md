# Inky Confidence Ledger

This ledger tracks what is **verified by automated physics & boundary invariants**, what has **known minor sharp edges**, and what remains **untested without physical hardware**. It exists so we never mistake passing a narrow checklist for shipping solid software.

---

## 1. Verified (Automated Invariants + Video Filmstrip Review)

### Backend Boundary & Engine Suite (`backend/tests/` — 15/15 passing, ~2.1s)
- **Static security & CORS (`test_http_api.py`)**: Path traversal (`//etc/hosts`, `/..%2f..%2fREADME.md`), unknown `/api/*` returning `404` instead of SPA fallback, and zero wildcard CORS headers.
- **Tree CRUD & capability contract (`test_http_api.py`)**: Safe tree ID sanitization, create/read/update/delete lifecycle, and MLX vs. HTTP capability gating.
- **Semantic & Entropix pacing (`test_http_api.py`)**: `Natural` mode ignores abbreviations (`Dr.`, `Mr.`, `Mrs.`, `e.g.`, `i.e.`, `St.`, `Capt.`), skips ellipses (`...`), allows closing quotes/brackets after sentence terminators, and stops cleanly on sentence/paragraph boundaries; `Fork` mode skips locked-in tokens and pauses at high-entropy / high-varentropy crossroads; `Exact` mode always runs to the token budget.
- **MLX Metal batched invariants (`test_mlx_invariants.py`)**: Early-finished branch prefix caches snapshot the exact tokens ingested before finish (never poisoned by later sibling steps); raw stream detokenizer preserves leading spaces and multi-byte UTF-8.
- **OpenAI `/v1/completions` engine (`test_openai_engine.py`)**: Model auto-detection, Bearer auth, OpenAI dict & `llama-server` list logprob normalization, parallel SSE streaming, forced first-token text, and explicit `NotImplementedError` on unsupported loop endpoints.

### Adversarial 8-Journey Playwright Video + Physics Suite (`frontend/e2e/falsify.mjs` — 20/20 passing)
Runs against a production `vite preview` build with mocked `/api/*` across **Desktop (`1280×800`, MLX Looped)**, **Tablet (`820×900`, HTTP Standard)**, and **Touch Phone (`390×780`, `hasTouch: true`)** on a **60-node stress tree**, recording `.webm` video and `ffmpeg` contact-sheet filmstrips:

| Journey | Invariant Checked | Baseline (Before) | Verified (After) |
| --- | --- | --- | --- |
| **J2 Write** | Multiline `+ Add text` turn + `⌘Z` undo + parallel stream with `stopMode=natural` | Pass | Pass (`stopMode=natural`) |
| **J3 Fork** | Token alternatives popover stays strictly inside viewport (portaled to `document.body`) | Pass / Caught regression (`x+w=1366 > 1280` under transformed ancestor) | Pass (`rect=(837,154,310x183)`) |
| **J4 Touch** | 1:1 finger-tracked sibling swipe with live incoming neighbor peek + diagonal scroll lock + short-swipe cancel | **FAIL** (`midTx=-44.8px`, `neighborPeek=false`) | **PASS** (`midTx=-160.0px`, `neighborPeek=true`, `1 of 3 → 2 of 3`) |
| **J5 Map** | Pointer-anchored wheel zoom (`0ms` transform transition) + drag pan `rAF` smoothness + zero camera jump on node select + generous hit pads | **FAIL** (`dur=0.22s`, `driftOnSelect=111.3px`, `hitPads=0`) | **PASS** (`dur=0s`, `anchorErr=0.1px`, `driftOnSelect=0.0px`, `rAF_p95=16.7ms`, `hitPads=64`) |
| **J6 Lookahead** | Hovering Lookahead candidates previews inline with zero branch-dock vertical shift | Pass | Pass (`dockDeltaY=0.0px`) |
| **J7 Inspect** | Smart Fork Tree collapses trivial `>=82%`/whitespace single-child chains; live 60fps `Temperature`, `Min-P`, and `Loop Strength` EQ update with **0 extra network calls**; HTTP Standard hides loop race & keeps live sampler EQ | **FAIL** (uncollapsed `"␣ captain 's"`, non-live dials, HTTP missing live EQ) | **PASS** (`"␣captain's 84% → ␣cabin 44%"`, `extraProbe=0`, `changed=true`) |
| **J8 Scale & Mobile** | Clean `/` search on 60-node tree, zero horizontal overflow (`390/390`) on Map & Inspect, adequate mobile topbar touch targets (`>=34px`), zero console/page errors | **FAIL** (`tiny=[26x22, 32x26, 140x25]`) | **PASS** (`tiny=[]`, `390/390`, `errors=0`) |

### Visual Matrix Inspection (`/?gallery=1`)
- Verified `Inspect` and `Transport Bar` across all 6 themes (**Braun**, **Paper**, **HyperCard**, **Blueprint**, **Phosphor**, **NERV**) at 2× DPR.
- Visually audited desktop and mobile motion filmstrips (catching and fixing a brief false `"Locked in"` pill during initial Inspect loading).

---

## 2. Known Minor Sharp Edges

- **Live `Temperature` & `Loop Strength` EQ approximation**: In **Inspect**, the 60fps client-side spectrum operates over the server's returned top-12 logprobs per pass (`top_k=12`) rather than the full model vocabulary (~128k tokens). For realistic temperatures (`0.2–1.4`) and reasonable `Min-P` cutoffs this is visually faithful to the model's real sampling mass, though extreme high temperatures (`>1.6`) cannot show long-tail tokens outside the top 12 without re-probing.
- **Native mobile scrollbar chrome in `HyperCard`**: On Chromium/iOS webviews, horizontal branch carousels in the 1-bit `HyperCard` theme can render a visible thick scrollbar track during momentum scrolls.
- **Full-page Map drag vs. browser pinch**: Desktop wheel/trackpad pinch (`ctrlKey + wheel`) and 2-finger touch pinch are pointer-anchored and verified in Chromium; subtle differences in macOS Safari gesture events (`gesturechange`) are handled via wheel fallback rather than proprietary Safari gesture APIs.

---

## 3. Untested Without Physical Hardware (Honest Unknowns)

- **Physical iOS Safari / Standalone PWA feel**: Touch physics were verified in headless Chromium touch emulation (`390×780`, `hasTouch: true`), not on a physical iPhone over Wi-Fi/Tailscale. Real iOS rubber-band overscroll, Dynamic Island / home-indicator safe areas, and Safari's dynamic address-bar resize during touch swipe still warrant a quick physical thumb check.
- **Live NVIDIA / CUDA / Windows `llama-server` & `vLLM` runs**: The OpenAI-compatible HTTP/SSE engine (`backend/engine_openai.py`) is verified end-to-end against a deterministic local mock server covering both OpenAI dict and `llama.cpp` list logprob shapes, plus `Natural`/`Fork`/`Exact` pacing unit tests, but has not yet been smoke-tested on a live CUDA box with real `llama-server` / `vLLM` streaming latency and tokenizer edge cases.
- **Long-session memory & 300+ node trees**: Tested up to a 60-node stress tree with 60fps `rAF` (`p95 = 16.7ms`); very large multi-hundred-node novels have not yet been benchmarked for SVG Map layout cost.
