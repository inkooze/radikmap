const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');

async function loadGpsEngine() {
  return import(pathToFileURL(path.join(ROOT, 'js', 'app', 'gps-engine.js')).href);
}

test('Affine+IDW projection hits all 9 RSREU anchors within 1.5m and falls back cleanly when <3 anchors', async () => {
  const gps = await loadGpsEngine();
  const cfg = gps.getEffectiveGpsBuildingConfig({}, 'C');
  assert.equal(cfg.anchors.length, 9);

  for (const a of gps.DEFAULT_CLIENT_RSREU_ANCHORS) {
    const pt = gps.projectLatLonToSvgFloorWithConfig(a.lat, a.lon, cfg, null, { W: 2374, H: 790 });
    const errM = Math.hypot(pt.x - a.x, pt.y - a.y) * cfg.scaleMetersPerSvgUnit;
    assert.ok(errM < 1.5, `Anchor ${a.id} residual too large: ${errM.toFixed(2)}m`);
  }

  // Fallback trig projection when < 3 anchors
  const fallbackCfg = { ...cfg, anchors: cfg.anchors.slice(0, 2) };
  const centerPt = gps.projectLatLonToSvgFloorWithConfig(fallbackCfg.centerLat, fallbackCfg.centerLon, fallbackCfg, null, { W: 2374, H: 790 });
  assert.ok(Number.isFinite(centerPt.x) && Number.isFinite(centerPt.y));
  assert.ok(Math.abs(centerPt.x - 2374 * 0.52) < 1e-6);
  assert.ok(Math.abs(centerPt.y - 790 * 0.45) < 1e-6);
});

test('Kalman filter rejects stale timestamps, coarse spikes, unconfirmed teleports, and clamps PDR drift', async () => {
  const gps = await loadGpsEngine();
  const kf = gps.createGpsKalmanFilter();
  const t0 = 1_700_000_000_000;

  // First in-campus fix
  const f1 = kf.update({ x: 1000, y: 400, accuracyMeters: 15, timestamp: t0, scaleMetersPerSvgUnit: 0.1065, inCampus: true });
  assert.equal(f1.accepted, true);
  assert.equal(Math.round(f1.x), 1000);

  // Stale timestamp (>1.5s older)
  const stale = kf.update({ x: 1400, y: 400, accuracyMeters: 10, timestamp: t0 - 5000, inCampus: true });
  assert.equal(stale.accepted, false);
  assert.equal(stale.reason, 'stale');

  // Coarse accuracy spike shortly after sharp fix
  const spike = kf.update({ x: 1500, y: 500, accuracyMeters: 250, timestamp: t0 + 3000, inCampus: true });
  assert.equal(spike.accepted, false);
  assert.equal(spike.reason, 'coarse_spike');

  // Teleport jump rejected on first outlier, accepted only on consecutive second confirmation
  const jump1 = kf.update({ x: 2100, y: 400, accuracyMeters: 40, timestamp: t0 + 4000, inCampus: true });
  assert.equal(jump1.accepted, false);
  assert.equal(jump1.reason, 'outlier_jump');

  const jump2 = kf.update({ x: 2100, y: 400, accuracyMeters: 40, timestamp: t0 + 5000, inCampus: true });
  assert.equal(jump2.accepted, true);
  assert.ok(jump2.x > 1000 && jump2.x < 2100);

  // Smooth accuracy-weighted fusion + PDR drift cap
  kf.setPosition(1000, 400, 5, 0.1065, t0 + 10000);
  let stepsApplied = 0;
  for (let i = 0; i < 40; i++) {
    const step = kf.predictStep(6.4, 0, 0.68, 18);
    if (step.applied) stepsApplied++;
  }
  // 18 / 0.68 = 26 steps max
  assert.equal(stepsApplied, 26);

  // Incoming fix resets PDR drift budget
  const resetFix = kf.update({ x: 1180, y: 400, accuracyMeters: 12, timestamp: t0 + 25000, inCampus: true });
  assert.equal(resetFix.accepted, true);
  assert.equal(kf.getState().pdrDriftMeters, 0);
});

test('Corridor map-matching works on real data/graph.json with hysteresis and indoor preference', async () => {
  const gps = await loadGpsEngine();
  const graph = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'graph.json'), 'utf8'));

  for (const floor of [0, 1, 2, 3, 4]) {
    const snap = gps.snapSvgPointToCorridorWithGraph({ x: 1000, y: 400 }, graph, 'C', floor, null);
    assert.ok(snap.nearestNodeId, `Expected corridor snap on floor ${floor}`);
    assert.ok(Number.isFinite(snap.x) && Number.isFinite(snap.y) && Number.isFinite(snap.distance));
  }

  // Synthetic parallel-corridor hysteresis + indoor preference check
  const synthGraph = {
    nodes: {
      inA1: { x: 100, y: 400, building: 'C', floor: 1 },
      inA2: { x: 500, y: 400, building: 'C', floor: 1 },
      inB1: { x: 100, y: 422, building: 'C', floor: 1 },
      inB2: { x: 500, y: 422, building: 'C', floor: 1 },
      out1: { x: 100, y: 392, building: 'C', floor: 1, outdoor: true },
      out2: { x: 500, y: 392, building: 'C', floor: 1, outdoor: true }
    },
    edges: [
      { from: 'inA1', to: 'inA2', weight: 400 },
      { from: 'inB1', to: 'inB2', weight: 400 },
      { from: 'out1', to: 'out2', weight: 400, outdoor: true }
    ]
  };

  // Point at y=402 inside plan prefers indoor edge inA over closer outdoor edge out1..out2 (dist=10 vs 2, but +25 penalty)
  const snap1 = gps.snapSvgPointToCorridorWithGraph({ x: 300, y: 402 }, synthGraph, 'C', 1, null);
  assert.equal(snap1.edgeKey, 'inA1__inA2');
  assert.equal(snap1.isOutdoor, false);

  // Jitter across midpoint toward inB (y=412 -> dist to inA is 12, to inB is 10) keeps inA due to -16 hysteresis
  const snap2 = gps.snapSvgPointToCorridorWithGraph({ x: 300, y: 412 }, synthGraph, 'C', 1, snap1);
  assert.equal(snap2.edgeKey, 'inA1__inA2');
});

test('Compass circular smoothing and RSREU SVG angle projection handle wraparound and building orientation', async () => {
  const gps = await loadGpsEngine();

  const smoothed = gps.smoothCompassHeading(358, 2, 0.5);
  assert.ok(smoothed < 2 || smoothed > 358, `Expected wraparound near 0 deg, got ${smoothed}`);

  // Facing +X (right wing NE along facade = 47.28 deg): total 47.28 + 42.72 = 90 -> dxUnit=+1, dyUnit=0, cone=90
  const rightWing = gps.computeCompassSvgAngle(47.28, 42.72);
  assert.ok(Math.abs(rightWing.dxUnit - 1) < 1e-3);
  assert.ok(Math.abs(rightWing.dyUnit) < 1e-3);
  assert.ok(Math.abs(rightWing.coneCssDeg - 90) < 1e-3);

  // Facing +Y (towards Gagarina NW = 317.28 deg): total 317.28 + 42.72 = 360 -> dxUnit=0, dyUnit=+1, cone=180
  const nwGagarina = gps.computeCompassSvgAngle(317.28, 42.72);
  assert.ok(Math.abs(nwGagarina.dxUnit) < 1e-3);
  assert.ok(Math.abs(nwGagarina.dyUnit - 1) < 1e-3);
  assert.ok(Math.abs(nwGagarina.coneCssDeg - 180) < 1e-3);
});

test('Peak-valley step detector filters static gravity/shaking and counts real steps', async () => {
  const gps = await loadGpsEngine();
  const det = gps.createStepDetector();
  let t = 10000;

  // Constant gravity & mild tilt must NOT trigger steps
  for (let i = 0; i < 15; i++) {
    t += 100;
    assert.equal(det.pushSample(9.81 + (i % 2) * 0.4, t), false);
  }

  // Real step 1: peak +2.2 then valley -1.1 after 150ms
  t += 100;
  assert.equal(det.pushSample(12.2, t), false);
  t += 150;
  assert.equal(det.pushSample(8.6, t), true);

  // Rapid shake (< 340ms after step 1) must be ignored
  t += 120;
  assert.equal(det.pushSample(12.5, t), false);
  t += 120;
  assert.equal(det.pushSample(8.2, t), false);

  // Real step 2 after ~600ms cadence must trigger
  t += 400;
  assert.equal(det.pushSample(12.4, t), false);
  t += 160;
  assert.equal(det.pushSample(8.5, t), true);
});

test('Geofence confirmation requires 2 outside fixes (or high-accuracy far fix) and offset validation enforces bounds/TTL', async () => {
  const gps = await loadGpsEngine();
  const cfg = gps.getEffectiveGpsBuildingConfig({}, 'C');
  const kf = gps.createGpsKalmanFilter();
  const t0 = 1_700_000_000_000;

  // Establish indoor fix
  kf.update({ x: 1229, y: 238, accuracyMeters: 15, timestamp: t0, inCampus: true });

  // Single noisy outside reflection (low acc, e.g. 120m cell-tower bounce ~280m away) -> NOT confirmed
  const farLat = 54.6165;
  const farLon = 39.7260;
  const farSvg = gps.projectLatLonToSvgFloorWithConfig(farLat, farLon, cfg);
  const fenceNoisy = gps.evaluateCampusGeofence(farLat, farLon, farSvg, 25, cfg);
  assert.equal(fenceNoisy.inCampus, false);

  const r1 = kf.update({
    x: fenceNoisy.clampedPt.x,
    y: fenceNoisy.clampedPt.y,
    accuracyMeters: 80,
    timestamp: t0 + 2000,
    inCampus: false,
    distCenterMeters: 310
  });
  assert.equal(r1.accepted, false);
  assert.equal(r1.outOfCampusConfirmed, false);

  // Second consecutive outside fix confirms leaving campus
  const r2 = kf.update({
    x: fenceNoisy.clampedPt.x,
    y: fenceNoisy.clampedPt.y,
    accuracyMeters: 80,
    timestamp: t0 + 4000,
    inCampus: false,
    distCenterMeters: 310
  });
  assert.equal(r2.accepted, false);
  assert.equal(r2.outOfCampusConfirmed, true);

  // validateLocalGpsOffset bounds & TTL
  const now = 2_000_000_000_000;
  const valid = gps.validateLocalGpsOffset({ dx: 120, dy: -80, roomId: 'C_135', updatedAt: now - 3600_000 }, now);
  assert.equal(valid.dx, 120);
  assert.equal(valid.dy, -80);

  const tooBig = gps.validateLocalGpsOffset({ dx: 500, dy: 0, updatedAt: now }, now);
  assert.equal(tooBig.dx, 0);

  const expired = gps.validateLocalGpsOffset({ dx: 120, dy: 0, updatedAt: now - (13 * 3600_000) }, now);
  assert.equal(expired.dx, 0);
});
