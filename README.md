# Inky

**A local branching writing studio & loop-pass loom for base models on Apple Silicon.**

Built natively on [MLX](https://github.com/ml-explore/mlx) for Thinking Machines Lab's [`Inkling-2-Mini-Base`](https://huggingface.co/thinkingmachines/Inkling-2-Mini-Base) (26.4B total / 5.4B active, 3×-looped MoE base model). Inky combines calm, continuous prose editing with GPU-batched parallel branching, prefix-cached KV reuse, click-any-word token alternatives, live lookahead corridors, and first-class controls for looped-layer inference.

![Inky in Braun theme — vertical tree Map, continuous prose, bottom-docked Branches, and Lookahead](docs/screenshots/hero-braun.png)

---

## Highlights

- **Continuous Prose + Docked Branches** — Write and read cleanly down the spine of your document while parallel continuations stay predictably anchored in a resizable bottom dock (no layout jumping when previewing lookaheads).
- **1:1 Vertical Tree Map** — Time flows down (`↑/↓`), branches fan left-to-right (`←/→`), mirroring the docked `Branches` cards 1:1 with bidirectional hover sync. Stretch the Map sidebar past `250px` to unlock pan/zoom and a live preview bar right beside your writing.
- **Click-Any-Word Alternatives** — Click any generated token to inspect its top-K probability distribution and fork a new branch from that exact word. Toggle **Odds** or **Loops** highlights (or hold `⌥ Option` to peek) to see where the model was uncertain or where 3× looping changed its mind.
- **Live Lookahead Corridors** — Open the **Lookahead** rail (`]`) to preview multi-token continuations inline before committing. Hovering previews directly in your text; clicking branches immediately.
- **Inspect Mode (`I`) — Built for Looped Models** — Explore a recursive next-word **Probability Tree**, watch next-token entropy collapse across **Loop Passes (`1 → 2 → 3`)**, tune contrastive **Loop Strength**, or run a side-by-side **Compare Loop Passes (`1× / 2× / 3× / 4×`)** race.
- **Fast Local MLX Engine** — Single-GPU-worker prefix-shared KV+Conv cache (`PrefixCacheStore`), GPU-batched sibling streaming (~65–85 tok/s aggregate across 4 branches on M4 Max), and lossless raw token streaming.
- **macOS HIG Ergonomics** — Persistent draggable splitters, right-click (and mobile long-press) context menus, 40-step Undo/Redo (`⌘Z` / `⇧⌘Z`), `⌘K` command palette, optional tactile audio feedback, and JSON document export/import.
- **6 Real-World Design Systems** — **Braun** *(Industrial Hardware)*, **Paper** *(Archival Letterpress)*, **HyperCard** *(1-Bit Mac System 7)*, **Blueprint** *(Architectural Cyanotype)*, **Phosphor** *(P1 Green CRT)*, and **NERV** *(MAGI Tactical HUD)*.
- **Mobile & Tablet Thin Client** — Run the model on your Mac and weave from an iPad or iPhone over LAN or Tailscale, with a thumb-zone bottom bar, swipeable branch cards, touch bottom sheets, pinch-zoom Map, and PWA Home Screen support.

---

## Views & Design Systems

### Inspect View — Probability Tree & Loop Pass Comparison

Watch how recurrent looping sharpens distributions (`6.2b → 6.0b → 4.3b`) and compares `1×` through `4×` passes side-by-side:

![Inky Inspect view showing Probability Tree, Loop Passes 1 to 3, and 4-lane Compare Loop Passes](docs/screenshots/inspect-loops.png)

### Design Systems

| Paper *(Letterpress · Odds Highlight)* | Blueprint *(Architectural Cyanotype)* |
| :---: | :---: |
| ![Paper theme with Odds highlight and Uncertainty sparkline](docs/screenshots/theme-paper.png) | ![Blueprint cyanotype theme with inline ghost lookahead](docs/screenshots/theme-blueprint.png) |

| HyperCard *(1-Bit Mac System 7)* | Mobile Thin Client *(iPhone 390×844)* |
| :---: | :---: |
| ![HyperCard 1-bit Classic Mac theme](docs/screenshots/theme-hypercard.png) | <img src="docs/screenshots/mobile-braun.png" width="320" alt="Inky mobile responsive view on 390x844 phone" /> |

---

## Quickstart (Apple Silicon Mac)

### Requirements

- **Apple Silicon Mac** (M1/M2/M3/M4) with **32 GB+ unified memory** recommended (~18–19 GB used by `Inkling-2-Mini-Base` NVFP4/MXFP8 weights + KV cache)
- **Python 3.11+** and **Node.js 20+**

### 1. Install Backend (MLX + FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

> **Note:** `backend/requirements.txt` installs `mlx-lm` with native Metal `inkling2_loop` support so `thinkingmachines/Inkling-2-Mini-Base` loads directly without weight conversion.

### 2. Build Frontend

```bash
cd ../frontend
npm install
npm run build
```

### 3. Launch Inky

```bash
cd ..
./start.sh
```

Open **`http://127.0.0.1:8765`** in your browser. On first launch, the backend downloads `thinkingmachines/Inkling-2-Mini-Base` (~19.6 GB) from Hugging Face to your local cache and keeps it warm in unified memory.

### Thin-Client Mode (iPad / iPhone over LAN or Tailscale)

Run Inky on your Mac and connect from any tablet or phone on your local network or Tailscale tailnet:

```bash
./start.sh --network
```

`start.sh --network` binds `0.0.0.0:8765` and prints your local LAN and Tailscale URLs. On iOS/iPadOS Safari, tap **Share → Add to Home Screen** for a full-screen standalone PWA experience.

### Configuration (Environment Variables)

| Variable | Default | Description |
| --- | --- | --- |
| `INKLING_MODEL_ID` | `thinkingmachines/Inkling-2-Mini-Base` | Hugging Face repo ID or local snapshot path |
| `PORT` | `8765` | HTTP server port |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` via `./start.sh --network`) |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘↵` | Generate parallel branches from the current turn |
| `←` / `→` | Select between visible child branches (or step siblings at a leaf) |
| `↓` / `↑` | Step down into selected branch / step up to parent turn (remembers last branch) |
| `1`–`9` | Jump directly into branch `1`–`9` |
| `Shift + ←` / `→` | Step between sibling branches of the current turn |
| `M` | Toggle full-screen **Map** view |
| `I` | Toggle **Inspect** view (Probability Tree & Loop Passes) |
| `[` / `]` | Toggle **Map** sidebar / **Lookahead** panel |
| `⌥` *(hold)* | Temporarily peek at **Odds** / **Loops** highlights |
| `⌘Z` / `⇧⌘Z` | Undo / Redo tree edits, deletes, forks, and bookmarks |
| `K` | Bookmark current turn |
| `H` | Focus (hoist) subtree in Map |
| `⌘K` | Command Palette (themes, font, audio, cache, navigation) |
| `Esc` | Stop generation, close popovers/drawers, or return to **Write** view |

---

## Architecture

```
inky/
├── start.sh                    # Local & --network launcher
├── backend/
│   ├── engine.py               # MLX looped-model engine, batched sibling sampler,
│   │                           # prefix-shared KV+Conv cache, Multi-PV lookahead,
│   │                           # Pass 1→3 loop-diff KL, recursive probability cone
│   ├── server.py               # FastAPI + SSE streaming on single MLX GPU worker thread
│   ├── store.py                # Atomic JSON document persistence (backend/data/trees/)
│   └── requirements.txt
├── frontend/
│   ├── index.html              # PWA-ready shell
│   ├── public/                 # manifest.webmanifest + app icon
│   └── src/
│       ├── App.tsx             # Splitters, Undo/Redo, keyboard choreography, responsive shell
│       ├── styles.css          # 6 semantic real-world design systems + responsive breakpoints
│       ├── components/
│       │   ├── LoomColumn.tsx        # Continuous prose + bottom-docked resizable Branches
│       │   ├── VerticalMap.tsx       # Adaptive ResizeObserver vertical piano-roll tree + pinch-zoom
│       │   ├── HorizonRail.tsx       # Live Multi-PV Lookahead corridors
│       │   ├── ScopeView.tsx         # Probability Tree, Loop Passes 1→3, Compare Loop Passes
│       │   ├── TokenHeatmapText.tsx  # Token highlight + click-to-fork Alternatives popover/sheet
│       │   ├── SamplerBar.tsx        # Transport bar + presets + mobile settings sheet
│       │   ├── ContextMenu.tsx       # macOS right-click / mobile long-press menu
│       │   └── CommandPalette.tsx    # ⌘K palette
│       └── utils/
│           ├── tree.ts               # Layout engine, semantic token lens scales
│           └── synthAudio.ts         # Optional subtle Web Audio tactile feedback
└── docs/screenshots/
```

---

## License

[MIT](LICENSE)
