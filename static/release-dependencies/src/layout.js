/**
 * Layered layout for the dependency graph.
 *
 * Nodes are placed in columns by their longest-path depth from a root
 * blocker (depth 0 = nothing blocks it). Inside a column, nodes are
 * stacked vertically. Edges run left (blocker) to right (blocked), so
 * the eye follows the chain of "what is holding this release back".
 *
 * No external graph library: this is ~60 lines, deterministic, and has
 * no bundle or licensing cost. Cycles (possible when teams link issues
 * both ways) are broken by capping depth at the node count.
 */
export const NODE_WIDTH = 190;
export const NODE_HEIGHT = 56;
export const COLUMN_GAP = 70;
export const ROW_GAP = 18;

export function layoutGraph(nodes, edges) {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const depth = new Map(nodes.map((n) => [n.key, 0]));

  // Longest-path depth, iterated to a fixed point (handles cycles).
  for (let i = 0; i < nodes.length; i++) {
    let changed = false;
    for (const e of edges) {
      if (!byKey.has(e.from) || !byKey.has(e.to)) continue;
      const next = (depth.get(e.from) || 0) + 1;
      if (next > (depth.get(e.to) || 0)) {
        depth.set(e.to, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const columns = new Map();
  for (const node of nodes) {
    const d = depth.get(node.key) || 0;
    if (!columns.has(d)) columns.set(d, []);
    columns.get(d).push(node);
  }

  const positions = new Map();
  let maxRows = 0;
  for (const [col, colNodes] of [...columns.entries()].sort((a, b) => a[0] - b[0])) {
    maxRows = Math.max(maxRows, colNodes.length);
    colNodes.forEach((node, row) => {
      positions.set(node.key, {
        x: col * (NODE_WIDTH + COLUMN_GAP),
        y: row * (NODE_HEIGHT + ROW_GAP),
      });
    });
  }

  const width =
    (columns.size ? Math.max(...columns.keys()) + 1 : 1) * (NODE_WIDTH + COLUMN_GAP);
  const height = Math.max(1, maxRows) * (NODE_HEIGHT + ROW_GAP);
  return { positions, width, height };
}

/** Cubic edge path between two node boxes. */
export function edgePath(from, to) {
  const x1 = from.x + NODE_WIDTH;
  const y1 = from.y + NODE_HEIGHT / 2;
  const x2 = to.x;
  const y2 = to.y + NODE_HEIGHT / 2;
  const mx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}
