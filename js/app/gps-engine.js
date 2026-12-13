// Pure mathematical engine for RadikMap hybrid indoor GPS, Kalman smoothing,
// cached affine+IDW projection, hysteresis corridor map-matching, compass & PDR.

export const DEFAULT_CLIENT_RSREU_ANCHORS = [
  { id: 'r_106a', label: 'Аудитория 106а (правое крыло, 1 эт.)', roomId: 'C_auditori_106a', building: 'C', floor: 1, lat: 54.614420, lon: 39.724645, x: 2065, y: 675 },
  { id: 'r_wardrobe_r', label: 'Вход и гардероб правого крыла', roomId: 'C_wardrobe_f1_r', building: 'C', floor: 1, lat: 54.614309, lon: 39.724223, x: 1844, y: 759 },
  { id: 'r_102m', label: 'Край правого крыла (лаб. 102м)', roomId: 'C_spec_iibmt_lab_102m', building: 'C', floor: 1, lat: 54.614678, lon: 39.724924, x: 2371, y: 787 },
  { id: 'c_main_entrance', label: 'Главный вход (центральный двор)', roomId: 'C_spec_ohrana', building: 'C', floor: 1, lat: 54.613595, lon: 39.723980, x: 1229, y: 238 },
  { id: 'l_wardrobe_l', label: 'Вход и гардероб левого крыла', roomId: 'C_wardrobe_f1_l', building: 'C', floor: 1, lat: 54.613639, lon: 39.722954, x: 806, y: 735 },
  { id: 'l_130', label: 'Аудитория 130 (левое крыло, 1 эт.)', roomId: 'C_auditori_130', building: 'C', floor: 1, lat: 54.613410, lon: 39.722760, x: 546, y: 661 },
  { id: 'l_gym', label: 'Край левого крыла (Спортзал)', roomId: 'C_gym_main', building: 'C', floor: 1, lat: 54.613136, lon: 39.722043, x: 20, y: 712 },
  { id: 'b_sw_153b', label: 'Юго-восточный фасад (левая часть, 153б)', roomId: 'C_spec_153b', building: 'C', floor: 1, lat: 54.613074, lon: 39.723438, x: 606, y: 12 },
  { id: 'b_ne_125a', label: 'Юго-восточный фасад (правая часть, 125а)', roomId: 'C_auditori_125a', building: 'C', floor: 1, lat: 54.613860, lon: 39.724908, x: 1790, y: 12 }
];

export const MAX_LOCAL_OFFSET_SVG = 450;
export const LOCAL_OFFSET_TTL_MS = 12 * 60 * 60 * 1000;

const AFFINE_CACHE_MAX = 16;
const affineMatrixCache = new Map();

/**
 * Validates a persisted local SVG calibration offset against magnitude and TTL bounds.
 */
export function validateLocalGpsOffset(parsed, now = Date.now()) {
  if (!parsed || typeof parsed !== 'object') return { dx: 0, dy: 0 };
  const dx = Number(parsed.dx);
  const dy = Number(parsed.dy);
  const updatedAt = Number(parsed.updatedAt) || 0;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { dx: 0, dy: 0 };
  if (Math.hypot(dx, dy) > MAX_LOCAL_OFFSET_SVG) return { dx: 0, dy: 0 };
  if (updatedAt > 0 && now - updatedAt > LOCAL_OFFSET_TTL_MS) return { dx: 0, dy: 0 };
  return {
    dx,
    dy,
    roomId: String(parsed.roomId || ''),
    updatedAt
  };
}

/**
 * Merges default RSREU anchors with server/admin GPS configuration for a building.
 */
export function getEffectiveGpsBuildingConfig(rawGpsConfig, building = 'C') {
  const cfg = rawGpsConfig && typeof rawGpsConfig === 'object' ? rawGpsConfig : {};
  const bCfg = (cfg.buildings && cfg.buildings[building]) || cfg || {};

  let centerLat = Number(bCfg.centerLat ?? cfg.centerLat ?? 54.613783);
  let centerLon = Number(bCfg.centerLon ?? bCfg.centerLng ?? cfg.centerLon ?? cfg.centerLng ?? 39.723850);
  let rotationDeg = Number(bCfg.rotationDeg ?? cfg.rotationDeg ?? 42.72);
  let scale = Number(bCfg.scaleMetersPerSvgUnit ?? bCfg.metersPerSvgUnit ?? cfg.scaleMetersPerSvgUnit ?? cfg.metersPerSvgUnit ?? 0.1065);

  if (!Number.isFinite(centerLat) || centerLat < 54.6110 || centerLat > 54.6170) centerLat = 54.613783;
  if (!Number.isFinite(centerLon) || centerLon < 39.7215 || centerLon > 39.7275) centerLon = 39.723850;
  if (!Number.isFinite(rotationDeg) || Math.abs(rotationDeg - (-18)) < 1) rotationDeg = 42.72;
  if (!Number.isFinite(scale) || scale < 0.02 || scale > 0.5) scale = 0.1065;

  const rawAnchors = [
    ...(Array.isArray(bCfg.anchors) ? bCfg.anchors : []),
    ...(Array.isArray(cfg.anchors) ? cfg.anchors : [])
  ];

  const anchorMap = new Map();
  for (const defA of DEFAULT_CLIENT_RSREU_ANCHORS) {
    anchorMap.set(defA.id, { ...defA });
  }
  for (const a of rawAnchors) {
    if (!a || typeof a !== 'object') continue;
    const lat = Number(a.lat);
    const lon = Number(a.lon ?? a.lng);
    const x = Number(a.x ?? a.svgX);
    const y = Number(a.y ?? a.svgY);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (lon < 39.7210 || lon > 39.7300 || lat < 54.6100 || lat > 54.6180) continue;
    const id = String(a.id || a.roomId || `a_${anchorMap.size + 1}`);
    anchorMap.set(id, {
      id,
      label: String(a.label || id),
      roomId: String(a.roomId || ''),
      building: String(a.building || building || 'C'),
      floor: Number.isFinite(Number(a.floor)) ? Number(a.floor) : 1,
      lat,
      lon,
      x,
      y
    });
  }

  return {
    centerLat,
    centerLon,
    rotationDeg,
    scaleMetersPerSvgUnit: scale,
    anchors: Array.from(anchorMap.values())
  };
}

/**
 * Solves a 3x3 linear system A * x = B via Gaussian elimination with partial pivoting.
 */
export function solveLinear3x3(A, B) {
  const m = A.map((row, idx) => [...row, B[idx]]);
  for (let i = 0; i < 3; i++) {
    let maxRow = i;
    for (let k = i + 1; k < 3; k++) {
      if (Math.abs(m[k][i]) > Math.abs(m[maxRow][i])) maxRow = k;
    }
    if (Math.abs(m[maxRow][i]) < 1e-9) return null;
    [m[i], m[maxRow]] = [m[maxRow], m[i]];
    for (let k = i + 1; k < 3; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j <= 3; j++) {
        m[k][j] -= f * m[i][j];
      }
    }
  }
  const res = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let sum = m[i][3];
    for (let j = i + 1; j < 3; j++) sum -= m[i][j] * res[j];
    res[i] = sum / m[i][i];
  }
  return res;
}

/**
 * Flat-earth local equirectangular distance in meters between two WGS84 coordinates.
 */
export function computeMetersBetweenLatLon(lat1, lon1, lat2, lon2) {
  const cosLat = Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  const dNorth = (lat2 - lat1) * 111320;
  const dEast = (lon2 - lon1) * 111320 * cosLat;
  return Math.hypot(dEast, dNorth);
}

function getCachedAffineFit(anchors, lat0, lon0) {
  if (!Array.isArray(anchors) || anchors.length < 3) return null;
  const key = `${lat0.toFixed(6)},${lon0.toFixed(6)}|` +
    anchors.map(a => `${a.id}:${a.lat.toFixed(6)},${a.lon.toFixed(6)},${a.x},${a.y}`).join(';');
  if (affineMatrixCache.has(key)) return affineMatrixCache.get(key);

  let Sxx = 0, Sxy = 0, Sx1 = 0, Syy = 0, Sy1 = 0;
  const S11 = anchors.length;
  let SxX = 0, SyX = 0, S1X = 0, SxY = 0, SyY = 0, S1Y = 0;

  for (const a of anchors) {
    const u = (a.lat - lat0) * 1e4;
    const v = (a.lon - lon0) * 1e4;
    Sxx += u * u;
    Sxy += u * v;
    Sx1 += u;
    Syy += v * v;
    Sy1 += v;
    SxX += u * a.x;
    SyX += v * a.x;
    S1X += a.x;
    SxY += u * a.y;
    SyY += v * a.y;
    S1Y += a.y;
  }

  const mat = [
    [Sxx, Sxy, Sx1],
    [Sxy, Syy, Sy1],
    [Sx1, Sy1, S11]
  ];
  const cx = solveLinear3x3(mat, [SxX, SyX, S1X]);
  const cy = solveLinear3x3(mat, [SxY, SyY, S1Y]);
  const fit = cx && cy ? { cx, cy } : null;

  if (affineMatrixCache.size >= AFFINE_CACHE_MAX) {
    const firstKey = affineMatrixCache.keys().next().value;
    affineMatrixCache.delete(firstKey);
  }
  affineMatrixCache.set(key, fit);
  return fit;
}

/**
 * Projects WGS84 coordinates onto the building floor SVG plane using cached MHK affine + IDW fit.
 */
export function projectLatLonToSvgFloorWithConfig(
  lat,
  lon,
  bCfg,
  localOffsetSvg = null,
  viewBox = { W: 2374, H: 790 }
) {
  const anchors = Array.isArray(bCfg?.anchors) ? bCfg.anchors : [];
  let basePt = null;

  if (anchors.length >= 3) {
    const lat0 = Number(bCfg.centerLat) || 54.613783;
    const lon0 = Number(bCfg.centerLon) || 39.723850;
    const fit = getCachedAffineFit(anchors, lat0, lon0);

    if (fit) {
      const { cx, cy } = fit;
      const u = (lat - lat0) * 1e4;
      const v = (lon - lon0) * 1e4;
      let affX = cx[0] * u + cx[1] * v + cx[2];
      let affY = cy[0] * u + cy[1] * v + cy[2];

      let sumW = 0;
      let corrX = 0;
      let corrY = 0;
      let minAnchorDistM = Infinity;
      for (const a of anchors) {
        const ua = (a.lat - lat0) * 1e4;
        const va = (a.lon - lon0) * 1e4;
        const predAx = cx[0] * ua + cx[1] * va + cx[2];
        const predAy = cy[0] * ua + cy[1] * va + cy[2];
        const resX = a.x - predAx;
        const resY = a.y - predAy;
        const distM = computeMetersBetweenLatLon(lat, lon, a.lat, a.lon);
        if (distM < minAnchorDistM) minAnchorDistM = distM;
        const w = 1 / (distM * distM + 25);
        sumW += w;
        corrX += w * resX;
        corrY += w * resY;
      }

      if (sumW > 0 && minAnchorDistM < 180) {
        const blend = Math.max(0, Math.min(1, 1 - (minAnchorDistM - 60) / 120));
        affX += (corrX / sumW) * blend;
        affY += (corrY / sumW) * blend;
      }

      basePt = { x: affX, y: affY };
    }
  }

  if (!basePt) {
    const W = Number(viewBox?.W) || 2374;
    const H = Number(viewBox?.H) || 790;
    const latRef = Number(bCfg?.centerLat) || 54.613783;
    const lonRef = Number(bCfg?.centerLon) || 39.723850;
    const eastM = (lon - lonRef) * 111320 * Math.cos((latRef * Math.PI) / 180);
    const northM = (lat - latRef) * 111320;
    const azimuthRad = ((Number(bCfg?.rotationDeg) || 42.72) * Math.PI) / 180;
    const alongFacadeM = eastM * Math.cos(azimuthRad) + northM * Math.sin(azimuthRad);
    const towardsGagarinaM = -eastM * Math.sin(azimuthRad) + northM * Math.cos(azimuthRad);
    const scale = Math.max(0.02, Number(bCfg?.scaleMetersPerSvgUnit) || 0.1065);
    basePt = {
      x: W * 0.52 + alongFacadeM / scale,
      y: H * 0.45 + towardsGagarinaM / scale
    };
  }

  if (localOffsetSvg) {
    return {
      x: basePt.x + (Number(localOffsetSvg.dx) || 0),
      y: basePt.y + (Number(localOffsetSvg.dy) || 0)
    };
  }

  return basePt;
}

/**
 * Evaluates whether a GPS fix falls within the RSREU campus geofence and returns a clamped SVG point.
 */
export function evaluateCampusGeofence(
  lat,
  lon,
  rawSvgPt,
  accuracyMeters = 25,
  bCfg = {},
  viewBox = { W: 2374, H: 790 }
) {
  const W = Math.max(Number(viewBox?.W) || 0, 2374);
  const H = Math.max(Number(viewBox?.H) || 0, 790);
  const scale = Math.max(0.05, Number(bCfg?.scaleMetersPerSvgUnit) || 0.1065);

  const outX = rawSvgPt.x < 0 ? -rawSvgPt.x : (rawSvgPt.x > W ? rawSvgPt.x - W : 0);
  const outY = rawSvgPt.y < 0 ? -rawSvgPt.y : (rawSvgPt.y > H ? rawSvgPt.y - H : 0);
  const distOutsideMeters = Math.hypot(outX, outY) * scale;

  const centerLat = Number(bCfg?.centerLat) || 54.613783;
  const centerLon = Number(bCfg?.centerLon) || 39.723850;
  const distCenterMeters = computeMetersBetweenLatLon(lat, lon, centerLat, centerLon);

  const effAcc = Math.max(15, Math.min(260, Number(accuracyMeters) || 35));
  const allowedOutsideMeters = Math.max(110, effAcc * 1.45 + 65);
  const inCampus = (distOutsideMeters <= allowedOutsideMeters) || (distCenterMeters <= 250 + effAcc);

  const clampedPt = {
    x: Math.max(8, Math.min(W - 8, rawSvgPt.x)),
    y: Math.max(8, Math.min(H - 8, rawSvgPt.y))
  };

  return {
    inCampus,
    distOutsideMeters: Math.round(distOutsideMeters),
    distCenterMeters: Math.round(distCenterMeters),
    clampedPt
  };
}

/**
 * Snaps an SVG coordinate onto the nearest navigation corridor on the given floor,
 * applying edge hysteresis and preferring indoor corridors when inside the floor plan.
 */
export function snapSvgPointToCorridorWithGraph(
  rawPt,
  graph,
  building = 'C',
  floor = 1,
  prevSnap = null
) {
  const nodes = graph?.nodes || {};
  const edges = graph?.edges || [];
  let bestX = rawPt.x;
  let bestY = rawPt.y;
  let bestDist = Infinity;
  let bestScore = Infinity;
  let nearestNodeId = null;
  let bestEdgeKey = null;
  let bestIsOutdoor = false;

  const isInsidePlan = rawPt.x >= 20 && rawPt.x <= 2354 && rawPt.y >= 20 && rawPt.y <= 770;
  const targetFloor = Number(floor);

  for (const e of edges) {
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (!a || !b) continue;
    if (a.building !== building || b.building !== building) continue;
    if (Number(a.floor) !== targetFloor || Number(b.floor) !== targetFloor) continue;

    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 0) {
      t = ((rawPt.x - a.x) * abx + (rawPt.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const px = a.x + t * abx;
    const py = a.y + t * aby;
    const d = Math.hypot(rawPt.x - px, rawPt.y - py);
    const edgeKey = e.from < e.to ? `${e.from}__${e.to}` : `${e.to}__${e.from}`;
    const isOutdoor = Boolean(e.outdoor || a.outdoor || b.outdoor || a.type === 'outdoor' || b.type === 'outdoor');

    let score = d;
    if (prevSnap && (edgeKey === prevSnap.edgeKey || e.from === prevSnap.nearestNodeId || e.to === prevSnap.nearestNodeId)) {
      score -= 16;
    }
    if (isInsidePlan && isOutdoor) {
      score += 25;
    }

    if (score < bestScore) {
      bestScore = score;
      bestDist = d;
      bestX = px;
      bestY = py;
      nearestNodeId = t < 0.5 ? e.from : e.to;
      bestEdgeKey = edgeKey;
      bestIsOutdoor = isOutdoor;
    }
  }

  for (const [id, n] of Object.entries(nodes)) {
    if (n.building !== building || Number(n.floor) !== targetFloor) continue;
    const d = Math.hypot(n.x - rawPt.x, n.y - rawPt.y);
    const isOutdoor = Boolean(n.outdoor || n.type === 'outdoor');
    let score = d + 6; // Slight tie-break in favor of connected corridor edges
    if (prevSnap && id === prevSnap.nearestNodeId) score -= 12;
    if (isInsidePlan && isOutdoor) score += 25;

    if (score < bestScore) {
      bestScore = score;
      bestDist = d;
      bestX = n.x;
      bestY = n.y;
      nearestNodeId = id;
      bestEdgeKey = null;
      bestIsOutdoor = isOutdoor;
    }
  }

  return {
    x: bestX,
    y: bestY,
    nearestNodeId,
    edgeKey: bestEdgeKey,
    distance: bestDist,
    isOutdoor: bestIsOutdoor
  };
}

/**
 * Creates a 2D Kalman position filter with stale-fix, coarse-spike, and outlier-jump gating.
 */
export function createGpsKalmanFilter() {
  const state = {
    initialized: false,
    x: 0,
    y: 0,
    varianceSvg: 0,
    lastTimestamp: 0,
    lastAccuracyM: 0,
    outlierStreak: 0,
    outOfCampusStreak: 0,
    pdrDriftMeters: 0
  };

  return {
    getState() {
      return { ...state };
    },
    reset() {
      state.initialized = false;
      state.x = 0;
      state.y = 0;
      state.varianceSvg = 0;
      state.lastTimestamp = 0;
      state.lastAccuracyM = 0;
      state.outlierStreak = 0;
      state.outOfCampusStreak = 0;
      state.pdrDriftMeters = 0;
    },
    setPosition(x, y, accuracyMeters = 4, scale = 0.1065, timestamp = Date.now()) {
      const safeScale = Math.max(0.02, Number(scale) || 0.1065);
      const safeAcc = Math.max(2, Number(accuracyMeters) || 4);
      state.initialized = true;
      state.x = x;
      state.y = y;
      state.varianceSvg = (safeAcc / safeScale) ** 2;
      state.lastTimestamp = timestamp;
      state.lastAccuracyM = safeAcc;
      state.outlierStreak = 0;
      state.outOfCampusStreak = 0;
      state.pdrDriftMeters = 0;
    },
    update({
      x,
      y,
      accuracyMeters = 25,
      timestamp = Date.now(),
      scaleMetersPerSvgUnit = 0.1065,
      inCampus = true,
      distCenterMeters = 0
    }) {
      const scale = Math.max(0.02, Number(scaleMetersPerSvgUnit) || 0.1065);
      const acc = Math.max(4, Number(accuracyMeters) || 25);

      if (state.initialized && timestamp < state.lastTimestamp - 1500) {
        return {
          accepted: false,
          reason: 'stale',
          x: state.x,
          y: state.y,
          varianceSvg: state.varianceSvg,
          outOfCampusConfirmed: false
        };
      }

      if (!inCampus) {
        state.outOfCampusStreak++;
        const confirmed = state.outOfCampusStreak >= 2 || (acc <= 40 && distCenterMeters > 350);
        return {
          accepted: false,
          reason: confirmed ? 'confirmed_outside' : 'unconfirmed_outside',
          x: state.x,
          y: state.y,
          varianceSvg: state.varianceSvg,
          outOfCampusConfirmed: confirmed
        };
      }
      state.outOfCampusStreak = 0;

      if (
        state.initialized &&
        (timestamp - state.lastTimestamp) < 45000 &&
        state.lastAccuracyM <= 35 &&
        acc > 180 &&
        acc > state.lastAccuracyM * 3
      ) {
        return {
          accepted: false,
          reason: 'coarse_spike',
          x: state.x,
          y: state.y,
          varianceSvg: state.varianceSvg,
          outOfCampusConfirmed: false
        };
      }

      const dtSec = state.initialized
        ? Math.max(0.5, Math.min(30, (timestamp - state.lastTimestamp) / 1000))
        : 1;

      if (state.initialized) {
        const distM = Math.hypot(x - state.x, y - state.y) * scale;
        if (distM > 45 && (distM / dtSec) > 12 && acc > 25) {
          state.outlierStreak++;
          if (state.outlierStreak < 2) {
            return {
              accepted: false,
              reason: 'outlier_jump',
              x: state.x,
              y: state.y,
              varianceSvg: state.varianceSvg,
              outOfCampusConfirmed: false
            };
          }
        }
      }

      state.outlierStreak = 0;
      state.pdrDriftMeters = 0;

      if (!state.initialized) {
        state.x = x;
        state.y = y;
        state.varianceSvg = (Math.max(5, acc) / scale) ** 2;
        state.initialized = true;
      } else {
        const qSvg = ((1.6 * dtSec) / scale) ** 2;
        const pPred = state.varianceSvg + qSvg;
        const rSvg = (acc / scale) ** 2;
        const k = Math.max(0.08, Math.min(0.85, pPred / (pPred + rSvg)));
        state.x = state.x + k * (x - state.x);
        state.y = state.y + k * (y - state.y);
        state.varianceSvg = (1 - k) * pPred;
      }

      state.lastTimestamp = timestamp;
      state.lastAccuracyM = acc;

      return {
        accepted: true,
        reason: 'ok',
        x: state.x,
        y: state.y,
        varianceSvg: state.varianceSvg,
        accuracyMeters: Math.min(acc, Math.sqrt(state.varianceSvg) * scale * 1.25),
        outOfCampusConfirmed: false
      };
    },
    predictStep(dxSvg, dySvg, stepMeters = 0.68, maxDriftMeters = 18) {
      if (!state.initialized || state.pdrDriftMeters + stepMeters > maxDriftMeters) {
        return { applied: false, x: state.x, y: state.y };
      }
      state.x += dxSvg;
      state.y += dySvg;
      state.pdrDriftMeters += stepMeters;
      state.varianceSvg += 4;
      return { applied: true, x: state.x, y: state.y };
    }
  };
}

/**
 * Circular exponential smoothing for compass headings in degrees [0, 360).
 */
export function smoothCompassHeading(prevDeg, rawDeg, alpha = 0.25) {
  const normRaw = ((Number(rawDeg) % 360) + 360) % 360;
  if (!Number.isFinite(prevDeg)) return normRaw;
  const prevRad = (prevDeg * Math.PI) / 180;
  const rawRad = (normRaw * Math.PI) / 180;
  const sin = (1 - alpha) * Math.sin(prevRad) + alpha * Math.sin(rawRad);
  const cos = (1 - alpha) * Math.cos(prevRad) + alpha * Math.cos(rawRad);
  return ((Math.atan2(sin, cos) * 180) / Math.PI + 360) % 360;
}

/**
 * Converts a true compass heading (0=N, 90=E) into RSREU floor SVG unit step vector & CSS cone angle.
 */
export function computeCompassSvgAngle(compassHeadingDeg, buildingRotationDeg = 42.72) {
  const totalDeg = Number(compassHeadingDeg) + Number(buildingRotationDeg);
  const rad = (totalDeg * Math.PI) / 180;
  return {
    dxUnit: Math.sin(rad),
    dyUnit: Math.cos(rad),
    coneCssDeg: ((180 - totalDeg) % 360 + 360) % 360
  };
}

/**
 * Peak-valley PDR step detector with adaptive gravity baseline and walking cadence limits.
 */
export function createStepDetector() {
  let gravity = 9.81;
  let armedPeakAt = 0;
  let lastStepAt = 0;

  return {
    reset() {
      gravity = 9.81;
      armedPeakAt = 0;
      lastStepAt = 0;
    },
    pushSample(mag, now = Date.now()) {
      if (!Number.isFinite(mag)) return false;
      gravity = gravity * 0.9 + mag * 0.1;
      const dyn = mag - gravity;

      if (dyn > 1.45) {
        armedPeakAt = now;
        return false;
      }

      if (armedPeakAt > 0) {
        const peakAge = now - armedPeakAt;
        if (peakAge > 650) {
          armedPeakAt = 0;
          return false;
        }
        if (peakAge >= 100 && dyn < -0.55) {
          armedPeakAt = 0;
          const sinceLast = now - lastStepAt;
          if (lastStepAt === 0 || (sinceLast >= 340 && sinceLast <= 1400) || sinceLast > 1400) {
            lastStepAt = now;
            return true;
          }
          return false;
        }
      }
      return false;
    }
  };
}
