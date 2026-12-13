const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'js', 'app');
const ENTRY_FILE = path.join(ROOT, 'js', 'app.js');

function collectAppModuleFiles() {
  const files = fs.readdirSync(APP_DIR)
    .filter(name => name.endsWith('.js'))
    .sort()
    .map(name => path.join(APP_DIR, name));
  return [ENTRY_FILE, ...files];
}

test('all js/app/*.js and js/app.js ES imports resolve and match target exports', () => {
  const files = collectAppModuleFiles();
  assert.ok(files.length >= 21, `Expected entry + 20 modules, got ${files.length}`);

  const exportsByFile = new Map();
  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    const exportsSet = new Set();
    const rxExport = /^export\s+(?:async\s+)?(?:function|const|let|var)\s+([a-zA-Z_$][\w$]*)/gm;
    let m;
    while ((m = rxExport.exec(code)) !== null) {
      exportsSet.add(m[1]);
    }
    const rxReexport = /^export\s+\{([^}]+)\}(?:\s+from\s+'[^']+')?;/gm;
    while ((m = rxReexport.exec(code)) !== null) {
      m[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop().trim()).filter(Boolean).forEach(s => exportsSet.add(s));
    }
    exportsByFile.set(path.resolve(filePath), exportsSet);
  }

  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    const rxImport = /^import\s+\{([\s\S]*?)\}\s+from\s+'([^']+)';/gm;
    let m;
    while ((m = rxImport.exec(code)) !== null) {
      const syms = m[1].split(',').map(s => s.trim()).filter(Boolean);
      const targetPath = path.resolve(path.dirname(filePath), m[2]);
      assert.ok(fs.existsSync(targetPath), `${path.relative(ROOT, filePath)}: missing import target ${m[2]}`);
      const targetExports = exportsByFile.get(targetPath);
      assert.ok(targetExports, `Target module ${m[2]} was not indexed`);
      for (const sym of syms) {
        assert.ok(
          targetExports.has(sym),
          `${path.relative(ROOT, filePath)} imports "${sym}" from ${m[2]}, which is not exported`
        );
      }
    }
  }
});

test('sw.js precaches every js/app/*.js module and index.html loads js/app.js as type="module"', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.match(htmlSrc, /<script\s+type="module"\s+src="js\/app\.js(?:\?v=[^"]+)?"><\/script>/);
  assert.match(swSrc, /'\/js\/app\.js(?:\?v=[^']+)?'/);

  const subModules = fs.readdirSync(APP_DIR).filter(f => f.endsWith('.js')).sort();
  assert.equal(subModules.length, 20);
  for (const modName of subModules) {
    assert.ok(
      swSrc.includes(`'/js/app/${modName}'`),
      `sw.js LOCAL_PRECACHE_URLS must include /js/app/${modName}`
    );
  }
});

test('no inline onclick handlers remain in index.html, js/app.js, or js/app/*.js', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(/\sonclick\s*=/i.test(htmlSrc), false, 'index.html must not contain onclick=');

  for (const filePath of collectAppModuleFiles()) {
    const code = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      /\sonclick\s*=/i.test(code),
      false,
      `${path.relative(ROOT, filePath)} must not contain inline onclick=`
    );
  }
});

test('ES modules import cleanly in Node without DOM globals and expose working pure helpers', async () => {
  const toUrl = (rel) => pathToFileURL(path.join(ROOT, rel)).href;

  const [config, telegram, utils, state, search, parser, routing, gpsEngine, gps] = await Promise.all([
    import(toUrl('js/app/config.js')),
    import(toUrl('js/app/telegram.js')),
    import(toUrl('js/app/utils.js')),
    import(toUrl('js/app/state.js')),
    import(toUrl('js/app/search.js')),
    import(toUrl('js/app/schedule-parser.js')),
    import(toUrl('js/app/routing.js')),
    import(toUrl('js/app/gps-engine.js')),
    import(toUrl('js/app/gps.js'))
  ]);

  assert.equal(typeof gpsEngine.createGpsKalmanFilter, 'function');

  assert.equal(telegram.tg, undefined);
  assert.equal(state.appState.currentBuilding, 'C');
  assert.equal(state.appState.currentFloor, 1);
  assert.equal(state.safeStorageGet('missing_key', 'fallback'), 'fallback');

  assert.equal(config.normalizeClientLessonType('лекция'), 'Лек.');
  assert.equal(config.normalizeClientLessonType('прак.'), 'Упр.');
  assert.equal(config.formatFacultyFullName('ФВТ'), 'Факультет вычислительной техники');

  assert.equal(utils.formatRoomName('Аудитория Спортзал №1'), 'Спортзал №1');
  assert.equal(utils.escapeHtml('<script>"x"&'), '&lt;script&gt;&quot;x&quot;&amp;');

  assert.equal(search.levenshtein('кот', 'кит'), 1);
  assert.deepEqual(search.tokenizeWords('Ауд. 135 (ФВТ)'), ['ауд', '135', 'фвт']);

  assert.equal(parser.normalizeLessonTimeSlot('8:10 - 9:45'), '08:10–09:45');
  assert.deepEqual(
    parser.splitGroupAndLecturerClient('546М, доц. Скворцов С.В.'),
    { group: '546М', lecturer: 'доц. Скворцов С.В.' }
  );

  assert.equal(typeof routing.dijkstra, 'function');

  const solved = gps.solveLinear3x3(
    [
      [1, 0, 0],
      [0, 2, 0],
      [0, 0, 4]
    ],
    [3, 8, 12]
  );
  assert.deepEqual(solved, [3, 4, 3]);
  assert.equal(gps.computeMetersBetweenLatLon(54.614, 39.724, 54.614, 39.724), 0);
});
