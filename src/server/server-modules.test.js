const test = require('node:test');
const assert = require('node:assert/strict');
const { URL } = require('node:url');
const { Readable } = require('node:stream');

const { getValidEditorToken, isEditorAuthorized } = require('./config.js');
const { isSafeStaticPath } = require('./http-utils.js');
const { createAdminRoutes } = require('./routes/admin-routes.js');
const botMod = require('../../bot.js');

function makeMockReq({ method = 'POST', url = '/', headers = {}, body = '{}' } = {}) {
  const s = Readable.from([Buffer.from(String(body), 'utf8')]);
  s.method = method;
  s.url = url;
  s.headers = headers;
  return s;
}

function makeMockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    headersSent: false,
    writeHead(code, hdrs = {}) {
      this.statusCode = code;
      this.headers = hdrs;
      this.headersSent = true;
    },
    end(chunk = '') {
      this.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
    }
  };
}

test('config auth tokens validate editor headers safely', () => {
  const validToken = getValidEditorToken();
  assert.ok(typeof validToken === 'string' && validToken.length === 64);

  assert.equal(isEditorAuthorized({ headers: {} }), false);
  assert.equal(isEditorAuthorized({ headers: { 'x-editor-token': 'invalid' } }), false);
  assert.equal(isEditorAuthorized({ headers: { 'x-editor-token': validToken } }), true);
});

test('isSafeStaticPath allows frontend assets and blocks secrets/backend files', () => {
  const allowed = [
    '/index.html',
    '/admin.html',
    '/editor.html',
    '/js/app.js',
    '/css/style.css',
    '/vendor/leaflet/leaflet.js',
    '/data/floor1.svg',
    '/data/graph.json'
  ];
  for (const p of allowed) {
    assert.equal(isSafeStaticPath(p), true, `Expected allowed static path: ${p}`);
  }

  const blocked = [
    '/.env',
    '/.git/config',
    '/.github/workflows/notifications-cron.yml',
    '/server.js',
    '/bot.js',
    '/package.json',
    '/firebase-applet-config.json',
    '/data/users.json',
    '/data/rooms.backup.json',
    '/src/server/config.js',
    '/scripts/check-syntax.js',
    '/js/user-store.js',
    '/js/ai-orchestrator.js',
    '/js/graph-utils.test.js',
    '/../secret.txt'
  ];
  for (const p of blocked) {
    assert.equal(isSafeStaticPath(p), false, `Expected blocked sensitive path: ${p}`);
  }
});

test('admin-routes blocks unauthorized POST to both /api/graph/save and /api/save-graph with 401', async () => {
  let savedCount = 0;
  const handleAdminRoutes = createAdminRoutes({
    campusData: {
      saveCampusGraph: () => {
        savedCount++;
        return { nodeCount: 10, edgeCount: 9 };
      }
    },
    scheduleService: {},
    userStore: {},
    aiOrchestrator: null,
    getBotModule: () => ({})
  });

  for (const pathname of ['/api/graph/save', '/api/save-graph']) {
    const req = makeMockReq({ method: 'POST', url: pathname, headers: {} });
    const res = makeMockRes();
    const handled = await handleAdminRoutes(req, res, new URL(`http://localhost${pathname}`));
    assert.equal(handled, true);
    assert.equal(res.statusCode, 401, `${pathname} without token must return 401`);
  }
  assert.equal(savedCount, 0);
});

test('bot.js preserves all public and test helper exports after modularization', () => {
  const expectedFns = [
    'startBot',
    'stopBot',
    'setBotInternalApi',
    'shouldSyncTelegramUserPatch',
    'fetchFreeRoomsCached',
    'fetchEntityScheduleCached',
    'getBotUsername',
    'getWebAppUrl',
    'getScheduleWebAppUrl',
    'getProfileWebAppUrl',
    'getFreeRoomsWebAppUrl',
    'getAiWebAppUrl',
    'sanitizeWebAppTargetUrl',
    'buildInlineButtonObject',
    'buildRichButtonRowsHtml',
    'buildTelegramMarkupFromTemplateButtons',
    'buildScheduleDaysRichHtml',
    'buildFreeRoomsMarkdownTable',
    'buildFreeRoomsViewPayload',
    'groupDayLessonsByTimeSlot',
    'formatAiPayloadForTelegram',
    'getTelegramAiHistory',
    'appendTelegramAiTurn',
    'clearTelegramAiHistory',
    'buildTelegramAiPayload',
    'sendRichOrFallback',
    'editRichOrFallback',
    'editMessageWithRenderedTemplate',
    'registerTestMessageTemplate',
    'getTestMessageTemplate',
    'buildLessonReminderVariables',
    'buildNextDayReminderVariables',
    'checkUpcomingLessonNotifications',
    'isBotRunning',
    'sendPngToTelegramUser',
    'sendAdminTelegramMessage'
  ];
  for (const name of expectedFns) {
    assert.equal(typeof botMod[name], 'function', `Expected bot.js export ${name} to be a function`);
  }
});
