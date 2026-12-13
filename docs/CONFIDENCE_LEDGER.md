# Inky Confidence Ledger

This ledger tracks what is **verified by automated physics, real-model corpora, and cross-engine checks**, what has **known minor sharp edges**, and what remains **untested without physical hardware**. It exists so we never mistake passing a narrow checklist for shipping solid software.

---

## 1. Verified (Automated Invariants + Real-Model Corpora + Cross-Engine Audits)

### Backend Boundary & Engine Suite (`backend/tests/` — 16/16 passing, ~2.1s)
- **Static security & CORS (`test_http_api.py`)**: Path traversal (`//etc/hosts`, `/..%2f..%2fREADME.md`), unknown `/api/*` returning `404` instead of SPA fallback, and zero wildcard CORS headers.
- **Tree CRUD & capability contract (`test_http_api.py`)**: Safe tree ID sanitization, create/read/update/delete lifecycle, and MLX vs. HTTP capability gating.
- **Semantic & Entropix pacing (`test_http_api.py`)**: `Natural` mode ignores abbreviations (`Dr.`, `Mr.`, `Mrs.`, `e.g.`, `i.e.`, `St.`, `Capt.`), skips ellipses (`...`), allows closing quotes/brackets after sentence terminators, and stops cleanly on sentence/paragraph boundaries; **pre-commit `Fork` mode** (`should_pause_before_fork`) skips syntactic glue (`the`/`a`/`his`) and mid-word splits, pausing cleanly *in front of* genuine multi-way content crossroads; `Exact` mode runs to the token budget.
- **MLX Metal batched invariants (`test_mlx_invariants.py`)**: Early-finished branch prefix caches snapshot the exact tokens ingested before finish (never poisoned by later sibling steps); raw stream detokenizer preserves leading spaces and multi-byte UTF-8.
- **OpenAI `/v1/completions` engine (`test_openai_engine.py`)**: Model auto-detection, Bearer auth, OpenAI dict & `llama-server` list logprob normalization, parallel SSE streaming, forced first-token text, and explicit `NotImplementedError` on unsupported loop endpoints.

### Real-Model Empirical Benchmarks (`Inkling-2-Mini-Base` on Apple Silicon MLX)
- **Live 5-Genre Pacing Corpus (20 real branches across literary fiction, terse dialogue, technical essay, poetry, and action cliffhangers)**:
  - **`Natural` mode**: `median = 40.0 tok` (`min = 21`, `max = 63`), `1/20` EOS/cap, organic literary sentence & paragraph endings across every genre.
  - **`Fork` mode (empirical bug caught & fixed)**: Initial post-commit `Fork` (`H >= 2.2`) stopped *after* choosing the high-entropy token—leaving the cursor facing 93–99% deterministic next words (`"I'll tell"` → `" you" 99.1%`) with `10/20` syntactic noise stops. Switching to pre-commit `should_pause_before_fork` calibrated to real base-model entropy (`H >= 4.0`, `top1 <= 0.38`, `top2 >= 0.08`, content-word filter) raised substantive creative crossroads from **10/20 → 19/20** (with the 20th a clean `\n\n` paragraph boundary, `0` subword cuts, `0` cap hits—e.g. `"...he held a small, "` → `leather 21% / brass 17% / worn 10%`).
- **Live Inspect EQ Fidelity (10 real prompts across locked-in, mid-entropy, and open scenes)**:
  - Empirical audit caught a severe `loop_alpha = +0.6` error (`0.438` mean TVD, `8/10` top-3 rank flips) caused by synthetic `-6.0` fallback logprobs when a Pass-3 candidate fell outside Pass-1's top-12.
  - **Fixed at the source**: `probe_next_tokens` now attaches each candidate's **exact full-vocabulary `p1Logprob`** directly from Pass 1 on GPU, Inspect raises default probe depth `topK: 10 → 32` (capturing `80.0%` mean / `64.1%` min raw mass vs. `71.2%` / `45.9%` at top-12), and displays an honest `"Other words (long tail)"` mass line when `tailMass > 3%`.

### Adversarial 8-Journey Playwright Video + Physics Suite (`frontend/e2e/falsify.mjs` — 20/20 passing)
Runs against a production `vite preview` build across **Desktop (`1280×800`, MLX Looped)**, **Tablet (`820×900`, HTTP Standard)**, and **Touch Phone (`390×780`, `hasTouch: true`)** on a **60-node stress tree**, recording `.webm` video and `ffmpeg` contact-sheet filmstrips:

| Journey | Invariant Checked | Baseline (Before) | Verified (After) |
| --- | --- | --- | --- |
| **J2 Write** | Multiline `+ Add text` turn + `⌘Z` undo + parallel stream with `stopMode=natural` | Pass | Pass (`stopMode=natural`) |
| **J3 Fork** | Token alternatives popover stays strictly inside viewport (portaled to `document.body`) | Caught regression (`x+w=1366 > 1280`) | Pass (`rect=(837,154,310x183)`) |
| **J4 Touch** | 1:1 finger-tracked sibling swipe with live incoming neighbor peek + diagonal scroll lock + short-swipe cancel | **FAIL** (`midTx=-44.8px`, `neighborPeek=false`) | **PASS** (`midTx=-160.0px`, `neighborPeek=true`, `1 of 3 → 2 of 3`) |
| **J5 Map** | Pointer-anchored wheel zoom (`0ms` transform) + drag pan `rAF` smoothness + zero camera jump on node select + generous hit pads | **FAIL** (`dur=0.22s`, `driftOnSelect=111.3px`, `hitPads=0`) | **PASS** (`dur=0s`, `anchorErr=0.1px`, `driftOnSelect=0.0px`, `rAF_p95=16.8ms`, `hitPads=64`) |
| **J6 Lookahead** | Hovering Lookahead candidates previews inline with zero branch-dock vertical shift | Pass | Pass (`dockDeltaY=0.0px`) |
| **J7 Inspect** | Smart Fork Tree collapses trivial `>=82%`/whitespace chains; live 60fps `Temperature`, `Min-P`, and `Loop Strength` EQ update with **0 extra network calls**; HTTP Standard hides loop race & keeps live sampler EQ | **FAIL** (uncollapsed chains, non-live dials, HTTP missing EQ) | **PASS** (`"␣captain's 84% → ␣cabin 44%"`, `extraProbe=0`, `changed=true`) |
| **J8 Scale & Mobile** | Clean `/` search on 60-node tree, zero horizontal overflow (`390/390`) on Map & Inspect, mobile touch targets (`>=34px`), zero console/page errors | **FAIL** (`tiny=[26x22, 32x26, 140x25]`) | **PASS** (`tiny=[]`, `390/390`, `errors=0`) |

### 150-Node Real-Prose Map & Real Safari WebKit (`webkit-2336`) Audits
- **150-Node Map Scale & Semantic Zoom**: Switching to a 150-node branching story takes `28ms` with locked 60fps drag pan (`rAF p50 = 16.7ms, p95 = 16.8ms, max = 16.8ms`). Visual audit caught anonymous gray bars at `0.76×`/`2.19×` zoom (and a CSS var fallback bug on mid-zoom pills); pure-SVG **Semantic Zoom** now keeps `0.27×` bird's-eye clean, reveals crisp `--bg-card` micro-pills at `>= 0.72×`, and renders multi-line wrapped prose right inside each bar at `>= 1.25×` with zero neighbor overlap.
- **Real Safari WebKit Engine (`webkit-2336`, Desktop `1280×800` + Mobile `390×780`, `isMobile + hasTouch`)**: Verified zero console/page errors, `390/390` overflow across Write/Map/Inspect, `navBottom=780`, live 1:1 touch sibling swipe (`pager 2 of 2 → 1 of 2`, `hasPeek=true`, `midTx=-160px`), Desktop Popover viewport containment, and fixed a defensive `Array.isArray(cone?.children)` guard uncovered during the WebKit run.

### Visual Matrix Inspection (`/?gallery=1`)
- Verified `Inspect` and `Transport Bar` across all 6 themes (**Braun**, **Paper**, **HyperCard**, **Blueprint**, **Phosphor**, **NERV**) at 2× DPR.

---

## 2. Known Minor Sharp Edges

- **High-temperature (`>1.5`) long-tail truncation in live EQ**: Raising Inspect's probe to `topK=32` captures `80%` mean mass (`64–99.5%`) and surfaces the remaining tail honestly, though tokens ranked `#33+` still cannot appear as individual rows when scrubbing `T > 1.5` without re-probing.
- **Native mobile scrollbar chrome in `HyperCard`**: Horizontal branch carousels in the 1-bit `HyperCard` theme can render a visible scrollbar track during momentum scrolls on some WebViews.
- **Safari proprietary trackpad `gesturechange`**: Desktop wheel/trackpad pinch (`ctrlKey + wheel`) and 2-finger touch pinch are pointer-anchored and verified; macOS Safari's non-standard `gesturechange` event falls back to wheel zoom rather than binding proprietary Safari gesture listeners.

---

## 3. Untested Without Physical Hardware (Honest Unknowns)

- **Physical iOS device over Wi-Fi / Tailscale**: WebKit (`webkit-2336`) validates Safari's real layout, SVG, and touch-event engine, but physical capacitive touch jitter, iOS Safari dynamic address-bar collapse/expand during vertical+horizontal swipes, and Dynamic Island / home-indicator safe-area ergonomics still warrant a quick thumb check on an actual iPhone.
- **Live NVIDIA / CUDA / Windows `llama-server` & `vLLM` runs**: The OpenAI-compatible HTTP/SSE engine (`backend/engine_openai.py`) is verified end-to-end against a deterministic local mock server covering both OpenAI dict and `llama.cpp` list logprob shapes plus `Natural`/`Fork`/`Exact` pacing, but has not yet been smoke-tested on a live CUDA GPU with real `llama-server` / `vLLM` streaming latency and tokenizer quirks.
