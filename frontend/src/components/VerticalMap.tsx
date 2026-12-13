import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Crosshair,
  GitBranch,
  Maximize2,
  Pin,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { LensMode, LoomTree } from "../types";
import { avgNodeEntropy, buildNodeDepthMap, computeVerticalMapLayout } from "../utils/tree";
import { modKey } from "../utils/platform";

interface VerticalMapProps {
  tree: LoomTree;
  activePathIds: Set<string>;
  streamingNodeIds: Set<string>;
  lens: LensMode;
  hoistRootId: string | null;
  nextDownTargetId?: string | null;
  syncedHoverId?: string | null;
  onHoverNode?: (nodeId: string | null) => void;
  compact?: boolean;
  panelWidth?: number;
  onSelectNode: (nodeId: string) => void;
  onEnterLoom?: (nodeId: string) => void;
  onNodeContextMenu?: (nodeId: string, x: number, y: number) => void;
  onToggleBookmark?: (nodeId: string) => void;
  onToggleHoist?: (nodeId: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  onExpandFullMap?: () => void;
}

const MAX_SNIPPET_WORDS = 6;

function wrapBarSnippet(raw: string, maxChars: number, maxLines: number): string[] {
  const clean = (raw || "")
    .replace(/<\|endoftext\|>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return [];
  const words = clean.split(" ").slice(0, MAX_SNIPPET_WORDS);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const piece = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
    if (!cur) {
      cur = piece;
    } else if (cur.length + 1 + piece.length <= maxChars) {
      cur = `${cur} ${piece}`;
    } else {
      lines.push(cur);
      cur = piece;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && clean.length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

export const VerticalMap: React.FC<VerticalMapProps> = ({
  tree,
  activePathIds,
  streamingNodeIds,
  lens,
  hoistRootId,
  nextDownTargetId = null,
  syncedHoverId = null,
  onHoverNode,
  compact = false,
  panelWidth,
  onSelectNode,
  onEnterLoom,
  onNodeContextMenu,
  onToggleBookmark,
  onToggleHoist,
  onDeleteNode,
  onExpandFullMap,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 24, y: 24, scale: 1 });
  const [animateCamera, setAnimateCamera] = useState(false);
  const animateTimerRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, tx: 0, ty: 0, moved: false });
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number; mx: number; my: number; tx: number; ty: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const hasFittedKeyRef = useRef<string>("");
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const triggerSmoothCamera = useCallback((next: { x: number; y: number; scale: number }) => {
    if (animateTimerRef.current) window.clearTimeout(animateTimerRef.current);
    setAnimateCamera(true);
    setTransform(next);
    animateTimerRef.current = window.setTimeout(() => setAnimateCamera(false), 240);
  }, []);

  // Adaptive upgrade: stretching the Map sidebar past 250px smoothly unlocks full pan/zoom!
  const isWideSidebar = compact && viewportSize.w >= 250;
  const allowPanZoom = !compact || isWideSidebar;

  const layout = useMemo(
    () =>
      computeVerticalMapLayout(tree, activePathIds, {
        hoistRootId,
        compact: compact && !isWideSidebar,
        lens,
      }),
    [tree, activePathIds, hoistRootId, compact, isWideSidebar, lens]
  );

  // Live ResizeObserver so stretching the splitter re-frames smoothly at 60fps
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setViewportSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setHoveredId(null);
  }, [tree.activeNodeId]);

  const computeFitTransform = useCallback(
    (focusActiveOnly: boolean): { x: number; y: number; scale: number } | null => {
      const container = containerRef.current;
      if (!container || layout.nodes.length === 0) return null;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      if (focusActiveOnly) {
        const target =
          layout.nodes.find((n) => n.id === tree.activeNodeId) ?? layout.nodes[0];
        const childSet = new Set(tree.nodes[tree.activeNodeId]?.children ?? []);
        const focusNodes = layout.nodes.filter(
          (n) => n.id === target.id || childSet.has(n.id)
        );
        let fMinX = Infinity,
          fMaxX = -Infinity,
          fMinY = Infinity,
          fMaxY = -Infinity;
        for (const n of focusNodes) {
          fMinX = Math.min(fMinX, n.x);
          fMaxX = Math.max(fMaxX, n.x + n.w);
          fMinY = Math.min(fMinY, n.y);
          fMaxY = Math.max(fMaxY, n.y + n.h);
        }
        const focusW = Math.max(40, fMaxX - fMinX + 24);
        const focusH = Math.max(80, fMaxY - fMinY + 54);
        const fitFocusScale = Math.min(rect.width / focusW, rect.height / focusH);
        const scale = Math.max(0.24, Math.min(0.95, fitFocusScale));
        const fCenterX = (fMinX + fMaxX) / 2;
        const x = rect.width * 0.5 - fCenterX * scale;
        const y = Math.min(20, rect.height * 0.22 - fMinY * scale);
        return { x, y, scale };
      }

      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const n of layout.nodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w);
        maxY = Math.max(maxY, n.y + n.h);
      }

      const padX = isWideSidebar ? 54 : 100;
      const padY = isWideSidebar ? 64 : 100;
      const bw = Math.max(80, maxX - minX + padX);
      const bh = Math.max(100, maxY - minY + padY);
      const scale = Math.max(
        0.18,
        Math.min(1.25, Math.min(rect.width / bw, rect.height / bh))
      );
      const x = (rect.width - (maxX - minX) * scale) / 2 - minX * scale;
      const y = (rect.height - (maxY - minY) * scale) / 2 - minY * scale - 8;
      return { x, y, scale };
    },
    [isWideSidebar, layout.nodes, tree.activeNodeId, tree.nodes]
  );

  const fitView = useCallback(
    (smooth = true) => {
      const next = computeFitTransform(compact && !isWideSidebar);
      if (!next) return;
      if (smooth) triggerSmoothCamera(next);
      else setTransform(next);
    },
    [compact, computeFitTransform, isWideSidebar, triggerSmoothCamera]
  );

  const centerOnActive = useCallback(() => {
    const container = containerRef.current;
    const target = layout.nodes.find((n) => n.id === tree.activeNodeId);
    if (!container || !target) return;
    const rect = container.getBoundingClientRect();
    const cur = transformRef.current;
    triggerSmoothCamera({
      scale: cur.scale,
      x: rect.width * 0.5 - (target.x + target.w / 2) * cur.scale,
      y: rect.height * 0.45 - (target.y + target.h / 2) * cur.scale,
    });
  }, [layout.nodes, tree.activeNodeId, triggerSmoothCamera]);

  // Fit ONLY on document switch, hoist switch, layout mode change, or initial mount — NEVER yanking user pan on node select!
  useEffect(() => {
    if (viewportSize.w === 0 || viewportSize.h === 0 || layout.nodes.length === 0) return;
    const fitKey = `${tree.id}|${hoistRootId || ""}|${compact}|${isWideSidebar}`;
    if (hasFittedKeyRef.current !== fitKey) {
      hasFittedKeyRef.current = fitKey;
      const next = computeFitTransform(compact && !isWideSidebar);
      if (next) setTransform(next);
    }
  }, [tree.id, hoistRootId, compact, isWideSidebar, viewportSize.w, viewportSize.h, layout.nodes.length, computeFitTransform]);

  // In narrow non-pannable compact sidebar only, gently keep active node framed
  useEffect(() => {
    if (compact && !isWideSidebar && viewportSize.w > 0) {
      const next = computeFitTransform(true);
      if (next) triggerSmoothCamera(next);
    }
  }, [compact, isWideSidebar, tree.activeNodeId, viewportSize.w, computeFitTransform, triggerSmoothCamera]);

  // In full pannable Map, ONLY gently nudge camera if newly selected node is actually offscreen!
  useEffect(() => {
    if (compact || viewportSize.w === 0) return;
    const container = containerRef.current;
    const target = layout.nodes.find((n) => n.id === tree.activeNodeId);
    if (!container || !target) return;
    const rect = container.getBoundingClientRect();
    const cur = transformRef.current;
    const sx = target.x * cur.scale + cur.x;
    const sy = target.y * cur.scale + cur.y;
    const sw = target.w * cur.scale;
    const sh = target.h * cur.scale;
    const margin = 36;
    const offscreen =
      sx + sw < margin ||
      sx > rect.width - margin ||
      sy + sh < margin ||
      sy > rect.height - margin;
    if (offscreen) {
      triggerSmoothCamera({
        scale: cur.scale,
        x: rect.width * 0.5 - (target.x + target.w / 2) * cur.scale,
        y: rect.height * 0.45 - (target.y + target.h / 2) * cur.scale,
      });
    }
  }, [compact, tree.activeNodeId, layout.nodes, viewportSize.w, triggerSmoothCamera]);

  useEffect(() => {
    if (!allowPanZoom) return;
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Always immediate 60fps during wheel/pinch — never fight a CSS transition!
      if (animateTimerRef.current) window.clearTimeout(animateTimerRef.current);
      setAnimateCamera(false);
      const rect = container.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const isPinchOrMouseZoom =
        e.ctrlKey ||
        e.metaKey ||
        (Math.abs(e.deltaX) < 0.5 && (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 48));
      if (isPinchOrMouseZoom) {
        const zoomStep = Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0022));
        setTransform((prev) => {
          const nextScale = Math.max(0.18, Math.min(2.8, prev.scale * zoomStep));
          const ratio = nextScale / prev.scale;
          return {
            scale: nextScale,
            x: mx - (mx - prev.x) * ratio,
            y: my - (my - prev.y) * ratio,
          };
        });
      } else {
        setTransform((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, [allowPanZoom]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!allowPanZoom) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-bar-node], .tree-controls, button")) return;

    if (animateTimerRef.current) window.clearTimeout(animateTimerRef.current);
    setAnimateCamera(false);
    touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (touchPointersRef.current.size === 2) {
      const pts = Array.from(touchPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = containerRef.current?.getBoundingClientRect();
      const mx = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
      const my = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
      const cur = transformRef.current;
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        scale: cur.scale,
        mx,
        my,
        tx: cur.x,
        ty: cur.y,
      };
      setIsDragging(true);
      return;
    }

    setIsDragging(true);
    const cur = transformRef.current;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      tx: cur.x,
      ty: cur.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    if (touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (touchPointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(touchPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = containerRef.current?.getBoundingClientRect();
      const curMx = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
      const curMy = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
      const start = pinchStartRef.current;
      const nextScale = Math.max(0.18, Math.min(2.8, start.scale * (dist / start.dist)));
      const ratio = nextScale / start.scale;
      setTransform({
        scale: nextScale,
        x: curMx - (start.mx - start.tx) * ratio,
        y: curMy - (start.my - start.ty) * ratio,
      });
      return;
    }
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 5) dragStartRef.current.moved = true;
    setTransform((prev) => ({
      ...prev,
      x: dragStartRef.current.tx + dx,
      y: dragStartRef.current.ty + dy,
    }));
  };

  const handlePointerUp = (e?: React.PointerEvent) => {
    if (e) touchPointersRef.current.delete(e.pointerId);
    else touchPointersRef.current.clear();
    if (touchPointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (touchPointersRef.current.size === 0) {
      setIsDragging(false);
    }
  };

  const activeChildIndex = useMemo(() => {
    const map = new Map<string, number>();
    const active = tree.nodes[tree.activeNodeId];
    if (active) {
      active.children.forEach((cid, i) => map.set(cid, i + 1));
    }
    return map;
  }, [tree]);

  const depthMap = useMemo(() => buildNodeDepthMap(tree), [tree]);

  const effectiveHoverId = hoveredId ?? syncedHoverId;
  const isHoverPreview = Boolean(effectiveHoverId && effectiveHoverId !== tree.activeNodeId);
  const previewNode =
    (isHoverPreview && effectiveHoverId ? tree.nodes[effectiveHoverId] : null) ??
    tree.nodes[tree.activeNodeId];
  const previewDepth = previewNode ? depthMap.get(previewNode.id) ?? 0 : 0;
  const previewText =
    (previewNode?.text || "")
      .replace(/<\|endoftext\|>/g, " [END]")
      .replace(/^\s+/, "")
      .trim() || "(empty)";
  const previewEntropy = previewNode ? avgNodeEntropy(previewNode) : null;
  const activeSiblings = previewNode?.parentId
    ? tree.nodes[previewNode.parentId]?.children ?? []
    : [];
  const sibIndex = previewNode ? activeSiblings.indexOf(previewNode.id) : -1;

  return (
    <div
      className={`vmap-shell ${compact ? "is-compact" : "is-full"} ${
        allowPanZoom ? "can-pan" : ""
      } ${isDragging ? "is-dragging" : ""}`}
      style={compact && panelWidth ? { width: panelWidth, minWidth: panelWidth } : undefined}
    >
      {compact && (
        <div className="vmap-compact-head">
          <span>Map</span>
          <div style={{ display: "flex", gap: 4 }}>
            {isWideSidebar && (
              <button
                className="vmap-expand-btn"
                onClick={() => fitView(true)}
                title="Fit entire tree"
              >
                Fit
              </button>
            )}
            <button
              className="vmap-expand-btn"
              onClick={onExpandFullMap}
              title="Expand full-screen Map (M)"
            >
              M
            </button>
          </div>
        </div>
      )}

      {!compact && hoistRootId && (
        <div className="vmap-hoist-banner">
          <Pin size={12} />
          <span>Focused subtree</span>
          <button onClick={() => onToggleHoist?.(hoistRootId)}>
            Show all (H)
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        className="vmap-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          handlePointerUp();
          setHoveredId(null);
          onHoverNode?.(null);
        }}
      >
        {allowPanZoom && (
          <div
            className="tree-grid-bg"
            style={{
              backgroundPosition: `${Math.round(transform.x % 16)}px ${Math.round(transform.y % 16)}px`,
              backgroundSize: "16px 16px",
            }}
          />
        )}

        <div
          className={`vmap-world ${animateCamera ? "is-animating" : ""}`}
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          <svg
            className="vmap-svg"
            width={layout.width + 200}
            height={layout.height + 200}
          >
            <defs>
              <filter id="vmap-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {layout.edges.map((edge) => {
              const midY = edge.y1 + (edge.y2 - edge.y1) * 0.5;
              const d = `M ${edge.x1} ${edge.y1} C ${edge.x1} ${midY}, ${edge.x2} ${midY}, ${edge.x2} ${edge.y2}`;
              const isDownEdge =
                edge.fromId === tree.activeNodeId && edge.toId === nextDownTargetId;
              const isHoverEdge =
                edge.fromId === tree.activeNodeId && edge.toId === effectiveHoverId;
              const width = compact && !isWideSidebar
                ? edge.onActivePath || isDownEdge || isHoverEdge
                  ? 2.0
                  : 1.15
                : edge.onActivePath
                  ? 2.8
                  : isDownEdge || isHoverEdge
                    ? 2.4
                    : 1.2 + edge.probWeight * 2.0;
              return (
                <path
                  key={`${edge.fromId}-${edge.toId}`}
                  d={d}
                  fill="none"
                  className={[
                    "vmap-edge",
                    edge.onActivePath ? "active" : "",
                    isDownEdge ? "is-down-target" : "",
                    isHoverEdge ? "is-hover-target" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ strokeWidth: width }}
                />
              );
            })}

            {layout.nodes.map((vn) => {
              const isActive = tree.activeNodeId === vn.id;
              const onPath = activePathIds.has(vn.id);
              const isStreaming = streamingNodeIds.has(vn.id);
              const isDownTarget = nextDownTargetId === vn.id;
              const isHovered = effectiveHoverId === vn.id;
              const childNum = activeChildIndex.get(vn.id);

              let fill = "var(--map-bar-fill)";
              let stroke = "var(--map-bar-stroke)";
              let dashArray: string | undefined = undefined;
              if (onPath) {
                fill = "var(--map-path-fill)";
                stroke = "var(--accent)";
              }
              if (isDownTarget && !isActive) {
                fill = "var(--accent-soft)";
                stroke = "var(--accent)";
                dashArray = "3 2";
              }
              if (isActive) {
                fill = "var(--focus-soft)";
                stroke = "var(--focus)";
              }
              if (isStreaming) {
                fill = "var(--focus-soft)";
                stroke = "var(--focus)";
              }
              if (isHovered && !isActive) {
                fill = "var(--accent-soft)";
                stroke = "var(--accent)";
                dashArray = undefined;
              }

              return (
                <g
                  key={vn.id}
                  data-bar-node="true"
                  className="vmap-bar-group"
                  onClick={() => onSelectNode(vn.id)}
                  onDoubleClick={() => onEnterLoom?.(vn.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onNodeContextMenu?.(vn.id, e.clientX, e.clientY);
                  }}
                  onTouchStart={(e) => {
                    if (e.touches.length !== 1) return;
                    const t = e.touches[0];
                    const x = t.clientX;
                    const y = t.clientY;
                    longPressTimerRef.current = window.setTimeout(() => {
                      onNodeContextMenu?.(vn.id, x, y);
                    }, 520);
                  }}
                  onTouchMove={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onMouseEnter={() => {
                    setHoveredId(vn.id);
                    onHoverNode?.(vn.id);
                  }}
                  onMouseLeave={() => {
                    setHoveredId((cur) => (cur === vn.id ? null : cur));
                    onHoverNode?.(null);
                  }}
                >
                  {/* Generous invisible hit-pad for effortless touch & click targeting */}
                  <rect
                    className="vmap-hit-pad"
                    x={vn.x - (compact && !isWideSidebar ? 6 : 12)}
                    y={vn.y - (compact && !isWideSidebar ? 6 : 10)}
                    width={vn.w + (compact && !isWideSidebar ? 12 : 24)}
                    height={vn.h + (compact && !isWideSidebar ? 12 : 20)}
                    fill="transparent"
                  />

                  {isActive && (
                    <rect
                      x={vn.x - 3}
                      y={vn.y - 3}
                      width={vn.w + 6}
                      height={vn.h + 6}
                      rx={compact && !isWideSidebar ? 5 : 7}
                      fill="none"
                      stroke="var(--focus)"
                      strokeOpacity={0.45}
                      strokeWidth={1.5}
                      filter="url(#vmap-glow)"
                    />
                  )}

                  <rect
                    x={vn.x}
                    y={vn.y}
                    width={vn.w}
                    height={vn.h}
                    rx={compact && !isWideSidebar ? 3 : 5}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isActive || isHovered || isDownTarget ? 2 : 1.25}
                    strokeDasharray={dashArray}
                  />

                  {/* Explicit zigzag fold break whenever an extreme outlier bar is folded */}
                  {vn.folded && (
                    <g className="vmap-fold-break" pointerEvents="none">
                      <path
                        d={`M ${vn.x - 1} ${vn.y + vn.h * 0.62} L ${vn.x + vn.w * 0.28} ${vn.y + vn.h * 0.62 - 3.5} L ${vn.x + vn.w * 0.56} ${vn.y + vn.h * 0.62 + 3.5} L ${vn.x + vn.w + 1} ${vn.y + vn.h * 0.62}`}
                        fill="none"
                        stroke="var(--bg-map)"
                        strokeWidth={3.2}
                      />
                      <path
                        d={`M ${vn.x - 1} ${vn.y + vn.h * 0.62} L ${vn.x + vn.w * 0.28} ${vn.y + vn.h * 0.62 - 3.5} L ${vn.x + vn.w * 0.56} ${vn.y + vn.h * 0.62 + 3.5} L ${vn.x + vn.w + 1} ${vn.y + vn.h * 0.62}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={1.15}
                      />
                      {!compact && (
                        <text
                          x={vn.x + vn.w / 2}
                          y={vn.y + vn.h * 0.62 + 12}
                          textAnchor="middle"
                          fill="var(--text-muted)"
                          fontSize="6"
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="600"
                        >
                          {vn.tokenCount >= 1000
                            ? `${(vn.tokenCount / 1000).toFixed(1)}k tok`
                            : `${vn.tokenCount} tok`}
                        </text>
                      )}
                    </g>
                  )}

                  {childNum !== undefined && (
                    <text
                      x={vn.x + vn.w / 2}
                      y={vn.y - 4}
                      textAnchor="middle"
                      fill={isDownTarget || isHovered ? "var(--accent)" : "var(--text-muted)"}
                      fontSize={compact && !isWideSidebar ? "9" : "11"}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={isDownTarget || isHovered ? "700" : "500"}
                    >
                      {childNum}
                    </text>
                  )}

                  {vn.ticks.map((tk, ti) => {
                    const ty = vn.y + 3 + tk.relY * Math.max(4, vn.h - 6);
                    const pad = compact && !isWideSidebar ? 3 : 5;
                    const halfSpan = ((vn.w - pad * 2) * (0.4 + tk.strength * 0.6)) / 2;
                    const cx = vn.x + vn.w / 2;
                    const dimForZoomText = !compact && transform.scale >= 1.25;
                    return (
                      <line
                        key={ti}
                        x1={cx - halfSpan}
                        y1={ty}
                        x2={cx + halfSpan}
                        y2={ty}
                        stroke={tk.color}
                        strokeWidth={compact && !isWideSidebar ? 1.5 : 2}
                        strokeOpacity={
                          dimForZoomText ? 0.16 : 0.6 + tk.strength * 0.35
                        }
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {/* Semantic Zoom: fade in readable snippets inside/across bars as user zooms in */}
                  {!compact &&
                    (transform.scale >= 0.72 ||
                      (vn.node.bookmarked && transform.scale >= 0.42)) &&
                    (() => {
                      const deep = transform.scale >= 1.25;
                      const maxLines = deep
                        ? Math.max(2, Math.min(6, Math.floor((vn.h - 6) / 5.4)))
                        : 1;
                      const maxChars = deep ? 8 : 9;
                      const lines = wrapBarSnippet(vn.node.text, maxChars, maxLines);
                      if (lines.length === 0) return null;
                      const fontSize = deep ? 4.3 : 6.6;
                      const lineH = deep ? 5.2 : 7.4;
                      const blockH = lines.length * lineH;
                      const startY = vn.y + vn.h / 2 - blockH / 2 + fontSize * 0.82;
                      return (
                        <g className="vmap-zoom-label" pointerEvents="none">
                          {!deep && (
                            <rect
                              x={vn.x + vn.w / 2 - 24}
                              y={vn.y + vn.h / 2 - 5.5}
                              width={48}
                              height={11}
                              rx={2.5}
                              fill="var(--bg-card)"
                              fillOpacity={0.94}
                              stroke={
                                vn.node.bookmarked
                                  ? "var(--accent)"
                                  : "var(--border-strong)"
                              }
                              strokeWidth={0.7}
                            />
                          )}
                          <text
                            x={vn.x + vn.w / 2}
                            y={startY}
                            textAnchor="middle"
                            fill={
                              isActive
                                ? "var(--focus)"
                                : onPath || vn.node.bookmarked
                                  ? "var(--text)"
                                  : "var(--text-muted)"
                            }
                            fontSize={fontSize}
                            fontFamily="var(--font-sans)"
                            fontWeight={isActive || vn.node.bookmarked ? "600" : "500"}
                          >
                            {lines.map((ln, li) => (
                              <tspan
                                key={li}
                                x={vn.x + vn.w / 2}
                                dy={li === 0 ? 0 : lineH}
                              >
                                {ln}
                              </tspan>
                            ))}
                          </text>
                        </g>
                      );
                    })()}

                  {vn.node.bookmarked && (
                    <circle
                      cx={vn.x + vn.w - (compact && !isWideSidebar ? 2 : 4)}
                      cy={vn.y + (compact && !isWideSidebar ? 2 : 4)}
                      r={compact && !isWideSidebar ? 2.5 : 3.5}
                      fill="var(--accent)"
                    />
                  )}

                  {(!compact || isWideSidebar) &&
                    vn.node.meta?.numPasses &&
                    vn.node.meta.numPasses !== 3 && (
                      <text
                        x={vn.x + vn.w / 2}
                        y={vn.y + vn.h / 2 + 4}
                        textAnchor="middle"
                        fill="var(--accent)"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                      >
                        {vn.node.meta.numPasses}×
                      </text>
                    )}
                </g>
              );
            })}
          </svg>
        </div>

        {allowPanZoom && (
          <div className="tree-controls">
            <button
              onClick={() => {
                const container = containerRef.current;
                const rect = container?.getBoundingClientRect();
                const cx = (rect?.width ?? 600) * 0.5;
                const cy = (rect?.height ?? 400) * 0.5;
                const cur = transformRef.current;
                const nextScale = Math.min(2.8, cur.scale * 1.22);
                const ratio = nextScale / cur.scale;
                triggerSmoothCamera({
                  scale: nextScale,
                  x: cx - (cx - cur.x) * ratio,
                  y: cy - (cy - cur.y) * ratio,
                });
              }}
              title="Zoom in"
            >
              <ZoomIn size={13} />
            </button>
            <button
              onClick={() => {
                const container = containerRef.current;
                const rect = container?.getBoundingClientRect();
                const cx = (rect?.width ?? 600) * 0.5;
                const cy = (rect?.height ?? 400) * 0.5;
                const cur = transformRef.current;
                const nextScale = Math.max(0.18, cur.scale * 0.82);
                const ratio = nextScale / cur.scale;
                triggerSmoothCamera({
                  scale: nextScale,
                  x: cx - (cx - cur.x) * ratio,
                  y: cy - (cy - cur.y) * ratio,
                });
              }}
              title="Zoom out"
            >
              <ZoomOut size={13} />
            </button>
            <button onClick={centerOnActive} title="Center on active turn">
              <Crosshair size={13} />
            </button>
            <button onClick={() => fitView(true)} title="Fit tree">
              <Maximize2 size={13} />
            </button>
          </div>
        )}
      </div>

      {!compact && previewNode && (
        <div className="vmap-footer">
          <div className="vmap-footer-top">
            <div className="vmap-footer-meta">
              <span className={`vmap-footer-pill ${isHoverPreview ? "is-hover" : ""}`}>
                {isHoverPreview
                  ? `Preview · ${previewDepth === 0 ? "Start" : `Turn ${previewDepth}`}`
                  : previewDepth === 0
                    ? "Start"
                    : `Turn ${previewDepth}`}
              </span>
              <span className="vmap-footer-kind">
                {previewNode.source === "human"
                  ? "Edited"
                  : previewNode.source === "fork"
                    ? "Fork"
                    : `${previewNode.tokens.length || "0"} tok`}
              </span>
              {activeSiblings.length > 1 && sibIndex >= 0 && (
                <span className="vmap-footer-sib">
                  {sibIndex + 1} of {activeSiblings.length}
                </span>
              )}
              {previewNode.bookmarked && (
                <span className="vmap-footer-bm" title="Bookmarked">
                  <Bookmark size={11} />
                </span>
              )}
              {previewEntropy !== null && (
                <span className="vmap-footer-ent" title="Average uncertainty">
                  {previewEntropy.toFixed(1)}b
                </span>
              )}
            </div>

            <div className="vmap-footer-actions">
              <span className="vmap-nav-hint">↑↓ turns · ←→ branches · / search</span>
              <button
                className="btn-secondary btn-sm"
                onClick={() => onEnterLoom?.(tree.activeNodeId)}
                title="Open selected turn in Write view (Enter)"
              >
                Open <kbd>↵</kbd>
              </button>
              <button
                className={`btn-ghost btn-xs ${
                  tree.nodes[tree.activeNodeId]?.bookmarked ? "is-bookmarked" : ""
                }`}
                onClick={() => onToggleBookmark?.(tree.activeNodeId)}
                title="Bookmark (K)"
              >
                <Bookmark size={13} />
              </button>
              <button
                className={`btn-ghost btn-xs ${
                  hoistRootId === tree.activeNodeId ? "is-bookmarked" : ""
                }`}
                onClick={() => onToggleHoist?.(tree.activeNodeId)}
                title="Focus subtree (H)"
              >
                <Pin size={13} />
              </button>
              {tree.activeNodeId !== tree.rootId && (
                <button
                  className="btn-ghost btn-xs danger-text"
                  onClick={() => onDeleteNode?.(tree.activeNodeId)}
                  title={`Delete branch (${modKey("Z")} to undo)`}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="vmap-footer-passage">{previewText}</div>
        </div>
      )}

      {compact && (
        <div className="vmap-compact-foot">
          <GitBranch size={11} />
          <span>{Object.keys(tree.nodes).length}</span>
          {isWideSidebar && previewNode && (
            <span className="vmap-wide-snippet">{previewText}</span>
          )}
        </div>
      )}
    </div>
  );
};
