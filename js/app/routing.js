import { BUILDINGS } from './config.js';
import { haptic } from './telegram.js';
import { buildCleanShareUrl, escapeHtml, formatRoomName, showToast, triggerSmartShare } from './utils.js';
import { SVG_ROOM_ID_ALIASES, appState, resolveRoomShapesInMap } from './state.js';
import {
  clearSelectedRoom,
  computeRoomCentroidInSvg,
  refreshRoutePickHighlight,
  showFloor
} from './map.js';
import {
  applyMobileSheetSnapMeasurement,
  buildPanelLayout,
  clearAiHighlights,
  closePanel,
  collapseFreePanel,
  openPanel,
  smoothInvalidateSize,
  syncModeUI,
  updatePanelHandle
} from './panel.js';
import { searchRooms } from './search.js';
import { closeScheduleView } from './schedule-view.js';
import { closeRouteStack3d, openRouteStack3d } from './stack-3d.js';
import { startGpsTracking } from './gps.js';

// ================ ГРАФ И МАРШРУТЫ ================

export async function loadGraph() {
  try {
    const res = await fetch('data/graph.json?v=1.5.9', { cache: 'no-cache' });
    if (!res.ok) throw new Error('graph.json не найден');
    const data = await res.json();
    appState.graph = {
      nodes: data.nodes || {},
      edges: data.edges || []
    };
    console.log(`[route] graph загружен: ${Object.keys(appState.graph.nodes).length} узлов, ${appState.graph.edges.length} рёбер`);
  } catch (e) {
    console.warn('[route] не удалось загрузить граф:', e.message);
    appState.graph = { nodes: {}, edges: [] };
  }
}

export function isOutdoorNode(node) {
  if (!node) return false;
  return Boolean(
    node.type === 'outdoor' ||
    node.isOutdoor === true ||
    node.outdoor === true ||
    node.building === 'outdoor' ||
    node.floor === 'outdoor' ||
    (typeof node.name === 'string' && /улиц|двор|outdoor/i.test(node.name)) ||
    (typeof node.id === 'string' && /outdoor|street|yard|двор/i.test(node.id))
  );
}

export function isOutdoorEdge(edge) {
  if (!edge) return false;
  if (edge.type === 'outdoor' || edge.isOutdoor === true || edge.outdoor === true) return true;
  const fromNode = appState.graph.nodes[edge.from];
  const toNode = appState.graph.nodes[edge.to];
  if (isOutdoorNode(fromNode) || isOutdoorNode(toNode)) return true;
  return false;
}

export function dijkstra(startId, endId) {
  if (!appState.graph.nodes[startId] || !appState.graph.nodes[endId]) return null;
  if (startId === endId) return [startId];

  const isAllowed = (id) => {
    const n = appState.graph.nodes[id];
    if (!n) return false;
    if (!appState.routeIncludeOutdoor && isOutdoorNode(n)) {
      if (id !== startId && id !== endId) return false;
    }
    return true;
  };

  const adj = {};
  for (const id of Object.keys(appState.graph.nodes)) {
    if (isAllowed(id)) adj[id] = [];
  }
  for (const e of appState.graph.edges) {
    if (!appState.routeIncludeOutdoor && isOutdoorEdge(e)) continue;
    if (adj[e.from] && adj[e.to]) {
      const weight = Number(e.weight) || 1;
      adj[e.from].push({ to: e.to, weight });
      adj[e.to].push({ to: e.from, weight });
    }
  }

  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const id of Object.keys(adj)) dist[id] = Infinity;
  dist[startId] = 0;

  while (true) {
    let u = null, minD = Infinity;
    for (const id of Object.keys(adj)) {
      if (!visited.has(id) && dist[id] < minD) {
        minD = dist[id];
        u = id;
      }
    }
    if (u === null) break;
    if (u === endId) break;
    visited.add(u);

    for (const { to, weight } of adj[u]) {
      if (visited.has(to)) continue;
      const nd = dist[u] + weight;
      if (nd < dist[to]) {
        dist[to] = nd;
        prev[to] = u;
      }
    }
  }

  if (dist[endId] === Infinity) return null;

  const path = [];
  let cur = endId;
  while (cur !== undefined) {
    path.unshift(cur);
    cur = prev[cur];
  }
  return path;
}

export function getShapeCentroidSvg(id) {
  if (appState.roomSvgCentroids[id]) return appState.roomSvgCentroids[id];
  const shapes = resolveRoomShapesInMap(id);
  if (!shapes || !shapes.length) return null;
  const svgEl = appState.currentOverlay ? appState.currentOverlay.getElement() : null;
  const centroid = computeRoomCentroidInSvg(svgEl, shapes);
  if (centroid) {
    appState.roomSvgCentroids[id] = centroid;
  }
  return centroid;
}

export async function fetchSvgCentroid(building, floor, roomId) {
  const b = BUILDINGS[building];
  const svgUrl = b?.floors?.[floor];
  if (!svgUrl) return null;

  try {
    if (!appState.svgCache[svgUrl]) {
      const svgText = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
      appState.svgCache[svgUrl] = svgText;
    }

    const svgText = appState.svgCache[svgUrl];
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return null;

    const vb = svgEl.getAttribute('viewBox').split(/\s+/).map(Number);
    const W = vb[2], H = vb[3];

    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.top = '-9999px';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = W + 'px';
    tempDiv.style.height = H + 'px';
    tempDiv.innerHTML = svgText;

    const svgNode = tempDiv.querySelector('svg');
    svgNode.style.width = '100%';
    svgNode.style.height = '100%';

    document.body.appendChild(tempDiv);

    const aliasId = SVG_ROOM_ID_ALIASES[roomId];
    const safeSel = (rawId) => {
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(rawId)
        : String(rawId).replace(/["\\]/g, '\\$&');
      return `[id="${escaped}"]`;
    };
    const el = tempDiv.querySelector(safeSel(roomId)) || (aliasId ? tempDiv.querySelector(safeSel(aliasId)) : null);
    if (!el) {
      document.body.removeChild(tempDiv);
      return null;
    }

    const rect = el.getBoundingClientRect();
    const divRect = tempDiv.getBoundingClientRect();

    const cX = (rect.left + rect.right) / 2 - divRect.left;
    const cY = (rect.top + rect.bottom) / 2 - divRect.top;

    document.body.removeChild(tempDiv);

    return { x: cX, y: cY };
  } catch (e) {
    console.error('Error fetching SVG:', e);
    return null;
  }
}

async function getRoomNode(roomId) {
  if (roomId === '__GPS__') {
    if (appState.gpsState.snapped && appState.gpsState.snapped.nearestNodeId && appState.graph.nodes[appState.gpsState.snapped.nearestNodeId]) {
      return appState.gpsState.snapped.nearestNodeId;
    }
    if (appState.gpsState.lastSvgPos) {
      return findNearestNode(appState.gpsState.lastSvgPos, appState.gpsState.building || appState.currentBuilding, appState.gpsState.floor ?? appState.currentFloor);
    }
    return null;
  }
  const meta = appState.roomsMeta[roomId];
  if (!meta) return null;

  let centroid = null;

  if (meta.building === appState.currentBuilding && meta.floor === appState.currentFloor) {
    centroid = getShapeCentroidSvg(roomId);
  }

  if (!centroid) {
    centroid = await fetchSvgCentroid(meta.building, meta.floor, roomId);
  }

  if (!centroid) return null;

  if (meta.type !== 'stairs') {
    const corridorNode = findNearestNode(centroid, meta.building, meta.floor, { allowStairs: false });
    if (corridorNode) return corridorNode;
  }

  return findNearestNode(centroid, meta.building, meta.floor);
}

function findNearestNode(point, building, floor, options = {}) {
  const allowStairs = options.allowStairs !== false;
  let best = null, bestDist = Infinity;
  for (const [id, node] of Object.entries(appState.graph.nodes)) {
    if (node.building !== building) continue;
    if (node.floor !== floor) continue;
    if (!appState.routeIncludeOutdoor && isOutdoorNode(node)) continue;
    if (!allowStairs && node.type === 'stairs') continue;
    const d = Math.hypot(node.x - point.x, node.y - point.y);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

function computeRouteLength(path) {
  if (!path || path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const edge = appState.graph.edges.find(e =>
      (e.from === a && e.to === b) || (e.from === b && e.to === a)
    );
    if (edge) total += (Number(edge.weight) || 1);
  }
  return Math.round(total);
}

function smoothPath(latlngs, iterations = 2) {
  if (!latlngs || latlngs.length < 3) return latlngs;
  let pts = latlngs.map(p => ({ lat: p[0], lng: p[1] }));
  for (let it = 0; it < iterations; it++) {
    const newPts = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      newPts.push(
        { lat: a.lat + 0.25 * (b.lat - a.lat), lng: a.lng + 0.25 * (b.lng - a.lng) },
        { lat: a.lat + 0.75 * (b.lat - a.lat), lng: a.lng + 0.75 * (b.lng - a.lng) }
      );
    }
    newPts.push(pts[pts.length - 1]);
    pts = newPts;
  }
  return pts.map(p => [p.lat, p.lng]);
}

export function computeRouteStages(path) {
  if (!path || path.length === 0) return [];
  const rawGroups = [];
  for (let i = 0; i < path.length; i++) {
    const nodeId = path[i];
    const n = appState.graph.nodes[nodeId];
    if (!n) continue;
    const prevG = rawGroups[rawGroups.length - 1];
    if (prevG && prevG.building === n.building && prevG.floor === n.floor) {
      prevG.nodeIds.push(nodeId);
    } else {
      rawGroups.push({ building: n.building, floor: n.floor, nodeIds: [nodeId] });
    }
  }
  if (!rawGroups.length) return [];

  const isGpsFrom = appState.routeState.fromRoomId === '__GPS__';
  const fromMeta = isGpsFrom ? null : appState.roomsMeta[appState.routeState.fromRoomId];
  const toMeta = appState.roomsMeta[appState.routeState.toRoomId];
  const fromTitle = isGpsFrom ? 'Моё местоположение (GPS)' : (fromMeta ? formatRoomName(fromMeta.name) : 'Начальная точка');
  const toTitle = toMeta ? formatRoomName(toMeta.name) : 'Пункт назначения';

  const meaningfulGroups = [];
  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    const isPassThroughStair =
      i > 0 &&
      i < rawGroups.length - 1 &&
      g.nodeIds.length <= 2 &&
      g.nodeIds.every(nid => appState.graph.nodes[nid]?.type === 'stairs');
    if (!isPassThroughStair) {
      meaningfulGroups.push(g);
    }
  }
  if (!meaningfulGroups.length) meaningfulGroups.push(rawGroups[0]);

  const stages = [];
  for (let i = 0; i < meaningfulGroups.length; i++) {
    const g = meaningfulGroups[i];
    const bName = BUILDINGS[g.building]?.name || '';
    let title = '';
    let meta = '';
    if (meaningfulGroups.length === 1) {
      title = `${fromTitle} → ${toTitle}`;
      meta = `${g.floor} этаж · весь путь на одном этаже`;
    } else if (i === 0) {
      const nextG = meaningfulGroups[i + 1];
      title = `От «${fromTitle}» к лестнице`;
      meta = `${g.floor} этаж${bName ? ' · ' + bName : ''} → на ${nextG.floor} эт.`;
    } else if (i === meaningfulGroups.length - 1) {
      title = `До «${toTitle}»`;
      meta = `${g.floor} этаж · финальный участок`;
    } else {
      title = `Переход по ${g.floor} этажу`;
      meta = `${g.floor} этаж · участок между лестницами`;
    }

    stages.push({
      kind: 'walk',
      building: g.building,
      floor: g.floor,
      nodeIds: g.nodeIds,
      title,
      meta
    });

    if (i < meaningfulGroups.length - 1) {
      const nextG = meaningfulGroups[i + 1];
      const delta = nextG.floor - g.floor;
      const dirWord = delta > 0 ? 'Поднимитесь по лестнице' : (delta < 0 ? 'Спуститесь по лестнице' : 'Перейдите');
      const spans = Math.abs(delta);
      const fromNodeId = g.nodeIds[g.nodeIds.length - 1];
      const toNodeId = nextG.nodeIds[0];
      stages.push({
        kind: 'stairs',
        building: nextG.building,
        floor: nextG.floor,
        fromBuilding: g.building,
        fromFloor: g.floor,
        toBuilding: nextG.building,
        toFloor: nextG.floor,
        fromNodeId,
        toNodeId,
        title: `${dirWord} на ${nextG.floor} этаж`,
        meta: spans > 1
          ? `с ${g.floor} на ${nextG.floor} этаж (${spans} марша без остановок)`
          : `переход с ${g.floor} на ${nextG.floor} этаж`
      });
    }
  }
  return stages;
}

function collectPortalsForCurrentFloor(path) {
  const portals = [];
  const seen = new Set();
  const stages = computeRouteStages(path);

  stages.forEach((st, idx) => {
    if (st.kind !== 'stairs') return;
    if (st.fromBuilding === appState.currentBuilding && Number(st.fromFloor) === Number(appState.currentFloor) && st.fromNodeId && !seen.has(st.fromNodeId)) {
      seen.add(st.fromNodeId);
      portals.push({
        nodeId: st.fromNodeId,
        targetBuilding: st.toBuilding,
        targetFloor: st.toFloor,
        isForward: true,
        dirUp: st.toFloor > st.fromFloor,
        targetStageIdx: Math.min(stages.length - 1, idx + 1)
      });
    } else if (st.toBuilding === appState.currentBuilding && Number(st.toFloor) === Number(appState.currentFloor) && st.toNodeId && !seen.has(st.toNodeId)) {
      seen.add(st.toNodeId);
      portals.push({
        nodeId: st.toNodeId,
        targetBuilding: st.fromBuilding,
        targetFloor: st.fromFloor,
        isForward: false,
        dirUp: st.fromFloor > st.toFloor,
        targetStageIdx: Math.max(0, idx - 1)
      });
    }
  });

  // Если пользователь сам открыл транзитный этаж с одной точкой лестницы — показываем, куда ведёт лестница
  for (let i = 0; i < path.length; i++) {
    const nid = path[i];
    const n = appState.graph.nodes[nid];
    if (!n || n.building !== appState.currentBuilding || Number(n.floor) !== Number(appState.currentFloor)) continue;
    if (seen.has(nid)) continue;
    if (n.type === 'stairs') {
      const forwardStage = stages.find(st =>
        st.kind === 'stairs' &&
        ((n.floor >= st.fromFloor && n.floor <= st.toFloor) || (n.floor <= st.fromFloor && n.floor >= st.toFloor))
      );
      if (forwardStage) {
        seen.add(nid);
        portals.push({
          nodeId: nid,
          targetBuilding: forwardStage.toBuilding,
          targetFloor: forwardStage.toFloor,
          isForward: true,
          dirUp: forwardStage.toFloor > appState.currentFloor,
          targetStageIdx: Math.min(stages.length - 1, stages.indexOf(forwardStage) + 1)
        });
      }
    }
  }
  return portals;
}

function drawRoute(path) {
  if (!appState.routeLayer) return;
  appState.routeLayer.clearLayers();
  if (!path || path.length === 0) return;

  const { H } = appState.currentSvgViewBox;
  const routeColor = getComputedStyle(document.documentElement).getPropertyValue('--route-color').trim() || '#22c55e';
  const startColor = getComputedStyle(document.documentElement).getPropertyValue('--route-start').trim() || '#22c55e';
  const endColor = getComputedStyle(document.documentElement).getPropertyValue('--route-end').trim() || '#ef4444';
  const stairColor = '#7c3aed';

  let currentSegment = [];
  const allSegments = [];

  for (let i = 0; i < path.length; i++) {
    const nodeId = path[i];
    const n = appState.graph.nodes[nodeId];
    if (!n) continue;

    if (n.building === appState.currentBuilding && Number(n.floor) === Number(appState.currentFloor)) {
      currentSegment.push({ id: nodeId, latlng: [H - n.y, n.x], node: n });
    } else {
      if (currentSegment.length > 0) {
        allSegments.push(currentSegment);
        currentSegment = [];
      }
    }
  }
  if (currentSegment.length > 0) allSegments.push(currentSegment);

  allSegments.forEach(seg => {
    if (seg.length < 2) return;
    const latlngs = seg.map(p => p.latlng);
    const smooth = smoothPath(latlngs, 2);
    L.polyline(smooth, {
      pane: 'routePane',
      color: routeColor, weight: 4.5, opacity: 0.92, lineCap: 'round', lineJoin: 'round'
    }).addTo(appState.routeLayer);
    L.polyline(smooth, {
      pane: 'routePane',
      color: '#ffffff', weight: 2, opacity: 0.72, dashArray: '6, 12', className: 'route-flow-anim', lineCap: 'round'
    }).addTo(appState.routeLayer);
  });

  const fromMeta = appState.routeState.fromRoomId === '__GPS__'
    ? { building: appState.gpsState.building || appState.currentBuilding, floor: appState.gpsState.floor ?? appState.currentFloor, isGps: true }
    : appState.roomsMeta[appState.routeState.fromRoomId];
  const toMeta = appState.roomsMeta[appState.routeState.toRoomId];

  if (fromMeta && fromMeta.building === appState.currentBuilding && Number(fromMeta.floor) === Number(appState.currentFloor)) {
    const startNode = appState.graph.nodes[path[0]];
    if (startNode && startNode.building === appState.currentBuilding && Number(startNode.floor) === Number(appState.currentFloor)) {
      const centroid = fromMeta.isGps
        ? (appState.gpsState.snapped || appState.gpsState.lastSvgPos)
        : getShapeCentroidSvg(appState.routeState.fromRoomId);
      if (centroid) {
        L.polyline([[H - centroid.y, centroid.x], [H - startNode.y, startNode.x]], {
          pane: 'routePane', color: startColor, weight: 2.5, dashArray: '4, 4', opacity: 0.85
        }).addTo(appState.routeLayer);

        L.circleMarker([H - centroid.y, centroid.x], {
          pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: startColor, fillOpacity: 1
        }).addTo(appState.routeLayer);
      }
    }
  }

  if (toMeta && toMeta.building === appState.currentBuilding && Number(toMeta.floor) === Number(appState.currentFloor)) {
    const endNode = appState.graph.nodes[path[path.length - 1]];
    if (endNode && endNode.building === appState.currentBuilding && Number(endNode.floor) === Number(appState.currentFloor)) {
      const centroid = getShapeCentroidSvg(appState.routeState.toRoomId);
      if (centroid) {
        L.polyline([[H - centroid.y, centroid.x], [H - endNode.y, endNode.x]], {
          pane: 'routePane', color: endColor, weight: 2.5, dashArray: '4, 4', opacity: 0.85
        }).addTo(appState.routeLayer);

        L.circleMarker([H - centroid.y, centroid.x], {
          pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: endColor, fillOpacity: 1
        }).addTo(appState.routeLayer);
      }
    }
  }

  // Интерактивные порталы лестниц (вместо непонятной фиолетовой точки)
  const portals = collectPortalsForCurrentFloor(path);
  portals.forEach(portal => {
    const node = appState.graph.nodes[portal.nodeId];
    if (!node) return;
    const latlng = [H - node.y, node.x];

    L.circleMarker(latlng, {
      pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: stairColor, fillOpacity: 1
    }).addTo(appState.routeLayer);

    const arrowIcon = portal.dirUp ? 'mdi-arrow-up-bold' : 'mdi-arrow-down-bold';
    const badgeLabel = portal.isForward
      ? `На ${portal.targetFloor} эт.`
      : `Обратно: ${portal.targetFloor} эт.`;

    const portalMarker = L.marker(latlng, {
      pane: 'poiPane',
      icon: L.divIcon({
        className: 'route-portal-wrap',
        html: `<button type="button" class="route-portal-badge" title="Переключиться на ${portal.targetFloor} этаж"><i class="mdi ${arrowIcon}"></i><span>${escapeHtml(badgeLabel)}</span></button>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      })
    });

    portalMarker.on('click', async (e) => {
      L.DomEvent.stopPropagation(e);
      appState.activeRouteStageIdx = portal.targetStageIdx;
      await showFloor(portal.targetBuilding, portal.targetFloor);
      if (appState.panelMode === 'route' && appState.routeState.path) {
        renderRoutePanel();
      }
    });
    portalMarker.addTo(appState.routeLayer);
  });
}

export function redrawRoute() {
  if (appState.routeState.path) drawRoute(appState.routeState.path);
}

export function clearRoute() {
  appState.routeState = { fromRoomId: null, toRoomId: null, path: null };
  appState.activeRouteStageIdx = 0;
  appState.routeViewMode = 'stages';
  if (appState.routeLayer) appState.routeLayer.clearLayers();
  if (typeof closeRouteStack3d === 'function') closeRouteStack3d();
  refreshRoutePickHighlight();
}

// ================ ПАНЕЛЬ МАРШРУТА ================

export function openRoutePanel() {
  if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
  const panel = document.getElementById('panel');
  if (appState.panelMode === 'route') {
    if (panel && !panel.classList.contains('open')) {
      openPanel();
      renderRoutePanel();
      syncModeUI();
    } else {
      closeRoutePanel();
    }
    return;
  }

  appState.panelMode = 'route';
  appState.routePickSide = appState.routeState.fromRoomId && !appState.routeState.toRoomId ? 'to' : 'from';
  clearSelectedRoom();
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();
}

export function closeRoutePanel() {
  appState.panelMode = null;
  closePanel();
  clearRoute();
  syncModeUI();
}

export function resolveDefaultRouteOriginRoomId(toRoomId = null) {
  if (appState.gpsState && appState.gpsState.active && appState.gpsState.snapped) {
    return '__GPS__';
  }
  const activeLessonRoomId = appState.aiLastContextMeta && appState.aiLastContextMeta.currentLessonRoomId;
  if (activeLessonRoomId && appState.roomsMeta[activeLessonRoomId] && activeLessonRoomId !== toRoomId) {
    return activeLessonRoomId;
  }
  const entranceIds = ['C_entrance_c', 'C_entrance_l', 'C_entrance_r']
    .filter(id => appState.roomsMeta[id] && id !== toRoomId);
  if (entranceIds.length > 0) {
    const destC = toRoomId ? getShapeCentroidSvg(toRoomId) : null;
    if (destC) {
      let bestId = entranceIds[0];
      let bestDist = Infinity;
      for (const eid of entranceIds) {
        const ec = getShapeCentroidSvg(eid);
        if (!ec) continue;
        const d = Math.hypot(ec.x - destC.x, ec.y - destC.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = eid;
        }
      }
      return bestId;
    }
    return entranceIds[0];
  }
  const anyOther = Object.keys(appState.roomsMeta).find(id => appState.roomsMeta[id] && appState.roomsMeta[id].type === 'entrance' && id !== toRoomId);
  return anyOther || 'C_entrance_c';
}

export function startRouteToRoom(toRoomId) {
  if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (appState.panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true, syncMessages: true });
  const originId = (!appState.routeState.fromRoomId || appState.routeState.fromRoomId === toRoomId)
    ? resolveDefaultRouteOriginRoomId(toRoomId)
    : appState.routeState.fromRoomId;
  executeRouteBetween(originId, toRoomId);
}

export function startRouteFromRoom(fromRoomId) {
  if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (appState.panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true });
  const panel = document.getElementById('panel');
  appState.panelMode = 'route';
  clearSelectedRoom();
  appState.routeState.fromRoomId = fromRoomId;
  appState.routeState.path = null;
  if (appState.routeLayer) appState.routeLayer.clearLayers();
  appState.routePickSide = 'to';
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();
  if (appState.routeState.fromRoomId && appState.routeState.toRoomId) {
    onBuildRouteClick();
  }
}

export async function executeRouteBetween(fromRoomId, toRoomId) {
  if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (appState.panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true });
  const panel = document.getElementById('panel');
  appState.panelMode = 'route';
  clearSelectedRoom();
  appState.routeState.fromRoomId = fromRoomId;
  appState.routeState.toRoomId = toRoomId;
  appState.routeState.path = null;
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();

  if (fromRoomId === '__GPS__' && appState.gpsState && appState.gpsState.active) {
    const gBld = appState.gpsState.building || appState.currentBuilding;
    const gFl = appState.gpsState.floor ?? appState.currentFloor;
    if ((gBld !== appState.currentBuilding || gFl !== appState.currentFloor) && BUILDINGS[gBld]?.floors[gFl]) {
      await showFloor(gBld, gFl);
    }
  } else {
    const fromMeta = appState.roomsMeta[fromRoomId];
    if (fromMeta && (fromMeta.building !== appState.currentBuilding || fromMeta.floor !== appState.currentFloor)) {
      const b = BUILDINGS[fromMeta.building];
      if (b && b.floors[fromMeta.floor]) {
        await showFloor(fromMeta.building, fromMeta.floor);
      }
    }
  }
  await onBuildRouteClick();
}

export function handleRouteMapPick(id) {
  const meta = appState.roomsMeta[id];
  if (!meta) return;
  const panel = document.getElementById('panel');
  if (panel) panel.classList.remove('mobile-minimized');
  setRoutePoint(appState.routePickSide, id, formatRoomName(meta.name));
  appState.routePickSide = appState.routePickSide === 'from' ? 'to' : 'from';
}

export function renderRoutePanel() {
  const panel = document.getElementById('panel');

  const isGpsFrom = appState.routeState.fromRoomId === '__GPS__';
  const fromMeta = (!isGpsFrom && appState.routeState.fromRoomId) ? appState.roomsMeta[appState.routeState.fromRoomId] : null;
  const toMeta = appState.routeState.toRoomId ? appState.roomsMeta[appState.routeState.toRoomId] : null;

  const fromValue = isGpsFrom ? '📍 Моё местоположение (GPS)' : (fromMeta ? formatRoomName(fromMeta.name) : '');
  const toValue = toMeta ? formatRoomName(toMeta.name) : '';

  const shareIconHtml = `<i class="mdi mdi-share share-icon" id="route-share-btn" title="Поделиться ссылкой на маршрут"></i>`;
  const switcherHtml = appState.routeState.path ? `
    <div class="route-view-switcher" role="tablist" aria-label="Перспектива маршрута">
      <button type="button" class="route-view-btn ${appState.routeViewMode === 'stages' ? 'active' : ''}" data-route-view="stages">2D</button>
      <button type="button" class="route-view-btn ${appState.routeViewMode === 'stack3d' ? 'active' : ''}" data-route-view="stack3d">2.5D</button>
    </div>
  ` : '';
  const header = `
    <div class="panel-header route-panel-header">
      <h2>Маршрут${shareIconHtml}</h2>
      <div class="route-header-actions">
        ${switcherHtml}
        <button type="button" class="close" id="route-close-btn" title="Закрыть и сбросить маршрут" aria-label="Закрыть маршрут">✕</button>
      </div>
    </div>
  `;

  const fixed = `
    ${header}
    <div class="route-field">
      <label for="route-from">Откуда</label>
      <div class="route-input-wrap">
        <input class="route-input has-clear ${fromValue ? 'filled' : ''}" id="route-from" placeholder="Аудитория, вход или GPS…" value="${escapeHtml(fromValue)}" autocomplete="off">
        <button type="button" class="input-clear-btn ${fromValue ? '' : 'hidden'}" id="route-from-clear" title="Очистить" aria-label="Очистить поле Откуда">
          <i class="mdi mdi-close"></i>
        </button>
        <ul class="route-results" id="route-from-results"></ul>
      </div>
    </div>
    <div class="route-field">
      <label for="route-to">Куда</label>
      <div class="route-input-wrap">
        <input class="route-input has-clear ${toValue ? 'filled' : ''}" id="route-to" placeholder="Аудитория, вход…" value="${escapeHtml(toValue)}" autocomplete="off">
        <button type="button" class="input-clear-btn ${toValue ? '' : 'hidden'}" id="route-to-clear" title="Очистить" aria-label="Очистить поле Куда">
          <i class="mdi mdi-close"></i>
        </button>
        <ul class="route-results" id="route-to-results"></ul>
      </div>
    </div>
    <div class="route-options-row">
      <label class="route-outdoor-toggle" title="Разрешить построение маршрута через уличные переходы">
        <input type="checkbox" id="route-outdoor-check" ${appState.routeIncludeOutdoor ? 'checked' : ''}>
        <span class="route-outdoor-check-ui" aria-hidden="true"><i class="mdi mdi-check"></i></span>
        <span class="route-outdoor-label-text">Также через улицу</span>
      </label>
    </div>
  `;

  const scroll = appState.routeState.path ? renderRouteResult(appState.routeState.path) : '';

  if (panel) {
    panel.classList.toggle('mobile-compact', !appState.routeState.path);
  }
  panel.innerHTML = buildPanelLayout(fixed, scroll);

  const routeCloseBtn = panel.querySelector('#route-close-btn');
  if (routeCloseBtn) routeCloseBtn.addEventListener('click', () => closeRoutePanel());

  setupRouteInput('from');
  setupRouteInput('to');

  const outdoorCheck = panel.querySelector('#route-outdoor-check');
  if (outdoorCheck) {
    outdoorCheck.addEventListener('change', () => {
      appState.routeIncludeOutdoor = outdoorCheck.checked;
      if (appState.routeState.fromRoomId && appState.routeState.toRoomId) {
        onBuildRouteClick();
      }
    });
  }

  const shareRouteBtn = panel.querySelector('#route-share-btn');
  if (shareRouteBtn) {
    shareRouteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cleanUrl = buildCleanShareUrl({
        from: appState.routeState.fromRoomId && appState.routeState.fromRoomId !== '__GPS__' ? appState.routeState.fromRoomId : undefined,
        to: appState.routeState.toRoomId || undefined,
        outdoor: appState.routeIncludeOutdoor ? '1' : undefined
      });
      await triggerSmartShare(cleanUrl, 'Маршрут по корпусу РГРТУ');
    });
  }

  panel.querySelectorAll('.route-view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.routeView;
      if (!mode || mode === appState.routeViewMode) return;
      appState.routeViewMode = mode;
      if (mode === 'stack3d' && appState.routeState.path) {
        openRouteStack3d(appState.routeState.path);
      } else {
        closeRouteStack3d();
      }
      renderRoutePanel();
    });
  });

  bindRouteScrollListeners(panel);
  applyMobileSheetSnapMeasurement(panel);
  updatePanelHandle();
}

function bindRouteScrollListeners(panel) {
  if (!panel) return;
  panel.querySelectorAll('.step-floor-link').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.currentTarget;
      const b = target.dataset.building;
      const f = parseInt(target.dataset.floor, 10);
      if (b && !isNaN(f)) {
        closeRouteStack3d();
        showFloor(b, f);
      }
    });
  });

  panel.querySelectorAll('.route-step.is-stage[data-stage-idx]').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.step-floor-link')) return;
      const idx = parseInt(item.dataset.stageIdx, 10);
      if (!isNaN(idx)) {
        goToRouteStage(idx);
      }
    });
  });
}

export async function refreshActiveGpsRoute() {
  if (!appState.gpsState?.active || !appState.gpsState.snapped) return;
  if (appState.routeState.fromRoomId !== '__GPS__' || !appState.routeState.toRoomId) return;

  const now = Date.now();
  if (appState.routeState.path && now - (appState.gpsState.lastRouteRefreshAt || 0) < 2500) {
    return;
  }

  const fromNode = await getRoomNode('__GPS__');
  const toNode = await getRoomNode(appState.routeState.toRoomId);
  if (!fromNode || !toNode) return;

  if (appState.routeState.path && appState.routeState.path[0] === fromNode) {
    return;
  }

  const path = dijkstra(fromNode, toNode);
  if (!path || path.length === 0) return;

  appState.gpsState.lastRouteRefreshAt = now;
  appState.gpsState.lastRouteStartNodeId = fromNode;
  appState.routeState.path = path;

  const stages = computeRouteStages(path);
  if (appState.activeRouteStageIdx >= stages.length) {
    appState.activeRouteStageIdx = Math.max(0, stages.length - 1);
  }

  drawRoute(path);
  if (appState.routeStackState.open) {
    openRouteStack3d(path);
  } else {
    const panel = document.getElementById('panel');
    if (panel && appState.panelMode === 'route') {
      const scrollEl = panel.querySelector('.panel-scroll');
      if (scrollEl) {
        scrollEl.innerHTML = renderRouteResult(path);
        bindRouteScrollListeners(panel);
      } else {
        const activeEl = document.activeElement;
        if (!activeEl || !activeEl.closest('.route-input-wrap')) {
          renderRoutePanel();
        }
      }
    }
  }

  const destId = appState.routeState.toRoomId;
  const toMeta = appState.roomsMeta[destId];
  const destFloor = toMeta?.floor != null ? Number(toMeta.floor) : null;
  const gpsFloor = Number(appState.gpsState.floor ?? 1);
  const sameFloor = destFloor == null || destFloor === gpsFloor;
  const floorKey = `${toMeta?.building || 'C'}:${destFloor ?? gpsFloor}`;
  const destCentroid = appState.roomCentroidsByFloor?.[floorKey]?.[destId] || getShapeCentroidSvg(destId);
  const distToDest = destCentroid && appState.gpsState.snapped
    ? Math.hypot(destCentroid.x - appState.gpsState.snapped.x, destCentroid.y - appState.gpsState.snapped.y)
    : Infinity;

  if (sameFloor && (path.length <= 2 || distToDest <= 80)) {
    if (appState.gpsState.arrivedDestRoomId !== destId) {
      appState.gpsState.arrivedDestRoomId = destId;
      showToast('Вы на месте!');
    }
  } else {
    appState.gpsState.arrivedDestRoomId = null;
  }
}

function setupRouteInput(side) {
  const inputId = side === 'from' ? 'route-from' : 'route-to';
  const clearId = side === 'from' ? 'route-from-clear' : 'route-to-clear';
  const resultsId = side === 'from' ? 'route-from-results' : 'route-to-results';
  const input = document.getElementById(inputId);
  const clearBtn = document.getElementById(clearId);
  const results = document.getElementById(resultsId);
  if (!input || !results) return;

  const syncClearVisibility = () => {
    if (clearBtn) clearBtn.classList.toggle('hidden', !input.value);
  };

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      input.value = '';
      input.classList.remove('filled');
      syncClearVisibility();
      if (side === 'from') appState.routeState.fromRoomId = null;
      else appState.routeState.toRoomId = null;
      appState.routeState.path = null;
      if (appState.routeLayer) appState.routeLayer.clearLayers();
      results.classList.remove('open');
      results.innerHTML = '';
      refreshRoutePickHighlight();
      renderRoutePanel();
      const nextInput = document.getElementById(inputId);
      if (nextInput) nextInput.focus();
    });
  }

  const renderSuggestionsList = (q) => {
    results.innerHTML = '';
    if (side === 'from' && (!q || 'мое местоположение gps геопозиция'.includes(q.toLowerCase()))) {
      const gpsLi = document.createElement('li');
      gpsLi.innerHTML = `
        <div class="res-name" style="color:#2563eb;font-weight:700"><i class="mdi mdi-crosshairs-gps"></i> Моё местоположение (GPS)</div>
        <div class="res-meta">${appState.gpsState.active && appState.gpsState.snapped ? `Активно · ${appState.gpsState.floor ?? appState.currentFloor} этаж` : 'Включить отслеживание по коридорам'}</div>
      `;
      gpsLi.addEventListener('click', async () => {
        if (!appState.gpsState.active || !appState.gpsState.snapped) {
          await startGpsTracking({ useForRoute: true });
        }
        setRoutePoint('from', '__GPS__', '📍 Моё местоположение (GPS)');
      });
      results.appendChild(gpsLi);
    }

    if (!q) {
      if (results.children.length > 0) results.classList.add('open');
      else results.classList.remove('open');
      return;
    }

    const found = searchRooms(q, 40);
    if (!found.length && results.children.length === 0) {
      const li = document.createElement('li');
      li.className = 'res-empty';
      li.textContent = 'ничего не найдено';
      results.appendChild(li);
    } else {
      found.forEach(({ id, meta }) => {
        const bName = BUILDINGS[meta.building]?.name || meta.building || '?';
        const li = document.createElement('li');
        li.innerHTML = `
          <div class="res-name">${escapeHtml(formatRoomName(meta.name))}</div>
          <div class="res-meta">${escapeHtml(bName)}${meta.floor != null ? ' · ' + meta.floor + ' этаж' : ''}</div>
        `;
        li.addEventListener('click', () => {
          setRoutePoint(side, id, formatRoomName(meta.name));
        });
        results.appendChild(li);
      });
    }
    results.classList.add('open');
  };

  input.addEventListener('focus', () => {
    appState.routePickSide = side;
    const panel = document.getElementById('panel');
    if (panel) panel.classList.remove('mobile-minimized');
    const labelFrom = document.querySelector('#route-from')?.closest('.route-field')?.querySelector('.label-hint');
    const labelTo = document.querySelector('#route-to')?.closest('.route-field')?.querySelector('.label-hint');
    if (labelFrom) labelFrom.classList.toggle('active', side === 'from');
    if (labelTo) labelTo.classList.toggle('active', side === 'to');
    if (side === 'from' && !input.value.trim()) {
      renderSuggestionsList('');
    }
  });

  input.addEventListener('input', () => {
    syncClearVisibility();
    const q = input.value.trim();
    if (!q) {
      if (side === 'from') appState.routeState.fromRoomId = null;
      else appState.routeState.toRoomId = null;
      appState.routeState.path = null;
      if (appState.routeLayer) appState.routeLayer.clearLayers();
      input.classList.remove('filled');
      refreshRoutePickHighlight();
      renderSuggestionsList('');
      return;
    }
    renderSuggestionsList(q);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = input.value.trim();
    if (!q) {
      if (side === 'from') {
        setRoutePoint('from', '__GPS__', 'Моё местоположение');
        if (appState.routeState.toRoomId) onBuildRouteClick();
      }
      return;
    }
    const matches = searchRooms(q, 1);
    if (matches && matches.length > 0) {
      const m = matches[0];
      const targetName = formatRoomName(m.meta?.name || m.name || m.id);
      setRoutePoint(side, m.id, targetName);
      if (appState.routeState.fromRoomId && appState.routeState.toRoomId) {
        onBuildRouteClick();
      }
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(() => results.classList.remove('open'), 150);
  });
}

function setRoutePoint(side, roomId, name) {
  if (side === 'from') {
    appState.routeState.fromRoomId = roomId;
  } else {
    appState.routeState.toRoomId = roomId;
  }
  appState.routeState.path = null;
  if (appState.routeLayer) appState.routeLayer.clearLayers();

  const inputId = side === 'from' ? 'route-from' : 'route-to';
  const clearId = side === 'from' ? 'route-from-clear' : 'route-to-clear';
  const input = document.getElementById(inputId);
  const clearBtn = document.getElementById(clearId);
  if (input) {
    input.value = name;
    input.classList.add('filled');
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !name);
  }

  const resultsId = side === 'from' ? 'route-from-results' : 'route-to-results';
  const results = document.getElementById(resultsId);
  if (results) results.classList.remove('open');

  refreshRoutePickHighlight();

  // Автоматическое построение маршрута при выборе обеих точек
  if (appState.routeState.fromRoomId && appState.routeState.toRoomId) {
    onBuildRouteClick();
  }
}

export async function onBuildRouteClick() {
  const panel = document.getElementById('panel');

  // Сразу очищаем предыдущий маршрут на карте, чтобы он не оставался при ошибке построения нового
  appState.routeState.path = null;
  if (appState.routeLayer) appState.routeLayer.clearLayers();

  if (!appState.routeState.fromRoomId || !appState.routeState.toRoomId) {
    showToast('Выберите обе точки маршрута');
    return;
  }

  const scrollEl = panel.querySelector('.panel-scroll');
  if (scrollEl) scrollEl.innerHTML = '<p class="muted-text">Строим маршрут…</p>';

  const fromNode = await getRoomNode(appState.routeState.fromRoomId);
  const toNode = await getRoomNode(appState.routeState.toRoomId);

  if (!fromNode || !toNode) {
    appState.routeState.path = null;
    if (appState.routeLayer) appState.routeLayer.clearLayers();
    if (scrollEl) {
      scrollEl.innerHTML = `
        <div class="route-warning">Не удалось определить положение выбранных помещений на графе этого этажа (сейчас граф проложен по 0 и 1 этажам Главного корпуса).</div>
      `;
    }
    return;
  }

  const path = dijkstra(fromNode, toNode);

  if (!path) {
    appState.routeState.path = null;
    if (appState.routeLayer) appState.routeLayer.clearLayers();
    if (scrollEl) {
      scrollEl.innerHTML = `
        <div class="route-warning">Между этими точками пока нет связанного пути по графу.</div>
      `;
    }
    return;
  }

  const visitedFloorKeys = new Set();
  for (const nid of path) {
    const n = appState.graph.nodes[nid];
    if (n) visitedFloorKeys.add(`${n.building}:${n.floor}`);
  }
  const isMultiFloorRoute = visitedFloorKeys.size > 1;

  appState.routeState.path = path;
  appState.activeRouteStageIdx = 0;
  appState.routeViewMode = isMultiFloorRoute ? 'stack3d' : 'stages';
  if (appState.gpsState) {
    appState.gpsState.lastRouteRefreshAt = Date.now();
    appState.gpsState.lastRouteStartNodeId = path[0] || null;
  }
  drawRoute(path);
  if (appState.routeViewMode === 'stack3d') {
    openRouteStack3d(path);
  } else {
    closeRouteStack3d();
  }
  renderRoutePanel();
  if (window.innerWidth <= 768) {
    panel.classList.remove('mobile-expanded');
    panel.classList.add('mobile-minimized');
    smoothInvalidateSize(260);
  } else {
    collapseFreePanel();
  }
  haptic('success');
}

function calculateRouteMetricsClient(path) {
  if (!path || path.length < 2) {
    return { meters: 0, seconds: 0, timeText: '< 1 мин', stairsCount: 0, floorsVisited: [], calories: 0, calorieJoke: '' };
  }
  let rawPixels = 0;
  let stairsTransitions = 0;
  const floorsVisited = [];

  for (let i = 0; i < path.length; i++) {
    const n = appState.graph.nodes[path[i]];
    if (n && typeof n.floor === 'number' && floorsVisited[floorsVisited.length - 1] !== n.floor) {
      floorsVisited.push(n.floor);
    }
    if (i < path.length - 1) {
      const a = path[i], b = path[i + 1];
      const na = appState.graph.nodes[a], nb = appState.graph.nodes[b];
      if (na && nb && na.floor !== nb.floor) {
        stairsTransitions += Math.abs((nb.floor || 0) - (na.floor || 0)) || 1;
      } else {
        const edge = appState.graph.edges.find(e =>
          (e.from === a && e.to === b) || (e.from === b && e.to === a)
        );
        if (edge) rawPixels += (Number(edge.weight) || 1);
      }
    }
  }

  // 10 пикселей на плане этажа ≈ 1 метр + ~8 м на каждый межэтажный лестничный марш
  const meters = Math.max(5, Math.round(rawPixels / 10 + stairsTransitions * 8));
  // Средняя скорость ходьбы ~1.25 м/с + ~22 сек на подъём/спуск по лестнице между этажами
  const walkSeconds = (rawPixels / 10) / 1.25;
  const stairSeconds = stairsTransitions * 22;
  const seconds = Math.max(10, Math.round(walkSeconds + stairSeconds));
  const minutes = Math.round(seconds / 60);
  const timeText = seconds < 45 ? '< 1 мин' : `~${Math.max(1, minutes)} мин`;

  // Примерный расчёт сожжённых калорий: ~0.045 ккал на метр шага + ~3.5 ккал за межэтажный лестничный марш
  const calories = Math.max(1, Math.round((meters * 0.045) + (stairsTransitions * 3.5)));
  const seed = path.reduce((acc, id, idx) => acc + String(id).charCodeAt(0) * (idx + 1), calories + meters);
  const pickJoke = (arr) => arr[Math.abs(seed) % arr.length];

  let calorieJoke = 'лёгкая разминка перед парой';
  if (calories >= 45) {
    calorieJoke = pickJoke([
      'целая сосиска в тесте из буфета!',
      'почти комплексный обед в столовой!',
      'большой сырный хачапури из буфета!',
      'полторы булочки с корицей и чай!'
    ]);
  } else if (calories >= 32) {
    calorieJoke = pickJoke([
      'целый пирожок с вишней из столовой!',
      'румяный пирожок с картошкой!',
      'честный кусок студенческой мини-пиццы!',
      'батончик мюсли и полчашки капучино!'
    ]);
  } else if (calories >= 20) {
    calorieJoke = pickJoke([
      'половина сосиски в тесте)',
      'полбулочки с маком из буфета)',
      'треть шоколадного батончика)',
      'половинка ватрушки с творогом)'
    ]);
  } else if (calories >= 12) {
    calorieJoke = pickJoke([
      'пол-пирожка с картошкой)',
      'три пельменя из студенческого обеда)',
      'пара долек шоколадки на лекции)',
      'одно овсяное печенье из буфета)'
    ]);
  } else if (calories >= 6) {
    calorieJoke = pickJoke([
      'пара глотков сладкого чая)',
      'одна карамелька на скучной лекции)',
      'кубик сахара в столовском компоте)',
      'глоток латте перед первой парой)'
    ]);
  } else {
    calorieJoke = pickJoke([
      'одна мятная жвачка по пути на пару)',
      'глоток бодрящего эспрессо)',
      'пара вздохов перед заходом в деканат)',
      'лёгкая прогулка за зачёткой)'
    ]);
  }

  return { meters, seconds, timeText, stairsCount: stairsTransitions, floorsVisited, calories, calorieJoke };
}

async function goToRouteStage(targetIdx) {
  if (!appState.routeState.path) return;
  const stages = computeRouteStages(appState.routeState.path);
  if (!stages.length) return;
  const clamped = Math.max(0, Math.min(stages.length - 1, targetIdx));
  appState.activeRouteStageIdx = clamped;
  const stage = stages[clamped];

  closeRouteStack3d();

  if (stage.building !== appState.currentBuilding || Number(stage.floor) !== Number(appState.currentFloor)) {
    await showFloor(stage.building, stage.floor);
  }

  const { H } = appState.currentSvgViewBox;
  if (appState.map && H) {
    if (stage.kind === 'walk' && Array.isArray(stage.nodeIds) && stage.nodeIds.length > 0) {
      const pts = stage.nodeIds
        .map(nid => appState.graph.nodes[nid])
        .filter(Boolean)
        .map(n => L.latLng(H - n.y, n.x));
      if (pts.length > 1) {
        appState.map.flyToBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 1.5, duration: 0.45 });
      } else if (pts.length === 1) {
        appState.map.flyTo(pts[0], Math.max(appState.map.getZoom(), 0.5), { duration: 0.45 });
      }
    } else if (stage.kind === 'stairs') {
      const targetNode = appState.graph.nodes[stage.toNodeId] || appState.graph.nodes[stage.fromNodeId];
      if (targetNode) {
        appState.map.flyTo(L.latLng(H - targetNode.y, targetNode.x), Math.max(appState.map.getZoom(), 0.75), { duration: 0.45 });
      }
    }
  }

  renderRoutePanel();
}


function renderRouteResult(path) {
  const metrics = calculateRouteMetricsClient(path);
  const stages = computeRouteStages(path);
  if (appState.activeRouteStageIdx >= stages.length) appState.activeRouteStageIdx = 0;

  const stepsHtml = stages.map((st, idx) => {
    const isActive = appState.routeViewMode === 'stages' && idx === appState.activeRouteStageIdx;
    const isStart = idx === 0 && st.kind === 'walk';
    const isFinish = idx === stages.length - 1 && st.kind === 'walk';

    if (st.kind === 'stairs') {
      return `
        <li class="route-step route-milestone stairs is-stage is-stair-stage ${isActive ? 'active-stage' : ''}" data-stage-idx="${idx}">
          <span class="step-num stairs-dot">${st.toFloor > st.fromFloor ? '↑' : '↓'}</span>
          <div class="step-body">
            <div class="step-title">${escapeHtml(st.title)}</div>
            <div class="step-meta">${escapeHtml(st.meta)}</div>
          </div>
          <button type="button" class="step-floor-link" data-building="${escapeHtml(st.toBuilding)}" data-floor="${st.toFloor}">
            ${st.toFloor} эт.
          </button>
        </li>
      `;
    }

    const dotClass = isFinish && !isStart ? 'finish-dot' : (isStart ? 'start-dot' : '');
    const dotText = isFinish && !isStart ? 'B' : (isStart ? 'A' : String(idx + 1));
    const itemClass = isFinish && !isStart ? 'route-milestone finish' : (isStart ? 'route-milestone start' : '');
    const needFloorBtn = Number(st.floor) !== Number(appState.currentFloor) || st.building !== appState.currentBuilding;

    return `
      <li class="route-step ${itemClass} is-stage ${isActive ? 'active-stage' : ''}" data-stage-idx="${idx}">
        <span class="step-num ${dotClass}">${dotText}</span>
        <div class="step-body">
          <div class="step-title">${escapeHtml(st.title)}</div>
          <div class="step-meta">${escapeHtml(st.meta)}</div>
        </div>
        ${needFloorBtn ? `
          <button type="button" class="step-floor-link" data-building="${escapeHtml(st.building)}" data-floor="${st.floor}">
            ${st.floor} эт.
          </button>
        ` : ''}
      </li>
    `;
  }).join('');

  const compactTime = String(metrics.timeText || '').replace(/\s+/g, '');

  return `
    <div class="route-summary-block">
      <div class="route-summary">
        <div class="metric">
          <span class="metric-value">~${metrics.meters}м</span>
        </div>
        <span class="route-summary-sep" aria-hidden="true"></span>
        <div class="metric">
          <span class="metric-value is-time">${compactTime}</span>
        </div>
        <span class="route-summary-sep" aria-hidden="true"></span>
        <div class="metric" title="${escapeHtml(metrics.calorieJoke)}">
          <span class="metric-value is-cal">~${metrics.calories}ккал</span>
        </div>
      </div>
      ${metrics.calorieJoke ? `
        <div class="route-calorie-joke">
          <i class="mdi mdi-fire" aria-hidden="true"></i>
          <span>Энергозатраты: ≈ ${escapeHtml(metrics.calorieJoke)}</span>
        </div>
      ` : ''}
    </div>
    <ol class="route-steps">${stepsHtml}</ol>
  `;
}

