import { BUILDINGS } from './config.js';
import { haptic } from './telegram.js';
import { renderMultiline, showToast } from './utils.js';
import { appState, resolveRoomShapesInMap, roomMatchesCategoryLayer } from './state.js';
import {
  closePanel,
  closeRoomPanel,
  closeSearchDropdown,
  closeUserDropdown,
  collapseFreePanel,
  expandFreePanel,
  isAnyCollapsiblePanelMode
} from './panel.js';
import { closeAiPanel, closeSiteGuideModal, panToRoom, renderAiPanel, setAiPromptsMenuOpen } from './ai-panel.js';
import { onRoomClick } from './room-panel.js';
import { getRoomScheduleShortName } from './schedule-offline.js';
import { closeScheduleView } from './schedule-view.js';
import { closeRoutePanel, handleRouteMapPick, redrawRoute } from './routing.js';
import { closeRouteStack3d } from './stack-3d.js';
import { renderCommunityPoiMarkers, renderLocalMarkers } from './community.js';
import { cancelGpsCalibrationMode, renderGpsPositionOnMap, syncGpsBannerForViewedFloor } from './gps.js';

export function initMap() {
  if (appState.map) return appState.map;
  const map = L.map('map', {
    crs: L.CRS.Simple,
    renderer: L.svg({ padding: 2.0 }),
    minZoom: -3,
    maxZoom: 3,
    zoomSnap: 0.25,
    zoomDelta: 0.25,
    wheelPxPerZoomLevel: 200,
    wheelDebounceTime: 20,
    zoomAnimation: true,
    zoomControl: false,
    attributionControl: false
  });
  appState.map = map;

  map.createPane('routePane');
  map.getPane('routePane').style.zIndex = 450;
  map.createPane('poiPane');
  map.getPane('poiPane').style.zIndex = 460;
  map.createPane('gpsPane');
  map.getPane('gpsPane').style.zIndex = 470;

  appState.routeLayer = L.layerGroup().addTo(map);
  appState.routePickLayer = L.layerGroup().addTo(map);
  appState.poiLayer = L.layerGroup().addTo(map);
  appState.localMarkersLayer = L.layerGroup().addTo(map);
  appState.gpsLayer = L.layerGroup().addTo(map);

  map.on('zoom zoomend viewreset moveend resize', () => {
    syncMapRotationTransform();
    syncMapLabelScale();
  });

  // На мобильных при перетаскивании карты в режиме маршрута панель автоматически прижимается вниз
  map.on('dragstart', () => {
    if (window.innerWidth <= 768 && appState.panelMode === 'route') {
      const panel = document.getElementById('panel');
      if (panel && panel.classList.contains('open')) {
        panel.classList.remove('mobile-expanded');
        panel.classList.add('mobile-minimized');
      }
    }
  });

  window.addEventListener('resize', scheduleLabelRefresh);
  return map;
}

// ================ КАРТА ================

function syncMapRotationTransform() {
  if (!appState.map) return;
  const { W, H } = appState.currentSvgViewBox;
  const centerLayerPt = appState.map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
  const originStr = `${Math.round(centerLayerPt.x)}px ${Math.round(centerLayerPt.y)}px`;
  const rotStr = appState.mapBearingDeg ? `rotate(${appState.mapBearingDeg}deg)` : '';
  ['overlayPane', 'routePane', 'poiPane', 'gpsPane', 'markerPane', 'shadowPane', 'tooltipPane', 'popupPane'].forEach(paneName => {
    const p = appState.map.getPane(paneName);
    if (p) {
      p.style.transformOrigin = originStr;
      p.style.transform = rotStr;
    }
  });
}

export function screenLatLngToSvgCoords(latlng) {
  const { W, H } = appState.currentSvgViewBox;
  if (!latlng || !H) return null;
  let unrot = latlng;
  if (appState.map && appState.mapBearingDeg) {
    const cLayer = appState.map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = appState.map.latLngToLayerPoint(latlng);
    const rad = (-appState.mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const ux = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const uy = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    unrot = appState.map.layerPointToLatLng(L.point(ux, uy));
  }
  return { x: unrot.lng, y: H - unrot.lat };
}

export function svgCoordsToScreenLatLng(svgX, svgY) {
  const { W, H } = appState.currentSvgViewBox;
  let targetLatLng = L.latLng((H || 1000) - Number(svgY || 0), Number(svgX || 0));
  if (appState.map && appState.mapBearingDeg) {
    const cLayer = appState.map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = appState.map.latLngToLayerPoint(targetLatLng);
    const rad = (appState.mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const rx = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const ry = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    targetLatLng = appState.map.layerPointToLatLng(L.point(rx, ry));
  }
  return targetLatLng;
}

function syncMapLabelScale() {
  if (!appState.map) return;
  const z = typeof appState.map.getZoom === 'function' ? appState.map.getZoom() : 0;
  const scale = z < 0 ? Math.max(0.54, Math.pow(2, z * 0.42)) : 1;
  document.documentElement.style.setProperty('--map-label-scale', scale.toFixed(3));
}

// ================ ВЫДЕЛЕНИЕ ================

export function clearSelectedRoom() {
  appState.selectedShapes.forEach(s => s.classList.remove('room-selected'));
  appState.selectedShapes = [];
  appState.selectedRoomId = null;
}

export function selectRoom(id) {
  clearSelectedRoom();
  const shapes = resolveRoomShapesInMap(id);
  shapes.forEach(s => s.classList.add('room-selected'));
  appState.selectedShapes = shapes;
  appState.selectedRoomId = id;
}

// ================ ПОДСВЕТКА ТОЧЕК МАРШРУТА ================

export function refreshRoutePickHighlight() {
  Object.values(appState.roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.classList.remove('room-route-from');
      s.classList.remove('room-route-to');
    });
  });

  if (appState.panelMode !== 'route') return;

  if (appState.routeState.fromRoomId) {
    resolveRoomShapesInMap(appState.routeState.fromRoomId).forEach(s => s.classList.add('room-route-from'));
  }
  if (appState.routeState.toRoomId) {
    resolveRoomShapesInMap(appState.routeState.toRoomId).forEach(s => s.classList.add('room-route-to'));
  }
}

// ================ СВОБОДНЫЕ / ЗАНЯТЫЕ ================

function roomMatchesCurrentView(id) {
  const meta = appState.roomsMeta[id];
  if (!meta) return false;
  if (meta.building !== appState.currentBuilding) return false;
  if (meta.floor != null && meta.floor !== appState.currentFloor) return false;
  return true;
}

export function applyFreeHighlight() {
  Object.values(appState.roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.classList.remove(
        'room-free',
        'room-busy',
        'room-ai-highlight',
        'room-layer-wc',
        'room-layer-buffet',
        'room-layer-dekanat',
        'room-layer-kafedra',
        'room-layer-rectorate'
      );
    });
  });

  const activeLayerCats = ['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].filter(c => appState.mapCategoryLayers[c]);
  if (activeLayerCats.length > 0) {
    for (const [id, meta] of Object.entries(appState.roomsMeta)) {
      if (!roomMatchesCurrentView(id)) continue;
      for (const cat of activeLayerCats) {
        if (roomMatchesCategoryLayer(meta, cat)) {
          resolveRoomShapesInMap(id).forEach(s => s.classList.add(`room-layer-${cat}`));
        }
      }
    }
  }

  if (Array.isArray(appState.aiHighlightState.categoryRoomIds) && appState.aiHighlightState.categoryRoomIds.length > 0) {
    const cat = String(appState.aiHighlightState.category || '').toLowerCase();
    const aiCls = ['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].includes(cat)
      ? `room-layer-${cat}`
      : 'room-ai-highlight';
    for (const id of appState.aiHighlightState.categoryRoomIds) {
      if (!roomMatchesCurrentView(id)) continue;
      resolveRoomShapesInMap(id).forEach(s => s.classList.add(aiCls));
    }
  }

  if (!appState.freeModeOn) return;

  for (const id of appState.freeRoomIds) {
    if (!roomMatchesCurrentView(id)) continue;
    resolveRoomShapesInMap(id).forEach(s => s.classList.add('room-free'));
  }
  for (const id of appState.busyRoomIds) {
    if (!roomMatchesCurrentView(id)) continue;
    resolveRoomShapesInMap(id).forEach(s => s.classList.add('room-busy'));
  }
}

export async function fetchFreeRooms() {
  try {
    const res = await fetch('/api/free-now');
    if (res.status === 503) {
      const data = await res.json();
      return { warming: true, progress: data.progress };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    appState.freeRoomIds = new Set();
    appState.freeRoomData = new Map();
    appState.busyRoomIds = new Set();
    appState.busyRoomData = new Map();

    data.free.forEach(r => {
      appState.freeRoomIds.add(r.id);
      appState.freeRoomData.set(r.id, { untilText: r.untilText, noSchedule: r.noSchedule });
    });
    (data.busy || []).forEach(r => {
      appState.busyRoomIds.add(r.id);
      appState.busyRoomData.set(r.id, { untilText: r.untilText, subject: r.subject });
    });

    return { ok: true, updatedAt: data.updatedAt };
  } catch (e) {
    console.error('[free-now]', e);
    return { error: e.message };
  }
}

async function refreshFreeMode() {
  const result = await fetchFreeRooms();
  if (!appState.freeModeOn) return;
  if (result.warming) {
    pollCacheStatus();
  } else if (result.ok) {
    applyFreeHighlight();
    if (appState.panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
  }
}

let warmingPollInterval = null;

function pollCacheStatus() {
  if (warmingPollInterval) return;
  warmingPollInterval = setInterval(async () => {
    try {
      const res = await fetch('/api/cache-status');
      const st = await res.json();
      if (st.ready) {
        clearInterval(warmingPollInterval);
        warmingPollInterval = null;
        refreshFreeMode();
      }
    } catch (e) { console.error('[cache-status]', e); }
  }, 1500);
}

export function setupPanelHandle() {
  const h = document.getElementById('panel-handle');
  if (!h) return;
  h.addEventListener('click', () => {
    if (!isAnyCollapsiblePanelMode()) return;
    const panel = document.getElementById('panel');
    if (panel.classList.contains('open')) {
      collapseFreePanel();
    } else {
      expandFreePanel();
    }
  });
}

// ================ UI: ЗДАНИЯ ================

function buildBuildingsUI() {
  const container = document.getElementById('buildings');
  if (!container) return;
  container.innerHTML = `
    <div class="building-context" title="Главный учебный корпус РГРТУ">
      <i class="mdi mdi-domain"></i>
      <span>Главный корпус</span>
    </div>
  `;
}

function updateTabActive() {
  // Единственный активный корпус — Главный корпус
}

// ================ ПЕРЕКЛЮЧАТЕЛЬ ЭТАЖЕЙ ================

export function createFloorSwitcher() {
  const FloorSwitcher = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const wrap = L.DomUtil.create('div', 'floor-switcher-wrap');
      L.DomEvent.disableClickPropagation(wrap);
      return wrap;
    }
  });
  return new FloorSwitcher();
}

export function updateFloorSwitcher() {
  const wrap = document.querySelector('.floor-switcher-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  const b = BUILDINGS[appState.currentBuilding];
  if (!b) return;
  const floors = Object.keys(b.floors).map(Number).sort((a, b) => b - a);
  if (floors.length < 2) return;
  const sw = document.createElement('div');
  sw.className = 'floor-switcher';

  const is3dHighlightOpen = Boolean(appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight');

  floors.forEach(f => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = f;
    if (!is3dHighlightOpen && f === appState.currentFloor) btn.classList.add('active');
    btn.addEventListener('click', async () => {
      if (appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight') {
        closeRouteStack3d();
      }
      await showFloor(appState.currentBuilding, f);
      if (appState.panelMode === 'ai') renderAiPanel();
    });
    sw.appendChild(btn);
  });
  wrap.appendChild(sw);
}

// ================ СБРОС ВИДА ================

function setupResetControl() {
  const ResetControl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const wrap = L.DomUtil.create('div', 'leaflet-control-reset');
      const btn = L.DomUtil.create('button', 'reset-view-btn', wrap);
      btn.title = 'Сбросить вид';
      btn.innerHTML = '<i class="mdi mdi-image-filter-center-focus"></i>';
      L.DomEvent.disableClickPropagation(wrap);
      btn.addEventListener('click', resetView);
      return wrap;
    }
  });
  return new ResetControl();
}

function fitMapToBuildingBounds(bounds) {
  const { W, H } = appState.currentSvgViewBox;
  if (window.innerWidth <= 768 && W > 0 && H > 0) {
    const mapSize = appState.map.getSize();
    const availH = Math.max(240, (mapSize.y || window.innerHeight) - 124);
    const zoomByHeight = Math.log2(availH / H);
    const snappedZoom = Math.max(-2.5, Math.min(2, Math.floor(zoomByHeight * 4) / 4));
    appState.map.setView([H / 2, W / 2], snappedZoom, { animate: false });
  } else {
    appState.map.fitBounds(bounds);
  }
}

function resetView() {
  if (appState.currentOverlay) {
    setMapBearing(0);
    const bounds = appState.currentOverlay.getBounds();
    fitMapToBuildingBounds(bounds);
    scheduleLabelRefresh();
  }
}

// ================ НАВИГАЦИЯ ================

export function resolveRoomIdFromParam(rawRoomId) {
  if (!rawRoomId || !appState.roomsMeta) return null;
  const trimmed = String(rawRoomId).trim();
  if (!trimmed) return null;
  if (appState.roomsMeta[trimmed]) return trimmed;

  const lower = trimmed.toLowerCase();
  const normalizeRoomToken = (val) => String(val || '')
    .toLowerCase()
    .replace(/^(ауд\.?|аудитория|каб\.?|кабинет)\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/а/g, 'a')
    .replace(/б/g, 'b')
    .replace(/в/g, 'v')
    .replace(/г/g, 'g');
  const normTarget = normalizeRoomToken(trimmed);

  for (const [id, meta] of Object.entries(appState.roomsMeta)) {
    if (id.toLowerCase() === lower) return id;
    const shortVal = meta.shortName || getRoomScheduleShortName(meta) || '';
    if (shortVal && normalizeRoomToken(shortVal) === normTarget) return id;
    if (meta.name && normalizeRoomToken(meta.name) === normTarget) return id;
    if (id.toLowerCase() === `c_auditori_${normTarget}`) return id;
  }
  return null;
}

export async function navigateToRoom(roomId) {
  const resolvedId = resolveRoomIdFromParam(roomId) || roomId;
  if (appState.scheduleViewOpen) {
    closeScheduleView({ updateHistory: false });
  }
  const meta = appState.roomsMeta[resolvedId];
  if (!meta) return;
  roomId = resolvedId;
  const b = BUILDINGS[meta.building];
  if (!b) return;

  const availableFloors = Object.keys(b.floors).map(Number);
  let targetFloor = meta.floor;

  if (targetFloor == null || !availableFloors.includes(targetFloor)) {
    if (!availableFloors.length) {
      showToast(`Этажи корпуса «${b.name}» ещё не добавлены на карту`);
      return;
    }
    targetFloor = availableFloors[0];
  }

  appState.pendingHighlight = roomId;
  appState.currentBuilding = meta.building;
  await showFloor(meta.building, targetFloor);
  onRoomClick(roomId);
  setTimeout(() => panToRoom(roomId), 270);
}

// ================ ОТРИСОВКА ЭТАЖА ================

export function computeShapeBBoxSvg(shape) {
  try {
    if (typeof shape.getBBox === 'function') {
      const bb = shape.getBBox();
      if (bb && (bb.width > 0 || bb.height > 0)) {
        return { minX: bb.x, minY: bb.y, maxX: bb.x + bb.width, maxY: bb.y + bb.height };
      }
    }
  } catch (e) {}
  const tag = (shape.tagName || '').toLowerCase();
  if (tag === 'rect') {
    const x = parseFloat(shape.getAttribute('x') || '0');
    const y = parseFloat(shape.getAttribute('y') || '0');
    const w = parseFloat(shape.getAttribute('width') || '0');
    const h = parseFloat(shape.getAttribute('height') || '0');
    if (w > 0 || h > 0) return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  }
  const coordsText = tag === 'path' ? shape.getAttribute('d') : shape.getAttribute('points');
  if (coordsText) {
    const nums = coordsText.match(/-?\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 4) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = Number(nums[i]), y = Number(nums[i + 1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (isFinite(minX) && (maxX > minX || maxY > minY)) {
        return { minX, minY, maxX, maxY };
      }
    }
  }
  return null;
}

export async function showFloor(buildingCode, floorNum) {
  const b = BUILDINGS[buildingCode];
  const svgUrl = b?.floors?.[floorNum];
  if (!svgUrl) return;

  appState.currentBuilding = buildingCode;
  appState.currentFloor = floorNum;
  clearSelectedRoom();
  appState.hoveredRoomId = null;

  const svgText = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
  appState.svgCache[svgUrl] = svgText;
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return;

  const vb = svgEl.getAttribute('viewBox').split(/\s+/).map(Number);
  const W = vb[2], H = vb[3];
  appState.currentSvgViewBox = { W, H };

  if (appState.currentOverlay) appState.map.removeLayer(appState.currentOverlay);
  if (appState.currentLabels) appState.map.removeLayer(appState.currentLabels);
  appState.currentLabels = null;

  const bounds = [[0, 0], [H, W]];
  svgEl.setAttribute('preserveAspectRatio', 'none');
  appState.currentOverlay = L.svgOverlay(svgEl, bounds).addTo(appState.map);
  try { appState.map.invalidateSize({ pan: false, animate: false }); } catch (e) {}
  fitMapToBuildingBounds(bounds);
  syncMapRotationTransform();
  syncMapLabelScale();

  setTimeout(() => {
    if (appState.currentBuilding === buildingCode && appState.currentFloor === floorNum && appState.currentOverlay) {
      try { appState.map.invalidateSize({ pan: false, animate: false }); } catch (e) {}
      syncMapRotationTransform();
      syncMapLabelScale();
    }
  }, 120);

  svgEl.style.pointerEvents = 'none';

  appState.roomShapes = {};
  appState.roomSvgCentroids = {};

  svgEl.querySelectorAll('rect[id], path[id], polygon[id], circle[id], ellipse[id]').forEach(shape => {
    const id = shape.getAttribute('id');
    if (!appState.roomsMeta[id]) return;
    if (!appState.roomShapes[id]) appState.roomShapes[id] = [];
    appState.roomShapes[id].push(shape);
  });

  svgEl.querySelectorAll('g[id]').forEach(g => {
    const id = g.getAttribute('id');
    if (!appState.roomsMeta[id]) return;
    if (!appState.roomShapes[id]) appState.roomShapes[id] = [];
    g.querySelectorAll('rect, path, polygon, circle, ellipse').forEach(shape => {
      const ownId = shape.getAttribute('id');
      if (ownId && appState.roomsMeta[ownId]) return;
      appState.roomShapes[id].push(shape);
    });
  });

  // Очищаем кэш центров аудиторий для текущего этажа — он заполнится в placeLabels() напрямую в SVG-координатах
  appState.roomSvgCentroids = {};

  Object.values(appState.roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.style.pointerEvents = 'auto';
      s.style.cursor = 'pointer';
      s.style.transition = 'filter 0.15s ease';
    });
  });

  const findRoomIdForShape = (el) => {
    let cur = el;
    while (cur && cur !== svgEl) {
      if (cur.nodeType === 1 && cur.hasAttribute && cur.hasAttribute('id')) {
        const id = cur.getAttribute('id');
        if (appState.roomsMeta[id] && appState.roomShapes[id]) return id;
      }
      cur = cur.parentNode;
    }
    return null;
  };

  svgEl.addEventListener('mouseover', (e) => {
    const id = findRoomIdForShape(e.target);
    if (!id || id === appState.hoveredRoomId) return;
    if (appState.hoveredRoomId) {
      (appState.roomShapes[appState.hoveredRoomId] || []).forEach(s => { s.style.filter = ''; });
    }
    appState.hoveredRoomId = id;
    (appState.roomShapes[id] || []).forEach(s => {
      s.style.filter = 'brightness(0.78) saturate(1.35)';
    });
  });

  svgEl.addEventListener('mouseout', (e) => {
    const nextEl = e.relatedTarget;
    const nextId = nextEl ? findRoomIdForShape(nextEl) : null;
    if (nextId === appState.hoveredRoomId) return;
    if (appState.hoveredRoomId) {
      (appState.roomShapes[appState.hoveredRoomId] || []).forEach(s => { s.style.filter = ''; });
      appState.hoveredRoomId = null;
    }
  });

  svgEl.addEventListener('click', (e) => {
    if (appState.addingPoiMode || (appState.gpsState.active && appState.gpsState.calibratingClick)) return;
    const id = findRoomIdForShape(e.target);
    if (!id) return;
    e.stopPropagation();
    haptic('light');

    if (appState.panelMode === 'route') {
      handleRouteMapPick(id);
    } else {
      onRoomClick(id);
    }
  });

  updateTabActive();
  updateFloorSwitcher();
  applyFreeHighlight();
  refreshRoutePickHighlight();
  placeLabels();
  try { renderCommunityPoiMarkers(); } catch (e) {}
  try { renderLocalMarkers(); } catch (e) {}
  try { renderGpsPositionOnMap(); } catch (e) {}
  try { syncGpsBannerForViewedFloor(); } catch (e) {}

  if (appState.selectedRoomId && resolveRoomShapesInMap(appState.selectedRoomId).length > 0) selectRoom(appState.selectedRoomId);
  if (appState.pendingHighlight && appState.roomShapes[appState.pendingHighlight]) {
    const shapes = appState.roomShapes[appState.pendingHighlight];
    shapes.forEach(s => s.style.opacity = '0.65');
    setTimeout(() => shapes.forEach(s => s.style.opacity = ''), 1500);
    appState.pendingHighlight = null;
  }

  if (appState.routeState.path) redrawRoute();
}

// ================ ПОДПИСИ ================

export function computeRoomCentroidInSvg(svgEl, shapes) {
  if (!shapes || !shapes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let anyValid = false;

  let invSvgCtm = null;
  try {
    const svgCtm = svgEl && typeof svgEl.getScreenCTM === 'function' ? svgEl.getScreenCTM() : null;
    if (svgCtm) invSvgCtm = svgCtm.inverse();
  } catch (e) {}

  for (const shape of shapes) {
    const bb = computeShapeBBoxSvg(shape);
    if (!bb) continue;
    let corners = [
      { x: bb.minX, y: bb.minY },
      { x: bb.maxX, y: bb.minY },
      { x: bb.minX, y: bb.maxY },
      { x: bb.maxX, y: bb.maxY }
    ];
    if (invSvgCtm && svgEl && typeof svgEl.createSVGPoint === 'function' && typeof shape.getScreenCTM === 'function') {
      try {
        const shapeCtm = shape.getScreenCTM();
        if (shapeCtm) {
          const relMat = invSvgCtm.multiply(shapeCtm);
          corners = corners.map(pt => {
            const svgPt = svgEl.createSVGPoint();
            svgPt.x = pt.x;
            svgPt.y = pt.y;
            const tr = svgPt.matrixTransform(relMat);
            return { x: tr.x, y: tr.y };
          });
        }
      } catch (e) {}
    }
    for (const c of corners) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
      anyValid = true;
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
  }

  if (!anyValid) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

export function scheduleLabelRefresh() {
  if (appState.labelTimer) clearTimeout(appState.labelTimer);
  appState.labelTimer = setTimeout(() => {
    appState.labelTimer = null;
    syncMapRotationTransform();
    syncMapLabelScale();
    if (!appState.currentLabels) placeLabels();
  }, 120);
}

function placeLabels() {
  if (appState.currentLabels) appState.map.removeLayer(appState.currentLabels);
  appState.currentLabels = L.layerGroup().addTo(appState.map);

  const { H } = appState.currentSvgViewBox;
  const svgEl = appState.currentOverlay ? appState.currentOverlay.getElement() : null;
  const floorKey = `${appState.currentBuilding}:${appState.currentFloor}`;
  if (!appState.roomCentroidsByFloor[floorKey]) appState.roomCentroidsByFloor[floorKey] = {};

  for (const [id, shapes] of Object.entries(appState.roomShapes)) {
    const meta = appState.roomsMeta[id];
    const labelText = meta?.shortName;
    if (!labelText) continue;

    let centroid = appState.roomSvgCentroids[id];
    if (!centroid) {
      centroid = computeRoomCentroidInSvg(svgEl, shapes);
      if (!centroid) continue;
      appState.roomSvgCentroids[id] = centroid;
    }
    appState.roomCentroidsByFloor[floorKey][id] = centroid;

    const latlng = L.latLng(H - centroid.y, centroid.x);
    const labelHtml = renderMultiline(labelText);

    const icon = L.divIcon({
      className: 'room-label-wrap',
      html: `<span class="room-label">${labelHtml}</span>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    L.marker(latlng, { icon, interactive: false, keyboard: false }).addTo(appState.currentLabels);
  }
  syncMapRotationTransform();
  syncMapLabelScale();
}

// ================ ГОРЯЧИЕ КЛАВИШИ ================

export function setupHotkeys() {
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea';

    if (e.key === 'Escape') {
      if (appState.gpsState?.calibratingClick) {
        cancelGpsCalibrationMode();
        return;
      }
      const gpsDiagPanel = document.getElementById('map-gps-diag-panel');
      if (gpsDiagPanel && !gpsDiagPanel.classList.contains('hidden')) {
        gpsDiagPanel.classList.add('hidden');
        return;
      }
      const siteGuideModal = document.getElementById('site-guide-backdrop');
      if (siteGuideModal && !siteGuideModal.classList.contains('hidden')) {
        closeSiteGuideModal();
        return;
      }
      const communityModal = document.getElementById('community-modal-backdrop');
      if (communityModal && !communityModal.classList.contains('hidden')) {
        communityModal.classList.add('hidden');
        return;
      }
      const profileBackdrop = document.getElementById('user-profile-backdrop');
      if (profileBackdrop && !profileBackdrop.classList.contains('hidden')) {
        closeUserDropdown();
        return;
      }
      const wrap = document.getElementById('search-wrap');
      if (wrap && wrap.classList.contains('open')) {
        closeSearchDropdown();
        if (isInput) e.target.blur();
        return;
      }
      if (appState.scheduleViewOpen) {
        closeScheduleView();
        return;
      }
      if (appState.aiPromptsMenuOpen) {
        setAiPromptsMenuOpen(false);
        return;
      }
      if (document.getElementById('panel').classList.contains('open')) {
        if (appState.panelMode === 'room') closeRoomPanel();
        else if (appState.panelMode === 'route') closeRoutePanel();
        else if (appState.panelMode === 'ai') {
          setAiPromptsMenuOpen(false, { instant: true });
          closeAiPanel();
        }
        else closePanel();
      }
      return;
    }
    if (isInput) return;
    if (e.key === '/') {
      e.preventDefault();
      const wrap = document.getElementById('search-wrap');
      const input = document.getElementById('search-input');
      if (wrap && input) {
        wrap.classList.add('open');
        input.focus();
      }
      return;
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); appState.map.zoomIn(); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); appState.map.zoomOut(); return; }
  });
}

// ================ ВРАЩЕНИЕ КАРТЫ И УМНАЯ ПОДСКАЗКА ================

function setMapBearing(deg, pivotContainerPt = null) {
  const oldBearing = appState.mapBearingDeg;
  let nextBearing = ((deg % 360) + 360) % 360;
  if (nextBearing > 180) nextBearing -= 360;
  if (Math.abs(nextBearing) < 1.5) nextBearing = 0;

  if (appState.map && nextBearing !== oldBearing) {
    const { W, H } = appState.currentSvgViewBox;
    const cLayer = appState.map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const size = appState.map.getSize();
    const camContainer = pivotContainerPt || L.point(size.x / 2, size.y / 2);
    const sLayer = appState.map.containerPointToLayerPoint(camContainer);
    const vx = sLayer.x - cLayer.x;
    const vy = sLayer.y - cLayer.y;
    const dRad = ((nextBearing - oldBearing) * Math.PI) / 180;
    const rvx = vx * Math.cos(dRad) - vy * Math.sin(dRad);
    const rvy = vx * Math.sin(dRad) + vy * Math.cos(dRad);
    const shiftX = rvx - vx;
    const shiftY = rvy - vy;
    appState.mapBearingDeg = nextBearing;
    if (Math.abs(shiftX) > 0.05 || Math.abs(shiftY) > 0.05) {
      appState.map.panBy([shiftX, shiftY], { animate: false, noMoveStart: true });
    }
  } else {
    appState.mapBearingDeg = nextBearing;
  }

  syncMapRotationTransform();
  document.documentElement.style.setProperty('--map-counter-rotation', `${-appState.mapBearingDeg}deg`);

  const compassBtn = document.getElementById('map-compass-btn');
  if (compassBtn) {
    compassBtn.classList.toggle('hidden', appState.mapBearingDeg === 0);
  }
}

export function setupMapRotation() {
  const mapEl = document.getElementById('map');
  const compassBtn = document.getElementById('map-compass-btn');
  if (!mapEl) return;

  if (compassBtn) {
    compassBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMapBearing(0);
    });
  }

  // Десктоп: Ctrl + зажатая кнопка мыши (вращение вокруг центра камеры)
  let ctrlDrag = false;
  let startX = 0;
  let startBearing = 0;
  mapEl.addEventListener('mousedown', (e) => {
    if (!e.ctrlKey) return;
    ctrlDrag = true;
    startX = e.clientX;
    startBearing = appState.mapBearingDeg;
    appState.map.dragging.disable();
  });
  window.addEventListener('mousemove', (e) => {
    if (!ctrlDrag) return;
    const dx = e.clientX - startX;
    const size = appState.map.getSize();
    setMapBearing(startBearing + dx * 0.45, L.point(size.x / 2, size.y / 2));
  });
  window.addEventListener('mouseup', () => {
    if (!ctrlDrag) return;
    ctrlDrag = false;
    appState.map.dragging.enable();
  });

  // Мобильные: поворот двумя пальцами вокруг средней точки между пальцами (камеры)
  let touchStartAngle = null;
  let touchStartBearing = 0;
  mapEl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      touchStartAngle = Math.atan2(dy, dx) * (180 / Math.PI);
      touchStartBearing = appState.mapBearingDeg;
    }
  }, { passive: true });
  mapEl.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && touchStartAngle !== null) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const delta = angle - touchStartAngle;
      if (Math.abs(delta) > 3) {
        const rect = mapEl.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
        setMapBearing(touchStartBearing + delta, L.point(midX, midY));
      }
    }
  }, { passive: true });
  mapEl.addEventListener('touchend', () => {
    touchStartAngle = null;
  });
}

export async function updateSmartNextClassPill() {
  const pill = document.getElementById('smart-next-class-pill');
  if (pill) pill.classList.add('hidden');
}

