import { generateDemoBuilding } from './demoBuilding.js';
import { findShortestPath, findNearestOfType, findNearestMatch } from './router.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Application State
const state = {
  building: generateDemoBuilding(),
  currentFloor: 0,
  startId: 'F0_ENT_MAIN',
  endId: null,
  activeRoute: null,
  activeStepIndex: 0,
  elevatorOnly: false,
  typeFilter: null,
  selectedRoomId: null,
  isometric: false,
  // Pan / Zoom / Heading-Up Camera transform
  camX: 500,
  camY: 420,
  panX: 0,
  panY: 0,
  scale: 1,
  rotation: 0,
  dragging: false,
  dragMoved: false,
  dragStartX: 0,
  dragStartY: 0,
  // Dev Graph Editor state
  editorOpen: false,
  editorMode: 'node', // 'node' | 'edge' | 'delete'
  editorEdgeFrom: null,
  sidebarCollapsed: false,
};

const TYPE_LABELS = {
  classroom: 'Classroom',
  cabin: 'Faculty Cabin',
  office: 'Office',
  restroom: 'Restroom',
  elevator: 'Lift / Elevator',
  stairs: 'Stairs',
  entrance: 'Entrance',
  hallway: 'Hallway',
};

// DOM References
const el = {
  buildingName: document.getElementById('building-name'),
  svgStage: document.getElementById('svg-stage'),
  viewport: document.getElementById('map-viewport'),
  svg: document.getElementById('floor-svg'),
  vpGroup: document.getElementById('viewport-group'),
  editorBgImg: document.getElementById('editor-bg-image'),
  layerBase: document.getElementById('layer-base'),
  layerRooms: document.getElementById('layer-rooms'),
  layerBridges: document.getElementById('layer-bridges'),
  layerRoute: document.getElementById('layer-route'),
  layerGraphDebug: document.getElementById('layer-graph-debug'),
  layerMarkers: document.getElementById('layer-markers'),
  layerLabels: document.getElementById('layer-labels'),
  floorSwitcher: document.querySelector('.floor-switcher'),
  floorBannerTitle: document.getElementById('floor-banner-title'),
  floorBannerMeta: document.getElementById('floor-banner-meta'),
  inputStart: document.getElementById('input-start'),
  inputEnd: document.getElementById('input-end'),
  clearStart: document.getElementById('clear-start'),
  clearEnd: document.getElementById('clear-end'),
  dropdownStart: document.getElementById('dropdown-start'),
  dropdownEnd: document.getElementById('dropdown-end'),
  btnSwap: document.getElementById('btn-swap'),
  btnRoute: document.getElementById('btn-route'),
  btnClearRoute: document.getElementById('btn-clear-route'),
  toggleAccessible: document.getElementById('toggle-accessible'),
  directionsPanel: document.getElementById('directions-panel'),
  legendPanel: document.getElementById('legend-panel'),
  roomCountBadge: document.getElementById('room-count-badge'),
  summaryDistance: document.getElementById('summary-distance'),
  summaryTime: document.getElementById('summary-time'),
  summarySteps: document.getElementById('summary-steps'),
  stepBadge: document.getElementById('step-badge'),
  stepFloorTag: document.getElementById('step-floor-tag'),
  stepIcon: document.getElementById('step-icon'),
  stepInstruction: document.getElementById('step-instruction'),
  stepSub: document.getElementById('step-sub'),
  btnPrevStep: document.getElementById('btn-prev-step'),
  btnNextStep: document.getElementById('btn-next-step'),
  stepsList: document.getElementById('steps-list'),
  floatingStepCard: document.getElementById('floating-step-card'),
  fscProgressFill: document.getElementById('fsc-progress-fill'),
  btnCloseStepCard: document.getElementById('btn-close-step-card'),
  workspace: document.querySelector('.workspace'),
  btnSidebarToggle: document.getElementById('btn-sidebar-toggle'),
  sidebarToggleIcon: document.getElementById('sidebar-toggle-icon'),
  sheetHandleBar: document.getElementById('sheet-handle-bar'),
  sheetBackdrop: document.getElementById('sheet-backdrop'),
  btnCompassReset: document.getElementById('btn-compass-reset'),
  compassNeedle: document.getElementById('compass-needle'),
  roomCard: document.getElementById('room-card'),
  roomCardClose: document.getElementById('room-card-close'),
  rcTypeBadge: document.getElementById('rc-type-badge'),
  rcFloor: document.getElementById('rc-floor'),
  rcTitle: document.getElementById('rc-title'),
  rcMeta: document.getElementById('rc-meta'),
  rcSetStart: document.getElementById('rc-set-start'),
  rcSetEnd: document.getElementById('rc-set-end'),
  toast: document.getElementById('toast'),
  btnLocate: document.getElementById('btn-locate'),
  btnViewMode: document.getElementById('btn-view-mode'),
  viewModeLabel: document.getElementById('view-mode-label'),
  btnQr: document.getElementById('btn-qr'),
  qrModal: document.getElementById('qr-modal'),
  qrModalClose: document.getElementById('qr-modal-close'),
  qrList: document.getElementById('qr-list'),
  btnEditor: document.getElementById('btn-editor'),
  btnCloseEditor: document.getElementById('btn-close-editor'),
  editorPanel: document.getElementById('editor-panel'),
  editorNodeType: document.getElementById('editor-node-type'),
  editorNodeLabel: document.getElementById('editor-node-label'),
  editorBgUpload: document.getElementById('editor-bg-upload'),
  editorStats: document.getElementById('editor-stats'),
  btnExportJson: document.getElementById('btn-export-json'),
  btnImportJson: document.getElementById('btn-import-json'),
  editorImportInput: document.getElementById('editor-import-input'),
  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnResetView: document.getElementById('btn-reset-view'),
};

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

let toastTimer = null;
function showToast(msg, duration = 3400) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, duration);
}

function getNodeById(id) {
  return state.building.nodes.find((n) => n.id === id) || null;
}

function floorLabel(level) {
  return level === 0 ? 'G' : String(level);
}

function floorTitle(level) {
  return level === 0 ? 'Ground Floor (G)' : `Floor ${level}`;
}

function getSearchableNodes() {
  return state.building.nodes.filter((n) => n.type !== 'hallway');
}

function updateStatsBadge() {
  const floorRooms = state.building.floors[state.currentFloor]?.rooms.length ?? 0;
  const totalRooms = state.building.floors.reduce((s, f) => s + f.rooms.length, 0);
  el.roomCountBadge.textContent = `${floorRooms} this floor · ${totalRooms} total`;
  el.editorStats.textContent = `${state.building.nodes.length} nodes · ${state.building.edges.length} edges`;
}

/* =========================================================
 * Floor Rendering
 * ========================================================= */
function renderFloorSwitcher() {
  el.floorSwitcher.innerHTML = '';
  const routeFloors = new Set(
    state.activeRoute ? state.activeRoute.nodes.map((n) => n.floor) : []
  );

  // Render top floor first (2 -> 1 -> G) like an elevator panel
  const ordered = [...state.building.floors].sort((a, b) => b.level - a.level);
  for (const f of ordered) {
    const btn = document.createElement('button');
    btn.className = 'floor-btn';
    if (f.level === state.currentFloor) btn.classList.add('active');
    if (routeFloors.has(f.level)) btn.classList.add('has-route');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', f.level === state.currentFloor ? 'true' : 'false');
    btn.innerHTML = `<span>${f.code}</span><span class="fl-sub">${f.level === 0 ? 'GND' : 'FL ' + f.level}</span>`;
    btn.addEventListener('click', () => {
      if (state.currentFloor !== f.level) {
        state.currentFloor = f.level;
        triggerFloorAnim();
        renderAll();
      }
    });
    el.floorSwitcher.appendChild(btn);
  }
}

function renderFloorPlan() {
  const floor = state.building.floors[state.currentFloor];
  if (!floor) return;

  el.floorBannerTitle.textContent = floor.name;
  el.floorBannerMeta.textContent = floor.subtitle;

  el.layerBase.innerHTML = '';
  el.layerRooms.innerHTML = '';
  el.layerBridges.innerHTML = '';
  el.layerLabels.innerHTML = '';

  // 1. Hex wing shells & walkable corridor rings
  for (const wing of floor.wings) {
    el.layerBase.appendChild(
      svgEl('polygon', {
        points: wing.outerPoints,
        fill: '#0f172a',
        stroke: '#334155',
        'stroke-width': 3,
      })
    );
    // Corridor walkway ring highlight
    el.layerBase.appendChild(
      svgEl('polygon', {
        points: wing.corridorOuterPoints,
        fill: '#1e293b',
        stroke: 'rgba(148,163,184,0.22)',
        'stroke-width': 1.2,
      })
    );
    // Inner core island base
    el.layerBase.appendChild(
      svgEl('polygon', {
        points: wing.corridorInnerPoints,
        fill: '#0b1222',
        stroke: '#334155',
        'stroke-width': 1.5,
      })
    );
    // Subtle wing title below corridor
    const wt = svgEl('text', {
      x: wing.cx,
      y: wing.cy + 207,
      class: 'wing-title',
    });
    wt.textContent = wing.shortName.toUpperCase();
    el.layerLabels.appendChild(wt);
  }

  // 2. Glass bridges connecting the hexagons
  for (const br of floor.bridges) {
    el.layerBridges.appendChild(
      svgEl('polygon', {
        points: br.points,
        fill: 'rgba(30, 41, 59, 0.92)',
        stroke: 'rgba(56, 189, 248, 0.42)',
        'stroke-width': 1.5,
      })
    );
  }

  // 3. Trapezium rooms & inner core pods
  for (const room of floor.rooms) {
    const classes = ['room-shape', `room-${room.type}`];
    if (state.typeFilter && room.type !== state.typeFilter) {
      classes.push('dimmed');
    } else if (state.typeFilter && room.type === state.typeFilter) {
      classes.push('highlighted');
    }
    if (state.selectedRoomId === room.id) {
      classes.push('highlighted');
    }

    const poly = svgEl('polygon', {
      points: room.points,
      class: classes.join(' '),
      'data-room-id': room.id,
    });
    poly.addEventListener('click', (e) => {
      if (state.editorOpen || state.dragMoved) return;
      e.stopPropagation();
      openRoomCard(room);
    });
    el.layerRooms.appendChild(poly);

    // Room labels (counter-rotated so text always stays upright when map rotates!)
    const rotTransform =
      Math.abs(state.rotation) > 0.5
        ? `rotate(${(-state.rotation).toFixed(2)} ${room.cx} ${room.cy})`
        : '';
    const labelGroup = svgEl('g', {
      class: 'upright-label',
      'data-cx': room.cx,
      'data-cy': room.cy,
      transform: rotTransform,
    });

    const t = svgEl('text', {
      x: room.cx,
      y: room.sub ? room.cy - 3.5 : room.cy,
      class: 'room-label',
    });
    t.textContent = room.code;
    if (state.typeFilter && room.type !== state.typeFilter) {
      t.setAttribute('opacity', '0.28');
    }
    labelGroup.appendChild(t);

    if (room.sub) {
      const sub = svgEl('text', {
        x: room.cx,
        y: room.cy + 5.8,
        class: 'room-sublabel',
      });
      sub.textContent = room.sub;
      if (state.typeFilter && room.type !== state.typeFilter) {
        sub.setAttribute('opacity', '0.24');
      }
      labelGroup.appendChild(sub);
    }
    el.layerLabels.appendChild(labelGroup);
  }
}

function renderRouteOverlay() {
  el.layerRoute.innerHTML = '';
  el.layerMarkers.innerHTML = '';

  const fl = state.currentFloor;

  // Draw start/end pins even before route is calculated
  const startNode = state.startId ? getNodeById(state.startId) : null;
  const endNode = state.endId ? getNodeById(state.endId) : null;

  if (state.activeRoute) {
    const nodes = state.activeRoute.nodes;
    // Break path into contiguous same-floor segments
    let seg = [];
    const segments = [];
    for (const n of nodes) {
      if (n.floor === fl) {
        seg.push(n);
      } else if (seg.length) {
        segments.push(seg);
        seg = [];
      }
    }
    if (seg.length) segments.push(seg);

    for (const s of segments) {
      if (s.length < 2) continue;
      const d = s
        .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.x} ${n.y}`)
        .join(' ');
      el.layerRoute.appendChild(svgEl('path', { d, class: 'route-line-bg' }));
      el.layerRoute.appendChild(svgEl('path', { d, class: 'route-line-main' }));
    }

    // Highlight active step segment in amber
    const step = state.activeRoute.steps[state.activeStepIndex];
    if (step) {
      const stepNodes = step.nodeIds
        .map((id) => getNodeById(id))
        .filter((n) => n && n.floor === fl);
      if (stepNodes.length >= 2) {
        const dActive = stepNodes
          .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.x} ${n.y}`)
          .join(' ');
        el.layerRoute.appendChild(svgEl('path', { d: dActive, class: 'route-line-active' }));
      }

      // Pulsing "You are here" marker for the current step
      if (step.focusNode && step.focusNode.floor === fl) {
        const p = step.focusNode;
        el.layerMarkers.appendChild(
          svgEl('circle', {
            cx: p.x,
            cy: p.y,
            r: 12,
            fill: 'rgba(245, 158, 11, 0.35)',
            class: 'pulse-ring',
          })
        );
        el.layerMarkers.appendChild(
          svgEl('circle', {
            cx: p.x,
            cy: p.y,
            r: 6.5,
            fill: '#f59e0b',
            stroke: '#fff',
            'stroke-width': 2.2,
          })
        );
      }
    }
  }

  // Start Marker (Green)
  if (startNode && startNode.floor === fl) {
    el.layerMarkers.appendChild(
      svgEl('circle', {
        cx: startNode.x,
        cy: startNode.y,
        r: 9,
        fill: '#10b981',
        stroke: '#fff',
        'stroke-width': 2.2,
      })
    );
  }

  // End Marker (Red)
  if (endNode && endNode.floor === fl) {
    el.layerMarkers.appendChild(
      svgEl('circle', {
        cx: endNode.x,
        cy: endNode.y,
        r: 9.5,
        fill: '#ef4444',
        stroke: '#fff',
        'stroke-width': 2.2,
      })
    );
  }
}

function renderGraphDebug() {
  el.layerGraphDebug.innerHTML = '';
  if (!state.editorOpen) return;

  const fl = state.currentFloor;
  const nodeMap = new Map(state.building.nodes.map((n) => [n.id, n]));

  // Draw edges on current floor
  for (const e of state.building.edges) {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) continue;
    if (a.floor !== fl || b.floor !== fl) continue;
    el.layerGraphDebug.appendChild(
      svgEl('line', {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        stroke: 'rgba(56, 189, 248, 0.55)',
        'stroke-width': 1.5,
      })
    );
  }

  // Draw nodes on current floor
  for (const n of state.building.nodes) {
    if (n.floor !== fl) continue;
    const isSelected = state.editorEdgeFrom === n.id;
    const dot = svgEl('circle', {
      cx: n.x,
      cy: n.y,
      r: isSelected ? 7.5 : n.type === 'hallway' ? 3.8 : 5.5,
      fill: isSelected ? '#f59e0b' : n.type === 'hallway' ? '#38bdf8' : '#a855f7',
      stroke: '#0f172a',
      'stroke-width': 1.4,
      style: 'cursor:pointer',
    });
    dot.addEventListener('click', (ev) => {
      ev.stopPropagation();
      handleEditorNodeClick(n);
    });
    el.layerGraphDebug.appendChild(dot);
  }
}

function renderAll() {
  renderFloorSwitcher();
  renderFloorPlan();
  renderRouteOverlay();
  renderGraphDebug();
  updateStatsBadge();
}

/* =========================================================
 * Pan, Zoom & Heading-Up Camera Controller
 * ========================================================= */
function applyTransform(animate = false) {
  el.vpGroup.classList.toggle('camera-animate', animate);
  el.vpGroup.setAttribute(
    'transform',
    `translate(${(500 + state.panX).toFixed(1)} ${(420 + state.panY).toFixed(1)}) rotate(${state.rotation.toFixed(2)}) scale(${state.scale.toFixed(3)}) translate(${(-state.camX).toFixed(1)} ${(-state.camY).toFixed(1)})`
  );

  // Keep room labels upright when the map rotates
  const labelRot = Math.abs(state.rotation) > 0.5 ? -state.rotation : 0;
  el.layerLabels.querySelectorAll('.upright-label').forEach((g) => {
    const cx = g.getAttribute('data-cx');
    const cy = g.getAttribute('data-cy');
    g.setAttribute('transform', labelRot ? `rotate(${labelRot.toFixed(2)} ${cx} ${cy})` : '');
  });

  // Update compass reset button visibility & needle
  const isRotated = Math.abs(state.rotation) > 2;
  if (el.btnCompassReset) {
    el.btnCompassReset.hidden = !isRotated;
  }
  if (el.compassNeedle) {
    el.compassNeedle.style.transform = `rotate(${state.rotation.toFixed(1)}deg)`;
  }
}

function resetView(animate = true) {
  state.camX = 500;
  state.camY = 420;
  state.panX = 0;
  state.panY = 0;
  state.scale = 1;
  state.rotation = 0;
  applyTransform(animate);
}

/**
 * Shortest signed angular delta so rotation never spins the long way around.
 */
function shortestAngle(currentDeg, targetDeg) {
  let diff = ((targetDeg - currentDeg + 540) % 360) - 180;
  return currentDeg + diff;
}

function focusOnNode(node, animate = true, customScale = null) {
  if (!node) {
    resetView(animate);
    return;
  }
  const isMobile = window.innerWidth <= 860;
  state.camX = node.x;
  state.camY = node.y;
  state.panX = 0;
  // Slightly lift camera upward on phones when a bottom card is showing
  const hasCard = !el.floatingStepCard.hidden || !el.roomCard.hidden;
  state.panY = isMobile ? (hasCard ? -90 : -15) : -10;
  state.scale = customScale ?? (isMobile ? 3.15 : 2.35);
  state.rotation = shortestAngle(state.rotation, 0);
  applyTransform(animate);
}

/**
 * Keep a steady close-up follow camera centered on where the user currently is,
 * never zooming way out on long segments, with heading-up rotation straight UP.
 */
function focusCameraOnStep(step) {
  if (!step || !step.focusNode) return;
  const fl = step.floor;
  const segNodes = step.nodeIds
    .map((id) => getNodeById(id))
    .filter((n) => n && n.floor === fl);

  const isMobile = window.innerWidth <= 860;
  // Always keep camera focused on the active marker/user position at a steady zoom
  const targetX = step.focusNode.x;
  const targetY = step.focusNode.y;
  const targetScale = isMobile ? 3.0 : 2.25;
  let targetRot = shortestAngle(state.rotation, 0);

  if (segNodes.length >= 2) {
    const a = segNodes[0];
    const b = segNodes[segNodes.length - 1];
    // Compute heading angle so vector (a -> b) points straight UP (-90 deg)
    const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    targetRot = shortestAngle(state.rotation, -90 - angleDeg);
  }

  state.camX = targetX;
  state.camY = targetY;
  state.panX = 0;
  // Offset upward so the active marker always stays clear of the floating bottom popup
  state.panY = isMobile ? -95 : -45;
  state.scale = targetScale;
  state.rotation = targetRot;
  applyTransform(true);
}

function refocusCurrentLocation() {
  const activeStep = state.activeRoute?.steps?.[state.activeStepIndex];
  const targetNode =
    activeStep?.focusNode || (state.startId ? getNodeById(state.startId) : null);

  if (targetNode) {
    if (targetNode.floor !== state.currentFloor) {
      state.currentFloor = targetNode.floor;
      triggerFloorAnim();
      renderAll();
    }
    if (activeStep) {
      focusCameraOnStep(activeStep);
    } else {
      focusOnNode(targetNode, true);
    }
    showToast(`Refocused on ${targetNode.label || 'current location'}`, 1600);
  } else {
    resetView(true);
  }
}

function zoomAt(factor) {
  state.scale = Math.max(0.55, Math.min(5.0, state.scale * factor));
  applyTransform(false);
}

function screenToSvgCoords(clientX, clientY) {
  const pt = el.svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = el.vpGroup.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const transformed = pt.matrixTransform(ctm.inverse());
  return { x: transformed.x, y: transformed.y };
}

el.viewport.addEventListener('pointerdown', (e) => {
  if (state.editorOpen) return;
  if (e.target.closest('button')) return;
  state.dragging = true;
  state.dragMoved = false;
  state.dragStartX = e.clientX;
  state.dragStartY = e.clientY;
  el.viewport.classList.add('grabbing');
});

window.addEventListener('pointermove', (e) => {
  if (!state.dragging) return;
  const dx = e.clientX - state.dragStartX;
  const dy = e.clientY - state.dragStartY;
  if (Math.hypot(dx, dy) > 3) state.dragMoved = true;
  state.dragStartX = e.clientX;
  state.dragStartY = e.clientY;
  // Convert screen px delta to SVG viewBox units roughly
  const rect = el.svg.getBoundingClientRect();
  const scaleFactor = 1000 / Math.max(1, rect.width);
  state.panX += dx * scaleFactor;
  state.panY += dy * scaleFactor;
  applyTransform();
});

window.addEventListener('pointerup', () => {
  state.dragging = false;
  el.viewport.classList.remove('grabbing');
});

el.viewport.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoomAt(e.deltaY < 0 ? 1.12 : 0.89);
  },
  { passive: false }
);

// Two-finger pinch-to-zoom for mobile phones
let pinchStartDist = null;
el.viewport.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
    }
  },
  { passive: true }
);
el.viewport.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2 && pinchStartDist) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      if (d > 0 && pinchStartDist > 0) {
        const factor = d / pinchStartDist;
        if (Math.abs(factor - 1) > 0.01) {
          zoomAt(factor);
          pinchStartDist = d;
        }
      }
    }
  },
  { passive: false }
);
el.viewport.addEventListener('touchend', () => {
  pinchStartDist = null;
});

el.btnZoomIn.addEventListener('click', () => zoomAt(1.22));
el.btnZoomOut.addEventListener('click', () => zoomAt(0.82));
el.btnResetView.addEventListener('click', refocusCurrentLocation);
el.btnCompassReset?.addEventListener('click', () => {
  state.rotation = shortestAngle(state.rotation, 0);
  applyTransform(true);
});

/* =========================================================
 * Room Popover & Search Dropdowns
 * ========================================================= */
function syncBottomCardState() {
  const hasCard = !el.floatingStepCard.hidden || !el.roomCard.hidden;
  el.viewport.classList.toggle('has-bottom-card', hasCard);
}

function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = collapsed;
  el.workspace.classList.toggle('sidebar-collapsed', collapsed);
  if (el.sidebarToggleIcon) {
    el.sidebarToggleIcon.textContent = collapsed ? '›' : '‹';
  }
  const sidebarEl = document.getElementById('sidebar');
  if (sidebarEl) {
    sidebarEl.style.transform = '';
    sidebarEl.classList.remove('sheet-dragging');
  }
  if (el.sheetBackdrop) {
    const showBackdrop = !collapsed && window.innerWidth <= 860;
    el.sheetBackdrop.hidden = !showBackdrop;
    el.sheetBackdrop.style.opacity = '';
  }
}

el.btnSidebarToggle.addEventListener('click', () => {
  setSidebarCollapsed(!state.sidebarCollapsed);
});

el.sheetBackdrop?.addEventListener('click', () => {
  setSidebarCollapsed(true);
});

// Touch swipe-down gesture to smoothly dismiss mobile bottom sheet
(() => {
  const sidebarEl = document.getElementById('sidebar');
  if (!sidebarEl) return;

  let startY = 0;
  let startTime = 0;
  let curDy = 0;
  let draggingSheet = false;
  let startedOnHandle = false;

  const beginDrag = (clientY, fromHandle) => {
    if (window.innerWidth > 860 || state.sidebarCollapsed) return;
    if (!fromHandle && sidebarEl.scrollTop > 2) return;
    startY = clientY;
    startTime = performance.now();
    curDy = 0;
    draggingSheet = true;
    startedOnHandle = fromHandle;
    sidebarEl.classList.add('sheet-dragging');
  };

  const moveDrag = (clientY, e) => {
    if (!draggingSheet) return;
    const dy = clientY - startY;
    if (dy <= 0) {
      curDy = 0;
      sidebarEl.style.transform = 'translateY(0)';
      return;
    }
    curDy = dy;
    if (e && e.cancelable) e.preventDefault();
    sidebarEl.style.transform = `translateY(${dy}px)`;
    if (el.sheetBackdrop) {
      const fade = Math.max(0.1, 1 - dy / 340);
      el.sheetBackdrop.style.opacity = String(fade);
    }
  };

  const endDrag = () => {
    if (!draggingSheet) return;
    draggingSheet = false;
    sidebarEl.classList.remove('sheet-dragging');
    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = curDy / elapsed; // px/ms

    // Close if dragged down > 75px, fast flick down, or quick tap on handle bar
    if (curDy > 75 || velocity > 0.45 || (startedOnHandle && curDy < 6 && elapsed < 220)) {
      setSidebarCollapsed(true);
    } else {
      sidebarEl.style.transform = '';
      if (el.sheetBackdrop) el.sheetBackdrop.style.opacity = '';
    }
    curDy = 0;
  };

  // Handle bar supports both touch and mouse/pointer drag
  el.sheetHandleBar?.addEventListener('pointerdown', (e) => {
    beginDrag(e.clientY, true);
    el.sheetHandleBar.setPointerCapture?.(e.pointerId);
  });
  el.sheetHandleBar?.addEventListener('pointermove', (e) => moveDrag(e.clientY, e));
  el.sheetHandleBar?.addEventListener('pointerup', endDrag);
  el.sheetHandleBar?.addEventListener('pointercancel', endDrag);

  // Entire sheet supports swipe-down when scrolled to the top
  sidebarEl.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1 && !e.target.closest('#sheet-handle-bar')) {
        beginDrag(e.touches[0].clientY, false);
      }
    },
    { passive: true }
  );
  sidebarEl.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 1) moveDrag(e.touches[0].clientY, e);
    },
    { passive: false }
  );
  sidebarEl.addEventListener('touchend', endDrag);
  sidebarEl.addEventListener('touchcancel', endDrag);
})();

function triggerFloorAnim() {
  el.svg.classList.remove('floor-enter');
  void el.svg.offsetWidth; // reflow to restart CSS animation
  el.svg.classList.add('floor-enter');
}

function openRoomCard(room) {
  state.selectedRoomId = room.id;
  el.rcTypeBadge.textContent = TYPE_LABELS[room.type] || room.type;
  el.rcFloor.textContent = `Floor ${floorLabel(room.floor)}`;
  el.rcTitle.textContent = room.label;
  el.rcMeta.textContent = room.wingName || '';
  el.roomCard.hidden = false;
  // Temporarily hide floating step card so they don't overlap
  el.floatingStepCard.hidden = true;
  if (window.innerWidth <= 860) setSidebarCollapsed(true);
  syncBottomCardState();
  renderFloorPlan();
  renderRouteOverlay();
}

function closeRoomCard() {
  state.selectedRoomId = null;
  el.roomCard.hidden = true;
  if (state.activeRoute) {
    el.floatingStepCard.hidden = false;
  }
  syncBottomCardState();
  renderFloorPlan();
  renderRouteOverlay();
}

el.roomCardClose.addEventListener('click', closeRoomCard);

el.rcSetStart.addEventListener('click', () => {
  if (!state.selectedRoomId) return;
  setStartNode(state.selectedRoomId);
  closeRoomCard();
});

el.rcSetEnd.addEventListener('click', () => {
  if (!state.selectedRoomId) return;
  setEndNode(state.selectedRoomId);
  closeRoomCard();
  if (state.startId) computeAndRenderRoute();
});

function setStartNode(id) {
  const n = getNodeById(id);
  if (!n) return;
  state.startId = id;
  el.inputStart.value = `${n.label} (F${floorLabel(n.floor)})`;
  el.clearStart.hidden = false;
  renderRouteOverlay();
}

function setEndNode(id) {
  const n = getNodeById(id);
  if (!n) return;
  state.endId = id;
  el.inputEnd.value = `${n.label} (F${floorLabel(n.floor)})`;
  el.clearEnd.hidden = false;
  renderRouteOverlay();
}

function setupAutocomplete(inputEl, dropdownEl, clearEl, onSelect) {
  function renderList(query) {
    const q = query.trim().toLowerCase();
    const matches = getSearchableNodes()
      .filter((n) => {
        if (!q) return true;
        return (
          (n.label || '').toLowerCase().includes(q) ||
          (n.code || '').toLowerCase().includes(q) ||
          (n.type || '').toLowerCase().includes(q) ||
          `floor ${floorLabel(n.floor)}`.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);

    dropdownEl.innerHTML = '';
    if (!matches.length) {
      dropdownEl.innerHTML = `<div class="dropdown-item"><span class="dropdown-item-meta">No matching room found</span></div>`;
      dropdownEl.hidden = false;
      return;
    }

    for (const m of matches) {
      const item = document.createElement('div');
      item.className = 'dropdown-item';
      item.innerHTML = `
        <span>${m.label || m.code}</span>
        <span class="dropdown-item-meta">${TYPE_LABELS[m.type] || m.type} · F${floorLabel(m.floor)}</span>
      `;
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        onSelect(m.id);
        dropdownEl.hidden = true;
      });
      dropdownEl.appendChild(item);
    }
    dropdownEl.hidden = false;
  }

  inputEl.addEventListener('focus', () => renderList(inputEl.value));
  inputEl.addEventListener('input', () => {
    clearEl.hidden = !inputEl.value;
    renderList(inputEl.value);
  });
  inputEl.addEventListener('blur', () => {
    setTimeout(() => (dropdownEl.hidden = true), 150);
  });
  clearEl.addEventListener('click', () => {
    inputEl.value = '';
    clearEl.hidden = true;
    onSelect(null);
  });
}

setupAutocomplete(el.inputStart, el.dropdownStart, el.clearStart, (id) => {
  state.startId = id;
  if (id) {
    const n = getNodeById(id);
    el.inputStart.value = `${n.label} (F${floorLabel(n.floor)})`;
    el.clearStart.hidden = false;
  }
  renderRouteOverlay();
});

setupAutocomplete(el.inputEnd, el.dropdownEnd, el.clearEnd, (id) => {
  state.endId = id;
  if (id) {
    const n = getNodeById(id);
    el.inputEnd.value = `${n.label} (F${floorLabel(n.floor)})`;
    el.clearEnd.hidden = false;
  }
  renderRouteOverlay();
});

/* =========================================================
 * Routing & Step-by-Step Navigation
 * ========================================================= */
function computeAndRenderRoute() {
  if (!state.startId || !state.endId) {
    showToast('Select both a starting point and a destination.');
    return;
  }

  const route = findShortestPath(state.building, state.startId, state.endId, {
    elevatorOnly: state.elevatorOnly,
  });

  if (!route) {
    showToast('No path found with current settings. Try disabling "Lift only".');
    return;
  }

  state.activeRoute = route;
  state.activeStepIndex = 0;

  el.roomCard.hidden = true;
  el.directionsPanel.hidden = false;
  el.floatingStepCard.hidden = false;
  el.legendPanel.hidden = true;
  el.btnClearRoute.hidden = false;

  // Auto-collapse sidebar so the full map + floating instruction popup take center stage
  setSidebarCollapsed(true);
  syncBottomCardState();

  el.summaryDistance.textContent = `${route.distanceMeters} m`;
  el.summaryTime.textContent =
    route.durationSec < 60
      ? `${route.durationSec} s`
      : `${Math.ceil(route.durationSec / 60)} min`;
  el.summarySteps.textContent = String(route.steps.length);

  renderStepsList();
  goToStep(0);
}

function renderStepsList() {
  el.stepsList.innerHTML = '';
  if (!state.activeRoute) return;

  state.activeRoute.steps.forEach((step, idx) => {
    const row = document.createElement('div');
    row.className = 'step-row' + (idx === state.activeStepIndex ? ' active' : '');
    row.innerHTML = `
      <span class="step-row-icon">${step.icon}</span>
      <div>
        <div class="step-row-text">${step.instruction}</div>
        <div class="step-row-meta">${step.sub}</div>
      </div>
    `;
    row.addEventListener('click', () => goToStep(idx));
    el.stepsList.appendChild(row);
  });
}

function goToStep(index) {
  if (!state.activeRoute) return;
  const steps = state.activeRoute.steps;
  const clamped = Math.max(0, Math.min(steps.length - 1, index));
  state.activeStepIndex = clamped;
  const step = steps[clamped];

  // Auto-switch floor when moving into a step on a different floor
  if (step.floor !== state.currentFloor) {
    state.currentFloor = step.floor;
    triggerFloorAnim();
    showToast(`Switched to ${floorTitle(step.floor)}`, 1800);
  }

  const pct = steps.length > 1 ? Math.round((clamped / (steps.length - 1)) * 100) : 100;
  el.fscProgressFill.style.width = `${pct}%`;
  el.floatingStepCard.hidden = false;
  el.roomCard.hidden = true;

  el.stepBadge.textContent = `Step ${clamped + 1} of ${steps.length}`;
  el.stepFloorTag.textContent = `Floor ${floorLabel(step.floor)}`;
  el.stepIcon.textContent = step.icon;
  el.stepInstruction.textContent = step.instruction;
  el.stepSub.textContent = step.sub;

  el.btnPrevStep.disabled = clamped === 0;
  el.btnNextStep.textContent =
    clamped === steps.length - 1 ? 'Done ✓' : 'Next Step →';

  // Highlight active row in list
  const rows = el.stepsList.querySelectorAll('.step-row');
  rows.forEach((r, i) => {
    r.classList.toggle('active', i === clamped);
    if (i === clamped) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  renderAll();
  focusCameraOnStep(step);
}

function clearRoute() {
  state.activeRoute = null;
  state.activeStepIndex = 0;
  el.directionsPanel.hidden = true;
  el.floatingStepCard.hidden = true;
  el.legendPanel.hidden = false;
  el.btnClearRoute.hidden = true;
  syncBottomCardState();
  renderAll();
  const focus = state.startId ? getNodeById(state.startId) : null;
  if (focus) focusOnNode(focus, true);
  else resetView(true);
}

el.btnRoute.addEventListener('click', computeAndRenderRoute);
el.btnClearRoute.addEventListener('click', clearRoute);

el.btnSwap.addEventListener('click', () => {
  const tmpId = state.startId;
  state.startId = state.endId;
  state.endId = tmpId;

  const tmpVal = el.inputStart.value;
  el.inputStart.value = el.inputEnd.value;
  el.inputEnd.value = tmpVal;
  el.clearStart.hidden = !el.inputStart.value;
  el.clearEnd.hidden = !el.inputEnd.value;

  if (state.startId && state.endId) computeAndRenderRoute();
  else renderRouteOverlay();
});

el.toggleAccessible.addEventListener('change', (e) => {
  state.elevatorOnly = e.target.checked;
  if (state.activeRoute) computeAndRenderRoute();
});

el.btnPrevStep.addEventListener('click', () => goToStep(state.activeStepIndex - 1));
el.btnNextStep.addEventListener('click', () => {
  if (!state.activeRoute) return;
  if (state.activeStepIndex === state.activeRoute.steps.length - 1) {
    const dest = state.activeRoute.nodes[state.activeRoute.nodes.length - 1];
    clearRoute();
    showToast(`Arrived at ${dest?.label || 'destination'}! 🎉`);
  } else {
    goToStep(state.activeStepIndex + 1);
  }
});

el.btnCloseStepCard.addEventListener('click', () => {
  clearRoute();
});

// Keyboard shortcuts: ArrowLeft / ArrowRight for Prev/Next step
window.addEventListener('keydown', (e) => {
  if (!state.activeRoute) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowRight') goToStep(state.activeStepIndex + 1);
  if (e.key === 'ArrowLeft') goToStep(state.activeStepIndex - 1);
});

// Quick action chips
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (chip.dataset.quickDemo) {
      setStartNode('F0_ENT_MAIN');
      // Pick a room in East Hex Wing on Floor 2 to showcase bridge + lift/stairs!
      const demoEnd =
        state.building.nodes.find((n) => n.floor === 2 && n.wing === 'B' && n.type === 'classroom') ||
        state.building.nodes.find((n) => n.floor === 2 && n.type === 'classroom');
      if (demoEnd) {
        setEndNode(demoEnd.id);
        computeAndRenderRoute();
      }
      return;
    }

    const type = chip.dataset.quickType;
    if (!state.startId) {
      setStartNode('F0_ENT_MAIN');
    }
    const opts = { elevatorOnly: state.elevatorOnly };
    let found = null;
    if (type === 'restroom_m') {
      found = findNearestMatch(
        state.building,
        state.startId,
        (n) => n.type === 'restroom' && n.gender === 'male',
        opts
      );
    } else if (type === 'restroom_f') {
      found = findNearestMatch(
        state.building,
        state.startId,
        (n) => n.type === 'restroom' && n.gender === 'female',
        opts
      );
    } else {
      found = findNearestOfType(state.building, state.startId, type, opts);
    }
    if (found) {
      setEndNode(found.target.id);
      computeAndRenderRoute();
    } else {
      showToast(`No reachable ${type.replace('_', ' ')} found.`);
    }
  });
});

// Legend room type filters
document.querySelectorAll('.legend-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.filter;
    state.typeFilter = state.typeFilter === type ? null : type;
    document.querySelectorAll('.legend-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === state.typeFilter);
    });
    renderFloorPlan();
  });
});

/* =========================================================
 * Topbar Actions (Location, 2D/2.5D, QR Anchors, Editor)
 * ========================================================= */
el.btnLocate.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showToast('GPS unavailable indoors — pick a start room or scan a QR anchor.');
    return;
  }
  showToast('Checking GPS signal...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      // In production, compare pos.coords against building entrance lat/lng bounds.
      setStartNode('F0_ENT_MAIN');
      showToast(
        `GPS found (±${Math.round(pos.coords.accuracy)}m) — snapped to Main Entrance. Use QR or "Next" indoors.`
      );
    },
    () => {
      showToast('Indoor location unavailable — select your nearest landmark or scan a QR code.');
    },
    { timeout: 3500 }
  );
});

el.btnViewMode.addEventListener('click', () => {
  state.isometric = !state.isometric;
  el.svgStage.classList.toggle('isometric', state.isometric);
  el.btnViewMode.classList.toggle('active', state.isometric);
  el.viewModeLabel.textContent = state.isometric ? '2.5D' : '2D';
});

// QR Code Anchors Modal
function renderQrList() {
  el.qrList.innerHTML = '';
  const anchors = state.building.qrAnchors || [];
  for (const id of anchors) {
    const node = getNodeById(id);
    if (!node) continue;
    const url = `${window.location.origin}${window.location.pathname}?from=${encodeURIComponent(id)}`;
    const row = document.createElement('div');
    row.className = 'qr-item';
    row.innerHTML = `
      <div class="qr-item-info">
        <strong>${node.label} (Floor ${floorLabel(node.floor)})</strong>
        <span>?from=${id}</span>
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-outline btn-sm" data-copy="${url}">Copy URL</button>
        <button class="btn btn-primary btn-sm" data-sim="${id}">Simulate Scan</button>
      </div>
    `;
    row.querySelector('[data-copy]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        showToast('Anchor URL copied!');
      } catch {
        showToast(`URL: ?from=${id}`);
      }
    });
    row.querySelector('[data-sim]').addEventListener('click', () => {
      setStartNode(id);
      state.currentFloor = node.floor;
      el.qrModal.hidden = true;
      showToast(`QR scanned: Located at ${node.label}`);
      renderAll();
    });
    el.qrList.appendChild(row);
  }
}

el.btnQr.addEventListener('click', () => {
  renderQrList();
  el.qrModal.hidden = false;
});
el.qrModalClose.addEventListener('click', () => (el.qrModal.hidden = true));
el.qrModal.addEventListener('click', (e) => {
  if (e.target === el.qrModal) el.qrModal.hidden = true;
});

/* =========================================================
 * Dev Graph Editor (for real PDF floorplan onboarding)
 * ========================================================= */
function toggleEditor(open) {
  state.editorOpen = open;
  state.editorEdgeFrom = null;
  el.editorPanel.hidden = !open;
  el.btnEditor.classList.toggle('active', open);
  el.viewport.classList.toggle('editor-active', open);
  if (open) {
    setSidebarCollapsed(false);
    el.legendPanel.hidden = true;
    showToast('Editor mode: click map to place nodes, or upload your PDF floorplan SVG/PNG.', 4000);
  } else if (!state.activeRoute) {
    el.legendPanel.hidden = false;
  }
  renderGraphDebug();
}

el.btnEditor.addEventListener('click', () => toggleEditor(!state.editorOpen));
el.btnCloseEditor.addEventListener('click', () => toggleEditor(false));

document.querySelectorAll('[data-editor-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.editorMode = btn.dataset.editorMode;
    state.editorEdgeFrom = null;
    document.querySelectorAll('[data-editor-mode]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderGraphDebug();
  });
});

el.svg.addEventListener('click', (e) => {
  if (!state.editorOpen) return;
  if (state.editorMode !== 'node') return;
  const pt = screenToSvgCoords(e.clientX, e.clientY);
  const type = el.editorNodeType.value;
  const customLabel = el.editorNodeLabel.value.trim();
  const id = `F${state.currentFloor}_N${Date.now().toString(36).slice(-4)}`;
  state.building.nodes.push({
    id,
    floor: state.currentFloor,
    wing: 'Custom',
    x: Math.round(pt.x * 10) / 10,
    y: Math.round(pt.y * 10) / 10,
    type,
    code: customLabel || id,
    label: customLabel || `${TYPE_LABELS[type] || type} ${id}`,
  });
  el.editorNodeLabel.value = '';
  renderGraphDebug();
  updateStatsBadge();
});

function handleEditorNodeClick(node) {
  if (state.editorMode === 'edge') {
    if (!state.editorEdgeFrom) {
      state.editorEdgeFrom = node.id;
      showToast(`Selected ${node.label} — click another node to connect.`);
    } else if (state.editorEdgeFrom !== node.id) {
      const a = getNodeById(state.editorEdgeFrom);
      const w = Math.max(1, Math.round(Math.hypot(a.x - node.x, a.y - node.y) * 10) / 10);
      state.building.edges.push({ from: a.id, to: node.id, weight: w });
      state.editorEdgeFrom = null;
      showToast('Edge connected!');
      if (state.activeRoute) computeAndRenderRoute();
    } else {
      state.editorEdgeFrom = null;
    }
    renderGraphDebug();
    updateStatsBadge();
  } else if (state.editorMode === 'delete') {
    state.building.nodes = state.building.nodes.filter((n) => n.id !== node.id);
    state.building.edges = state.building.edges.filter(
      (e) => e.from !== node.id && e.to !== node.id
    );
    showToast(`Deleted node ${node.label}`);
    renderGraphDebug();
    updateStatsBadge();
  }
}

el.editorBgUpload.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  el.editorBgImg.setAttribute('href', url);
  el.editorBgImg.removeAttribute('hidden');
  showToast(`Loaded overlay: ${file.name}`);
});

el.btnExportJson.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state.building, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'building.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported building.json!');
});

el.btnImportJson.addEventListener('click', () => el.editorImportInput.click());
el.editorImportInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed.floors || !parsed.nodes || !parsed.edges) {
        throw new Error('Invalid format');
      }
      state.building = parsed;
      state.currentFloor = parsed.floors[0]?.level ?? 0;
      clearRoute();
      el.buildingName.textContent = parsed.meta?.name || 'Custom Building';
      showToast(`Imported ${file.name}`);
    } catch {
      showToast('Invalid building JSON file.');
    }
  };
  reader.readAsText(file);
});

/* =========================================================
 * Init (including URL deep-link support for QR anchors)
 * ========================================================= */
function init() {
  const params = new URLSearchParams(window.location.search);
  const fromParam = params.get('from');
  const toParam = params.get('to');

  if (fromParam && getNodeById(fromParam)) {
    setStartNode(fromParam);
    state.currentFloor = getNodeById(fromParam).floor;
    showToast(`Located via QR anchor: ${getNodeById(fromParam).label}`);
  } else {
    setStartNode('F0_ENT_MAIN');
  }

  if (toParam && getNodeById(toParam)) {
    setEndNode(toParam);
    computeAndRenderRoute();
  } else if (window.innerWidth <= 860) {
    // Start collapsed on mobile so the full map is visible immediately
    setSidebarCollapsed(true);
  }

  syncBottomCardState();
  renderAll();
  // Focus immediately on the user's current location (or Main Entrance by default)
  const startNode = state.startId ? getNodeById(state.startId) : null;
  if (!state.activeRoute && startNode) {
    focusOnNode(startNode, false);
  }
}

init();

// Register Service Worker for installable PWA & offline support
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

