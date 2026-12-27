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
  editorMode: 'node', // 'node' | 'edge' | 'vertical' | 'calibrate' | 'delete'
  editorEdgeFrom: null,
  editorHistory: [],
  calibratePt1: null,
  sidebarCollapsed: false,
  offCenter: false,
  // Persisted Favorites & Recents
  favorites: JSON.parse(localStorage.getItem('hexnav_favorites') || '[]'),
  recent: JSON.parse(localStorage.getItem('hexnav_recent') || '[]'),
  // Live phone compass state
  compassActive: false,
  compassHeading: null, // unwrapped continuous angle (never wraps 359 <-> 0)
  compassListener: null,
  compassEventName: null,
};

function haptic(pattern = 14) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

function saveLocalLists() {
  try {
    localStorage.setItem('hexnav_favorites', JSON.stringify(state.favorites));
    localStorage.setItem('hexnav_recent', JSON.stringify(state.recent));
  } catch {}
}

function pushRecent(nodeId) {
  if (!nodeId) return;
  state.recent = [nodeId, ...state.recent.filter((id) => id !== nodeId)].slice(0, 5);
  saveLocalLists();
  renderSavedRooms();
}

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
  btnRecenter: document.getElementById('btn-recenter'),
  btnShareRoute: document.getElementById('btn-share-route'),
  btnReverseRoute: document.getElementById('btn-reverse-route'),
  stepControlsBar: document.getElementById('step-controls-bar'),
  rcFavBtn: document.getElementById('rc-fav-btn'),
  savedRoomsSection: document.getElementById('saved-rooms-section'),
  favoritesRow: document.getElementById('favorites-row'),
  favoritesChips: document.getElementById('favorites-chips'),
  recentRow: document.getElementById('recent-row'),
  recentChips: document.getElementById('recent-chips'),
  btnScanQr: document.getElementById('btn-scan-qr'),
  btnOpenScannerFromModal: document.getElementById('btn-open-scanner-from-modal'),
  btnPrintQrs: document.getElementById('btn-print-qrs'),
  scannerModal: document.getElementById('scanner-modal'),
  scannerModalClose: document.getElementById('scanner-modal-close'),
  scannerVideo: document.getElementById('scanner-video'),
  scannerStatus: document.getElementById('scanner-status'),
  btnEditorUndo: document.getElementById('btn-editor-undo'),
  btnAddFloor: document.getElementById('btn-add-floor'),
  btnDelFloor: document.getElementById('btn-del-floor'),
  editorScaleReadout: document.getElementById('editor-scale-readout'),
  editorVerticalOpts: document.getElementById('editor-vertical-opts'),
  editorTargetFloor: document.getElementById('editor-target-floor'),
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
  btnLiveCompass: document.getElementById('btn-live-compass'),
  compassModeLabel: document.getElementById('compass-mode-label'),
  editorNorthOffset: document.getElementById('editor-north-offset'),
  editorNorthVal: document.getElementById('editor-north-val'),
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
        haptic(12);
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

      // Smoothly gliding "You are here" beacon with facing cone
      if (step.focusNode && step.focusNode.floor === fl) {
        const beaconG = svgEl('g', { id: 'user-beacon' });
        let headingDeg = -90;
        if (state.compassActive && state.compassHeading !== null) {
          headingDeg = getScreenConeAngle(state.compassHeading);
        } else if (stepNodes.length >= 2) {
          const prev = stepNodes[stepNodes.length - 2];
          const curr = stepNodes[stepNodes.length - 1];
          headingDeg = (Math.atan2(curr.y - prev.y, curr.x - prev.x) * 180) / Math.PI;
        }
        beaconG.appendChild(
          svgEl('path', {
            id: 'live-facing-cone',
            d: 'M 0 0 L 30 -15 A 33 33 0 0 1 30 15 Z',
            fill: state.compassActive
              ? 'rgba(56, 189, 248, 0.36)'
              : 'rgba(245, 158, 11, 0.28)',
            transform: `rotate(${headingDeg.toFixed(1)})`,
          })
        );
        beaconG.appendChild(
          svgEl('circle', {
            cx: 0,
            cy: 0,
            r: 12,
            fill: 'rgba(245, 158, 11, 0.35)',
            class: 'pulse-ring',
          })
        );
        beaconG.appendChild(
          svgEl('circle', {
            cx: 0,
            cy: 0,
            r: 6.5,
            fill: '#f59e0b',
            stroke: '#fff',
            'stroke-width': 2.2,
          })
        );
        beaconG.setAttribute('transform', `translate(${step.focusNode.x} ${step.focusNode.y})`);
        el.layerMarkers.appendChild(beaconG);
      }
    }
  }

  // Start Marker (Green) + live facing cone when compass is on and no active route
  if (startNode && startNode.floor === fl) {
    if (state.compassActive && !state.activeRoute) {
      const coneAngle =
        state.compassHeading !== null ? getScreenConeAngle(state.compassHeading) : -90;
      const startG = svgEl('g', {
        transform: `translate(${startNode.x} ${startNode.y})`,
      });
      startG.appendChild(
        svgEl('path', {
          id: 'live-facing-cone',
          d: 'M 0 0 L 34 -17 A 38 38 0 0 1 34 17 Z',
          fill: 'rgba(56, 189, 248, 0.38)',
          transform: `rotate(${coneAngle.toFixed(1)})`,
        })
      );
      startG.appendChild(
        svgEl('circle', {
          cx: 0,
          cy: 0,
          r: 13,
          fill: 'rgba(56, 189, 248, 0.22)',
          class: 'pulse-ring',
        })
      );
      el.layerMarkers.appendChild(startG);
    }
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
  setOffCenter(false);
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
  if (Math.hypot(dx, dy) > 3) {
    state.dragMoved = true;
    if (state.activeRoute) setOffCenter(true);
  }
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

function setOffCenter(flag) {
  state.offCenter = flag;
  if (el.btnRecenter) {
    el.btnRecenter.hidden = !(flag && state.activeRoute);
  }
}

el.btnRecenter?.addEventListener('click', () => {
  haptic(14);
  refocusCurrentLocation();
});

let beaconAnimId = null;
function animateBeaconAlongStep(step) {
  if (beaconAnimId) cancelAnimationFrame(beaconAnimId);
  if (!step) return;
  const beacon = document.getElementById('user-beacon');
  if (!beacon) return;

  const pts = step.nodeIds
    .map((id) => getNodeById(id))
    .filter((n) => n && n.floor === state.currentFloor);
  if (pts.length < 2) return;

  // Build cumulative arc lengths along polyline
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    lengths.push(total);
  }
  if (total < 1) return;

  const duration = Math.min(820, Math.max(360, total * 2.2));
  const start = performance.now();

  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    // Ease out cubic
    const eased = 1 - Math.pow(1 - t, 3);
    const targetDist = eased * total;

    let segIdx = 0;
    while (segIdx < lengths.length - 2 && lengths[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segLen = Math.max(0.001, lengths[segIdx + 1] - lengths[segIdx]);
    const localT = (targetDist - lengths[segIdx]) / segLen;
    const x = pts[segIdx].x + (pts[segIdx + 1].x - pts[segIdx].x) * localT;
    const y = pts[segIdx].y + (pts[segIdx + 1].y - pts[segIdx].y) * localT;
    beacon.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);

    if (t < 1) beaconAnimId = requestAnimationFrame(tick);
  };

  beaconAnimId = requestAnimationFrame(tick);
}

function triggerFloorAnim() {
  el.svg.classList.remove('floor-enter');
  void el.svg.offsetWidth; // reflow to restart CSS animation
  el.svg.classList.add('floor-enter');
}

function renderSavedRooms() {
  if (!el.savedRoomsSection) return;
  const favNodes = state.favorites.map((id) => getNodeById(id)).filter(Boolean);
  const recNodes = state.recent
    .filter((id) => !state.favorites.includes(id))
    .map((id) => getNodeById(id))
    .filter(Boolean);

  el.favoritesRow.hidden = favNodes.length === 0;
  el.recentRow.hidden = recNodes.length === 0;
  el.savedRoomsSection.hidden = favNodes.length === 0 && recNodes.length === 0;

  const buildChips = (container, list, isFav) => {
    container.innerHTML = '';
    for (const n of list) {
      const btn = document.createElement('button');
      btn.className = 'saved-chip' + (isFav ? ' fav' : '');
      btn.textContent = `${isFav ? '★ ' : ''}${n.code || n.label}`;
      btn.title = `${n.label} (Floor ${floorLabel(n.floor)})`;
      btn.addEventListener('click', () => {
        haptic(12);
        setEndNode(n.id);
        if (state.startId) computeAndRenderRoute();
      });
      container.appendChild(btn);
    }
  };
  buildChips(el.favoritesChips, favNodes, true);
  buildChips(el.recentChips, recNodes, false);
}

function updateFavButton() {
  if (!el.rcFavBtn || !state.selectedRoomId) return;
  const isFav = state.favorites.includes(state.selectedRoomId);
  el.rcFavBtn.textContent = isFav ? '★' : '☆';
  el.rcFavBtn.classList.toggle('active', isFav);
}

el.rcFavBtn?.addEventListener('click', () => {
  if (!state.selectedRoomId) return;
  haptic(15);
  const id = state.selectedRoomId;
  if (state.favorites.includes(id)) {
    state.favorites = state.favorites.filter((x) => x !== id);
    showToast('Removed from Favorites', 1400);
  } else {
    state.favorites = [id, ...state.favorites].slice(0, 8);
    showToast('Saved to Favorites ★', 1400);
  }
  saveLocalLists();
  updateFavButton();
  renderSavedRooms();
});

function openRoomCard(room) {
  state.selectedRoomId = room.id;
  el.rcTypeBadge.textContent = TYPE_LABELS[room.type] || room.type;
  el.rcFloor.textContent = `Floor ${floorLabel(room.floor)}`;
  el.rcTitle.textContent = room.label;
  el.rcMeta.textContent = room.wingName || '';
  el.roomCard.hidden = false;
  updateFavButton();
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
  pushRecent(state.endId);
  haptic(18);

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
  const isFinal = clamped === steps.length - 1;
  el.btnNextStep.textContent = isFinal ? 'Done ✓' : 'Next Step →';
  if (el.btnReverseRoute) el.btnReverseRoute.hidden = !isFinal;
  if (el.stepControlsBar) el.stepControlsBar.classList.toggle('has-return', isFinal);

  // Highlight active row in list
  const rows = el.stepsList.querySelectorAll('.step-row');
  rows.forEach((r, i) => {
    r.classList.toggle('active', i === clamped);
    if (i === clamped) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  renderAll();
  focusCameraOnStep(step);
  animateBeaconAlongStep(step);
}

function clearRoute() {
  if (beaconAnimId) cancelAnimationFrame(beaconAnimId);
  state.activeRoute = null;
  state.activeStepIndex = 0;
  setOffCenter(false);
  el.directionsPanel.hidden = true;
  el.floatingStepCard.hidden = true;
  el.legendPanel.hidden = false;
  el.btnClearRoute.hidden = true;
  syncBottomCardState();
  renderSavedRooms();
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

el.btnPrevStep.addEventListener('click', () => {
  haptic(12);
  goToStep(state.activeStepIndex - 1);
});
el.btnNextStep.addEventListener('click', () => {
  if (!state.activeRoute) return;
  if (state.activeStepIndex === state.activeRoute.steps.length - 1) {
    haptic([18, 40, 28]);
    const dest = state.activeRoute.nodes[state.activeRoute.nodes.length - 1];
    clearRoute();
    showToast(`Arrived at ${dest?.label || 'destination'}! 🎉`);
  } else {
    haptic(12);
    goToStep(state.activeStepIndex + 1);
  }
});

// One-tap Return / Reverse route from final arrival step
el.btnReverseRoute?.addEventListener('click', () => {
  if (!state.startId || !state.endId) return;
  haptic(16);
  const oldStart = state.startId;
  setStartNode(state.endId);
  setEndNode(oldStart);
  computeAndRenderRoute();
  showToast('Route reversed — heading back!', 1800);
});

// One-tap Share route link (native share sheet on mobile, clipboard on desktop)
el.btnShareRoute?.addEventListener('click', async () => {
  if (!state.startId || !state.endId) return;
  haptic(14);
  const shareUrl = `${window.location.origin}${window.location.pathname}?from=${encodeURIComponent(state.startId)}&to=${encodeURIComponent(state.endId)}`;
  const dest = getNodeById(state.endId);
  if (navigator.share) {
    try {
      await navigator.share({
        title: `HexNav Route to ${dest?.label || 'destination'}`,
        text: `Follow this indoor route to ${dest?.label || 'destination'}`,
        url: shareUrl,
      });
      return;
    } catch {}
  }
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('Route link copied to clipboard!');
  } catch {
    showToast(`Share: ?from=${state.startId}&to=${state.endId}`);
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

/* =========================================================
 * Live Phone Compass (DeviceOrientation API)
 * ========================================================= */
function getScreenConeAngle(compassHeadingDeg) {
  // SVG angle 0 = East (right), -90 = North (up).
  // Clockwise compass heading + building northOffsetDeg maps cleanly to SVG angle:
  const offset = state.building.meta?.northOffsetDeg ?? 0;
  return compassHeadingDeg + offset - 90;
}

function updateLiveConeDom() {
  if (state.compassHeading === null) return;
  const cone = document.getElementById('live-facing-cone');
  if (!cone) return;
  const angle = getScreenConeAngle(state.compassHeading);
  cone.setAttribute('transform', `rotate(${angle.toFixed(1)})`);
}

function handleDeviceOrientation(e) {
  let rawHeading = null;
  // iOS Safari provides direct magnetic compass heading
  if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
    rawHeading = e.webkitCompassHeading;
  } else if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
    // Android Chrome: alpha increases counter-clockwise from North
    rawHeading = (360 - e.alpha) % 360;
  }
  if (rawHeading === null) return;

  // Unwrapped circular low-pass filter: always takes shortest angular path
  // and NEVER wraps across 359 <-> 0 (eliminates 360-degree spins completely)
  if (state.compassHeading === null) {
    state.compassHeading = rawHeading;
  } else {
    const diff = ((rawHeading - state.compassHeading + 540) % 360) - 180;
    // Ignore tiny sensor noise (< 0.4 deg) to keep cone rock-steady
    if (Math.abs(diff) > 0.4) {
      state.compassHeading += diff * 0.25;
    }
  }

  updateLiveConeDom();
}

function stopLiveCompass() {
  if (state.compassListener && state.compassEventName) {
    window.removeEventListener(state.compassEventName, state.compassListener, true);
  }
  state.compassListener = null;
  state.compassEventName = null;
  state.compassActive = false;
  state.compassHeading = null;
  el.btnLiveCompass?.classList.remove('active');
  if (el.compassModeLabel) el.compassModeLabel.textContent = 'Compass';
  renderRouteOverlay();
}

async function startLiveCompass() {
  if (!('DeviceOrientationEvent' in window)) {
    showToast('Compass sensor not available on this device. Try it on your phone!');
    return;
  }

  // iOS 13+ requires an explicit user gesture permission request
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') {
        showToast('Compass permission denied — allow Motion & Orientation in browser settings.');
        return;
      }
    } catch {
      showToast('Could not request compass permission.');
      return;
    }
  }

  const eventName =
    'ondeviceorientationabsolute' in window
      ? 'deviceorientationabsolute'
      : 'deviceorientation';

  state.compassEventName = eventName;
  state.compassListener = handleDeviceOrientation;
  state.compassActive = true;
  state.compassHeading = null;
  window.addEventListener(eventName, handleDeviceOrientation, true);

  el.btnLiveCompass?.classList.add('active');
  if (el.compassModeLabel) el.compassModeLabel.textContent = 'Live';
  haptic(16);
  renderRouteOverlay();
  showToast('Live compass ON — turn your phone to see your facing cone!', 2600);

  // Friendly notice if desktop browser emits no sensor reading within 1.5s
  setTimeout(() => {
    if (state.compassActive && state.compassHeading === null) {
      showToast('Waiting for compass sensor… (works best on phones; steel/lifts may add slight drift).', 3600);
    }
  }, 1500);
}

el.btnLiveCompass?.addEventListener('click', () => {
  if (state.compassActive) {
    stopLiveCompass();
    showToast('Live compass OFF', 1400);
  } else {
    startLiveCompass();
  }
});

// Building North Offset calibration slider inside Map Editor
el.editorNorthOffset?.addEventListener('input', (e) => {
  const deg = parseInt(e.target.value, 10) || 0;
  if (!state.building.meta) state.building.meta = {};
  state.building.meta.northOffsetDeg = deg;
  if (el.editorNorthVal) el.editorNorthVal.textContent = `${deg}°`;
  updateLiveConeDom();
});

el.btnViewMode.addEventListener('click', () => {
  state.isometric = !state.isometric;
  el.svgStage.classList.toggle('isometric', state.isometric);
  el.btnViewMode.classList.toggle('active', state.isometric);
  el.viewModeLabel.textContent = state.isometric ? '2.5D' : '2D';
});

// Lazy-load qrcode-generator once so initial page load stays tiny
let qrLibPromise = null;
function loadQrLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (qrLibPromise) return qrLibPromise;
  qrLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
    s.onload = () => resolve(window.qrcode);
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return qrLibPromise;
}

// QR Code Anchors Modal with real printable vector QR codes
async function renderQrList() {
  el.qrList.innerHTML = '';
  const anchors = state.building.qrAnchors || [];
  let qrFactory = null;
  try {
    qrFactory = await loadQrLib();
  } catch {}

  for (const id of anchors) {
    const node = getNodeById(id);
    if (!node) continue;
    const url = `${window.location.origin}${window.location.pathname}?from=${encodeURIComponent(id)}`;
    let thumbHtml = `<div class="qr-thumb" aria-hidden="true"><span style="font-size:10px;color:#0f172a;font-weight:700">QR</span></div>`;
    if (qrFactory) {
      const qr = qrFactory(0, 'M');
      qr.addData(url);
      qr.make();
      thumbHtml = `<div class="qr-thumb">${qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true })}</div>`;
    }

    const row = document.createElement('div');
    row.className = 'qr-item';
    row.innerHTML = `
      <div class="qr-item-with-code">
        ${thumbHtml}
        <div class="qr-item-info">
          <strong>${node.label} (Floor ${floorLabel(node.floor)})</strong>
          <span>?from=${id}</span>
        </div>
      </div>
      <div class="qr-btn-group" style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm" data-copy="${url}">Copy</button>
        <button class="btn btn-primary btn-sm" data-sim="${id}">Simulate</button>
      </div>
    `;
    row.querySelector('[data-copy]').addEventListener('click', async () => {
      haptic(12);
      try {
        await navigator.clipboard.writeText(url);
        showToast('Anchor URL copied!');
      } catch {
        showToast(`URL: ?from=${id}`);
      }
    });
    row.querySelector('[data-sim]').addEventListener('click', () => {
      haptic(18);
      setStartNode(id);
      state.currentFloor = node.floor;
      el.qrModal.hidden = true;
      showToast(`QR scanned: Located at ${node.label}`);
      renderAll();
      focusOnNode(node, true);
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
el.btnPrintQrs?.addEventListener('click', () => window.print());

// Live Camera QR Code Scanner (native BarcodeDetector API)
let scannerStream = null;
let scannerRaf = null;

function stopQrScanner() {
  if (scannerRaf) {
    cancelAnimationFrame(scannerRaf);
    scannerRaf = null;
  }
  if (scannerStream) {
    scannerStream.getTracks().forEach((t) => t.stop());
    scannerStream = null;
  }
  if (el.scannerModal) el.scannerModal.hidden = true;
}

async function openQrScanner() {
  el.qrModal.hidden = true;
  el.scannerModal.hidden = false;
  el.scannerStatus.textContent = 'Starting camera…';

  if (!('mediaDevices' in navigator) || !navigator.mediaDevices.getUserMedia) {
    el.scannerStatus.textContent = 'Camera unavailable in this browser. Open your phone camera app to scan any HexNav QR sticker.';
    return;
  }
  if (!('BarcodeDetector' in window)) {
    el.scannerStatus.textContent = 'In-app scanning requires Chrome/Edge. You can scan any HexNav QR directly with your phone camera!';
    return;
  }

  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
    });
    el.scannerVideo.srcObject = scannerStream;
    await el.scannerVideo.play();
    el.scannerStatus.textContent = 'Point camera at a HexNav location QR code…';

    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    const scanLoop = async () => {
      if (!scannerStream) return;
      try {
        const codes = await detector.detect(el.scannerVideo);
        if (codes.length > 0) {
          const raw = codes[0].rawValue || '';
          let nodeId = raw;
          try {
            const u = new URL(raw);
            nodeId = u.searchParams.get('from') || raw;
          } catch {}
          const found = getNodeById(nodeId);
          if (found) {
            haptic([18, 40, 20]);
            stopQrScanner();
            setStartNode(found.id);
            state.currentFloor = found.floor;
            renderAll();
            focusOnNode(found, true);
            showToast(`Located at ${found.label}!`);
            return;
          }
          el.scannerStatus.textContent = 'QR recognized, but not a matching room in this building.';
        }
      } catch {}
      scannerRaf = requestAnimationFrame(scanLoop);
    };
    scannerRaf = requestAnimationFrame(scanLoop);
  } catch {
    el.scannerStatus.textContent = 'Camera permission denied. Allow camera access or use Simulate in QR Codes.';
  }
}

el.btnScanQr?.addEventListener('click', openQrScanner);
el.btnOpenScannerFromModal?.addEventListener('click', openQrScanner);
el.scannerModalClose?.addEventListener('click', stopQrScanner);
el.scannerModal?.addEventListener('click', (e) => {
  if (e.target === el.scannerModal) stopQrScanner();
});

/* =========================================================
 * Dev Graph Editor (ready for 8-floor PDF onboarding)
 * ========================================================= */
function pushEditorSnapshot() {
  state.editorHistory.push(JSON.stringify({
    nodes: state.building.nodes,
    edges: state.building.edges,
    pxToMeters: state.building.meta?.pxToMeters ?? 0.16,
  }));
  if (state.editorHistory.length > 30) state.editorHistory.shift();
}

function undoEditor() {
  if (!state.editorHistory.length) {
    showToast('Nothing to undo.');
    return;
  }
  const snap = JSON.parse(state.editorHistory.pop());
  state.building.nodes = snap.nodes;
  state.building.edges = snap.edges;
  if (state.building.meta) state.building.meta.pxToMeters = snap.pxToMeters;
  updateEditorScaleReadout();
  renderGraphDebug();
  updateStatsBadge();
  showToast('Undid last change');
}

function updateEditorFloorSelect() {
  if (!el.editorTargetFloor) return;
  el.editorTargetFloor.innerHTML = '';
  for (const f of state.building.floors) {
    const opt = document.createElement('option');
    opt.value = f.level;
    opt.textContent = `${f.name}`;
    el.editorTargetFloor.appendChild(opt);
  }
}

function updateEditorScaleReadout() {
  if (!el.editorScaleReadout) return;
  const s = state.building.meta?.pxToMeters ?? 0.16;
  el.editorScaleReadout.textContent = `Scale: ${s.toFixed(3)} m/px`;
}

function toggleEditor(open) {
  state.editorOpen = open;
  state.editorEdgeFrom = null;
  state.calibratePt1 = null;
  el.editorPanel.hidden = !open;
  el.btnEditor.classList.toggle('active', open);
  el.viewport.classList.toggle('editor-active', open);
  if (open) {
    setSidebarCollapsed(false);
    updateEditorFloorSelect();
    updateEditorScaleReadout();
    const northOff = state.building.meta?.northOffsetDeg ?? 0;
    if (el.editorNorthOffset) el.editorNorthOffset.value = String(northOff);
    if (el.editorNorthVal) el.editorNorthVal.textContent = `${northOff}°`;
    el.legendPanel.hidden = true;
    showToast('Editor mode: add nodes, link shafts, calibrate scale, or export JSON.', 3600);
  } else if (!state.activeRoute) {
    el.legendPanel.hidden = false;
  }
  renderGraphDebug();
}

el.btnEditor.addEventListener('click', () => toggleEditor(!state.editorOpen));
el.btnCloseEditor.addEventListener('click', () => toggleEditor(false));
el.btnEditorUndo?.addEventListener('click', undoEditor);

window.addEventListener('keydown', (e) => {
  if (state.editorOpen && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoEditor();
  }
});

el.btnAddFloor?.addEventListener('click', () => {
  const nextLevel = state.building.floors.length
    ? Math.max(...state.building.floors.map((f) => f.level)) + 1
    : 0;
  const code = nextLevel === 0 ? 'G' : String(nextLevel);
  state.building.floors.push({
    level: nextLevel,
    code,
    name: nextLevel === 0 ? 'Ground Floor (G)' : `Floor ${nextLevel}`,
    subtitle: 'Custom PDF Floorplan',
    wings: [],
    bridges: [],
    rooms: [],
  });
  state.currentFloor = nextLevel;
  updateEditorFloorSelect();
  renderAll();
  showToast(`Added Floor ${code} (${state.building.floors.length} floors total)`);
});

el.btnDelFloor?.addEventListener('click', () => {
  if (state.building.floors.length <= 1) {
    showToast('Must keep at least 1 floor.');
    return;
  }
  const fl = state.currentFloor;
  pushEditorSnapshot();
  state.building.floors = state.building.floors.filter((f) => f.level !== fl);
  const removedIds = new Set(state.building.nodes.filter((n) => n.floor === fl).map((n) => n.id));
  state.building.nodes = state.building.nodes.filter((n) => n.floor !== fl);
  state.building.edges = state.building.edges.filter(
    (e) => !removedIds.has(e.from) && !removedIds.has(e.to)
  );
  state.currentFloor = state.building.floors[0].level;
  updateEditorFloorSelect();
  renderAll();
  showToast(`Removed Floor ${fl}`);
});

document.querySelectorAll('[data-editor-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.editorMode = btn.dataset.editorMode;
    state.editorEdgeFrom = null;
    state.calibratePt1 = null;
    document.querySelectorAll('[data-editor-mode]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    if (el.editorVerticalOpts) {
      el.editorVerticalOpts.hidden = state.editorMode !== 'vertical';
    }
    if (state.editorMode === 'calibrate') {
      showToast('Click Point 1 on the map to calibrate real-world scale.');
    }
    renderGraphDebug();
  });
});

el.svg.addEventListener('click', (e) => {
  if (!state.editorOpen) return;
  const pt = screenToSvgCoords(e.clientX, e.clientY);

  if (state.editorMode === 'calibrate') {
    if (!state.calibratePt1) {
      state.calibratePt1 = pt;
      showToast('Now click Point 2 on the map.');
    } else {
      const pxDist = Math.hypot(pt.x - state.calibratePt1.x, pt.y - state.calibratePt1.y);
      const raw = prompt('Enter real-world distance between those two points (in meters):', '20');
      const meters = parseFloat(raw);
      if (meters > 0 && pxDist > 1) {
        pushEditorSnapshot();
        state.building.meta.pxToMeters = meters / pxDist;
        updateEditorScaleReadout();
        showToast(`Scale calibrated: ${(meters / pxDist).toFixed(3)} m/px`);
      }
      state.calibratePt1 = null;
    }
    return;
  }

  if (state.editorMode !== 'node') return;
  pushEditorSnapshot();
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
      pushEditorSnapshot();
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
  } else if (state.editorMode === 'vertical') {
    const targetFloor = parseInt(el.editorTargetFloor?.value, 10);
    if (Number.isNaN(targetFloor) || targetFloor === node.floor) {
      showToast('Choose a different target floor first.');
      return;
    }
    // Find nearest node of same type (elevator/stairs) on the target floor
    const candidates = state.building.nodes.filter(
      (n) => n.floor === targetFloor && (n.type === 'elevator' || n.type === 'stairs')
    );
    if (!candidates.length) {
      showToast(`No lift/stair node found on Floor ${floorLabel(targetFloor)}.`);
      return;
    }
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - node.x, a.y - node.y) - Math.hypot(b.x - node.x, b.y - node.y)
    );
    const match = candidates[0];
    pushEditorSnapshot();
    const vType = node.type === 'elevator' ? 'elevator' : 'stairs';
    state.building.edges.push({
      from: node.id,
      to: match.id,
      vertical: vType,
      weight: vType === 'elevator' ? 220 : 190,
    });
    showToast(`Linked ${node.label} ↔ ${match.label} (${vType})!`);
    renderGraphDebug();
    updateStatsBadge();
  } else if (state.editorMode === 'delete') {
    pushEditorSnapshot();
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
  renderSavedRooms();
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

