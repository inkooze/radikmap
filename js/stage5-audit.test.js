const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  readBody,
  isSafeStaticPath,
  createPngExportStore
} = require('../src/server/http-utils.js');
const {
  parseRaspSchedulePageHtml,
  computeCommonWindowsFromDays
} = require('./graph-utils.js');
const {
  UserStore,
  verifyTelegramWebAppInitData,
  renderTelegramMarkdownToHtml,
  renderTelegramMarkdownToRichHtml,
  DEFAULT_SITE_GUIDE
} = require('./user-store.js');
const { createBotRichRenderer } = require('../src/bot/rich-renderer.js');
const { createBotFormatters } = require('../src/bot/formatters.js');
const { createScheduleService } = require('../src/server/schedule-service.js');
const { createUserRoutes } = require('../src/server/routes/user-routes.js');

const ROOT = path.join(__dirname, '..');

describe('Stage 5 Comprehensive Audit Regressions', () => {
  it('blocks internal caches, secrets, temp and backup artifacts in isSafeStaticPath', () => {
    const blocked = [
      '/data/users.json',
      '/data/users.json.tmp',
      '/data/rooms.json.bak',
      '/data/rooms.json.tmp',
      '/data/entity-schedule-cache.json',
      '/data/lecturers-report.json',
      '/data/rasp-directory-meta.json',
      '/.env',
      '/server.js',
      '/../package.json'
    ];
    for (const p of blocked) {
      assert.equal(isSafeStaticPath(p), false, `Expected blocked path: ${p}`);
    }

    const allowed = [
      '/index.html',
      '/admin.html',
      '/editor.html',
      '/css/style.css',
      '/js/app.js',
      '/data/cache.json',
      '/data/rooms.json',
      '/data/graph.json',
      '/data/floor1.svg'
    ];
    for (const p of allowed) {
      assert.equal(isSafeStaticPath(p), true, `Expected allowed path: ${p}`);
    }
  });

  it('readBody preserves split multibyte UTF-8 chunks and rejects oversized payloads safely', async () => {
    const req = new EventEmitter();
    let paused = false;
    let destroyed = false;
    req.pause = () => { paused = true; };
    req.destroy = () => { destroyed = true; };

    const p = readBody(req, 1024);
    const full = Buffer.from('Привет, мир! Студент 546 группы 🚀', 'utf8');
    // Split directly inside a multi-byte Cyrillic character
    req.emit('data', full.subarray(0, 3));
    req.emit('data', full.subarray(3));
    req.emit('end');
    const decoded = await p;
    assert.equal(decoded, 'Привет, мир! Студент 546 группы 🚀');

    const reqBig = new EventEmitter();
    let bigPaused = false;
    let bigDestroyed = false;
    reqBig.pause = () => { bigPaused = true; };
    reqBig.destroy = () => { bigDestroyed = true; };
    const pBig = readBody(reqBig, 10);
    reqBig.emit('data', Buffer.from('0123456789ABCDEF', 'utf8'));
    await assert.rejects(pBig, /too big/);
    assert.equal(bigPaused, true);
    assert.equal(bigDestroyed, true);
  });

  it('createPngExportStore uses crypto-random tokens and enforces LRU max entries', () => {
    const store = createPngExportStore();
    const ids = [];
    for (let i = 0; i < 42; i++) {
      ids.push(store.save(Buffer.from(`png-${i}`), `f-${i}.png`));
    }
    assert.ok(ids[0].length >= 16);
    assert.equal(new Set(ids).size, 42);
    // Oldest 2 entries evicted by PNG_EXPORT_MAX_ENTRIES = 40
    assert.equal(store.get(ids[0]), null);
    assert.equal(store.get(ids[1]), null);
    assert.ok(store.get(ids[41]));
  });

  it('parseRaspSchedulePageHtml handles Dec->Jan rollover and computeCommonWindowsFromDays sorts 8:10 vs 11:40 properly', () => {
    const decJanHtml = `
      <html><body>
        <select name="date">
          <option value="2026-12-28" selected>28.12.2026 - 03.01.2027 (числитель)</option>
        </select>
        <table class="table table-bordered">
          <tr>
            <th>Время</th>
            <th>Понедельник <span>28 декабря</span></th>
            <th>Суббота <span>2 января</span></th>
          </tr>
          <tr>
            <td>08:10-09:45</td>
            <td>[Лек.] Физика</td>
            <td>[Прак.] Математика</td>
          </tr>
        </table>
      </body></html>
    `;
    const parsed = parseRaspSchedulePageHtml(decJanHtml, { entityType: 'group', entityName: '546' });
    assert.equal(parsed.days.length, 2);
    assert.equal(parsed.days[0].date, '2026-12-28');
    assert.equal(parsed.days[1].date, '2027-01-02');

    const myDays = [{
      dayName: 'Понедельник',
      date: '2026-11-02',
      lessons: [
        { time: '09:55–11:30', subject: 'Физика' },
        { time: '13:35–15:10', subject: 'История' }
      ]
    }];
    const peerDays = [{
      dayName: 'Понедельник',
      date: '2026-11-02',
      lessons: [{ time: '8:10–9:45', subject: 'Химия' }]
    }];
    const common = computeCommonWindowsFromDays(myDays, peerDays, []);
    assert.equal(common.length, 1);
    const times = common[0].commonSlots.map(s => s.time);
    assert.ok(!times.some(t => t.startsWith('08:10') || t.startsWith('8:10')), 'Unpadded 8:10 peer lesson must occupy 08:10–09:45 slot');
    assert.ok(!times.some(t => t.startsWith('09:55')), '09:55 my lesson must exclude 09:55–11:30');
    assert.equal(times[0], '11:40–13:15');
  });

  it('verifyTelegramWebAppInitData rejects stale auth_date and invalid hashes', () => {
    const botToken = '123456:ABCDEF_test_token';
    const makeInitData = (authDateSec) => {
      const params = new URLSearchParams();
      params.set('auth_date', String(authDateSec));
      params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
      params.set('user', JSON.stringify({ id: 4242, first_name: 'Test', username: 'testu' }));
      const dataCheckString = [...params.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}=${v}`)
        .join('\n');
      const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
      const hash = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
      params.set('hash', hash);
      return params.toString();
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const fresh = verifyTelegramWebAppInitData(makeInitData(nowSec - 60), botToken);
    assert.equal(fresh?.id, 4242);

    const stale = verifyTelegramWebAppInitData(makeInitData(nowSec - 90000), botToken);
    assert.equal(stale, null);

    const tampered = makeInitData(nowSec - 60).replace('4242', '9999');
    assert.equal(verifyTelegramWebAppInitData(tampered, botToken), null);
  });

  it('UserStore browser auth session is one-time consumable and markdown sanitizes nested quotes / unsafe URLs', () => {
    const tmpUsers = path.join(os.tmpdir(), `radikmap-stage5-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    try {
      const store = new UserStore(tmpUsers);
      const token = store.createBrowserAuthSession();
      assert.ok(typeof token === 'string' && token.length >= 16);
      assert.equal(store.checkBrowserAuthSession(token).status, 'pending');

      const completed = store.completeBrowserAuthSession(token, { telegramId: 7001, firstName: 'Антон', username: 'anton' });
      assert.equal(completed, true);

      // Cannot re-complete an already verified session
      const reComplete = store.completeBrowserAuthSession(token, { telegramId: 9999, firstName: 'Злодей' });
      assert.equal(reComplete, false);

      const firstCheck = store.checkBrowserAuthSession(token);
      assert.equal(firstCheck.status, 'verified');
      assert.equal(firstCheck.user.telegramId, 7001);

      // One-time consumption: second check expires immediately
      const secondCheck = store.checkBrowserAuthSession(token);
      assert.equal(secondCheck.status, 'expired');

      // Nested blockquotes & unsafe links
      const md = ':::collapse Подробнее\nТекст внутри\n:::pullquote Цитата внутри\n:::\n[плохая](javascript:alert(1)) и [](https://example.com) и [норм](https://radikmap.ai.studio/)';
      const rich = renderTelegramMarkdownToRichHtml(md);
      assert.ok(!/<blockquote>[^<]*<blockquote>/i.test(rich), 'Rich HTML must not contain nested blockquotes');
      assert.ok(!/<a\b[^>]*javascript:/i.test(rich));
      assert.ok(rich.includes('href="https://radikmap.ai.studio/"'));

      const html = renderTelegramMarkdownToHtml(md);
      assert.ok(!/<a\b[^>]*javascript:/i.test(html));
      assert.ok(!DEFAULT_SITE_GUIDE.includes('__GPS__'));
      assert.ok(!DEFAULT_SITE_GUIDE.includes('v1.5'));

      // Edge-case markdown inputs that previously caused infinite loop in parseRichBlocks
      const edgeRich = renderTelegramMarkdownToRichHtml('### \n[--a--] [--b--]\n:::pullquote Одна строка');
      assert.ok(edgeRich.includes('<aside>Одна строка</aside>'));

      // Legacy siteGuide tokens (__GPS__, v1.5) are cleaned on load/save
      store.saveKnowledgeBase({ siteGuide: 'Умная ИИ\'шка v1.5 ведёт от (__GPS__)' });
      const kbSanitized = store.getKnowledgeBase();
      assert.ok(!kbSanitized.siteGuide.includes('__GPS__'));
      assert.ok(!kbSanitized.siteGuide.includes('v1.5'));
    } finally {
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }
  });

  it('rich-renderer prevents nested blockquotes, short-circuits on 403, and avoids duplicate buttons when embedded', async () => {
    const tmpUsers = path.join(os.tmpdir(), `radikmap-rich5-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    try {
      const store = new UserStore(tmpUsers);
      const renderer = createBotRichRenderer({
        Markup: { inlineKeyboard: (rows) => ({ reply_markup: { inline_keyboard: rows } }) },
        userStore: store,
        getWebAppUrl: () => 'https://radikmap.ai.studio/',
        getScheduleWebAppUrl: () => 'https://radikmap.ai.studio/?view=schedule',
        getProfileWebAppUrl: () => 'https://radikmap.ai.studio/?view=profile',
        getFreeRoomsWebAppUrl: () => 'https://radikmap.ai.studio/?view=free',
        getAiWebAppUrl: () => 'https://radikmap.ai.studio/?view=ai'
      });

      // 1. Nested <details> containing <table> softens to non-nested <blockquote>
      const retryCalls = [];
      const tg = {
        async callApi(method, params) {
          retryCalls.push({ method, params });
          if (params.rich_message.html.includes('<table')) {
            throw new Error('400 Bad Request: unsupported HTML tag');
          }
          return { message_id: 1 };
        },
        async sendMessage() { throw new Error('unexpected fallback'); }
      };
      await renderer.sendRichOrFallback(tg, 123, {
        richHtml: '<details open><summary>Список</summary><table><tr><th>A</th></tr><tr><td>B</td></tr></table></details>',
        html: 'Список',
        plain: 'Список',
        preferEmbeddedButtons: true,
        inlineButtons: [{ text: 'Открыть', type: 'url', value: 'https://radikmap.ai.studio/' }]
      });
      assert.equal(retryCalls.length, 2);
      const retriedHtml = retryCalls[1].params.rich_message.html;
      assert.ok(retriedHtml.includes('<blockquote>'));
      assert.ok(!/<blockquote>[\s\S]*<blockquote>/i.test(retriedHtml));
      assert.equal(retryCalls[1].params.reply_markup, undefined, 'Embedded buttons should not duplicate reply_markup');

      // 2. Permanent 403 error stops retries immediately
      let attempts = 0;
      const blockedTg = {
        async callApi() {
          attempts++;
          const err = new Error('Forbidden: bot was blocked by the user');
          err.response = { error_code: 403, description: 'Forbidden: bot was blocked by the user' };
          throw err;
        },
        async sendMessage() {
          attempts++;
        }
      };
      await assert.rejects(
        renderer.sendRichOrFallback(blockedTg, 456, { richHtml: '<p>Hi</p>', html: 'Hi', plain: 'Hi' }),
        /blocked/
      );
      assert.equal(attempts, 1);
    } finally {
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }
  });

  it('formatters preserve inline code spans in AI replies and render common_windows time cleanly', () => {
    const tmpUsers = path.join(os.tmpdir(), `radikmap-fmt5-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    try {
      const store = new UserStore(tmpUsers);
      const formatters = createBotFormatters({
        userStore: store,
        getWebAppUrl: () => 'https://radikmap.ai.studio/',
        getScheduleWebAppUrl: () => 'https://radikmap.ai.studio/?view=schedule',
        getProfileWebAppUrl: () => 'https://radikmap.ai.studio/?view=profile',
        getFreeRoomsWebAppUrl: () => 'https://radikmap.ai.studio/?view=free',
        getMainReplyKeyboard: () => ({}),
        buildInlineButtonObject: (b) => b,
        buildTelegramMarkupFromTemplateButtons: (btns) => ({ reply_markup: { inline_keyboard: btns.map(b => [b]) } })
      });

      const res = formatters.formatAiPayloadForTelegram({
        reply_text: 'Проверьте код `**raw_token**` и параметр **активный**.',
        ui_cards: [
          {
            type: 'common_windows',
            myName: '546',
            peerName: '547',
            days: [{ dayName: 'Понедельник', commonSlots: [{ time: '11:40–13:15' }] }]
          }
        ]
      }, { chatType: 'private' });

      assert.ok(res.html.includes('<code>**raw_token**</code>'));
      assert.ok(res.html.includes('<b>активный</b>'));
      assert.ok(res.html.includes('11:40–13:15'));
      assert.ok(!res.html.includes('undefined'));
    } finally {
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }
  });

  it('keeps frontend version 1.6.5, botUsername radikmap_bot, offline Google Fonts removed, and consistent editor token', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const configJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'config.js'), 'utf8');
    const stateJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'state.js'), 'utf8');
    const gpsJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'gps.js'), 'utf8');

    assert.ok(indexHtml.includes("APP_SW_VER = '1.6.5'"));
    assert.ok(indexHtml.includes('css/style.css?v=1.6.5'));
    assert.ok(indexHtml.includes('js/app.js?v=1.6.5'));
    assert.ok(!indexHtml.includes('fonts.googleapis.com'));
    assert.ok(!indexHtml.includes('fonts.gstatic.com'));
    assert.ok(swJs.includes("CACHE_NAME = 'rgrtu-map-v1.6.5'"));
    assert.ok(configJs.includes("APP_CACHE_NAME = 'rgrtu-map-v1.6.5'"));
    assert.ok(stateJs.includes("botUsername: 'radikmap_bot'"));
    assert.ok(!gpsJs.includes('rgrtu_editor_token'));
  });

  it('ensures at most one current week across stale cached labels and client resolveCurrentWeekValue', async () => {
    const scheduleService = createScheduleService({
      campusData: { getRaspDirectoryMeta: () => ({ availableWeeks: [] }), getRoomsMeta: () => ({}) },
      userStore: {}
    });
    const curMonISO = scheduleService.getCurrentMondayISO();
    const staleAndCurrent = [
      { value: '2026-11-02', rawLabel: '02.11.2026, знам. (текущая)', isDefault: true, isCurrent: true },
      { value: '2026-11-09', rawLabel: '09.11.2026, числ.', isDefault: false, isCurrent: false },
      { value: curMonISO, rawLabel: 'текущая знам.', isDefault: false, isCurrent: false }
    ];
    const normalized = scheduleService.normalizeAvailableWeeksList(staleAndCurrent);
    const currentEntries = normalized.filter(w => w.isCurrent || w.isDefault);
    assert.equal(currentEntries.length, 1);
    assert.equal(currentEntries[0].value, curMonISO);
    assert.ok(!normalized[0].rawLabel.toLowerCase().includes('текущ'));

    const { resolveCurrentWeekValue } = await import('./app/schedule-parser.js');
    assert.equal(resolveCurrentWeekValue(staleAndCurrent), curMonISO);
  });

  it('rejects favorites mutations for unregistered guest users while saving for Telegram-linked users', async () => {
    const tmpUsers = path.join(os.tmpdir(), `radikmap-fav5-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    try {
      const store = new UserStore(tmpUsers);
      store.upsertUser('tg_123456', { telegramId: 123456, firstName: 'Иван' });
      const handleUserRoutes = createUserRoutes({
        campusData: { getRoomsMeta: () => ({}) },
        userStore: store,
        pngExportStore: null,
        getBotModule: () => ({})
      });

      const sendPost = async (bodyObj) => {
        const req = new EventEmitter();
        req.method = 'POST';
        req.headers = {};
        let responseBody = '';
        const res = {
          writeHead() {},
          end(chunk) { if (chunk) responseBody += chunk; }
        };
        const p = handleUserRoutes(req, res, new URL('http://localhost/api/user/profile'));
        // Allow await userStore.init() microtask to attach body listeners
        await new Promise(r => setImmediate(r));
        req.emit('data', Buffer.from(JSON.stringify(bodyObj), 'utf8'));
        req.emit('end');
        await p;
        return JSON.parse(responseBody);
      };

      const guestRes = await sendPost({ userId: 'web_guest_1', favorites: ['group:546'] });
      assert.equal(guestRes.ok, true);
      assert.deepEqual(guestRes.user.favorites || [], []);

      const regRes = await sendPost({ userId: 'tg_123456', favorites: ['group:546'] });
      assert.equal(regRes.ok, true);
      assert.deepEqual(regRes.user.favorites, ['group:546']);
    } finally {
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }
  });
});
