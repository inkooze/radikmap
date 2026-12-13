import { BUILDINGS } from './config.js';
import { escapeHtml, formatRoomName } from './utils.js';
import { SVG_ROOM_ID_ALIASES, appState, roomMatchesCategoryLayer } from './state.js';
import { computeShapeBBoxSvg, showFloor, updateFloorSwitcher } from './map.js';
import { expandFreePanel } from './panel.js';
import { renderAiPanel } from './ai-panel.js';
import { computeRouteStages, renderRoutePanel } from './routing.js';

export function closeRouteStack3d({ restorePanel = false } = {}) {
  appState.routeStackState.open = false;
  appState.routeStackState.mode = null;
  const shouldRestore = Boolean(restorePanel && appState.routeStackState.reopenPanelAfterClose);
  appState.routeStackState.reopenPanelAfterClose = false;
  document.body.classList.remove('route-3d-active', 'highlight-3d-active', 'stack-3d-with-panel');
  if (typeof appState.routeStackState._cleanupPointers === 'function') {
    try { appState.routeStackState._cleanupPointers(); } catch (e) {}
    appState.routeStackState._cleanupPointers = null;
  }
  const overlay = document.getElementById('route-stack-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  updateFloorSwitcher();
  if (shouldRestore && appState.panelMode === 'ai') {
    expandFreePanel();
  }
}

export async function openRouteStack3d(path) {
  const overlay = document.getElementById('route-stack-overlay');
  if (!overlay || !path || !path.length) return;

  if (typeof appState.routeStackState._cleanupPointers === 'function') {
    try { appState.routeStackState._cleanupPointers(); } catch (e) {}
    appState.routeStackState._cleanupPointers = null;
  }

  appState.routeStackState.open = true;
  appState.routeStackState.mode = 'route';
  document.body.classList.add('route-3d-active');
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.innerHTML = `<div style="margin:auto;color:var(--text-muted);font-weight:600;font-size:13px">Собираем 2.5D-стек этажей…</div>`;

  // Собираем все посещённые этажи маршрута и сортируем снизу вверх
  const floorMap = new Map();
  for (let i = 0; i < path.length; i++) {
    const n = appState.graph.nodes[path[i]];
    if (!n) continue;
    const key = `${n.building}:${n.floor}`;
    if (!floorMap.has(key)) {
      floorMap.set(key, { building: n.building, floor: Number(n.floor), segments: [], allNodes: [] });
    }
    floorMap.get(key).allNodes.push(n);
  }

  let curSeg = null;
  for (let i = 0; i < path.length; i++) {
    const n = appState.graph.nodes[path[i]];
    if (!n) continue;
    const key = `${n.building}:${n.floor}`;
    if (!curSeg || curSeg.key !== key) {
      curSeg = { key, nodes: [n] };
      floorMap.get(key).segments.push(curSeg.nodes);
    } else {
      curSeg.nodes.push(n);
    }
  }

  const floorEntries = Array.from(floorMap.values()).sort((a, b) => a.floor - b.floor);
  if (!floorEntries.length) {
    closeRouteStack3d();
    return;
  }

  // Загружаем SVG для каждого посещённого этажа
  const svgEntries = await Promise.all(floorEntries.map(async (entry) => {
    const svgUrl = BUILDINGS[entry.building]?.floors?.[entry.floor];
    let svgText = '';
    let W = 2374;
    let H = 790;
    if (svgUrl) {
      try {
        if (!appState.svgCache[svgUrl]) {
          appState.svgCache[svgUrl] = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
        }
        svgText = appState.svgCache[svgUrl];
        const mVb = svgText.match(/viewBox=["']([^"']+)["']/i);
        if (mVb) {
          const parts = mVb[1].trim().split(/\s+/).map(Number);
          if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
            W = parts[2];
            H = parts[3];
          }
        }
      } catch (e) {}
    }
    const sanitizedSvg = svgText
      ? svgText.replace(/\bid="([^"]+)"/g, `data-stack-id="${entry.building}_${entry.floor}_$1"`)
      : '';
    return { ...entry, svgUrl, sanitizedSvg, W, H };
  }));

  if (!appState.routeStackState.open) return;

  const baseW = window.innerWidth <= 768 ? 330 : 620;
  const maxRatio = Math.max(...svgEntries.map(e => e.H / e.W));
  const planeH = Math.max(150, Math.round(baseW * maxRatio));
  const spacing = window.innerWidth <= 768 ? 78 : 108;
  appState.routeStackState.spacing = spacing;

  const stages = computeRouteStages(path);
  const startNode = appState.graph.nodes[path[0]];
  const endNode = appState.graph.nodes[path[path.length - 1]];

  const nFloors = svgEntries.length;
  const floorZByKey = new Map();
  svgEntries.forEach((e, idx) => {
    floorZByKey.set(`${e.building}:${e.floor}`, (idx - (nFloors - 1) / 2) * spacing);
  });

  const minRouteFloor = Math.min(
    Number(startNode?.floor ?? floorEntries[0].floor),
    Number(endNode?.floor ?? floorEntries[floorEntries.length - 1].floor)
  );
  const maxRouteFloor = Math.max(
    Number(startNode?.floor ?? floorEntries[0].floor),
    Number(endNode?.floor ?? floorEntries[floorEntries.length - 1].floor)
  );

  const planesHtml = svgEntries.map((entry, idx) => {
    const key = `${entry.building}:${entry.floor}`;
    const zOff = floorZByKey.get(key) || 0;
    const isIntermediate = Number(entry.floor) > minRouteFloor && Number(entry.floor) < maxRouteFloor;

    const segPathsHtml = entry.segments
      .filter(seg => seg.length >= 2)
      .map(seg => {
        const pts = seg.map(n => `${n.x},${n.y}`).join(' ');
        return `
          <polyline points="${pts}" fill="none" stroke="#22c55e" stroke-width="4.2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>
          <polyline points="${pts}" fill="none" stroke="#ffffff" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-dasharray="7 7" stroke-linecap="round" class="route-flow-anim"/>
        `;
      }).join('');

    const stairDotsHtml = entry.allNodes
      .filter(n => n.type === 'stairs')
      .map(n => `<circle cx="${n.x}" cy="${n.y}" r="12" fill="#7c3aed" stroke="#ffffff" stroke-width="3.5"/>`)
      .join('');

    const svgScale = Math.min(baseW / entry.W, planeH / entry.H);
    const svgOx = (baseW - entry.W * svgScale) / 2;
    const svgOy = (planeH - entry.H * svgScale) / 2;

    let endMarkersHtml = '';
    let pins3dHtml = '';
    if (startNode && startNode.building === entry.building && Number(startNode.floor) === Number(entry.floor)) {
      endMarkersHtml += `<circle cx="${startNode.x}" cy="${startNode.y}" r="18" fill="#16a34a" stroke="#ffffff" stroke-width="5"/>`;
      const sx = svgOx + startNode.x * svgScale;
      const sy = svgOy + startNode.y * svgScale;
      pins3dHtml += `
        <div class="route-stack-pin" style="left:${sx.toFixed(1)}px;top:${sy.toFixed(1)}px;transform:translateZ(2px);">
          <div class="route-stack-pin-stem is-start" style="transform:translateZ(10px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg);"></div>
          <div class="route-stack-pin-billboard is-start" style="transform:translateZ(20px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(-50%, -100%);">Отсюда</div>
        </div>
      `;
    }
    if (endNode && endNode.building === entry.building && Number(endNode.floor) === Number(entry.floor)) {
      endMarkersHtml += `<circle cx="${endNode.x}" cy="${endNode.y}" r="18" fill="#dc2626" stroke="#ffffff" stroke-width="5"/>`;
      const ex = svgOx + endNode.x * svgScale;
      const ey = svgOy + endNode.y * svgScale;
      pins3dHtml += `
        <div class="route-stack-pin" style="left:${ex.toFixed(1)}px;top:${ey.toFixed(1)}px;transform:translateZ(2px);">
          <div class="route-stack-pin-stem is-end" style="transform:translateZ(10px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg);"></div>
          <div class="route-stack-pin-billboard is-end" style="transform:translateZ(20px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(-50%, -100%);">Сюда</div>
        </div>
      `;
    }

    return `
      <div class="route-stack-plane${isIntermediate ? ' is-intermediate' : ''}"
           data-stack-building="${escapeHtml(entry.building)}"
           data-stack-floor="${entry.floor}"
           style="width:${baseW}px;height:${planeH}px;transform:translateZ(${zOff}px);"
           title="Нажмите, чтобы открыть ${entry.floor} этаж в 2D">
        <div class="route-stack-floor-tag" style="transform:translateZ(0px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(0, -50%);">
          ${entry.floor} этаж
        </div>
        <div class="route-stack-plane-svg">${entry.sanitizedSvg}</div>
        <svg class="route-stack-route-svg" viewBox="0 0 ${entry.W} ${entry.H}" preserveAspectRatio="xMidYMid meet">
          ${segPathsHtml}
          ${stairDotsHtml}
          ${endMarkersHtml}
        </svg>
        ${pins3dHtml}
      </div>
    `;
  }).join('');

  // Вертикальные 3D-шахты лестничных переходов между этажами
  const shaftsHtml = stages
    .filter(st => st.kind === 'stairs')
    .map(st => {
      const fromN = appState.graph.nodes[st.fromNodeId];
      const toN = appState.graph.nodes[st.toNodeId];
      if (!fromN || !toN) return '';
      const entryA = svgEntries.find(e => e.building === st.fromBuilding && e.floor === st.fromFloor);
      const entryB = svgEntries.find(e => e.building === st.toBuilding && e.floor === st.toFloor);
      if (!entryA || !entryB) return '';
      const zA = floorZByKey.get(`${st.fromBuilding}:${st.fromFloor}`) ?? 0;
      const zB = floorZByKey.get(`${st.toBuilding}:${st.toFloor}`) ?? 0;
      const dz = Math.abs(zB - zA);
      if (dz < 2) return '';
      const zMid = (zA + zB) / 2;
      const px = ((fromN.x / (entryA.W || 1)) + (toN.x / (entryB.W || 1))) / 2 * baseW;
      const py = ((fromN.y / (entryA.H || 1)) + (toN.y / (entryB.H || 1))) / 2 * planeH;
      const dirClass = Number(st.toFloor) < Number(st.fromFloor) ? 'is-down' : 'is-up';
      return `
        <div class="route-stack-shaft-bar ${dirClass}"
             data-px="${px.toFixed(1)}" data-py="${py.toFixed(1)}" data-zmid="${zMid.toFixed(1)}" data-dz="${dz.toFixed(1)}"
             style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;height:${dz.toFixed(1)}px;margin-top:${(-dz / 2).toFixed(1)}px;transform:translateZ(${zMid.toFixed(1)}px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg);">
        </div>
      `;
    }).join('');

  overlay.innerHTML = `
    <div class="route-stack-viewport" id="route-stack-viewport">
      <div class="route-stack-stage" id="route-stack-stage" style="width:${baseW}px;height:${planeH}px;">
        ${planesHtml}
        ${shaftsHtml}
      </div>
    </div>
  `;

  const stageEl = overlay.querySelector('#route-stack-stage');
  const viewportEl = overlay.querySelector('#route-stack-viewport');
  const applyStageTransform = () => {
    if (!stageEl) return;
    stageEl.style.transform = `scale(${appState.routeStackState.zoom}) rotateX(${appState.routeStackState.rotX}deg) rotateZ(${appState.routeStackState.rotZ}deg)`;
    stageEl.querySelectorAll('.route-stack-shaft-bar').forEach(bar => {
      const zMid = bar.dataset.zmid || '0';
      bar.style.transform = `translateZ(${zMid}px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-stem').forEach(stem => {
      stem.style.transform = `translateZ(10px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-billboard').forEach(bb => {
      bb.style.transform = `translateZ(20px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(-50%, -100%)`;
    });
    stageEl.querySelectorAll('.route-stack-floor-tag').forEach(tag => {
      tag.style.transform = `translateZ(0px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(0, -50%)`;
    });
  };
  applyStageTransform();

  const openStackPlane = async (plane) => {
    if (!plane || !appState.routeStackState.open) return;
    const b = plane.dataset.stackBuilding;
    const f = parseInt(plane.dataset.stackFloor, 10);
    if (!b || isNaN(f)) return;
    appState.routeViewMode = 'stages';
    const walkStageIdx = stages.findIndex(s => s.kind === 'walk' && s.building === b && Number(s.floor) === f);
    if (walkStageIdx !== -1) appState.activeRouteStageIdx = walkStageIdx;
    closeRouteStack3d();
    await showFloor(b, f);
    renderRoutePanel();
  };

  const activePointers = new Map();
  const capturedPointers = new Set();
  let dragMoved = false;
  let wasPinch = false;
  let downPlane = null;
  let startX = 0;
  let startY = 0;
  let baseRotX = appState.routeStackState.rotX;
  let baseRotZ = appState.routeStackState.rotZ;
  let pinchStartDist = 0;
  let pinchBaseZoom = appState.routeStackState.zoom;

  const getTwoPointerDistance = () => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  if (viewportEl) {
    const stopTgTouchStart = (e) => {
      if (!appState.routeStackState.open) return;
      e.stopPropagation();
    };
    const preventTgSwipe = (e) => {
      if (!appState.routeStackState.open) return;
      e.preventDefault();
      e.stopPropagation();
    };
    viewportEl.addEventListener('touchstart', stopTgTouchStart, { passive: true });
    viewportEl.addEventListener('touchmove', preventTgSwipe, { passive: false });

    const onPointerDown = (e) => {
      if (!appState.routeStackState.open) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragMoved = false;
        wasPinch = false;
        downPlane = e.target?.closest?.('.route-stack-plane') || null;
        startX = e.clientX;
        startY = e.clientY;
        baseRotX = appState.routeStackState.rotX;
        baseRotZ = appState.routeStackState.rotZ;
      } else if (activePointers.size >= 2) {
        dragMoved = true;
        wasPinch = true;
        downPlane = null;
        stageEl?.classList.add('is-interacting');
        for (const pid of activePointers.keys()) {
          if (!capturedPointers.has(pid)) {
            try {
              viewportEl.setPointerCapture?.(pid);
              capturedPointers.add(pid);
            } catch (err) {}
          }
        }
        pinchStartDist = Math.max(10, getTwoPointerDistance());
        pinchBaseZoom = appState.routeStackState.zoom;
      }
    };

    const onPointerMove = (e) => {
      if (!appState.routeStackState.open || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const curDist = getTwoPointerDistance();
        if (pinchStartDist > 0 && curDist > 0) {
          dragMoved = true;
          appState.routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((pinchBaseZoom * (curDist / pinchStartDist)).toFixed(3))));
          applyStageTransform();
        }
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved) {
        if (Math.hypot(dx, dy) <= 8) return;
        dragMoved = true;
        stageEl?.classList.add('is-interacting');
        if (!capturedPointers.has(e.pointerId)) {
          try {
            viewportEl.setPointerCapture?.(e.pointerId);
            capturedPointers.add(e.pointerId);
          } catch (err) {}
        }
      }
      appState.routeStackState.rotZ = Math.round(baseRotZ - dx * 0.35);
      appState.routeStackState.rotX = Math.max(20, Math.min(78, Math.round(baseRotX - dy * 0.28)));
      applyStageTransform();
    };

    const onPointerUp = (e) => {
      const wasTracked = activePointers.has(e.pointerId);
      const isCleanTap = wasTracked && activePointers.size === 1 && !dragMoved && !wasPinch;
      const tappedPlane = isCleanTap
        ? (e.target?.closest?.('.route-stack-plane') || downPlane)
        : null;

      activePointers.delete(e.pointerId);
      if (capturedPointers.has(e.pointerId)) {
        capturedPointers.delete(e.pointerId);
        try { viewportEl.releasePointerCapture?.(e.pointerId); } catch (err) {}
      }

      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        startX = rem.x;
        startY = rem.y;
        baseRotX = appState.routeStackState.rotX;
        baseRotZ = appState.routeStackState.rotZ;
      } else if (activePointers.size === 0) {
        downPlane = null;
        stageEl?.classList.remove('is-interacting');
      }

      if (tappedPlane && appState.routeStackState.open) {
        openStackPlane(tappedPlane);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      appState.routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((appState.routeStackState.zoom + delta).toFixed(2))));
      applyStageTransform();
    };

    viewportEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    viewportEl.addEventListener('wheel', onWheel, { passive: false });

    appState.routeStackState._cleanupPointers = () => {
      viewportEl.removeEventListener('touchstart', stopTgTouchStart);
      viewportEl.removeEventListener('touchmove', preventTgSwipe);
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      viewportEl.removeEventListener('wheel', onWheel);
    };
  }

  overlay.querySelectorAll('.route-stack-plane').forEach(plane => {
    plane.addEventListener('click', () => {
      if (!appState.routeStackState.open || dragMoved) return;
      openStackPlane(plane);
    });
  });
}

let highlight3dRequestToken = 0;

const STACK_LAYER_PALETTE = {
  wc:        { fill: 'rgba(14, 165, 233, 0.56)', stroke: '#0284c7', pin: '#0ea5e9', badge: '#0284c7' },
  buffet:    { fill: 'rgba(245, 158, 11, 0.56)', stroke: '#d97706', pin: '#f59e0b', badge: '#d97706' },
  dekanat:   { fill: 'rgba(139, 92, 246, 0.56)', stroke: '#7c3aed', pin: '#8b5cf6', badge: '#7c3aed' },
  kafedra:   { fill: 'rgba(99, 102, 241, 0.56)', stroke: '#4f46e5', pin: '#6366f1', badge: '#4f46e5' },
  rectorate: { fill: 'rgba(249, 115, 22, 0.65)', stroke: '#c2410c', pin: '#f97316', badge: '#ea580c' },
  free:      { fill: 'rgba(34, 197, 94, 0.55)',  stroke: '#15803d', pin: '#16a34a', badge: '#16a34a' },
  busy:      { fill: 'rgba(239, 68, 68, 0.56)',  stroke: '#b91c1c', pin: '#ef4444', badge: '#dc2626' },
  ai:        { fill: 'rgba(6, 182, 212, 0.52)',  stroke: '#0891b2', pin: '#06b6d4', badge: '#0891b2' }
};

function resolveStackRoomPalette(roomId, explicitCategory = '') {
  const meta = appState.roomsMeta[roomId];
  const cat = String(explicitCategory || '').toLowerCase();
  if (cat === 'free' || (!cat && appState.freeModeOn)) {
    if (appState.busyRoomIds && appState.busyRoomIds.has(roomId)) {
      return STACK_LAYER_PALETTE.busy;
    }
    if (appState.freeRoomIds && appState.freeRoomIds.has(roomId)) {
      return STACK_LAYER_PALETTE.free;
    }
  }
  if (cat && STACK_LAYER_PALETTE[cat]) {
    return STACK_LAYER_PALETTE[cat];
  }
  const activeLayerCats = ['rectorate', 'wc', 'buffet', 'dekanat', 'kafedra'].filter(c => appState.mapCategoryLayers[c]);
  if (meta && activeLayerCats.length > 0) {
    for (const c of activeLayerCats) {
      if (roomMatchesCategoryLayer(meta, c)) {
        return STACK_LAYER_PALETTE[c];
      }
    }
  }
  if (appState.freeModeOn && appState.busyRoomIds && appState.busyRoomIds.has(roomId)) {
    return STACK_LAYER_PALETTE.busy;
  }
  if (appState.freeModeOn && appState.freeRoomIds && appState.freeRoomIds.has(roomId)) {
    return STACK_LAYER_PALETTE.free;
  }
  if (meta) {
    for (const c of ['rectorate', 'wc', 'buffet', 'dekanat', 'kafedra']) {
      if (roomMatchesCategoryLayer(meta, c)) {
        return STACK_LAYER_PALETTE[c];
      }
    }
  }
  return STACK_LAYER_PALETTE.ai;
}

export async function openHighlightStack3d(roomIds = [], label = '', options = {}) {
  const overlay = document.getElementById('route-stack-overlay');
  if (!overlay) return;
  const reqToken = ++highlight3dRequestToken;

  const validRoomIds = (Array.isArray(roomIds) ? roomIds : []).filter(id => appState.roomsMeta[id]);
  const rawCategory = String((options && options.category) || '').toLowerCase();
  const hlCategory = (rawCategory && STACK_LAYER_PALETTE[rawCategory])
    ? rawCategory
    : (/^ректор/i.test(String(label || '').trim()) ? 'rectorate' : rawCategory);

  if (typeof appState.routeStackState._cleanupPointers === 'function') {
    try { appState.routeStackState._cleanupPointers(); } catch (e) {}
    appState.routeStackState._cleanupPointers = null;
  }

  appState.routeStackState.open = true;
  appState.routeStackState.mode = 'highlight';
  const panelOpenOnDesktop = Boolean(document.getElementById('panel')?.classList.contains('open')) && window.innerWidth > 1050;
  document.body.classList.remove('route-3d-active');
  document.body.classList.add('highlight-3d-active');
  document.body.classList.toggle('stack-3d-with-panel', panelOpenOnDesktop);
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.innerHTML = `<div style="margin:auto;color:var(--text-muted);font-weight:600;font-size:13px">Собираем 2.5D-обзор корпуса…</div>`;
  updateFloorSwitcher();

  const bCode = BUILDINGS[appState.currentBuilding] ? appState.currentBuilding : 'C';
  const floorsObj = BUILDINGS[bCode]?.floors || {};
  const floorNums = Object.keys(floorsObj).map(Number).sort((a, b) => a - b);
  if (!floorNums.length) {
    closeRouteStack3d();
    return;
  }

  const roomIdsByFloor = new Map();
  floorNums.forEach(f => roomIdsByFloor.set(f, []));
  for (const id of validRoomIds) {
    const m = appState.roomsMeta[id];
    if (!m || (m.building && m.building !== bCode)) continue;
    const fl = Number(m.floor);
    if (!roomIdsByFloor.has(fl)) roomIdsByFloor.set(fl, []);
    roomIdsByFloor.get(fl).push(id);
  }

  const svgEntries = await Promise.all(floorNums.map(async (floorNum) => {
    const svgUrl = floorsObj[floorNum];
    let svgText = '';
    let W = 2374;
    let H = 790;
    if (svgUrl) {
      try {
        if (!appState.svgCache[svgUrl]) {
          appState.svgCache[svgUrl] = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
        }
        svgText = appState.svgCache[svgUrl];
        const mVb = svgText.match(/viewBox=["']([^"']+)["']/i);
        if (mVb) {
          const parts = mVb[1].trim().split(/\s+/).map(Number);
          if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
            W = parts[2];
            H = parts[3];
          }
        }
      } catch (e) {}
    }
    const sanitizedSvg = svgText
      ? svgText.replace(/\bid="([^"]+)"/g, `data-stack-room-id="$1" data-stack-id="${bCode}_${floorNum}_$1"`)
      : '';
    return {
      building: bCode,
      floor: floorNum,
      roomIds: roomIdsByFloor.get(floorNum) || [],
      sanitizedSvg,
      W,
      H
    };
  }));

  if (reqToken !== highlight3dRequestToken || !appState.routeStackState.open || appState.routeStackState.mode !== 'highlight') return;

  const availW = Math.max(280, (overlay.clientWidth || window.innerWidth) - (panelOpenOnDesktop ? 380 : 0));
  const baseW = window.innerWidth <= 768
    ? Math.min(310, Math.max(220, availW - 110))
    : Math.min(560, Math.max(290, availW - 170));
  const maxRatio = Math.max(...svgEntries.map(e => e.H / e.W));
  const planeH = Math.max(145, Math.round(baseW * maxRatio));
  const spacing = window.innerWidth <= 768 ? 78 : 108;
  appState.routeStackState.spacing = spacing;

  const totalHighlightedCount = validRoomIds.length;
  const nFloors = svgEntries.length;
  const planesHtml = svgEntries.map((entry, idx) => {
    const zOff = (idx - (nFloors - 1) / 2) * spacing;
    const countOnFloor = entry.roomIds.length;
    const isDim = totalHighlightedCount > 0 && countOnFloor === 0;
    let badgesHtml = '';
    if (countOnFloor > 0) {
      if (hlCategory === 'free' || (!hlCategory && appState.freeModeOn)) {
        const freeCnt = entry.roomIds.filter(rid => appState.freeRoomIds && appState.freeRoomIds.has(rid)).length;
        const busyCnt = entry.roomIds.filter(rid => appState.busyRoomIds && appState.busyRoomIds.has(rid)).length;
        if (freeCnt > 0) {
          badgesHtml += `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.free.badge};" title="Свободно">${freeCnt}</span>`;
        }
        if (busyCnt > 0) {
          badgesHtml += `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.busy.badge};" title="Занято">${busyCnt}</span>`;
        }
        if (!badgesHtml) {
          badgesHtml = `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.free.badge};">${countOnFloor}</span>`;
        }
      } else {
        const floorBadgeColor = resolveStackRoomPalette(entry.roomIds[0], hlCategory).badge;
        badgesHtml = `<span class="stack-hl-count-badge" style="background:${floorBadgeColor};">${countOnFloor}</span>`;
      }
    }

    return `
      <div class="route-stack-plane${isDim ? ' is-intermediate' : ' has-hl-objects'}"
           data-stack-building="${escapeHtml(entry.building)}"
           data-stack-floor="${entry.floor}"
           style="width:${baseW}px;height:${planeH}px;transform:translateZ(${zOff}px);"
           title="Нажмите, чтобы перейти на ${entry.floor} этаж в 2D">
        <div class="route-stack-floor-tag" style="transform:translateZ(0px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(0, -50%);">
          <span>${entry.floor} этаж</span>
          ${badgesHtml}
        </div>
        <div class="route-stack-plane-svg">${entry.sanitizedSvg}</div>
        <svg class="route-stack-route-svg" viewBox="0 0 ${entry.W} ${entry.H}" preserveAspectRatio="xMidYMid meet"></svg>
        <div class="route-stack-pins-host"></div>
      </div>
    `;
  }).join('');

  overlay.innerHTML = `
    <div class="route-stack-viewport" id="route-stack-viewport">
      <div class="route-stack-stage" id="route-stack-stage" style="width:${baseW}px;height:${planeH}px;">
        ${planesHtml}
      </div>
    </div>
  `;

  // Подсвечиваем SVG-контуры выбранных комнат на каждом этаже стека цветами 2D-слоёв
  const showPinLabels = totalHighlightedCount > 0 && hlCategory !== 'free' && !(appState.freeModeOn && !hlCategory && totalHighlightedCount > 35);
  svgEntries.forEach((entry) => {
    if (!entry.roomIds.length) return;
    const planeEl = overlay.querySelector(`.route-stack-plane[data-stack-floor="${entry.floor}"]`);
    if (!planeEl) return;
    const routeSvgEl = planeEl.querySelector('.route-stack-route-svg');
    const pinsHostEl = planeEl.querySelector('.route-stack-pins-host');
    const svgScale = Math.min(baseW / entry.W, planeH / entry.H);
    const svgOx = (baseW - entry.W * svgScale) / 2;
    const svgOy = (planeH - entry.H * svgScale) / 2;

    const dotMarkup = [];
    const pinMarkup = [];

    entry.roomIds.forEach(rid => {
      const palette = resolveStackRoomPalette(rid, hlCategory);
      const svgTargetId = SVG_ROOM_ID_ALIASES[rid] || rid;
      const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(svgTargetId) : svgTargetId;
      const matchedEls = [...planeEl.querySelectorAll(`[data-stack-room-id="${safeId}"]`)];
      if (rid !== svgTargetId) {
        const origSafe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(rid) : rid;
        matchedEls.push(...planeEl.querySelectorAll(`[data-stack-room-id="${origSafe}"]`));
      }

      let cx = null;
      let cy = null;

      matchedEls.forEach(el => {
        const shapes = (el.tagName && el.tagName.toLowerCase() === 'g')
          ? [...el.querySelectorAll('rect, path, polygon, circle, ellipse')]
          : [el];
        shapes.forEach(sh => {
          sh.classList.add('stack-hl-room');
          sh.style.setProperty('fill', palette.fill, 'important');
          sh.style.setProperty('stroke', palette.stroke, 'important');
          sh.style.setProperty('stroke-width', '3.5px', 'important');
          if (cx === null) {
            const bb = computeShapeBBoxSvg(sh);
            if (bb) {
              cx = (bb.minX + bb.maxX) / 2;
              cy = (bb.minY + bb.maxY) / 2;
            }
          }
        });
      });

      if (cx !== null && cy !== null) {
        dotMarkup.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="${palette.pin}" stroke="#ffffff" stroke-width="4"/>`);
        if (showPinLabels) {
          const meta = appState.roomsMeta[rid];
          const rawShort = String(meta?.shortName || '').replace(/\s+/g, ' ').trim();
          let pinText = rawShort || formatRoomName(meta?.name || rid);
          if (pinText.length > 22) {
            pinText = `${pinText.slice(0, 20).trim()}…`;
          }
          const px = svgOx + cx * svgScale;
          const py = svgOy + cy * svgScale;
          pinMarkup.push(`
            <div class="route-stack-pin" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;transform:translateZ(2px);">
              <div class="route-stack-pin-stem is-hl" style="background:${palette.pin};box-shadow:0 0 8px ${palette.fill};transform:translateZ(9px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg);"></div>
              <div class="route-stack-pin-billboard is-hl" style="background:${palette.badge};transform:translateZ(18px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(-50%, -100%);">${escapeHtml(pinText)}</div>
            </div>
          `);
        }
      }
    });

    if (routeSvgEl && dotMarkup.length) {
      routeSvgEl.innerHTML = dotMarkup.join('');
    }
    if (pinsHostEl && pinMarkup.length) {
      pinsHostEl.innerHTML = pinMarkup.join('');
    }
  });

  const stageEl = overlay.querySelector('#route-stack-stage');
  const viewportEl = overlay.querySelector('#route-stack-viewport');
  const applyStageTransform = () => {
    if (!stageEl) return;
    stageEl.style.transform = `scale(${appState.routeStackState.zoom}) rotateX(${appState.routeStackState.rotX}deg) rotateZ(${appState.routeStackState.rotZ}deg)`;
    stageEl.querySelectorAll('.route-stack-pin-stem').forEach(stem => {
      stem.style.transform = `translateZ(9px) rotateX(90deg) rotateY(${-appState.routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-billboard').forEach(bb => {
      bb.style.transform = `translateZ(18px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(-50%, -100%)`;
    });
    stageEl.querySelectorAll('.route-stack-floor-tag').forEach(tag => {
      tag.style.transform = `translateZ(0px) rotateZ(${-appState.routeStackState.rotZ}deg) rotateX(${-appState.routeStackState.rotX}deg) translate(0, -50%)`;
    });
  };
  applyStageTransform();

  const openStackPlane = async (plane) => {
    if (!plane || !appState.routeStackState.open) return;
    const b = plane.dataset.stackBuilding;
    const f = parseInt(plane.dataset.stackFloor, 10);
    if (!b || isNaN(f)) return;
    closeRouteStack3d();
    await showFloor(b, f);
    if (appState.panelMode === 'ai') renderAiPanel();
  };

  const activePointers = new Map();
  const capturedPointers = new Set();
  let dragMoved = false;
  let wasPinch = false;
  let downPlane = null;
  let startX = 0;
  let startY = 0;
  let baseRotX = appState.routeStackState.rotX;
  let baseRotZ = appState.routeStackState.rotZ;
  let pinchStartDist = 0;
  let pinchBaseZoom = appState.routeStackState.zoom;

  const getTwoPointerDistance = () => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  if (viewportEl) {
    const stopTgTouchStart = (e) => {
      if (!appState.routeStackState.open) return;
      e.stopPropagation();
    };
    const preventTgSwipe = (e) => {
      if (!appState.routeStackState.open) return;
      e.preventDefault();
      e.stopPropagation();
    };
    viewportEl.addEventListener('touchstart', stopTgTouchStart, { passive: true });
    viewportEl.addEventListener('touchmove', preventTgSwipe, { passive: false });

    const onPointerDown = (e) => {
      if (!appState.routeStackState.open) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragMoved = false;
        wasPinch = false;
        downPlane = e.target?.closest?.('.route-stack-plane') || null;
        startX = e.clientX;
        startY = e.clientY;
        baseRotX = appState.routeStackState.rotX;
        baseRotZ = appState.routeStackState.rotZ;
      } else if (activePointers.size >= 2) {
        dragMoved = true;
        wasPinch = true;
        downPlane = null;
        stageEl?.classList.add('is-interacting');
        for (const pid of activePointers.keys()) {
          if (!capturedPointers.has(pid)) {
            try {
              viewportEl.setPointerCapture?.(pid);
              capturedPointers.add(pid);
            } catch (err) {}
          }
        }
        pinchStartDist = Math.max(10, getTwoPointerDistance());
        pinchBaseZoom = appState.routeStackState.zoom;
      }
    };

    const onPointerMove = (e) => {
      if (!appState.routeStackState.open || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const curDist = getTwoPointerDistance();
        if (pinchStartDist > 0 && curDist > 0) {
          dragMoved = true;
          appState.routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((pinchBaseZoom * (curDist / pinchStartDist)).toFixed(3))));
          applyStageTransform();
        }
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved) {
        if (Math.hypot(dx, dy) <= 8) return;
        dragMoved = true;
        stageEl?.classList.add('is-interacting');
        if (!capturedPointers.has(e.pointerId)) {
          try {
            viewportEl.setPointerCapture?.(e.pointerId);
            capturedPointers.add(e.pointerId);
          } catch (err) {}
        }
      }
      appState.routeStackState.rotZ = Math.round(baseRotZ - dx * 0.35);
      appState.routeStackState.rotX = Math.max(20, Math.min(78, Math.round(baseRotX - dy * 0.28)));
      applyStageTransform();
    };

    const onPointerUp = (e) => {
      const wasTracked = activePointers.has(e.pointerId);
      const isCleanTap = wasTracked && activePointers.size === 1 && !dragMoved && !wasPinch;
      const tappedPlane = isCleanTap
        ? (e.target?.closest?.('.route-stack-plane') || downPlane)
        : null;

      activePointers.delete(e.pointerId);
      if (capturedPointers.has(e.pointerId)) {
        capturedPointers.delete(e.pointerId);
        try { viewportEl.releasePointerCapture?.(e.pointerId); } catch (err) {}
      }

      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        startX = rem.x;
        startY = rem.y;
        baseRotX = appState.routeStackState.rotX;
        baseRotZ = appState.routeStackState.rotZ;
      } else if (activePointers.size === 0) {
        downPlane = null;
        stageEl?.classList.remove('is-interacting');
      }

      if (tappedPlane && appState.routeStackState.open) {
        openStackPlane(tappedPlane);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      appState.routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((appState.routeStackState.zoom + delta).toFixed(2))));
      applyStageTransform();
    };

    viewportEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    viewportEl.addEventListener('wheel', onWheel, { passive: false });

    appState.routeStackState._cleanupPointers = () => {
      viewportEl.removeEventListener('touchstart', stopTgTouchStart);
      viewportEl.removeEventListener('touchmove', preventTgSwipe);
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      viewportEl.removeEventListener('wheel', onWheel);
    };
  }

  overlay.querySelectorAll('.route-stack-plane').forEach(plane => {
    plane.addEventListener('click', () => {
      if (!appState.routeStackState.open || dragMoved) return;
      openStackPlane(plane);
    });
  });
}

