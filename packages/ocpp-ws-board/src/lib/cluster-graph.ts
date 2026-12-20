import type {
  ClusterGraph,
  ClusterGraphCharger,
  ClusterGraphNode,
  ClusterRosterLink,
} from "@/types";

export interface PositionedNode {
  data: ClusterGraphNode;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  bottomY: number;
}

export interface PositionedCharger {
  data: ClusterGraphCharger;
  nodeName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  edgePath: string;
  beamDurationSec: number | null;
  hasErrors: boolean;
}

export interface PositionedRosterEdge {
  link: ClusterRosterLink;
  path: string;
  labelX: number;
  labelY: number;
  beamDurationSec: number | null;
}

export interface OverflowBadge {
  nodeName: string;
  hiddenCount: number;
  x: number;
  y: number;
  width: number;
}

export interface ClusterGraphLayout {
  width: number;
  height: number;
  nodes: PositionedNode[];
  chargers: PositionedCharger[];
  rosterEdges: PositionedRosterEdge[];
  overflows: OverflowBadge[];
}

const NODE_W = 248;
const NODE_H = 68;
const CHARGER_W = 196;
const CHARGER_H = 52;
const CHARGER_GAP_X = 36;
const CHARGER_GAP_Y = 14;
const NODE_DROP_Y = 30;
const SINGLE_COL_W = 300;
const DUAL_COL_W = CHARGER_W * 2 + CHARGER_GAP_X + 32;
const COL_GAP_X = 32;
const PAD_X = 28;
const PAD_BOTTOM = 28;
const MAX_CHARGERS_IN_GRAPH = 24;

export function beamDuration(recentMessages: number): number | null {
  if (recentMessages <= 0) return null;
  return Number(
    Math.max(0.95, 2.8 - Math.min(recentMessages, 30) * 0.06).toFixed(2),
  );
}

function sortChargersForGraph(
  chargers: readonly ClusterGraphCharger[],
): ClusterGraphCharger[] {
  return [...chargers].sort((a, b) => {
    const trafficDiff = b.activity.recentMessages - a.activity.recentMessages;
    if (trafficDiff !== 0) return trafficDiff;
    const errorDiff = b.activity.errors - a.activity.errors;
    if (errorDiff !== 0) return errorDiff;
    return a.identity.localeCompare(b.identity);
  });
}

function columnWidthFor(node: ClusterGraphNode): number {
  return node.chargers.length > 1 ? DUAL_COL_W : SINGLE_COL_W;
}

/**
 * Computes deterministic SVG coordinates for nodes, chargers, charger-to-node
 * branches, and board-to-board roster arcs.
 */
export function layoutClusterGraph(graph: ClusterGraph): ClusterGraphLayout {
  const nodes = graph.nodes;
  if (nodes.length === 0) {
    return {
      width: 640,
      height: 240,
      nodes: [],
      chargers: [],
      rosterEdges: [],
      overflows: [],
    };
  }

  const colWidths = nodes.map(columnWidthFor);
  const contentWidth =
    colWidths.reduce((sum, w) => sum + w, 0) +
    Math.max(0, nodes.length - 1) * COL_GAP_X;
  const width = Math.max(640, contentWidth + PAD_X * 2);

  // Leave room above nodes when roster arcs connect peers.
  const arcCount = graph.rosterLinks.length;
  const topY = arcCount > 0 ? 48 + Math.min(arcCount, 4) * 24 : 28;

  // Center columns inside the canvas when narrow (for example, 1 node).
  let cursorX = (width - contentWidth) / 2;

  const positionedNodes: PositionedNode[] = [];
  const positionedChargers: PositionedCharger[] = [];
  const overflows: OverflowBadge[] = [];
  const nodeByName = new Map<string, PositionedNode>();

  let maxY = topY + NODE_H + 40;

  for (const [i, node] of nodes.entries()) {
    const colW = colWidths[i] ?? SINGLE_COL_W;
    const centerX = cursorX + colW / 2;
    const nodeX = centerX - NODE_W / 2;
    const nodeY = topY;
    const bottomY = nodeY + NODE_H;

    const pNode: PositionedNode = {
      data: node,
      x: nodeX,
      y: nodeY,
      width: NODE_W,
      height: NODE_H,
      centerX,
      bottomY,
    };
    positionedNodes.push(pNode);
    nodeByName.set(node.node, pNode);

    const ordered = sortChargersForGraph(node.chargers);
    const visible = ordered.slice(0, MAX_CHARGERS_IN_GRAPH);
    const hiddenCount = ordered.length - visible.length;

    const [singleCharger] = visible;
    if (visible.length === 1 && singleCharger) {
      const cx = centerX - CHARGER_W / 2;
      const cy = bottomY + NODE_DROP_Y;
      const edgePath = `M ${centerX} ${bottomY} L ${centerX} ${cy}`;
      positionedChargers.push({
        data: singleCharger,
        nodeName: node.node,
        x: cx,
        y: cy,
        width: CHARGER_W,
        height: CHARGER_H,
        edgePath,
        beamDurationSec: beamDuration(singleCharger.activity.recentMessages),
        hasErrors: singleCharger.activity.errors > 0,
      });
      maxY = Math.max(maxY, cy + CHARGER_H);
    } else if (visible.length > 1) {
      const startY = bottomY + NODE_DROP_Y;
      for (const [idx, charger] of visible.entries()) {
        const isLeft = idx % 2 === 0;
        const row = Math.floor(idx / 2);
        const cy = startY + row * (CHARGER_H + CHARGER_GAP_Y);
        const midY = cy + CHARGER_H / 2;
        const cx = isLeft
          ? centerX - CHARGER_GAP_X / 2 - CHARGER_W
          : centerX + CHARGER_GAP_X / 2;
        const targetX = isLeft ? cx + CHARGER_W : cx;
        const elbowY = Math.max(bottomY + 12, midY - 18);
        const edgePath = `M ${centerX} ${bottomY} L ${centerX} ${elbowY} Q ${centerX} ${midY} ${targetX} ${midY}`;
        positionedChargers.push({
          data: charger,
          nodeName: node.node,
          x: cx,
          y: cy,
          width: CHARGER_W,
          height: CHARGER_H,
          edgePath,
          beamDurationSec: beamDuration(charger.activity.recentMessages),
          hasErrors: charger.activity.errors > 0,
        });
        maxY = Math.max(maxY, cy + CHARGER_H);
      }
      if (hiddenCount > 0) {
        const rows = Math.ceil(visible.length / 2);
        const overflowY = startY + rows * (CHARGER_H + CHARGER_GAP_Y);
        overflows.push({
          nodeName: node.node,
          hiddenCount,
          x: centerX - 96,
          y: overflowY,
          width: 192,
        });
        maxY = Math.max(maxY, overflowY + 28);
      }
    } else {
      maxY = Math.max(maxY, bottomY + 56);
    }

    cursorX += colW + COL_GAP_X;
  }

  const rosterEdges: PositionedRosterEdge[] = [];
  for (const [i, link] of graph.rosterLinks.entries()) {
    const fromNode = nodeByName.get(link.from);
    const toNode = nodeByName.get(link.to);
    if (!fromNode || !toNode) continue;
    const x1 = fromNode.centerX;
    const x2 = toNode.centerX;
    const y = fromNode.y;
    const lift = 42 + (i % 4) * 20;
    const controlY = Math.max(12, y - lift);
    const path = `M ${x1} ${y} C ${x1} ${controlY} ${x2} ${controlY} ${x2} ${y}`;
    // Cubic Bezier midpoint at t = 0.5: 0.25*y + 0.75*controlY
    const labelX = (x1 + x2) / 2;
    const labelY = 0.25 * y + 0.75 * controlY;
    rosterEdges.push({
      link,
      path,
      labelX,
      labelY,
      beamDurationSec: beamDuration(link.recentMessages),
    });
  }

  return {
    width,
    height: maxY + PAD_BOTTOM,
    nodes: positionedNodes,
    chargers: positionedChargers,
    rosterEdges,
    overflows,
  };
}
