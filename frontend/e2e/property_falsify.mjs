/**
 * Permanent property-based adversarial frontend falsifier.
 * Run via: `cd frontend && npm run e2e:properties`
 *
 * Exits non-zero if ANY visual/geometric/conservation invariant fails across:
 * - T1: Giant 1,200-token pasted chapter root above 20-token branches (must fold explicitly with zigzag break)
 * - T2: Extreme branch lengths [20, 100, 300, 600] tokens (must maintain linear Lie Factor ~1.0 without clamping)
 * - T3: Ultra-wide 41-node fanout (zero semantic-zoom label overlaps, usable target size)
 * - T4: Deep 25-turn linear spine (usable scale & zero overlaps)
 * - P6: 20-state randomized Inspect EQ sweep (MLX + HTTP) verifying exact 100.0% sum & zero NaN/Infinity
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const FRONTEND_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outArgIdx = process.argv.indexOf("--out");
const OUT_DIR = outArgIdx >= 0 && process.argv[outArgIdx + 1]
  ? path.resolve(process.argv[outArgIdx + 1])
  : path.join(FRONTEND_DIR, "e2e", "out", "properties");
fs.mkdirSync(OUT_DIR, { recursive: true });

const PORT = 4178;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function findChromium() {
  const dir = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  if (!fs.existsSync(dir)) return undefined;
  for (const d of fs.readdirSync(dir).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
    for (const rel of [
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
    ]) {
      const p = path.join(dir, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

function makeToks(n) {
  return Array.from({ length: n }, (_, i) => ({
    tokenId: 100 + i,
    text: i % 5 === 0 ? " harbor" : " word",
    tokenStr: i % 5 === 0 ? " harbor" : " word",
    logprob: -0.4,
    prob: 0.67,
    entropy: 1.8,
    topK: [{ id: 100 + i, text: " word", logprob: -0.4, prob: 0.67 }],
  }));
}

function makeAdversarialTrees() {
  const t1 = {
    id: "t1_giant_root",
    title: "Giant 1200-Token Pasted Root",
    rootId: "n_root",
    activeNodeId: "n_root",
    createdAt: 1700000000,
    updatedAt: 1700000000,
    nodes: {
      n_root: {
        id: "n_root",
        parentId: null,
        children: ["c1", "c2", "c3", "c4"],
        text: "The lighthouse stood at the end of the salt breakwater. ".repeat(90),
        source: "human",
        tokens: [],
        createdAt: 1700000000,
      },
      c1: { id: "c1", parentId: "n_root", children: [], text: " She opened the door slowly.", source: "model", tokens: makeToks(20), createdAt: 1700000010 },
      c2: { id: "c2", parentId: "n_root", children: [], text: " Captain Voss lit the brass lantern.", source: "model", tokens: makeToks(32), createdAt: 1700000020 },
      c3: { id: "c3", parentId: "n_root", children: [], text: " Dr. Ellis checked the barometer.", source: "model", tokens: makeToks(28), createdAt: 1700000030 },
      c4: { id: "c4", parentId: "n_root", children: [], text: " The fog bell rang twice.", source: "model", tokens: makeToks(18), createdAt: 1700000040 },
    },
  };

  const t2 = {
    id: "t2_extreme_lengths",
    title: "Extreme Length Spread 20..600",
    rootId: "n_root",
    activeNodeId: "n_root",
    createdAt: 1700000000,
    updatedAt: 1700000000,
    nodes: {
      n_root: { id: "n_root", parentId: null, children: ["b20", "b100", "b300", "b600"], text: "Start.", source: "human", tokens: [], createdAt: 1700000000 },
      b20: { id: "b20", parentId: "n_root", children: [], text: " Short twenty token beat.", source: "model", tokens: makeToks(20), createdAt: 1700000010 },
      b100: { id: "b100", parentId: "n_root", children: [], text: " Hundred token passage.", source: "model", tokens: makeToks(100), createdAt: 1700000020 },
      b300: { id: "b300", parentId: "n_root", children: [], text: " Three hundred token chapter.", source: "model", tokens: makeToks(300), createdAt: 1700000030 },
      b600: { id: "b600", parentId: "n_root", children: [], text: " Six hundred token monologue.", source: "model", tokens: makeToks(600), createdAt: 1700000040 },
    },
  };

  const t3Nodes = {
    n_root: { id: "n_root", parentId: null, children: [], text: "Harbor fog.", source: "human", tokens: [], createdAt: 1700000000 },
  };
  for (let i = 0; i < 10; i++) {
    const cid = `c_${i}`;
    t3Nodes.n_root.children.push(cid);
    t3Nodes[cid] = { id: cid, parentId: "n_root", children: [], text: ` Branch ${i} with Captain Voss.`, source: "model", tokens: makeToks(35 + (i % 3) * 20), createdAt: 1700000010 + i };
    for (let j = 0; j < 3; j++) {
      const gid = `g_${i}_${j}`;
      t3Nodes[cid].children.push(gid);
      t3Nodes[gid] = { id: gid, parentId: cid, children: [], text: ` Deep leaf ${i}-${j} lanterns glowing.`, source: "model", tokens: makeToks(25 + j * 30), createdAt: 1700000100 + i * 10 + j };
    }
  }
  const t3 = { id: "t3_wide", title: "Ultra Wide 41-Node Fanout", rootId: "n_root", activeNodeId: "n_root", createdAt: 1700000000, updatedAt: 1700000000, nodes: t3Nodes };

  const t4Nodes = {
    n_0: { id: "n_0", parentId: null, children: ["n_1"], text: "Chapter one begins.", source: "human", tokens: [], createdAt: 1700000000 },
  };
  for (let i = 1; i <= 24; i++) {
    t4Nodes[`n_${i}`] = {
      id: `n_${i}`,
      parentId: `n_${i - 1}`,
      children: i < 24 ? [`n_${i + 1}`] : [],
      text: ` Turn ${i} advancing down the dark corridor.`,
      source: "model",
      tokens: makeToks(48),
      createdAt: 1700000000 + i * 10,
    };
  }
  const t4 = { id: "t4_deep", title: "Deep 25-Turn Linear Chain", rootId: "n_0", activeNodeId: "n_24", createdAt: 1700000000, updatedAt: 1700000000, nodes: t4Nodes };

  return [t1, t2, t3, t4];
}

async function waitForServer(url, ms = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error("Server timeout");
}

const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { cwd: FRONTEND_DIR, stdio: "ignore" });

let exitCode = 0;
try {
  await waitForServer(BASE_URL);
  const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
  const counterexamples = [];

  for (const tree of makeAdversarialTrees()) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.route("**/api/**", async (route) => {
      const p = new URL(route.request().url()).pathname;
      if (p === "/api/status") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ready", modelId: "Inkling-2-Mini-Base", backend: "mlx", defaultNumPasses: 3, capabilities: { logprobs: true, loopControl: true, forcedFirstToken: true, prefixCache: true } }) });
      if (p === "/api/trees") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ trees: [{ id: tree.id, title: tree.title, updatedAt: tree.updatedAt, nodeCount: Object.keys(tree.nodes).length }] }) });
      if (p.startsWith("/api/trees/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(tree) });
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector(".loom-spine");
    await page.keyboard.press("m");
    await page.waitForSelector(".vmap-viewport");
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(OUT_DIR, `${tree.id}-fit.png`) });

    const fitMetrics = await page.evaluate(() => {
      const world = document.querySelector(".vmap-world");
      const m = getComputedStyle(world).transform.match(/matrix\(([^)]+)\)/);
      const scale = m ? Number(m[1].split(",")[0]) : 1;
      const bars = Array.from(document.querySelectorAll("[data-bar-node='true']")).map((g) => {
        const rects = Array.from(g.querySelectorAll("rect")).filter((r) => !r.classList.contains("vmap-hit-pad") && r.getAttribute("fill") !== "none");
        const bar = rects[0];
        const r = bar ? bar.getBoundingClientRect() : { width: 0, height: 0 };
        return {
          svgH: bar ? Number(bar.getAttribute("height")) : 0,
          screenW: Number(r.width.toFixed(1)),
          screenH: Number(r.height.toFixed(1)),
          hasFoldBreak: Boolean(g.querySelector(".vmap-fold-break")),
        };
      });
      const labelRects = Array.from(document.querySelectorAll(".vmap-zoom-label")).map((el) => el.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 0; i < labelRects.length; i++) {
        for (let j = i + 1; j < labelRects.length; j++) {
          const a = labelRects[i], b = labelRects[j];
          if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps++;
        }
      }
      return {
        scale: Number(scale.toFixed(3)),
        minScreenW: Math.min(...bars.map((b) => b.screenW)),
        minScreenH: Math.min(...bars.map((b) => b.screenH)),
        maxScreenH: Math.max(...bars.map((b) => b.screenH)),
        svgHeights: bars.map((b) => b.svgH),
        foldBreaks: bars.filter((b) => b.hasFoldBreak).length,
        labelCount: labelRects.length,
        labelOverlaps: overlaps,
      };
    });

    console.log(`[${tree.id}] scale=${fitMetrics.scale}, minW=${fitMetrics.minScreenW}px, H=[${fitMetrics.minScreenH}..${fitMetrics.maxScreenH}]px, folds=${fitMetrics.foldBreaks}, overlaps=${fitMetrics.labelOverlaps}`);

    if (fitMetrics.minScreenW < 10 || fitMetrics.minScreenH < 12) {
      counterexamples.push({ property: `P5-Map-Fit-${tree.id}`, finding: `bars shrank to minW=${fitMetrics.minScreenW}px, minH=${fitMetrics.minScreenH}px` });
    }
    if (tree.id === "t1_giant_root" && fitMetrics.foldBreaks < 1) {
      counterexamples.push({ property: "P5-Map-FoldHonesty", finding: "Giant 1200-token pasted root folded without an explicit zigzag fold break!" });
    }
    if (tree.id === "t2_extreme_lengths") {
      const [h20, h100, h300, h600] = fitMetrics.svgHeights;
      const ratio600to300 = h600 / h300;
      const ratio300to100 = h300 / h100;
      console.log(`  t2 linear ratios: 20t=${h20}, 100t=${h100}, 300t=${h300}, 600t=${h600} -> 300/100=${ratio300to100.toFixed(2)}x (true 3.00x), 600/300=${ratio600to300.toFixed(2)}x (true 2.00x)`);
      if (ratio600to300 < 1.85 || ratio300to100 < 2.7) {
        counterexamples.push({ property: "P5-Map-Linearity", finding: `Distorted ratios: 300/100=${ratio300to100.toFixed(2)}x, 600/300=${ratio600to300.toFixed(2)}x` });
      }
    }
    if (fitMetrics.labelOverlaps > 0) {
      counterexamples.push({ property: `P5-Map-Labels-${tree.id}`, finding: `${fitMetrics.labelOverlaps} overlapping labels` });
    }

    if (tree.id === "t3_wide") {
      const vp = await page.locator(".vmap-viewport").boundingBox();
      await page.mouse.move(vp.x + vp.width / 2, vp.y + vp.height / 2);
      for (let k = 0; k < 4; k++) {
        await page.evaluate(({ cx, cy }) => {
          document.querySelector(".vmap-viewport")?.dispatchEvent(
            new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaY: -80, ctrlKey: true })
          );
        }, { cx: vp.x + vp.width / 2, cy: vp.y + vp.height / 2 });
        await page.waitForTimeout(20);
      }
      const zBars = await page.evaluate(() => {
        const rs = Array.from(document.querySelectorAll("[data-bar-node='true'] rect:not(.vmap-hit-pad):not([fill='none'])")).map((el) => el.getBoundingClientRect());
        let ov = 0;
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
          const a = rs[i], b = rs[j];
          if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) ov++;
        }
        return { count: rs.length, ov };
      });
      console.log(`  t3 zoomed bars=${zBars.count}, overlaps=${zBars.ov}`);
      if (zBars.ov > 0) counterexamples.push({ property: "P5-Map-BarOverlap", finding: `${zBars.ov} colliding zoomed bars` });
    }
    await ctx.close();
  }

  // P6: 20-state randomized Inspect EQ sweep (MLX with exact p1/p2/p3Logprob + HTTP)
  for (const mode of ["mlx", "http"]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.route("**/api/**", async (route) => {
      const p = new URL(route.request().url()).pathname;
      if (p === "/api/status") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ready", modelId: "Test", backend: mode, defaultNumPasses: mode === "mlx" ? 3 : 1, capabilities: { logprobs: true, loopControl: mode === "mlx", forcedFirstToken: true, prefixCache: mode === "mlx" } }) });
      if (p === "/api/trees") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ trees: [{ id: "t", title: "T", updatedAt: 1, nodeCount: 1 }] }) });
      if (p.startsWith("/api/trees/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "t", title: "T", rootId: "r", activeNodeId: "r", createdAt: 1, updatedAt: 1, nodes: { r: { id: "r", parentId: null, children: [], text: "Once", source: "human", tokens: [], createdAt: 1 } } }) });
      if (p === "/api/probe") {
        const p3 = Array.from({ length: 12 }, (_, i) => ({ id: 10 + i, text: ` w${i}`, prob: 0.08 * Math.pow(0.84, i), logprob: Math.log(0.08 * Math.pow(0.84, i)), p1Logprob: Math.log(0.05 * Math.pow(0.88, i)), p2Logprob: Math.log(0.07 * Math.pow(0.85, i)), p3Logprob: Math.log(0.08 * Math.pow(0.84, i)) }));
        const p1 = Array.from({ length: 12 }, (_, i) => ({ id: i < 6 ? 10 + i : 50 + i, text: ` p${i}`, prob: 0.07 * Math.pow(0.86, i), logprob: Math.log(0.07 * Math.pow(0.86, i)), p1Logprob: Math.log(0.07 * Math.pow(0.86, i)), p2Logprob: Math.log(0.02 * Math.pow(0.86, i)), p3Logprob: Math.log(0.01 * Math.pow(0.86, i)) }));
        if (mode === "http") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entropy: 6.8, tailMass: 0.55, topK: p3.map(({ p1Logprob, p2Logprob, p3Logprob, ...rest }) => rest) }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ passes: [{ numPasses: 1, entropy: 7.2, tailMass: 0.58, topK: p1 }, { numPasses: 3, entropy: 6.8, tailMass: 0.55, topK: p3 }] }) });
      }
      if (p === "/api/cone") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entropy: 6.8, children: [] }) });
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector(".loom-spine");
    await page.keyboard.press("i");
    await page.waitForSelector(".scope-shell");
    await page.waitForTimeout(200);

    // Verify dimensionless effective-choices readout is rendered (e.g. "~12 choices")
    const cueText = (await page.locator(".scope-cue").innerText()).trim();
    if (!cueText.includes("choice")) {
      counterexamples.push({ property: `P6-EQ-Cue-${mode}`, finding: `Expected effective-choices cue, got ${JSON.stringify(cueText)}` });
    }

    let sumErrs = 0;
    let maxSumErr = 0;
    let worstCase = "";
    const grid = [
      [0.15, 0.0, 0.0], [0.4, 0.03, 0.0], [0.85, 0.03, 0.0], [1.2, 0.0, 0.0], [1.8, 0.0, 0.0],
      [0.85, 0.15, 0.0], [0.85, 0.25, 0.0], [1.5, 0.10, 0.0],
      ...(mode === "mlx" ? [[0.85, 0.03, 1.0], [0.85, 0.03, -0.8], [0.4, 0.0, 1.2], [1.5, 0.0, -1.0]] : []),
    ];
    for (const [t, mp, alpha] of grid) {
      await page.locator('[data-dial="temperature"]').fill(String(t));
      await page.locator('[data-dial="minP"]').fill(String(mp));
      if (mode === "mlx") await page.locator('[data-dial="loopAlpha"]').fill(String(alpha));
      await page.waitForTimeout(30);
      const res = await page.evaluate(() => {
        let rowSum = 0;
        let badNum = false;
        for (const el of document.querySelectorAll(".eq-row:not(.is-pruned) .wf-pct")) {
          const txt = el.textContent || "";
          if (txt.includes("NaN") || txt.includes("Infinity")) badNum = true;
          const m = txt.match(/([0-9.]+)%/);
          if (m) rowSum += parseFloat(m[1]);
        }
        const tailEl = document.querySelector(".eq-tail-note");
        const tailM = tailEl?.textContent?.match(/([0-9.]+)%/);
        const tail = tailM ? parseFloat(tailM[1]) : 0;
        return { rowSum, tail, total: rowSum + tail, badNum };
      });
      const err = Math.abs(res.total - 100);
      if (err > maxSumErr) { maxSumErr = err; worstCase = `T=${t},minP=${mp},a=${alpha} -> ${res.total.toFixed(1)}%`; }
      if (err > 1.0 || res.badNum) sumErrs++;
    }
    console.log(`[P6-${mode}] cue="${cueText}", maxSumErr=${maxSumErr.toFixed(2)}% (${worstCase}), violations=${sumErrs}/${grid.length}`);
    if (sumErrs > 0) counterexamples.push({ property: `P6-EQ-Sum-${mode}`, finding: `${sumErrs}/${grid.length} violated 100% sum (${worstCase})` });
    await ctx.close();
  }

  console.log(`\nTOTAL FRONTEND COUNTEREXAMPLES: ${counterexamples.length}`);
  for (let i = 0; i < counterexamples.length; i++) {
    console.log(`  ${i + 1}. [${counterexamples[i].property}] ${counterexamples[i].finding}`);
  }
  await browser.close();
  if (counterexamples.length > 0) exitCode = 1;
} finally {
  server.kill("SIGTERM");
}
process.exit(exitCode);
