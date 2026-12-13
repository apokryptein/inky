import type { LensMode, LoomNode, LoomTree } from "../types";

export function makeNodeId(): string {
  return `node_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/** Return nodes ordered from root -> targetNodeId. */
export function getLineage(tree: LoomTree, targetNodeId: string): LoomNode[] {
  const path: LoomNode[] = [];
  const seen = new Set<string>();
  let cur: LoomNode | undefined = tree.nodes[targetNodeId];
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.push(cur);
    cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
  }
  path.reverse();
  return path;
}

/** Full concatenated text from root -> targetNodeId. */
export function getLineageText(tree: LoomTree, targetNodeId: string): string {
  return getLineage(tree, targetNodeId)
    .map((n) => n.text)
    .join("");
}

/** Map every reachable node ID in the tree to its depth (root = 0). */
export function buildNodeDepthMap(tree: LoomTree): Map<string, number> {
  const depths = new Map<string, number>();
  const queue: [string, number][] = [[tree.rootId, 0]];
  while (queue.length > 0) {
    const [id, d] = queue.shift()!;
    if (depths.has(id)) continue;
    depths.set(id, d);
    const node = tree.nodes[id];
    if (node) {
      for (const cid of node.children) {
        if (!depths.has(cid)) queue.push([cid, d + 1]);
      }
    }
  }
  return depths;
}

/** Collect all descendant IDs of a node (inclusive). */
export function collectSubtreeIds(tree: LoomTree, nodeId: string): string[] {
  const out: string[] = [];
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    out.push(id);
    const node = tree.nodes[id];
    if (node) {
      for (const childId of node.children) {
        stack.push(childId);
      }
    }
  }
  return out;
}

/** Crisp visible whitespace representation for token badges & alternatives. */
export function formatTokenVisible(raw: string): string {
  if (raw === "") return "∅";
  if (raw === " ") return "␣";
  if (raw === "\n") return "↵";
  if (raw === "\n\n") return "↵↵";
  if (raw === "\t") return "⇥";
  return raw
    .replace(/\r/g, "␍")
    .replace(/\n/g, "↵")
    .replace(/\t/g, "⇥")
    .replace(/^ +/, (m) => "␣".repeat(m.length))
    .replace(/ +$/, (m) => "␣".repeat(m.length));
}

/** Semantic CSS color reference for a token probability (adapts cleanly to all 4 themes). */
export function probAccentColor(prob: number): string {
  if (prob >= 0.65) return "var(--sig-high)";
  if (prob >= 0.22) return "var(--sig-mid)";
  return "var(--sig-low)";
}

/**
 * Theme-aware Tufte perceptual optical lenses using CSS color-mix() over semantic tokens.
 * Works natively on both dark (NERV, Phosphor) and light (Paper, Braun) surfaces!
 */
export function tokenLensColors(
  prob: number,
  klBits: number | undefined,
  top1Changed: boolean | undefined,
  lens: LensMode
): { bg: string; border: string; accent: string; strong: boolean } {
  if (lens === "clean") {
    return {
      bg: "transparent",
      border: "transparent",
      accent: probAccentColor(prob),
      strong: false,
    };
  }

  if (lens === "loop") {
    if (klBits === undefined || (!top1Changed && klBits < 0.55)) {
      return {
        bg: "transparent",
        border: "transparent",
        accent: "var(--sig-loop)",
        strong: false,
      };
    }
    const norm = Math.max(0, Math.min(1, (klBits - 0.5) / 2.2));
    const bgPct = top1Changed ? Math.round(16 + norm * 18) : Math.round(9 + norm * 16);
    const bdPct = top1Changed ? 92 : Math.round(34 + norm * 44);
    return {
      bg: `color-mix(in srgb, var(--sig-loop) ${bgPct}%, transparent)`,
      border: `color-mix(in srgb, var(--sig-loop) ${bdPct}%, transparent)`,
      accent: "var(--sig-loop)",
      strong: Boolean(top1Changed),
    };
  }

  // Tufte "Odds" lens: predictable tokens (>= 65%) stay pure unboxed ink!
  const p = Math.max(1e-6, Math.min(1, prob));
  if (p >= 0.65) {
    return {
      bg: "transparent",
      border: "transparent",
      accent: "var(--sig-high)",
      strong: false,
    };
  }
  const surpriseBits = -Math.log2(p);
  if (p >= 0.22) {
    const t = Math.min(1, (surpriseBits - 0.62) / 1.6);
    const bgPct = Math.round(8 + t * 14);
    const bdPct = Math.round(34 + t * 44);
    return {
      bg: `color-mix(in srgb, var(--sig-mid) ${bgPct}%, transparent)`,
      border: `color-mix(in srgb, var(--sig-mid) ${bdPct}%, transparent)`,
      accent: "var(--sig-mid)",
      strong: false,
    };
  }
  const t = Math.min(1, (surpriseBits - 2.18) / 3.8);
  const bgPct = Math.round(14 + t * 20);
  const bdPct = Math.round(48 + t * 46);
  return {
    bg: `color-mix(in srgb, var(--sig-low) ${bgPct}%, transparent)`,
    border: `color-mix(in srgb, var(--sig-low) ${bdPct}%, transparent)`,
    accent: "var(--sig-low)",
    strong: t > 0.45,
  };
}

export function avgNodeEntropy(node: LoomNode): number | null {
  if (!node.tokens || node.tokens.length === 0) return null;
  let sum = 0;
  for (const t of node.tokens) sum += t.entropy;
  return sum / node.tokens.length;
}

export function avgNodeProb(node: LoomNode): number | null {
  if (!node.tokens || node.tokens.length === 0) return null;
  let sum = 0;
  for (const t of node.tokens) sum += t.prob;
  return sum / node.tokens.length;
}

export interface VerticalBarNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  node: LoomNode;
  hiddenChildrenCount: number;
  ticks: { relY: number; color: string; strength: number }[];
}

export interface VerticalBarEdge {
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  onActivePath: boolean;
  probWeight: number;
}

export function computeVerticalMapLayout(
  tree: LoomTree,
  activePathSet: Set<string>,
  options: {
    hoistRootId?: string | null;
    compact?: boolean;
    lens?: LensMode;
  } = {}
): {
  nodes: VerticalBarNode[];
  edges: VerticalBarEdge[];
  width: number;
  height: number;
} {
  const compact = Boolean(options.compact);
  const lens = options.lens ?? "surprise";
  const rootId =
    options.hoistRootId && tree.nodes[options.hoistRootId]
      ? options.hoistRootId
      : tree.rootId;

  const BAR_W = compact ? 15 : 32;
  const COL_GAP = compact ? 9 : 26;
  const ROW_GAP = compact ? 14 : 26;
  const MIN_H = compact ? 10 : 16;
  const MAX_H = compact ? 280 : 560;
  const PX_PER_TOKEN = compact ? 0.65 : 1.55;

  function barHeightFor(node: LoomNode): number {
    const count =
      node.tokens && node.tokens.length > 0
        ? node.tokens.length
        : Math.max(2, Math.round((node.text || "").length / 4.2));
    // Direct linear encoding: a 3x longer branch renders 3x taller (no sqrt/low-cap distortion)
    const scaled = count * PX_PER_TOKEN;
    return Math.round(Math.max(MIN_H, Math.min(MAX_H, scaled)));
  }

  function computeTicks(node: LoomNode, barH: number) {
    if (!node.tokens || node.tokens.length === 0) {
      // Quiet ink-rule ticks for human-written turns scaled linearly with bar height
      const trimmed = (node.text || "").trim();
      if (trimmed.length === 0) return [];
      const count = Math.max(2, Math.min(compact ? 10 : 22, Math.round(barH / (compact ? 10 : 14))));
      const out: { relY: number; color: string; strength: number }[] = [];
      for (let i = 0; i < count; i++) {
        out.push({
          relY: (i + 0.5) / count,
          color: "var(--text-dim)",
          strength: 0.45,
        });
      }
      return out;
    }
    const maxSlots = Math.max(4, Math.min(compact ? 22 : 48, Math.round(barH / (compact ? 6 : 8))));
    const step = Math.max(1, Math.floor(node.tokens.length / maxSlots));
    const hasLoopData = Boolean(node.meta?.loopDiffComputed);
    const ticks: { relY: number; color: string; strength: number }[] = [];

    for (let i = 0; i < node.tokens.length; i += step) {
      const slice = node.tokens.slice(i, i + step);
      const relY = (i + step * 0.5) / node.tokens.length;
      if (lens === "loop" && hasLoopData) {
        const maxKl = Math.max(...slice.map((t) => t.klBits ?? 0));
        if (maxKl > 0.35) {
          ticks.push({
            relY,
            color: "var(--sig-loop)",
            strength: Math.min(1, maxKl / 2.6),
          });
        }
      } else {
        const minP = Math.min(...slice.map((t) => t.prob));
        if (minP < 0.3) {
          ticks.push({
            relY,
            color: minP < 0.1 ? "var(--sig-low)" : "var(--sig-mid)",
            strength: Math.min(1, (0.35 - minP) / 0.35),
          });
        }
      }
    }
    return ticks;
  }

  const layoutNodes: VerticalBarNode[] = [];
  const layoutMap = new Map<string, VerticalBarNode>();
  let nextLeafCol = 0;

  function place(nodeId: string, depth: number, yTop: number): number {
    const node = tree.nodes[nodeId];
    if (!node) return nextLeafCol;

    const h = barHeightFor(node);
    const visibleChildren = node.collapsed
      ? []
      : node.children.filter((cid) => Boolean(tree.nodes[cid]));

    let xCenter: number;
    if (visibleChildren.length === 0) {
      xCenter = nextLeafCol * (BAR_W + COL_GAP) + BAR_W / 2;
      nextLeafCol += 1;
    } else {
      const childXs = visibleChildren.map((cid) =>
        place(cid, depth + 1, yTop + h + ROW_GAP)
      );
      xCenter = (childXs[0] + childXs[childXs.length - 1]) / 2;
    }

    const hiddenChildrenCount = node.collapsed
      ? collectSubtreeIds(tree, nodeId).length - 1
      : 0;

    const vnode: VerticalBarNode = {
      id: nodeId,
      x: xCenter - BAR_W / 2,
      y: yTop,
      w: BAR_W,
      h,
      depth,
      node,
      hiddenChildrenCount,
      ticks: computeTicks(node, h),
    };
    layoutNodes.push(vnode);
    layoutMap.set(nodeId, vnode);
    return xCenter;
  }

  place(rootId, 0, 16);

  const edges: VerticalBarEdge[] = [];
  let maxX = 0;
  let maxY = 0;

  for (const vn of layoutNodes) {
    maxX = Math.max(maxX, vn.x + vn.w);
    maxY = Math.max(maxY, vn.y + vn.h);
    if (!vn.node.collapsed) {
      for (const cid of vn.node.children) {
        const child = layoutMap.get(cid);
        if (!child) continue;
        const avgP = avgNodeProb(child.node);
        edges.push({
          fromId: vn.id,
          toId: child.id,
          x1: vn.x + vn.w / 2,
          y1: vn.y + vn.h,
          x2: child.x + child.w / 2,
          y2: child.y,
          onActivePath: activePathSet.has(vn.id) && activePathSet.has(child.id),
          probWeight: avgP ?? 0.5,
        });
      }
    }
  }

  return {
    nodes: layoutNodes,
    edges,
    width: Math.max(compact ? 96 : 360, maxX + (compact ? 24 : 80)),
    height: Math.max(compact ? 240 : 320, maxY + (compact ? 40 : 90)),
  };
}
