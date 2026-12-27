/**
 * HexCampus Demo Building Generator
 * ---------------------------------
 * Generates a realistic 3-floor building (Ground, Floor 1, Floor 2) made of
 * 3 interconnected hexagonal wings (West, East, South). Each hexagon consists
 * of 12 trapezium perimeter rooms wrapping around a walkable hexagonal corridor
 * ring and an inner core housing lifts, stairs, offices, and restrooms.
 *
 * Output schema is intentionally generic so a real 8-floor PDF-derived
 * `building.json` can drop directly into the same renderer and A* router.
 */

const DEG = Math.PI / 180;
const HEX_ANGLES = [-90, -30, 30, 90, 150, 210].map((a) => a * DEG);

const R_OUT = 190;
const R_COR_OUT = 114;
const R_WALK = 96;
const R_CORE = 72;

// Equilateral honeycomb triangle spacing:
// Flat-to-flat distance of pointy-top hex = sqrt(3) * R_OUT ≈ 329.09
// Center distance D = 395 leaves a clean ~66px glass corridor bridge.
const D = 395;
const HEX_WINGS = [
  {
    id: 'A',
    name: 'West Hex Wing',
    shortName: 'West Hex',
    cx: 302,
    cy: 245,
    bridgeSides: new Set([1, 2]), // East -> B, South-East -> C
  },
  {
    id: 'B',
    name: 'East Hex Wing',
    shortName: 'East Hex',
    cx: 302 + D,
    cy: 245,
    bridgeSides: new Set([4, 3]), // West -> A, South-West -> C
  },
  {
    id: 'C',
    name: 'South Hex Wing',
    shortName: 'South Hex',
    cx: 302 + D / 2,
    cy: 245 + (D * Math.sqrt(3)) / 2,
    bridgeSides: new Set([5, 0]), // North-West -> A, North-East -> B
  },
];

const BRIDGE_PAIRS = [
  { fromWing: 'A', fromSide: 1, toWing: 'B', toSide: 4, label: 'Skybridge A–B' },
  { fromWing: 'A', fromSide: 2, toWing: 'C', toSide: 5, label: 'Connector A–C' },
  { fromWing: 'B', fromSide: 3, toWing: 'C', toSide: 0, label: 'Connector B–C' },
];

// Scale factor for converting SVG pixels to estimated real-world meters
export const PX_TO_METERS = 0.16;

function hexPoint(cx, cy, r, idx) {
  const a = HEX_ANGLES[idx % 6];
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function lerpPt(p1, p2, t) {
  return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
}

function centroid(pts) {
  const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return [x, y];
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function fmtPts(pts) {
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

function hexPolygon(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push(hexPoint(cx, cy, r, i));
  return pts;
}

/**
 * Room type allocation per wing (12 trapezium slots per hex = 36/floor).
 * Mostly classrooms, plus cabins, offices, and restrooms.
 */
const WING_SLOT_PLANS = {
  // 12 slots: 8 classrooms, 2 cabins, 1 office, 1 restroom (Men's)
  A: [
    'classroom', 'classroom', 'cabin', 'classroom',
    'classroom', 'office', 'classroom', 'classroom',
    'restroom_m', 'classroom', 'cabin', 'classroom',
  ],
  // 12 slots: 8 classrooms, 2 cabins, 1 office, 1 restroom (Women's)
  B: [
    'classroom', 'classroom', 'restroom_f', 'classroom',
    'cabin', 'classroom', 'classroom', 'classroom',
    'office', 'classroom', 'classroom', 'cabin',
  ],
  // 12 slots: 7 classrooms, 2 cabins, 1 office, 1 Men's + 1 Women's restroom
  C: [
    'classroom', 'cabin', 'classroom', 'restroom_m',
    'classroom', 'restroom_f', 'classroom', 'office',
    'classroom', 'classroom', 'cabin', 'classroom',
  ],
};

// Core pod allocation inside each hex (2–3 rooms/shafts per core)
function getCorePlan(wingId, floor) {
  const floorPrefix = floor === 0 ? 'G' : String(floor);
  if (wingId === 'A') {
    return [
      { key: 'LIFT_A', type: 'elevator', short: 'Lift A', label: `Lift A (Floor ${floorPrefix})`, slot: 'top' },
      { key: 'STAIR_W', type: 'stairs', short: 'Stairs W', label: `West Stairs`, slot: 'bottom' },
    ];
  }
  if (wingId === 'B') {
    return [
      { key: 'LIFT_B', type: 'elevator', short: 'Lift B', label: `Lift B (Floor ${floorPrefix})`, slot: 'top' },
      { key: 'STAIR_E', type: 'stairs', short: 'Stairs E', label: `East Stairs`, slot: 'bottom' },
    ];
  }
  return [
    { key: 'STAIR_S', type: 'stairs', short: 'Stairs S', label: `South Stairs`, slot: 'top' },
    {
      key: floor === 0 ? 'RECEP' : 'OFFICE_C',
      type: 'office',
      short: floor === 0 ? 'OF-G00' : `OF-${floorPrefix}00`,
      label: floor === 0 ? 'Reception & Help Desk (OF-G00)' : `Department Office (OF-${floorPrefix}00)`,
      slot: 'bottom',
    },
  ];
}

const FLOOR_META = [
  { level: 0, code: 'G', name: 'Ground Floor (G)', subtitle: 'Main Entrances · Reception · Hex Classrooms' },
  { level: 1, code: '1', name: 'First Floor (1)', subtitle: 'Lecture Rooms · Faculty Cabins · Offices' },
  { level: 2, code: '2', name: 'Second Floor (2)', subtitle: 'Upper Classrooms · Seminar & Cabin Wing' },
];

export function generateDemoBuilding() {
  const floors = FLOOR_META.map((f) => ({
    ...f,
    wings: [],
    bridges: [],
    rooms: [],
  }));

  const nodes = [];
  const edges = [];
  const nodeMap = new Map();

  function addNode(node) {
    const n = {
      ...node,
      x: Math.round(node.x * 10) / 10,
      y: Math.round(node.y * 10) / 10,
    };
    nodes.push(n);
    nodeMap.set(n.id, n);
    return n;
  }

  function addEdge(from, to, extra = {}) {
    const a = nodeMap.get(from);
    const b = nodeMap.get(to);
    if (!a || !b) return;
    const weight =
      extra.weight !== undefined
        ? extra.weight
        : Math.max(1, Math.round(dist(a.x, a.y, b.x, b.y) * 10) / 10);
    edges.push({ from, to, weight, ...extra });
  }

  const wingById = Object.fromEntries(HEX_WINGS.map((w) => [w.id, w]));

  // Build each floor
  for (const floorObj of floors) {
    const fl = floorObj.level;
    const flCode = floorObj.code;

    let roomCounter = 1;

    // 1. Hex bases, walkable corridor ring nodes, trapezium rooms, and inner core
    for (const wing of HEX_WINGS) {
      floorObj.wings.push({
        id: wing.id,
        name: wing.name,
        shortName: wing.shortName,
        cx: wing.cx,
        cy: wing.cy,
        outerPoints: fmtPts(hexPolygon(wing.cx, wing.cy, R_OUT)),
        corridorOuterPoints: fmtPts(hexPolygon(wing.cx, wing.cy, R_COR_OUT)),
        corridorInnerPoints: fmtPts(hexPolygon(wing.cx, wing.cy, R_CORE)),
      });

      // Corridor ring waypoints: 6 corners + 6 side midpoints = 12 smooth nodes
      const cornerIds = [];
      const midIds = [];
      for (let s = 0; s < 6; s++) {
        const pCorner = hexPoint(wing.cx, wing.cy, R_WALK, s);
        const cId = `F${fl}_${wing.id}_C${s}`;
        addNode({
          id: cId,
          floor: fl,
          wing: wing.id,
          x: pCorner[0],
          y: pCorner[1],
          type: 'hallway',
          label: `${wing.shortName} Corridor`,
        });
        cornerIds.push(cId);

        const pNext = hexPoint(wing.cx, wing.cy, R_WALK, (s + 1) % 6);
        const pMid = lerpPt(pCorner, pNext, 0.5);
        const mId = `F${fl}_${wing.id}_M${s}`;
        addNode({
          id: mId,
          floor: fl,
          wing: wing.id,
          x: pMid[0],
          y: pMid[1],
          type: 'hallway',
          label: `${wing.shortName} Ring`,
        });
        midIds.push(mId);
      }

      // Connect corridor ring in a closed loop: C0 -> M0 -> C1 -> M1 ... -> C0
      for (let s = 0; s < 6; s++) {
        addEdge(cornerIds[s], midIds[s], { wing: wing.id });
        addEdge(midIds[s], cornerIds[(s + 1) % 6], { wing: wing.id });
      }

      // Create 12 trapezium rooms (2 per side)
      const plan = WING_SLOT_PLANS[wing.id];
      for (let s = 0; s < 6; s++) {
        const outA = hexPoint(wing.cx, wing.cy, R_OUT, s);
        const outB = hexPoint(wing.cx, wing.cy, R_OUT, (s + 1) % 6);
        const inA = hexPoint(wing.cx, wing.cy, R_COR_OUT, s);
        const inB = hexPoint(wing.cx, wing.cy, R_COR_OUT, (s + 1) % 6);

        const hasBridge = wing.bridgeSides.has(s);
        const spans = hasBridge
          ? [
              [0.015, 0.405],
              [0.595, 0.985],
            ]
          : [
              [0.015, 0.49],
              [0.51, 0.985],
            ];

        for (let k = 0; k < 2; k++) {
          const [t1, t2] = spans[k];
          const poly = [
            lerpPt(inA, inB, t1),
            lerpPt(outA, outB, t1),
            lerpPt(outA, outB, t2),
            lerpPt(inA, inB, t2),
          ];
          const [cx, cy] = centroid(poly);
          const rawSlot = plan[s * 2 + k];
          const isMaleWc = rawSlot === 'restroom_m';
          const isFemaleWc = rawSlot === 'restroom_f';
          const slotType = isMaleWc || isFemaleWc ? 'restroom' : rawSlot;
          const gender = isMaleWc ? 'male' : isFemaleWc ? 'female' : undefined;

          const num = String(roomCounter++).padStart(2, '0');
          const baseNum = `${flCode}${num}`;
          let code = baseNum;
          let label = `Room ${baseNum}`;
          let sub = 'Class';

          if (slotType === 'cabin') {
            code = `FC-${baseNum}`;
            label = `Faculty Cabin ${baseNum}`;
            sub = 'Cabin';
          } else if (slotType === 'office') {
            code = `OF-${baseNum}`;
            label = `Office ${baseNum}`;
            sub = 'Office';
          } else if (slotType === 'restroom') {
            code = isMaleWc ? `WC-M-${baseNum}` : `WC-W-${baseNum}`;
            label = isMaleWc ? `Men's Washroom (${code})` : `Women's Washroom (${code})`;
            sub = isMaleWc ? 'Men WC' : 'Women WC';
          }

          // Door position sits on the inner side facing the corridor ring
          const doorT = (t1 + t2) / 2;
          const doorPt = lerpPt(inA, inB, doorT);
          const roomNodeId = `F${fl}_${wing.id}_R${s}_${k}`;

          // Connect door to nearest corridor node (corner or side midpoint)
          const walkA = hexPoint(wing.cx, wing.cy, R_WALK, s);
          const walkB = hexPoint(wing.cx, wing.cy, R_WALK, (s + 1) % 6);
          const walkPt = lerpPt(walkA, walkB, doorT);
          const walkNodeId = `F${fl}_${wing.id}_D${s}_${k}`;

          // Add small hallway junction right outside the room doorway
          addNode({
            id: walkNodeId,
            floor: fl,
            wing: wing.id,
            x: walkPt[0],
            y: walkPt[1],
            type: 'hallway',
            label: `Outside ${code}`,
          });

          // Tie doorway junction cleanly to the adjacent corridor nodes
          if (k === 0) {
            addEdge(cornerIds[s], walkNodeId, { wing: wing.id });
            addEdge(walkNodeId, midIds[s], { wing: wing.id });
          } else {
            addEdge(midIds[s], walkNodeId, { wing: wing.id });
            addEdge(walkNodeId, cornerIds[(s + 1) % 6], { wing: wing.id });
          }

          addNode({
            id: roomNodeId,
            floor: fl,
            wing: wing.id,
            x: cx,
            y: cy,
            doorX: doorPt[0],
            doorY: doorPt[1],
            type: slotType,
            gender,
            code,
            label,
            searchable: true,
          });

          addEdge(walkNodeId, roomNodeId, { wing: wing.id });

          floorObj.rooms.push({
            id: roomNodeId,
            floor: fl,
            wing: wing.id,
            wingName: wing.name,
            type: slotType,
            gender,
            code,
            sub,
            label,
            points: fmtPts(poly),
            cx,
            cy,
            doorX: doorPt[0],
            doorY: doorPt[1],
          });
        }
      }

      // Inner Core Facilities (split hexagon core into 2 neat trapezium/pentagon pods)
      const corePts = hexPolygon(wing.cx, wing.cy, R_CORE - 6);
      const topPod = [
        corePts[5],
        corePts[0],
        corePts[1],
        lerpPt(corePts[1], corePts[2], 0.45),
        lerpPt(corePts[4], corePts[5], 0.55),
      ];
      const botPod = [
        lerpPt(corePts[4], corePts[5], 0.45),
        lerpPt(corePts[1], corePts[2], 0.55),
        corePts[2],
        corePts[3],
        corePts[4],
      ];

      const corePlan = getCorePlan(wing.id, fl);
      for (const item of corePlan) {
        const poly = item.slot === 'top' ? topPod : botPod;
        const [cx, cy] = centroid(poly);
        const nodeId = `F${fl}_${item.key}`;

        addNode({
          id: nodeId,
          floor: fl,
          wing: wing.id,
          x: cx,
          y: cy,
          type: item.type,
          code: item.short,
          label: item.label,
          shaftKey: item.type === 'elevator' || item.type === 'stairs' ? item.key : undefined,
          searchable: true,
        });

        // Connect core room/lift/stairs to adjacent corridor ring midpoints
        if (item.slot === 'top') {
          addEdge(nodeId, midIds[5], { wing: wing.id });
          addEdge(nodeId, midIds[0], { wing: wing.id });
          addEdge(nodeId, cornerIds[0], { wing: wing.id });
        } else {
          addEdge(nodeId, midIds[2], { wing: wing.id });
          addEdge(nodeId, midIds[3], { wing: wing.id });
          addEdge(nodeId, cornerIds[3], { wing: wing.id });
        }

        floorObj.rooms.push({
          id: nodeId,
          floor: fl,
          wing: wing.id,
          wingName: wing.name,
          type: item.type,
          code: item.short,
          sub: item.type === 'elevator' ? 'Lift' : item.type === 'stairs' ? 'Stairs' : 'Core',
          label: item.label,
          points: fmtPts(poly),
          cx,
          cy,
        });
      }
    }

    // 2. Connect the 3 hexagonal wings via glass skybridges / corridors
    for (const br of BRIDGE_PAIRS) {
      const wA = wingById[br.fromWing];
      const wB = wingById[br.toWing];

      const aOut1 = hexPoint(wA.cx, wA.cy, R_OUT, br.fromSide);
      const aOut2 = hexPoint(wA.cx, wA.cy, R_OUT, (br.fromSide + 1) % 6);
      const bOut1 = hexPoint(wB.cx, wB.cy, R_OUT, br.toSide);
      const bOut2 = hexPoint(wB.cx, wB.cy, R_OUT, (br.toSide + 1) % 6);

      // Build exact non-twisted corridor rectangle between facing walls
      const p1 = lerpPt(aOut1, aOut2, 0.405);
      const p2 = lerpPt(aOut1, aOut2, 0.595);
      const p3 = lerpPt(bOut1, bOut2, 0.405);
      const p4 = lerpPt(bOut1, bOut2, 0.595);

      const bridgePoly = [p1, p2, p3, p4];
      // Verify polygon isn't self-intersecting by comparing distance of (p2,p3) vs (p2,p4)
      if (dist(p2[0], p2[1], p4[0], p4[1]) < dist(p2[0], p2[1], p3[0], p3[1])) {
        bridgePoly[2] = p4;
        bridgePoly[3] = p3;
      }
      const [bcx, bcy] = centroid(bridgePoly);

      floorObj.bridges.push({
        label: br.label,
        points: fmtPts(bridgePoly),
        cx: bcx,
        cy: bcy,
      });

      const bridgeNodeId = `F${fl}_BR_${br.fromWing}${br.toWing}`;
      addNode({
        id: bridgeNodeId,
        floor: fl,
        wing: `${br.fromWing}-${br.toWing}`,
        x: bcx,
        y: bcy,
        type: 'hallway',
        label: br.label,
      });

      const midA = `F${fl}_${br.fromWing}_M${br.fromSide}`;
      const midB = `F${fl}_${br.toWing}_M${br.toSide}`;
      addEdge(midA, bridgeNodeId, { bridge: br.label });
      addEdge(bridgeNodeId, midB, { bridge: br.label });
    }

    // 3. Add Main Entrance (South tip of Hex C) & West Entrance on Ground Floor
    if (fl === 0) {
      const entPt = hexPoint(wingById.C.cx, wingById.C.cy, R_OUT + 22, 3);
      const entId = 'F0_ENT_MAIN';
      addNode({
        id: entId,
        floor: 0,
        wing: 'C',
        x: entPt[0],
        y: entPt[1],
        type: 'entrance',
        code: 'MAIN',
        label: 'Main Entrance (South Lobby)',
        searchable: true,
      });
      addEdge(entId, 'F0_C_C3');
      floorObj.rooms.push({
        id: entId,
        floor: 0,
        wing: 'C',
        wingName: 'South Hex Wing',
        type: 'entrance',
        code: 'ENTER',
        sub: 'Main Gate',
        label: 'Main Entrance (South Lobby)',
        points: fmtPts([
          [entPt[0] - 28, entPt[1] - 12],
          [entPt[0] + 28, entPt[1] - 12],
          [entPt[0] + 28, entPt[1] + 12],
          [entPt[0] - 28, entPt[1] + 12],
        ]),
        cx: entPt[0],
        cy: entPt[1],
      });

      // Side Entrance (North-West of Hex A)
      const wEntA = hexPoint(wingById.A.cx, wingById.A.cy, R_OUT + 18, 4);
      const wEntB = hexPoint(wingById.A.cx, wingById.A.cy, R_OUT + 18, 5);
      const wEnt = lerpPt(wEntA, wEntB, 0.5);
      const wEntId = 'F0_ENT_WEST';
      addNode({
        id: wEntId,
        floor: 0,
        wing: 'A',
        x: wEnt[0],
        y: wEnt[1],
        type: 'entrance',
        code: 'WEST',
        label: 'West Side Entrance',
        searchable: true,
      });
      addEdge(wEntId, 'F0_A_M4');
      floorObj.rooms.push({
        id: wEntId,
        floor: 0,
        wing: 'A',
        wingName: 'West Hex Wing',
        type: 'entrance',
        code: 'GATE W',
        sub: 'Side Entry',
        label: 'West Side Entrance',
        points: fmtPts([
          [wEnt[0] - 24, wEnt[1] - 11],
          [wEnt[0] + 24, wEnt[1] - 11],
          [wEnt[0] + 24, wEnt[1] + 11],
          [wEnt[0] - 24, wEnt[1] + 11],
        ]),
        cx: wEnt[0],
        cy: wEnt[1],
      });
    }
  }

  // Connect vertical shafts (lifts & stairs) across all 3 floors.
  // Heavier weight ensures nearest-facility searches strongly prefer the current floor.
  const shaftKeys = [
    { key: 'LIFT_A', vertical: 'elevator', weight: 220 },
    { key: 'LIFT_B', vertical: 'elevator', weight: 220 },
    { key: 'STAIR_W', vertical: 'stairs', weight: 190 },
    { key: 'STAIR_E', vertical: 'stairs', weight: 190 },
    { key: 'STAIR_S', vertical: 'stairs', weight: 190 },
  ];

  for (const shaft of shaftKeys) {
    for (let fl = 0; fl < floors.length - 1; fl++) {
      const fromId = `F${fl}_${shaft.key}`;
      const toId = `F${fl + 1}_${shaft.key}`;
      addEdge(fromId, toId, {
        vertical: shaft.vertical,
        weight: shaft.weight,
      });
    }
  }

  // Pre-selected QR anchor nodes (great for printing stickers near entrances/lifts)
  const qrAnchors = [
    'F0_ENT_MAIN',
    'F0_ENT_WEST',
    'F0_LIFT_A',
    'F0_LIFT_B',
    'F1_LIFT_A',
    'F1_STAIR_S',
    'F2_LIFT_B',
    'F2_STAIR_W',
  ].filter((id) => nodeMap.has(id));

  return {
    meta: {
      name: 'HexCampus Demo',
      version: '1.0.0',
      viewBox: '0 0 1000 840',
      pxToMeters: PX_TO_METERS,
    },
    floors,
    nodes,
    edges,
    qrAnchors,
  };
}
