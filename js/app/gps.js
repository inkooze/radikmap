import { escapeHtml, formatRoomName, showToast } from './utils.js';
import { appState } from './state.js';
import { screenLatLngToSvgCoords, showFloor, svgCoordsToScreenLatLng } from './map.js';
import { fetchSvgCentroid, getShapeCentroidSvg, refreshActiveGpsRoute } from './routing.js';
import {
  openAddLocalMarkerModal,
  openMapLayersModal,
  requireTelegramAuthPrompt,
  updatePoiToggleBtnUI
} from './community.js';
import {
  MAX_LOCAL_OFFSET_SVG,
  computeCompassSvgAngle,
  computeMetersBetweenLatLon,
  createGpsKalmanFilter,
  createStepDetector,
  evaluateCampusGeofence,
  getEffectiveGpsBuildingConfig,
  projectLatLonToSvgFloorWithConfig,
  smoothCompassHeading,
  snapSvgPointToCorridorWithGraph,
  solveLinear3x3,
  validateLocalGpsOffset
} from './gps-engine.js';

// ================ ГИБРИДНЫЙ GPS + WI-FI / BLE FUSION + KALMAN + CORRIDOR MATCHING ================

export { solveLinear3x3, computeMetersBetweenLatLon };

const GPS_LOCAL_OFFSET_KEY = 'radikmap_gps_offset_v2';
const gpsKalman = createGpsKalmanFilter();
const stepDetector = createStepDetector();

let lastCompassRenderAt = 0;
let lastCompassRenderedDeg = null;

function getStoredLocalGpsOffset() {
  try {
    const raw = localStorage.getItem(GPS_LOCAL_OFFSET_KEY);
    if (!raw) return { dx: 0, dy: 0 };
    const validated = validateLocalGpsOffset(JSON.parse(raw), Date.now());
    if (validated.dx === 0 && validated.dy === 0) {
      localStorage.removeItem(GPS_LOCAL_OFFSET_KEY);
    }
    return validated;
  } catch (e) {}
  return { dx: 0, dy: 0 };
}

function setStoredLocalGpsOffset(dx, dy, roomId = '') {
  try {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
      localStorage.removeItem(GPS_LOCAL_OFFSET_KEY);
      appState.gpsState.localOffsetSvg = { dx: 0, dy: 0 };
      return;
    }
    if (Math.hypot(dx, dy) > MAX_LOCAL_OFFSET_SVG) {
      return;
    }
    const payload = {
      dx: Math.round(dx * 10) / 10,
      dy: Math.round(dy * 10) / 10,
      roomId: String(roomId || ''),
      updatedAt: Date.now()
    };
    localStorage.setItem(GPS_LOCAL_OFFSET_KEY, JSON.stringify(payload));
    appState.gpsState.localOffsetSvg = payload;
  } catch (e) {}
}

function getEffectiveConfigForBuilding(building = appState.currentBuilding) {
  return getEffectiveGpsBuildingConfig(appState.communityState.gpsConfig, building);
}

export function projectLatLonToSvgFloor(lat, lon, building = appState.currentBuilding, { applyLocalOffset = true } = {}) {
  const bCfg = getEffectiveConfigForBuilding(building);
  const localOffset = applyLocalOffset ? appState.gpsState.localOffsetSvg : null;
  return projectLatLonToSvgFloorWithConfig(lat, lon, bCfg, localOffset, appState.currentSvgViewBox);
}

export function snapSvgPointToCorridor(rawPt, building = appState.currentBuilding, floor = appState.currentFloor) {
  return snapSvgPointToCorridorWithGraph(
    rawPt,
    appState.graph,
    building,
    floor,
    appState.gpsState.snapped
  );
}

function findNearestRoomOnFloor(svgPt, building = appState.currentBuilding, floor = appState.currentFloor) {
  let bestRoomId = null;
  let bestRoomMeta = null;
  let bestDist = Infinity;

  const targetFloor = Number(floor);
  const floorKey = `${building}:${targetFloor}`;
  const cachedMap = appState.roomCentroidsByFloor?.[floorKey] || {};
  const isViewedFloor = building === appState.currentBuilding && targetFloor === Number(appState.currentFloor);

  for (const [id, meta] of Object.entries(appState.roomsMeta || {})) {
    if (!meta || (meta.building || 'C') !== building || Number(meta.floor) !== targetFloor) continue;
    const c = cachedMap[id] || (isViewedFloor ? getShapeCentroidSvg(id) : null);
    if (!c) continue;
    const d = Math.hypot(c.x - svgPt.x, c.y - svgPt.y);
    if (d < bestDist) {
      bestDist = d;
      bestRoomId = id;
      bestRoomMeta = meta;
    }
  }

  return bestRoomId ? { roomId: bestRoomId, meta: bestRoomMeta, distanceSvg: bestDist } : null;
}

export function syncGpsBannerForViewedFloor() {
  const floorSyncBtn = document.getElementById('map-gps-floor-sync-btn');
  if (!floorSyncBtn) return;

  if (!appState.gpsState.active) {
    floorSyncBtn.classList.add('hidden');
    return;
  }

  const gpsFl = Number(appState.gpsState.floor ?? 1);
  const viewFl = Number(appState.currentFloor ?? 1);
  const sameBuilding = (appState.gpsState.building || 'C') === (appState.currentBuilding || 'C');

  if (!sameBuilding || gpsFl !== viewFl) {
    floorSyncBtn.textContent = `Я на ${viewFl} эт.`;
    floorSyncBtn.classList.remove('hidden');
  } else {
    floorSyncBtn.classList.add('hidden');
  }
}

export function cancelGpsCalibrationMode() {
  appState.gpsState.calibratingClick = false;
  const gpsBtn = document.getElementById('map-gps-btn');
  const refineBtn = document.getElementById('map-gps-refine-btn');
  const mapEl = document.getElementById('map');
  if (gpsBtn) gpsBtn.classList.remove('calibrating');
  if (refineBtn) refineBtn.classList.remove('active');
  if (mapEl) mapEl.style.cursor = appState.addingPoiMode ? 'crosshair' : '';
}

async function centerMapOnUserPosition() {
  if (!appState.gpsState.snapped || !appState.map) return;
  const { H } = appState.currentSvgViewBox;
  if (!H) return;

  const targetBuilding = appState.gpsState.building || appState.currentBuilding;
  const targetFloor = Number(appState.gpsState.floor ?? appState.currentFloor);
  if (targetBuilding !== appState.currentBuilding || targetFloor !== Number(appState.currentFloor)) {
    await showFloor(targetBuilding, targetFloor);
  }

  const pt = appState.gpsState.snapped;
  const targetLatLng = svgCoordsToScreenLatLng(pt.x, pt.y);
  const targetZoom = Math.max(appState.map.getZoom(), 1);
  appState.map.flyTo(targetLatLng, targetZoom, {
    animate: true,
    duration: 0.85,
    easeLinearity: 0.25
  });
}

function updateGpsDiagnosticPanel() {
  const statusEl = document.getElementById('gps-diag-status');
  const latLonEl = document.getElementById('gps-diag-latlon');
  const accEl = document.getElementById('gps-diag-accuracy');
  const svgXyEl = document.getElementById('gps-diag-svgxy');
  const roomEl = document.getElementById('gps-diag-room');
  const roomInput = document.getElementById('gps-diag-room-input');

  const gpsFl = Number(appState.gpsState.floor ?? appState.currentFloor);

  if (statusEl) {
    statusEl.textContent = appState.gpsState.statusText || (appState.gpsState.active ? 'Активно' : 'Отключено');
  }
  if (latLonEl) {
    if (Number.isFinite(appState.gpsState.rawLat) && Number.isFinite(appState.gpsState.rawLon)) {
      latLonEl.textContent = `${appState.gpsState.rawLat.toFixed(6)}, ${appState.gpsState.rawLon.toFixed(6)}`;
    } else {
      latLonEl.textContent = 'Нет спутниковых данных';
    }
  }
  if (accEl) {
    const accStr = appState.gpsState.accuracy ? `±${Math.round(appState.gpsState.accuracy)} м` : '—';
    const wallStr = Number.isFinite(appState.gpsState.distOutsideMeters)
      ? (appState.gpsState.distOutsideMeters === 0 ? 'внутри контура' : `${appState.gpsState.distOutsideMeters} м от стены`)
      : '';
    accEl.textContent = [accStr, wallStr].filter(Boolean).join(' · ') || '—';
  }
  if (svgXyEl) {
    if (appState.gpsState.snapped) {
      const offsetTag = (appState.gpsState.localOffsetSvg && (appState.gpsState.localOffsetSvg.dx || appState.gpsState.localOffsetSvg.dy))
        ? ' (с поправкой)'
        : '';
      svgXyEl.textContent = `X: ${Math.round(appState.gpsState.snapped.x)}, Y: ${Math.round(appState.gpsState.snapped.y)}${offsetTag}`;
    } else {
      svgXyEl.textContent = '—';
    }
  }
  if (roomEl) {
    if (appState.gpsState.nearestRoom && appState.gpsState.nearestRoom.meta) {
      const rName = appState.gpsState.nearestRoom.meta.shortName || formatRoomName(appState.gpsState.nearestRoom.meta.name);
      roomEl.textContent = `${rName} (${gpsFl} эт.)`;
      if (roomInput && !roomInput.value && document.activeElement !== roomInput) {
        roomInput.value = appState.gpsState.nearestRoom.meta.shortName || rName;
      }
    } else {
      roomEl.textContent = `${gpsFl} этаж`;
    }
  }
}

function populateGpsDiagnosticRoomsDatalist() {
  const datalist = document.getElementById('gps-diag-room-datalist');
  if (!datalist || !appState.roomsMeta) return;
  const items = [];
  for (const [, meta] of Object.entries(appState.roomsMeta)) {
    if (!meta || !meta.name) continue;
    const short = String(meta.shortName || '').trim();
    const label = short ? `${short} — ${meta.name} (${meta.floor} эт.)` : `${meta.name} (${meta.floor} эт.)`;
    items.push({ value: short || meta.name, label, floor: meta.floor || 1 });
  }
  items.sort((a, b) => String(a.value).localeCompare(String(b.value), 'ru', { numeric: true }));
  datalist.innerHTML = items
    .slice(0, 400)
    .map(it => `<option value="${escapeHtml(it.value)}">${escapeHtml(it.label)}</option>`)
    .join('');
}

function renderGpsBanner({ title, sub = '' } = {}) {
  const banner = document.getElementById('map-gps-banner');
  const bannerText = document.getElementById('map-gps-banner-text');
  const bannerSub = document.getElementById('map-gps-banner-sub');
  if (!banner || !bannerText) return;
  if (!appState.gpsState.active) {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');
  if (title !== undefined) bannerText.textContent = title;
  if (bannerSub && sub !== undefined) bannerSub.textContent = sub;
  syncGpsBannerForViewedFloor();
}

function updateGpsPositionFromSvg(svgPt, accuracyMeters = 12, sourceLabel = 'GPS + Wi-Fi') {
  const gpsBld = appState.gpsState.building || appState.currentBuilding || 'C';
  const gpsFl = Number(appState.gpsState.floor ?? appState.currentFloor ?? 1);
  appState.gpsState.building = gpsBld;
  appState.gpsState.floor = gpsFl;
  appState.gpsState.accuracy = accuracyMeters;
  appState.gpsState.accuracyMeters = accuracyMeters;
  appState.gpsState.statusText = sourceLabel;
  appState.gpsState.lastSvgPos = svgPt;

  const snapped = snapSvgPointToCorridor(svgPt, gpsBld, gpsFl);
  appState.gpsState.snapped = snapped;
  appState.gpsState.x = snapped.x;
  appState.gpsState.y = snapped.y;
  appState.gpsState.nearestNodeId = snapped.nearestNodeId;
  appState.gpsState.nearestRoom = findNearestRoomOnFloor(snapped, gpsBld, gpsFl);

  const accStr = accuracyMeters ? `±${Math.round(accuracyMeters)} м` : '';
  const rMeta = appState.gpsState.nearestRoom?.meta;
  const rawShort = String(rMeta?.shortName || '').trim();
  const hasAlnumShort = rawShort && /[a-zA-Zа-яА-ЯёЁ0-9]/.test(rawShort);
  const floorTag = gpsFl !== Number(appState.currentFloor) ? ` (${gpsFl} эт.)` : '';
  const nearRoomLabel = rMeta
    ? `Рядом: ${hasAlnumShort ? 'ауд. ' + rawShort : formatRoomName(rMeta.name)}${floorTag}`
    : `${gpsFl} эт.`;
  renderGpsBanner({
    title: [nearRoomLabel, accStr].filter(Boolean).join(' · '),
    sub: sourceLabel || ''
  });

  updateGpsDiagnosticPanel();
  renderGpsPositionOnMap();

  if (appState.routeState.fromRoomId === '__GPS__' && appState.routeState.toRoomId) {
    refreshActiveGpsRoute();
  }
}

export function renderGpsPositionOnMap() {
  if (!appState.gpsLayer) return;
  appState.gpsLayer.clearLayers();
  if (!appState.gpsState.active || !appState.gpsState.snapped) return;
  if (appState.gpsState.building !== appState.currentBuilding || Number(appState.gpsState.floor) !== Number(appState.currentFloor)) {
    return;
  }

  const { H } = appState.currentSvgViewBox;
  if (!H) return;

  const pt = appState.gpsState.snapped;
  const latlng = L.latLng(H - pt.y, pt.x);

  const bCfg = getEffectiveConfigForBuilding(appState.currentBuilding);
  const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
  const accMeters = Math.max(6, Math.min(65, Number(appState.gpsState.accuracy) || 15));
  const radiusSvg = accMeters / scale;
  L.circle(latlng, {
    pane: 'gpsPane',
    radius: radiusSvg,
    color: '#3b82f6',
    weight: 1,
    opacity: 0.35,
    fillColor: '#3b82f6',
    fillOpacity: 0.10,
    interactive: false
  }).addTo(appState.gpsLayer);

  const coneHtml = appState.gpsState.hasTrueCompass && Number.isFinite(appState.gpsState.svgHeadingDeg)
    ? `<div class="gps-user-heading" style="transform:rotate(${Math.round(appState.gpsState.svgHeadingDeg)}deg)"></div>`
    : '';

  const icon = L.divIcon({
    className: 'gps-user-dot-wrap',
    html: `${coneHtml}<div class="gps-user-pulse"></div><div class="gps-user-dot"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
  L.marker(latlng, { pane: 'gpsPane', icon, interactive: false }).addTo(appState.gpsLayer);
}

function clearInitialFixWatchdog() {
  if (appState.gpsState.initialFixTimer) {
    clearTimeout(appState.gpsState.initialFixTimer);
    appState.gpsState.initialFixTimer = null;
  }
}

function handleIncomingGeolocationCoords(coords, sourceTag = 'GPS + Wi-Fi', fixTimestamp = Date.now()) {
  if (!coords || !appState.gpsState.active) return;
  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  const accuracy = Number(coords.accuracy) || 25;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

  clearInitialFixWatchdog();

  appState.gpsState.rawLat = latitude;
  appState.gpsState.rawLon = longitude;
  appState.gpsState.lastFixAt = Date.now();

  const gpsBld = appState.gpsState.building || appState.currentBuilding || 'C';
  const bCfg = getEffectiveConfigForBuilding(gpsBld);
  const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
  const rawSvgPt = projectLatLonToSvgFloor(latitude, longitude, gpsBld, { applyLocalOffset: true });
  appState.gpsState.rawSvgPt = rawSvgPt;

  const fence = evaluateCampusGeofence(latitude, longitude, rawSvgPt, accuracy, bCfg, appState.currentSvgViewBox);
  appState.gpsState.distOutsideMeters = fence.distOutsideMeters;
  appState.gpsState.distCenterMeters = fence.distCenterMeters;

  // Protect manually pinned point from noisy Wi-Fi/outside drift; release when sharp fix arrives
  if (appState.gpsState.manualPinned) {
    const pinAge = Date.now() - (appState.gpsState.manualPinnedAt || 0);
    if (!fence.inCampus || accuracy > 35 || pinAge < 10000) {
      appState.gpsState.accuracy = accuracy;
      updateGpsDiagnosticPanel();
      return;
    }
    appState.gpsState.manualPinned = false;
  }

  const kRes = gpsKalman.update({
    x: fence.clampedPt.x,
    y: fence.clampedPt.y,
    accuracyMeters: accuracy,
    timestamp: Number.isFinite(Number(fixTimestamp)) ? Number(fixTimestamp) : Date.now(),
    scaleMetersPerSvgUnit: scale,
    inCampus: fence.inCampus,
    distCenterMeters: fence.distCenterMeters
  });

  if (kRes.reason === 'stale' || kRes.reason === 'coarse_spike' || kRes.reason === 'outlier_jump' || kRes.reason === 'unconfirmed_outside') {
    updateGpsDiagnosticPanel();
    return;
  }

  if (!fence.inCampus && kRes.outOfCampusConfirmed) {
    const distStr = fence.distCenterMeters >= 1000
      ? `${(fence.distCenterMeters / 1000).toFixed(1)} км от вуза`
      : `${fence.distCenterMeters} м от вуза`;
    if (!appState.gpsState.outOfBoundsNotified) {
      appState.gpsState.outOfBoundsNotified = true;
      showToast(`Геопозиция вне кампуса РГРТУ (${distStr}). Если вы в корпусе — нажмите «Уточнить»`);
    }
    if (appState.gpsState.lastSvgPos) {
      appState.gpsState.accuracy = accuracy;
      appState.gpsState.statusText = `Вне кампуса (${distStr})`;
      renderGpsBanner({ sub: appState.gpsState.statusText });
      updateGpsDiagnosticPanel();
    } else {
      const { W, H } = appState.currentSvgViewBox;
      const fallbackPt = fence.clampedPt || { x: (W || 2374) / 2, y: (H || 790) / 2 };
      updateGpsPositionFromSvg(fallbackPt, accuracy, `Вне кампуса (${distStr})`);
    }
    return;
  }

  appState.gpsState.outOfBoundsNotified = false;
  const label = fence.distOutsideMeters > 15
    ? `В корпусе (погрешность стен ±${Math.round(accuracy)} м)`
    : sourceTag;

  const isFirstInCampusFix = !appState.gpsState.hasCenteredInitialFix;
  updateGpsPositionFromSvg({ x: kRes.x, y: kRes.y }, kRes.accuracyMeters || accuracy, label);

  if (isFirstInCampusFix) {
    appState.gpsState.hasCenteredInitialFix = true;
    centerMapOnUserPosition();
  }
}

function detachGpsSensorListeners() {
  if (appState.gpsState.orientationHandler) {
    window.removeEventListener('deviceorientation', appState.gpsState.orientationHandler, true);
    appState.gpsState.orientationHandler = null;
  }
  if (appState.gpsState.orientationAbsHandler) {
    window.removeEventListener('deviceorientationabsolute', appState.gpsState.orientationAbsHandler, true);
    appState.gpsState.orientationAbsHandler = null;
  }
  if (appState.gpsState.motionHandler) {
    window.removeEventListener('devicemotion', appState.gpsState.motionHandler, true);
    appState.gpsState.motionHandler = null;
  }
}

function clearGpsTimers() {
  clearInitialFixWatchdog();
  if (appState.gpsState.watchId != null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(appState.gpsState.watchId);
    appState.gpsState.watchId = null;
  }
  if (appState.gpsState.tgPollTimer) {
    clearInterval(appState.gpsState.tgPollTimer);
    appState.gpsState.tgPollTimer = null;
  }
  if (appState.gpsState.highAccRetryTimer) {
    clearInterval(appState.gpsState.highAccRetryTimer);
    appState.gpsState.highAccRetryTimer = null;
  }
}

function handleTrueCompassEvent(compassHeading) {
  if (!Number.isFinite(compassHeading)) return;
  const smoothed = smoothCompassHeading(appState.gpsState.compassHeadingDeg, compassHeading, 0.25);
  appState.gpsState.hasTrueCompass = true;
  appState.gpsState.compassHeadingDeg = smoothed;
  const bCfg = getEffectiveConfigForBuilding(appState.gpsState.building || appState.currentBuilding);
  const { coneCssDeg } = computeCompassSvgAngle(smoothed, Number(bCfg.rotationDeg) || 42.72);
  appState.gpsState.svgHeadingDeg = coneCssDeg;

  const now = Date.now();
  const angleDelta = lastCompassRenderedDeg == null
    ? 999
    : Math.abs(((coneCssDeg - lastCompassRenderedDeg + 540) % 360) - 180);
  if (appState.gpsState.active && appState.gpsState.snapped && (now - lastCompassRenderAt >= 150 && angleDelta >= 6)) {
    lastCompassRenderAt = now;
    lastCompassRenderedDeg = coneCssDeg;
    renderGpsPositionOnMap();
  }
}

function attachMotionAndCompassListeners() {
  detachGpsSensorListeners();

  try {
    if (typeof window.DeviceOrientationEvent?.requestPermission === 'function') {
      window.DeviceOrientationEvent.requestPermission().catch(() => {});
    }
    if (typeof window.DeviceMotionEvent?.requestPermission === 'function') {
      window.DeviceMotionEvent.requestPermission().catch(() => {});
    }
  } catch (e) {}

  appState.gpsState.orientationAbsHandler = (ev) => {
    if (!appState.gpsState.active) return;
    if (ev.absolute === true && typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
      const heading = (360 - ev.alpha) % 360;
      handleTrueCompassEvent(heading);
    }
  };
  window.addEventListener('deviceorientationabsolute', appState.gpsState.orientationAbsHandler, true);

  appState.gpsState.orientationHandler = (ev) => {
    if (!appState.gpsState.active) return;
    if (typeof ev.webkitCompassHeading === 'number' && Number.isFinite(ev.webkitCompassHeading)) {
      if (Number.isFinite(ev.webkitCompassAccuracy) && ev.webkitCompassAccuracy > 45) return;
      handleTrueCompassEvent(ev.webkitCompassHeading);
    } else if (ev.absolute === true && typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
      handleTrueCompassEvent((360 - ev.alpha) % 360);
    }
  };
  window.addEventListener('deviceorientation', appState.gpsState.orientationHandler, true);

  if (typeof window.DeviceMotionEvent !== 'undefined') {
    stepDetector.reset();
    appState.gpsState.motionHandler = (ev) => {
      if (!appState.gpsState.active || !appState.gpsState.lastSvgPos) return;
      if (!appState.gpsState.hasTrueCompass || !Number.isFinite(appState.gpsState.compassHeadingDeg)) return;
      if (appState.gpsState.outOfBoundsNotified) return;

      const acc = ev.accelerationIncludingGravity;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      const now = Date.now();
      if (!stepDetector.pushSample(mag, now)) return;

      const bCfg = getEffectiveConfigForBuilding(appState.gpsState.building || appState.currentBuilding);
      const azimuthDeg = Number(bCfg.rotationDeg) || 42.72;
      const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
      const stepMeters = 0.68;
      const { dxUnit, dyUnit } = computeCompassSvgAngle(appState.gpsState.compassHeadingDeg, azimuthDeg);
      const dxSvg = (dxUnit * stepMeters) / scale;
      const dySvg = (dyUnit * stepMeters) / scale;

      const pdrRes = gpsKalman.predictStep(dxSvg, dySvg, stepMeters, 18);
      if (pdrRes.applied) {
        updateGpsPositionFromSvg({ x: pdrRes.x, y: pdrRes.y }, appState.gpsState.accuracy || 12, 'Шагомер + коридор');
      }
    };
    window.addEventListener('devicemotion', appState.gpsState.motionHandler, true);
  }
}

export async function startGpsTracking({ useForRoute = false } = {}) {
  const gpsBtn = document.getElementById('map-gps-btn');

  clearGpsTimers();
  gpsKalman.reset();
  stepDetector.reset();
  lastCompassRenderAt = 0;
  lastCompassRenderedDeg = null;

  appState.gpsState.active = true;
  if (!appState.gpsState.building) appState.gpsState.building = appState.currentBuilding || 'C';
  if (appState.gpsState.floor == null) appState.gpsState.floor = Number(appState.currentFloor ?? 1);
  appState.gpsState.hasCenteredInitialFix = false;
  appState.gpsState.outOfBoundsNotified = false;
  appState.gpsState.manualPinned = false;
  appState.gpsState.hasTrueCompass = false;
  appState.gpsState.compassHeadingDeg = null;
  appState.gpsState.svgHeadingDeg = null;
  appState.gpsState.localOffsetSvg = getStoredLocalGpsOffset();
  populateGpsDiagnosticRoomsDatalist();

  if (gpsBtn) gpsBtn.classList.add('active');
  appState.gpsState.statusText = 'Определение позиции…';
  renderGpsBanner({ title: 'Определение позиции…', sub: 'GPS + Wi-Fi' });
  updateGpsDiagnosticPanel();

  detachGpsSensorListeners();
  attachMotionAndCompassListeners();

  // Telegram WebApp LocationManager с периодическим опросом
  try {
    const tgLoc = window.Telegram?.WebApp?.LocationManager;
    if (tgLoc && typeof tgLoc.init === 'function') {
      const readTgLocation = () => {
        if (!appState.gpsState.active) return;
        if (tgLoc.isAccessRequested && !tgLoc.isAccessGranted) {
          if (!appState.gpsState.lastSvgPos) {
            appState.gpsState.statusText = 'Нет доступа Telegram GPS';
            renderGpsBanner({ title: 'Разрешите геолокацию в Telegram', sub: 'Или нажмите «Уточнить»' });
            updateGpsDiagnosticPanel();
          }
          return;
        }
        if (tgLoc.isLocationAvailable && typeof tgLoc.getLocation === 'function') {
          tgLoc.getLocation((locData) => {
            if (locData && Number.isFinite(locData.latitude) && Number.isFinite(locData.longitude)) {
              handleIncomingGeolocationCoords({
                latitude: locData.latitude,
                longitude: locData.longitude,
                accuracy: locData.horizontal_accuracy || 20
              }, 'Telegram GPS', Date.now());
            }
          });
        }
      };

      tgLoc.init(() => {
        if (!appState.gpsState.active) return;
        readTgLocation();
        if (!appState.gpsState.tgPollTimer) {
          appState.gpsState.tgPollTimer = setInterval(readTgLocation, 3500);
        }
      });
    }
  } catch (e) {}

  const isLocalDev = typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  if (typeof window !== 'undefined' && window.isSecureContext === false && !isLocalDev) {
    appState.gpsState.statusText = 'GPS требует HTTPS · нажмите «Уточнить»';
    renderGpsBanner({ title: 'GPS требует HTTPS', sub: 'Нажмите «Уточнить» для ручной точки' });
    updateGpsDiagnosticPanel();
    return;
  }

  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    // Watchdog: если за 8 сек не получено ни одного фикса — мягко подсказываем кнопку «Уточнить»
    appState.gpsState.initialFixTimer = setTimeout(() => {
      if (!appState.gpsState.active || appState.gpsState.lastSvgPos) return;
      appState.gpsState.statusText = 'Слабый сигнал в корпусе';
      renderGpsBanner({
        title: 'Слабый сигнал в корпусе',
        sub: 'Нажмите «Уточнить», чтобы указать точку'
      });
      updateGpsDiagnosticPanel();
    }, 8000);

    // Фаза 1: быстрый фикс по Wi-Fi / сотовым вышкам
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!appState.gpsState.active) return;
        handleIncomingGeolocationCoords(pos.coords, 'Wi-Fi / Сеть', pos.timestamp || Date.now());
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 15000, timeout: 5000 }
    );

    // Фаза 2: непрерывное отслеживание с автооткатом на Wi-Fi и периодическим возвратом на GPS
    const startWatch = (highAccuracy = true) => {
      if (!appState.gpsState.active) return;
      if (appState.gpsState.watchId != null) {
        navigator.geolocation.clearWatch(appState.gpsState.watchId);
      }
      appState.gpsState.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          handleIncomingGeolocationCoords(
            pos.coords,
            highAccuracy ? 'GPS + Wi-Fi' : 'Сеть внутри корпуса',
            pos.timestamp || Date.now()
          );
        },
        (err) => {
          if (!appState.gpsState.active) return;
          if (err && err.code === 1) {
            clearGpsTimers();
            appState.gpsState.statusText = 'Доступ к геолокации запрещён';
            renderGpsBanner({
              title: 'Доступ к геолокации запрещён',
              sub: 'Нажмите «Уточнить» и укажите аудиторию'
            });
            updateGpsDiagnosticPanel();
            showToast('Доступ к геолокации запрещён — укажите точку на схеме через «Уточнить»');
            return;
          }
          if (highAccuracy && err && (err.code === 3 || err.code === 2)) {
            startWatch(false);
            if (!appState.gpsState.highAccRetryTimer) {
              appState.gpsState.highAccRetryTimer = setInterval(() => {
                if (appState.gpsState.active) {
                  clearInterval(appState.gpsState.highAccRetryTimer);
                  appState.gpsState.highAccRetryTimer = null;
                  startWatch(true);
                }
              }, 45000);
            }
            return;
          }
          if (!appState.gpsState.lastSvgPos) {
            const { W, H } = appState.currentSvgViewBox;
            const fallbackPt = { x: (W || 2374) / 2, y: (H || 790) / 2 };
            gpsKalman.setPosition(fallbackPt.x, fallbackPt.y, 20, 0.1065);
            updateGpsPositionFromSvg(fallbackPt, 20, 'Ручной режим · укажите аудиторию');
            showToast('Сигнал GPS слабый — нажмите «Уточнить» и укажите вашу точку на карте');
          }
        },
        {
          enableHighAccuracy: highAccuracy,
          maximumAge: highAccuracy ? 2000 : 10000,
          timeout: highAccuracy ? 15000 : 25000
        }
      );
    };

    startWatch(true);
  } else {
    const { W, H } = appState.currentSvgViewBox;
    const fallbackPt = { x: (W || 2374) / 2, y: (H || 790) / 2 };
    gpsKalman.setPosition(fallbackPt.x, fallbackPt.y, 15, 0.1065);
    updateGpsPositionFromSvg(fallbackPt, 15, 'Ориентир по коридору');
  }

  if (useForRoute && !appState.gpsState.snapped) {
    const { W, H } = appState.currentSvgViewBox;
    const fallbackPt = { x: (W || 2374) / 2, y: (H || 790) / 2 };
    gpsKalman.setPosition(fallbackPt.x, fallbackPt.y, 15, 0.1065);
    updateGpsPositionFromSvg(fallbackPt, 15, 'Старт по коридору');
  }
}

function stopGpsTracking() {
  appState.gpsState.active = false;
  cancelGpsCalibrationMode();
  detachGpsSensorListeners();
  clearGpsTimers();
  gpsKalman.reset();
  stepDetector.reset();
  lastCompassRenderAt = 0;
  lastCompassRenderedDeg = null;

  appState.gpsState.snapped = null;
  appState.gpsState.lastSvgPos = null;
  appState.gpsState.x = null;
  appState.gpsState.y = null;
  appState.gpsState.nearestNodeId = null;
  appState.gpsState.rawLat = null;
  appState.gpsState.rawLon = null;
  appState.gpsState.rawSvgPt = null;
  appState.gpsState.nearestRoom = null;
  appState.gpsState.accuracy = null;
  appState.gpsState.accuracyMeters = null;
  appState.gpsState.distOutsideMeters = null;
  appState.gpsState.distCenterMeters = null;
  appState.gpsState.statusText = '';
  appState.gpsState.hasCenteredInitialFix = false;
  appState.gpsState.manualPinned = false;
  appState.gpsState.manualPinnedAt = 0;
  appState.gpsState.outOfBoundsNotified = false;
  appState.gpsState.hasTrueCompass = false;
  appState.gpsState.compassHeadingDeg = null;
  appState.gpsState.svgHeadingDeg = null;
  appState.gpsState.arrivedDestRoomId = null;

  const gpsBtn = document.getElementById('map-gps-btn');
  const banner = document.getElementById('map-gps-banner');
  const floorSyncBtn = document.getElementById('map-gps-floor-sync-btn');
  const diagPanel = document.getElementById('map-gps-diag-panel');
  if (gpsBtn) gpsBtn.classList.remove('active', 'calibrating');
  if (banner) banner.classList.add('hidden');
  if (floorSyncBtn) floorSyncBtn.classList.add('hidden');
  if (diagPanel) diagPanel.classList.add('hidden');
  if (appState.gpsLayer) appState.gpsLayer.clearLayers();
}

async function calibrateGpsByRoomQuery(queryStr) {
  const q = String(queryStr || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!q) {
    showToast('Введите номер аудитории (например: 106а)');
    return;
  }

  let matchedId = null;
  let matchedMeta = null;

  for (const [id, meta] of Object.entries(appState.roomsMeta || {})) {
    if (!meta) continue;
    const sName = String(meta.shortName || '').trim().toLowerCase().replace(/ё/g, 'е');
    const fullName = String(meta.name || '').trim().toLowerCase().replace(/ё/g, 'е');
    if (id.toLowerCase() === q || sName === q || fullName === q || sName === q.replace(/^ауд\.?\s*/i, '')) {
      matchedId = id;
      matchedMeta = meta;
      break;
    }
  }

  if (!matchedId) {
    for (const [id, meta] of Object.entries(appState.roomsMeta || {})) {
      if (!meta) continue;
      const sName = String(meta.shortName || '').trim().toLowerCase().replace(/ё/g, 'е');
      const fullName = String(meta.name || '').trim().toLowerCase().replace(/ё/g, 'е');
      if (sName.includes(q) || fullName.includes(q)) {
        matchedId = id;
        matchedMeta = meta;
        break;
      }
    }
  }

  if (!matchedId || !matchedMeta) {
    showToast(`Аудитория «${queryStr}» не найдена на схеме`);
    return;
  }

  const targetBuilding = matchedMeta.building || 'C';
  const targetFloor = Number(matchedMeta.floor ?? 1);
  if (targetBuilding !== appState.currentBuilding || targetFloor !== Number(appState.currentFloor)) {
    await showFloor(targetBuilding, targetFloor);
  }

  let centroid = getShapeCentroidSvg(matchedId);
  if (!centroid) {
    centroid = await fetchSvgCentroid(targetBuilding, targetFloor, matchedId);
  }
  if (!centroid) {
    showToast('Не удалось определить координаты выбранной аудитории на чертеже');
    return;
  }

  appState.gpsState.building = targetBuilding;
  appState.gpsState.floor = targetFloor;
  if (!appState.gpsState.active) {
    await startGpsTracking();
  }

  const bCfg = getEffectiveConfigForBuilding(targetBuilding);
  const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
  appState.gpsState.manualPinned = true;
  appState.gpsState.manualPinnedAt = Date.now();
  gpsKalman.setPosition(centroid.x, centroid.y, 3, scale);
  stepDetector.reset();

  const hasFreshAccurateWgs = Number.isFinite(appState.gpsState.rawLat)
    && Number.isFinite(appState.gpsState.rawLon)
    && (Date.now() - (appState.gpsState.lastFixAt || 0) <= 30000)
    && (Number(appState.gpsState.accuracy) || 999) <= 65;

  if (hasFreshAccurateWgs) {
    const baseProj = projectLatLonToSvgFloor(appState.gpsState.rawLat, appState.gpsState.rawLon, targetBuilding, { applyLocalOffset: false });
    const dx = centroid.x - baseProj.x;
    const dy = centroid.y - baseProj.y;
    setStoredLocalGpsOffset(dx, dy, matchedId);

    try {
      const editorToken = localStorage.getItem('radikmap_editor_token') || '';
      const res = await fetch('/api/community/gps-calibrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(editorToken ? { 'X-Editor-Token': editorToken } : {})
        },
        body: JSON.stringify({
          userId: appState.currentUserId || '',
          id: `cal_${matchedId}`,
          roomId: matchedId,
          label: `${matchedMeta.name || matchedId} (${targetFloor} эт.)`,
          building: targetBuilding,
          floor: targetFloor,
          lat: appState.gpsState.rawLat,
          lon: appState.gpsState.rawLon,
          accuracy: appState.gpsState.accuracy,
          x: Math.round(centroid.x),
          y: Math.round(centroid.y)
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.gpsConfig) {
          appState.communityState.gpsConfig = data.gpsConfig;
          setStoredLocalGpsOffset(0, 0);
        }
      }
    } catch (e) {}
  }

  const rLabel = matchedMeta.shortName || formatRoomName(matchedMeta.name);
  updateGpsPositionFromSvg({ x: centroid.x, y: centroid.y }, 3, `Откалибровано: ${rLabel}`);

  if (appState.map && appState.currentSvgViewBox.H) {
    const pt = appState.gpsState.snapped || centroid;
    const targetLatLng = svgCoordsToScreenLatLng(pt.x, pt.y);
    appState.map.flyTo(targetLatLng, Math.max(appState.map.getZoom(), 1), {
      animate: true,
      duration: 0.65
    });
  }

  showToast(`Геопозиция привязана к «${matchedMeta.name}» (${targetFloor} этаж)`);
}

export function setupHybridGpsTracking() {
  const gpsBtn = document.getElementById('map-gps-btn');
  const refineBtn = document.getElementById('map-gps-refine-btn');
  const floorSyncBtn = document.getElementById('map-gps-floor-sync-btn');
  const bannerInfo = document.querySelector('#map-gps-banner .map-gps-banner-info');
  const diagBtn = document.getElementById('map-gps-diag-btn');
  const closeBtn = document.getElementById('map-gps-close-btn');
  const addPoiBtn = document.getElementById('map-add-poi-btn');
  const layersBtn = document.getElementById('map-layers-btn');
  const diagPanel = document.getElementById('map-gps-diag-panel');
  const diagCloseBtn = document.getElementById('map-gps-diag-close');
  const diagCopyBtn = document.getElementById('gps-diag-copy-btn');
  const diagCalibrateBtn = document.getElementById('gps-diag-calibrate-room-btn');
  const diagRoomInput = document.getElementById('gps-diag-room-input');
  const diagPickMapBtn = document.getElementById('gps-diag-pick-map-btn');
  const diagResetOffsetBtn = document.getElementById('gps-diag-reset-offset-btn');

  appState.gpsState.localOffsetSvg = getStoredLocalGpsOffset();
  updatePoiToggleBtnUI();

  if (layersBtn) {
    layersBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openMapLayersModal();
    });
  }

  if (gpsBtn) {
    gpsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (appState.gpsState.active) {
        if (appState.gpsState.snapped) {
          centerMapOnUserPosition();
          showToast('Перемещение к вашему местоположению');
        } else if (diagPanel) {
          populateGpsDiagnosticRoomsDatalist();
          diagPanel.classList.toggle('hidden');
          updateGpsDiagnosticPanel();
        }
      } else {
        appState.gpsState.building = appState.currentBuilding || 'C';
        appState.gpsState.floor = Number(appState.currentFloor ?? 1);
        startGpsTracking();
      }
    });
  }

  const toggleDiagPanel = (e) => {
    if (e) e.stopPropagation();
    if (!diagPanel) return;
    populateGpsDiagnosticRoomsDatalist();
    diagPanel.classList.toggle('hidden');
    updateGpsDiagnosticPanel();
  };

  if (diagBtn && diagPanel) {
    diagBtn.addEventListener('click', toggleDiagPanel);
  }
  if (bannerInfo && diagPanel) {
    bannerInfo.addEventListener('click', toggleDiagPanel);
  }

  if (diagCloseBtn && diagPanel) {
    diagCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      diagPanel.classList.add('hidden');
    });
  }

  if (diagCopyBtn) {
    diagCopyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!Number.isFinite(appState.gpsState.rawLat) || !Number.isFinite(appState.gpsState.rawLon)) {
        showToast('Координаты GPS ещё не получены');
        return;
      }
      const text = `${appState.gpsState.rawLat.toFixed(6)}, ${appState.gpsState.rawLon.toFixed(6)}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Скопировано: ${text}`);
      } catch (err) {
        showToast(text);
      }
    });
  }

  if (diagCalibrateBtn && diagRoomInput) {
    diagCalibrateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      calibrateGpsByRoomQuery(diagRoomInput.value);
    });
    diagRoomInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        calibrateGpsByRoomQuery(diagRoomInput.value);
      }
    });
  }

  if (diagPickMapBtn) {
    diagPickMapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      appState.gpsState.calibratingClick = true;
      if (gpsBtn) gpsBtn.classList.add('calibrating');
      if (refineBtn) refineBtn.classList.add('active');
      if (diagPanel) diagPanel.classList.add('hidden');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = 'crosshair';
      showToast('Нажмите на место или аудиторию на карте, где вы сейчас находитесь');
    });
  }

  if (diagResetOffsetBtn) {
    diagResetOffsetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setStoredLocalGpsOffset(0, 0);
      appState.gpsState.manualPinned = false;
      appState.gpsState.manualPinnedAt = 0;
      gpsKalman.reset();
      if (Number.isFinite(appState.gpsState.rawLat) && Number.isFinite(appState.gpsState.rawLon)) {
        handleIncomingGeolocationCoords({
          latitude: appState.gpsState.rawLat,
          longitude: appState.gpsState.rawLon,
          accuracy: appState.gpsState.accuracy || 15
        }, 'GPS + Wi-Fi', Date.now());
      }
      updateGpsDiagnosticPanel();
      showToast('Пользовательская поправка GPS сброшена к эталонной сетке корпуса');
    });
  }

  if (floorSyncBtn) {
    floorSyncBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!appState.gpsState.active) return;
      const newBuilding = appState.currentBuilding || 'C';
      const newFloor = Number(appState.currentFloor ?? 1);
      appState.gpsState.building = newBuilding;
      appState.gpsState.floor = newFloor;
      const basePt = appState.gpsState.lastSvgPos || appState.gpsState.snapped || {
        x: (appState.currentSvgViewBox.W || 2374) / 2,
        y: (appState.currentSvgViewBox.H || 790) / 2
      };
      const bCfg = getEffectiveConfigForBuilding(newBuilding);
      const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
      gpsKalman.setPosition(basePt.x, basePt.y, appState.gpsState.accuracy || 12, scale);
      updateGpsPositionFromSvg(basePt, appState.gpsState.accuracy || 12, `Этаж ${newFloor}`);
      showToast(`Этаж GPS переключён на ${newFloor} этаж`);
    });
  }

  if (refineBtn) {
    refineBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (appState.gpsState.calibratingClick) {
        cancelGpsCalibrationMode();
        showToast('Режим уточнения точки отменён');
        return;
      }
      appState.gpsState.calibratingClick = true;
      if (gpsBtn) gpsBtn.classList.add('calibrating');
      refineBtn.classList.add('active');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = 'crosshair';
      showToast('Коснитесь коридора или аудитории на карте, где вы сейчас находитесь');
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopGpsTracking();
    });
  }

  if (addPoiBtn) {
    addPoiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!requireTelegramAuthPrompt('добавления личных меток на карту')) return;
      const count = Array.isArray(appState.userProfile.localMarkers) ? appState.userProfile.localMarkers.length : 0;
      if (!appState.addingPoiMode && count >= 10) {
        showToast('Достигнут лимит: максимум 10 личных меток. Удалите одну из существующих меток на карте.');
        return;
      }
      appState.addingPoiMode = !appState.addingPoiMode;
      addPoiBtn.classList.toggle('active', appState.addingPoiMode);
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = appState.addingPoiMode ? 'crosshair' : '';
      if (appState.addingPoiMode) {
        showToast(`Нажмите на карту этажа, чтобы поставить личную метку (${count}/10)`);
      } else {
        showToast('Режим добавления личной метки отменён');
      }
    });
  }

  appState.map.on('click', (e) => {
    const svgPt = screenLatLngToSvgCoords(e.latlng);
    if (!svgPt) return;
    const { x: svgX, y: svgY } = svgPt;

    if (appState.addingPoiMode) {
      appState.addingPoiMode = false;
      if (addPoiBtn) addPoiBtn.classList.remove('active');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = '';
      openAddLocalMarkerModal(svgX, svgY);
      return;
    }

    if (appState.gpsState.active && appState.gpsState.calibratingClick) {
      cancelGpsCalibrationMode();

      const targetBld = appState.currentBuilding || 'C';
      const targetFloor = Number(appState.currentFloor ?? 1);
      appState.gpsState.building = targetBld;
      appState.gpsState.floor = targetFloor;
      appState.gpsState.manualPinned = true;
      appState.gpsState.manualPinnedAt = Date.now();

      const bCfg = getEffectiveConfigForBuilding(targetBld);
      const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
      gpsKalman.setPosition(svgX, svgY, 3, scale);
      stepDetector.reset();

      const hasRecentAccurateWgs = Number.isFinite(appState.gpsState.rawLat)
        && Number.isFinite(appState.gpsState.rawLon)
        && (Date.now() - (appState.gpsState.lastFixAt || 0) <= 30000)
        && (Number(appState.gpsState.accuracy) || 999) <= 80;

      if (hasRecentAccurateWgs) {
        const baseProj = projectLatLonToSvgFloor(appState.gpsState.rawLat, appState.gpsState.rawLon, targetBld, { applyLocalOffset: false });
        const dx = svgX - baseProj.x;
        const dy = svgY - baseProj.y;
        const baseFence = evaluateCampusGeofence(appState.gpsState.rawLat, appState.gpsState.rawLon, baseProj, appState.gpsState.accuracy || 30, bCfg, appState.currentSvgViewBox);
        if (baseFence.inCampus && Math.hypot(dx, dy) <= MAX_LOCAL_OFFSET_SVG) {
          setStoredLocalGpsOffset(dx, dy);
        }
      }

      updateGpsPositionFromSvg({ x: svgX, y: svgY }, 3, 'Точка уточнена вручную');
      showToast('Местоположение привязано к выбранной точке коридора');
    }
  });
}
