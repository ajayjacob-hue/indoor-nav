/**
 * A* Indoor Pathfinding & Clean Wing-Level Step Generator
 * -------------------------------------------------------
 * Produces concise, human-friendly steps (no noisy small left/right turns
 * around hexagonal corridors) and exact nearest-facility matching.
 */

const WING_LABELS = {
  A: 'West Hex Wing',
  B: 'East Hex Wing',
  C: 'South Hex Wing',
  'A-B': 'Skybridge A–B',
  'A-C': 'Connector A–C',
  'B-C': 'Connector B–C',
};

function floorName(floor) {
  return floor === 0 ? 'Ground Floor' : `Floor ${floor}`;
}

export function buildAdjacency(nodes, edges) {
  const adj = new Map();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    if (!adj.has(e.from) || !adj.has(e.to)) continue;
    adj.get(e.from).push({ to: e.to, weight: e.weight, edge: e });
    adj.get(e.to).push({ to: e.from, weight: e.weight, edge: e });
  }
  return adj;
}

export function findShortestPath(building, startId, endId, options = {}) {
  const { elevatorOnly = false } = options;
  const nodeMap = new Map(building.nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(startId) || !nodeMap.has(endId)) return null;

  if (startId === endId) {
    const n = nodeMap.get(startId);
    return {
      nodeIds: [startId],
      nodes: [n],
      totalWeight: 0,
      distanceMeters: 0,
      durationSec: 0,
      steps: [
        {
          icon: '●',
          instruction: `Already at ${n.label || n.code || n.id}`,
          sub: floorName(n.floor),
          floor: n.floor,
          nodeIds: [startId],
          focusNode: n,
          distanceMeters: 0,
        },
      ],
    };
  }

  const adj = buildAdjacency(building.nodes, building.edges);
  const goal = nodeMap.get(endId);

  const heuristic = (nodeId) => {
    const n = nodeMap.get(nodeId);
    return (
      Math.hypot(n.x - goal.x, n.y - goal.y) +
      Math.abs(n.floor - goal.floor) * 180
    );
  };

  const open = new Set([startId]);
  const cameFrom = new Map();
  const gScore = new Map([[startId, 0]]);
  const fScore = new Map([[startId, heuristic(startId)]]);

  while (open.size > 0) {
    let current = null;
    let lowest = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowest) {
        lowest = f;
        current = id;
      }
    }

    if (current === endId) {
      const nodeIds = [];
      let cur = current;
      while (cur) {
        nodeIds.unshift(cur);
        cur = cameFrom.get(cur);
      }
      const pathNodes = nodeIds.map((id) => nodeMap.get(id));
      const totalWeight = gScore.get(endId);
      const pxToMeters = building.meta?.pxToMeters ?? 0.16;
      const steps = generateCleanSteps(pathNodes, adj, pxToMeters);
      const distanceMeters = Math.round(
        steps.reduce((s, st) => s + (st.distanceMeters || 0), 0)
      );
      const durationSec = Math.max(10, Math.round(distanceMeters / 1.25));

      return {
        nodeIds,
        nodes: pathNodes,
        totalWeight,
        distanceMeters,
        durationSec,
        steps,
      };
    }

    open.delete(current);
    const neighbors = adj.get(current) || [];
    for (const { to, weight, edge } of neighbors) {
      if (elevatorOnly && edge.vertical === 'stairs') continue;
      const tentative = (gScore.get(current) ?? Infinity) + weight;
      if (tentative < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, current);
        gScore.set(to, tentative);
        fScore.set(to, tentative + heuristic(to));
        open.add(to);
      }
    }
  }

  return null;
}

/**
 * Find the truly closest reachable node matching a predicate (e.g., Men's WC, Women's WC).
 * Uses true Dijkstra totalWeight so shortest path distance is always exact.
 */
export function findNearestMatch(building, startId, predicate, options = {}) {
  const { elevatorOnly = false } = options;
  const nodeMap = new Map(building.nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(startId)) return null;

  const adj = buildAdjacency(building.nodes, building.edges);
  const distMap = new Map([[startId, 0]]);
  const visited = new Set();
  const queue = [startId];

  while (queue.length > 0) {
    queue.sort((a, b) => (distMap.get(a) ?? Infinity) - (distMap.get(b) ?? Infinity));
    const curId = queue.shift();
    if (visited.has(curId)) continue;
    visited.add(curId);

    const curNode = nodeMap.get(curId);
    if (curId !== startId && predicate(curNode)) {
      const route = findShortestPath(building, startId, curId, options);
      return route ? { target: curNode, route } : null;
    }

    for (const { to, weight, edge } of adj.get(curId) || []) {
      if (elevatorOnly && edge.vertical === 'stairs') continue;
      if (visited.has(to)) continue;
      const nextDist = (distMap.get(curId) ?? Infinity) + weight;
      if (nextDist < (distMap.get(to) ?? Infinity)) {
        distMap.set(to, nextDist);
        queue.push(to);
      }
    }
  }

  return null;
}

export function findNearestOfType(building, startId, targetType, options = {}) {
  return findNearestMatch(building, startId, (n) => n.type === targetType, options);
}

function getEdgeBetween(adj, aId, bId) {
  const list = adj.get(aId) || [];
  const found = list.find((item) => item.to === bId);
  return found ? found.edge : null;
}

/**
 * Generates concise, wing-level directions:
 *  - Groups all corridor walking inside one hex wing into a single step.
 *  - Highlights skybridges/connectors clearly.
 *  - Groups multi-floor elevator/stair rides into one step.
 */
function generateCleanSteps(pathNodes, adj, pxToMeters) {
  if (pathNodes.length < 2) return [];
  const steps = [];

  const startNode = pathNodes[0];
  steps.push({
    icon: '◎',
    instruction: `Start at ${startNode.label || startNode.code}`,
    sub: `${floorName(startNode.floor)} · ${WING_LABELS[startNode.wing] || 'Building'}`,
    floor: startNode.floor,
    nodeIds: [startNode.id],
    focusNode: startNode,
    distanceMeters: 0,
  });

  let i = 0;
  while (i < pathNodes.length - 1) {
    const cur = pathNodes[i];
    const next = pathNodes[i + 1];

    // 1. Vertical ride (elevator or stairs), grouped across multiple floors
    if (cur.floor !== next.floor) {
      const edge = getEdgeBetween(adj, cur.id, next.id);
      const vType = edge?.vertical || 'stairs';
      const vIds = [cur.id];
      let j = i + 1;
      while (j < pathNodes.length && pathNodes[j].floor !== pathNodes[j - 1].floor) {
        vIds.push(pathNodes[j].id);
        j++;
      }
      const endV = pathNodes[j - 1];
      const up = endV.floor > cur.floor;
      const diff = Math.abs(endV.floor - cur.floor);
      const shaftName = cur.code || (vType === 'elevator' ? 'Lift' : 'Stairs');

      steps.push({
        icon: up ? '▲' : '▼',
        instruction: `Take ${shaftName} ${up ? 'up' : 'down'} to ${floorName(endV.floor)}`,
        sub: `${vType === 'elevator' ? 'Elevator' : 'Stairs'} · ${diff} floor${diff > 1 ? 's' : ''}`,
        floor: endV.floor,
        fromFloor: cur.floor,
        nodeIds: vIds,
        focusNode: endV,
        distanceMeters: diff * 4,
      });
      i = j - 1;
      continue;
    }

    // 2. Bridge crossing between two hexagonal wings
    const firstEdge = getEdgeBetween(adj, cur.id, next.id);
    if (firstEdge?.bridge) {
      const bridgeName = firstEdge.bridge;
      const segIds = [cur.id];
      let segPx = 0;
      let j = i;
      while (j < pathNodes.length - 1) {
        const a = pathNodes[j];
        const b = pathNodes[j + 1];
        if (a.floor !== b.floor) break;
        const e = getEdgeBetween(adj, a.id, b.id);
        if (!e?.bridge) break;
        segPx += Math.hypot(b.x - a.x, b.y - a.y);
        segIds.push(b.id);
        j++;
      }
      const segEnd = pathNodes[j];
      const segMeters = Math.max(4, Math.round(segPx * pxToMeters));
      steps.push({
        icon: '⇄',
        instruction: `Cross ${bridgeName} to ${WING_LABELS[segEnd.wing] || 'next wing'}`,
        sub: `${floorName(segEnd.floor)} · ~${segMeters}m bridge`,
        floor: segEnd.floor,
        nodeIds: segIds,
        focusNode: segEnd,
        distanceMeters: segMeters,
      });
      i = j;
      continue;
    }

    // 3. Same-wing walking (collapse entire corridor walk into ONE smooth step!)
    const segIds = [cur.id];
    let segPx = 0;
    let j = i;
    while (j < pathNodes.length - 1) {
      const a = pathNodes[j];
      const b = pathNodes[j + 1];
      if (a.floor !== b.floor) break;
      const e = getEdgeBetween(adj, a.id, b.id);
      if (e?.bridge) break;
      segPx += Math.hypot(b.x - a.x, b.y - a.y);
      segIds.push(b.id);
      j++;
    }

    const segEnd = pathNodes[j];
    const segMeters = Math.max(2, Math.round(segPx * pxToMeters));
    const wingLabel = WING_LABELS[cur.wing] || WING_LABELS[segEnd.wing] || 'corridor';
    const isFinal = j === pathNodes.length - 1;
    const nextEdge = j < pathNodes.length - 1 ? getEdgeBetween(adj, segEnd.id, pathNodes[j + 1].id) : null;
    const goingToVertical = j < pathNodes.length - 1 && pathNodes[j + 1].floor !== segEnd.floor;

    let instruction = '';
    let icon = '→';
    if (isFinal) {
      icon = '⚑';
      instruction = `Walk ~${segMeters}m to ${segEnd.label || segEnd.code}`;
    } else if (goingToVertical) {
      icon = '↗';
      instruction = `Head ~${segMeters}m in ${wingLabel} to ${segEnd.code || 'lift/stairs'}`;
    } else if (nextEdge?.bridge) {
      instruction = `Walk ~${segMeters}m in ${wingLabel} to ${nextEdge.bridge}`;
    } else {
      instruction = `Walk ~${segMeters}m through ${wingLabel}`;
    }

    steps.push({
      icon,
      instruction,
      sub: `${floorName(segEnd.floor)} · ${wingLabel}`,
      floor: segEnd.floor,
      nodeIds: segIds,
      focusNode: segEnd,
      distanceMeters: segMeters,
    });

    i = j;
  }

  const dest = pathNodes[pathNodes.length - 1];
  steps.push({
    icon: '✓',
    instruction: `Arrive at ${dest.label || dest.code || dest.id}`,
    sub: `${floorName(dest.floor)} · ${WING_LABELS[dest.wing] || 'Destination'}`,
    floor: dest.floor,
    nodeIds: [dest.id],
    focusNode: dest,
    distanceMeters: 0,
  });

  return steps;
}
