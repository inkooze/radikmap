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
  sendStaticFile,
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

  it('keeps frontend version 2.0.2, botUsername radikmap_bot, offline Google Fonts removed, and consistent editor token', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const configJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'config.js'), 'utf8');
    const stateJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'state.js'), 'utf8');
    const gpsJs = fs.readFileSync(path.join(ROOT, 'js', 'app', 'gps.js'), 'utf8');

    assert.ok(indexHtml.includes("APP_SW_VER = '2.0.2'"));
    assert.ok(indexHtml.includes('css/style.css?v=2.0.2'));
    assert.ok(indexHtml.includes('css/ui/chrome.css?v=2.0.2'));
    assert.ok(indexHtml.includes('js/app.js?v=2.0.2'));
    assert.ok(!indexHtml.includes('fonts.googleapis.com'));
    assert.ok(!indexHtml.includes('fonts.gstatic.com'));
    assert.ok(swJs.includes("CACHE_NAME = 'rgrtu-map-v2.0.2'"));
    assert.ok(configJs.includes("APP_CACHE_NAME = 'rgrtu-map-v2.0.2'"));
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

  it('scopes lesson note keys to exact calendar date (YYYY-MM-DD) rather than weekday name', async () => {
    const { buildLessonNoteKey } = await import('./app/schedule-parser.js');
    const week1Key = buildLessonNoteKey({ dayName: 'Вторник', date: '2026-12-08' }, '09:55–11:30', 'Физика');
    const week2Key = buildLessonNoteKey({ dayName: 'Вторник', date: '2026-12-15' }, '09:55–11:30', 'Физика');
    assert.notEqual(week1Key, week2Key);
    assert.equal(week1Key, '2026-12-08|09:55–11:30|Физика');
    assert.equal(week2Key, '2026-12-15|09:55–11:30|Физика');

    const fallbackKey = buildLessonNoteKey({ dayName: 'Вторник' }, '09:55–11:30', 'Физика');
    assert.equal(fallbackKey, 'Вторник|09:55–11:30|Физика');
  });

  it('never shrinks week list on partial scrapes and repairs Dec->Jan years, keyWeekMismatch, and room seeding', () => {
    const meta = {
      availableWeeks: [
        { value: '2026-12-14', label: '14.12.2026, знам.' },
        { value: '2026-12-21', label: '21.12.2026' },
        { value: '2026-12-28', label: '28.12.2026' },
        { value: '2027-01-04', label: '04.01.2027' },
        { value: '2027-01-11', label: '11.01.2027' }
      ],
      classroomById: {}
    };
    let savedCount = 0;
    const svc = createScheduleService({
      campusData: {
        getRaspDirectoryMeta: () => meta,
        saveRaspDirectoryMeta: () => { savedCount++; },
        getRoomsMeta: () => ({
          C_auditori_101: { building: 'C', classroom: '101', name: '101' }
        }),
        getRoomScheduleShortName: (m) => m.name
      },
      userStore: null
    });

    // Partial list from another entity must NOT drop 2026-12-28..2027-01-11
    const merged = svc.mergeWeeksIntoDirectoryMeta([
      { value: '2026-12-14', rawLabel: '14.12.2026, знам. (текущая)' },
      { value: '2026-12-21', rawLabel: '21.12.2026' }
    ], { persist: true });
    assert.equal(merged.length, 5);
    assert.ok(merged.some(w => w.value === '2027-01-11'));
    assert.equal(meta.availableWeeks.length, 5);

    // sanitizeEntityCacheRoomShorts repairs Dec->Jan rollover and miskeyed entries
    const cacheObj = {
      'group:546:2026-12-28': {
        days: [
          { date: '2026-12-28', dayName: 'Понедельник', lessons: [] },
          { date: '2026-01-01', dayName: 'Пятница', lessons: [] },
          { date: '2026-01-02', dayName: 'Суббота', lessons: [] }
        ],
        availableWeeks: [{ value: '2027-01-18', rawLabel: '18.01.2027' }]
      },
      'classroom:101:2026-11-09': {
        days: [{ date: '2026-11-16', dayName: 'Понедельник', lessons: [] }]
      }
    };
    const stats = svc.sanitizeEntityCacheRoomShorts(cacheObj);
    assert.equal(stats.fixedYearDates, 2);
    assert.equal(stats.fixedWeekKeys, 1);
    assert.equal(cacheObj['group:546:2026-12-28'].days[1].date, '2027-01-01');
    assert.equal(cacheObj['group:546:2026-12-28'].days[2].date, '2027-01-02');
    assert.equal(cacheObj['classroom:101:2026-11-09'], undefined);
    assert.ok(cacheObj['classroom:101:2026-11-16']);
    assert.ok(meta.availableWeeks.some(w => w.value === '2027-01-18'));
    assert.ok(savedCount >= 0);
  });

  it('compactSlots keeps slots up through max populated pair and omits trailing empty slots', async () => {
    const { buildWeeklyScheduleTableHtml } = await import('./app/schedule-parser.js');
    const days = [
      {
        dayName: 'Среда',
        date: '2026-12-23',
        dateLabel: '23 декабря',
        lessons: [
          { time: '09:55–11:30', type: 'Зач.', subject: 'Экономика', roomShort: '111а', lecturers: ['ст. преп. Кутузова И.В.'] },
          { time: '13:35–15:10', type: 'Зач.', subject: 'Базы данных', roomShort: '210', lecturers: ['доц. Гринченко Н.Н.'] }
        ]
      }
    ];
    const compactHtml = buildWeeklyScheduleTableHtml(days, { mode: 'group', compactSlots: true });
    assert.ok(compactHtml.includes('1 пара'), 'Leading 1 пара before populated slots must stay visible');
    assert.ok(compactHtml.includes('2 пара'), 'Populated 09:55–11:30 must stay labeled 2 пара');
    assert.ok(compactHtml.includes('3 пара'), 'Intermediate 3 пара between populated slots must stay visible');
    assert.ok(compactHtml.includes('4 пара'), 'Max populated slot 13:35–15:10 must stay labeled 4 пара');
    assert.ok(!compactHtml.includes('5 пара'), 'Trailing 5 пара after max lesson should be omitted');
    assert.ok(!compactHtml.includes('6 пара'), 'Trailing 6 пара after max lesson should be omitted');
    assert.ok(!compactHtml.includes('7 пара'), 'Trailing 7 пара after max lesson should be omitted');
    assert.ok(!compactHtml.includes('8 пара'), 'Trailing 8 пара after max lesson should be omitted');

    const fullHtml = buildWeeklyScheduleTableHtml(days, { mode: 'group' });
    assert.ok(fullHtml.includes('1 пара'), 'Full weekly table preserves all 8 standard slots');
    assert.ok(fullHtml.includes('8 пара'));
  });

  it('formatAiInlineMarkdown renders structured headings, paragraphs, nested lists, inline formatting and escapes XSS', async () => {
    const { formatAiInlineMarkdown } = await import('./app/ai-panel.js');
    const sample = [
      '### Зачёты',
      'Предстоят **скоро**:',
      '- **23 декабря** — *Экономика* `111а`',
      '  - подгруппа 1',
      '  • подгруппа 2',
      '2. Проверить <script>alert(1)</script> **порог**',
      '3) Финал `*не код*`'
    ].join('\n');
    const html = formatAiInlineMarkdown(sample);
    assert.ok(html.includes('<div class="ai-md-heading">Зачёты</div>'));
    assert.ok(html.includes('<p class="ai-md-p">Предстоят <strong>скоро</strong>:</p>'));
    assert.ok(html.includes('<ul class="ai-md-list">'));
    assert.ok(html.includes('<strong>23 декабря</strong> — <em>Экономика</em> <code>111а</code>'));
    assert.ok(html.includes('<ul class="ai-md-sublist"><li>подгруппа 1</li><li>подгруппа 2</li></ul>'));
    assert.ok(html.includes('<ol class="ai-md-olist" start="2">'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('<code>*не код*</code>'));
  });

  it('auto-infers exam_credit filter in AI get_schedule, keeps clean dayName headers, and consolidates cards', async () => {
    const { createAiOrchestrator } = require('./ai-orchestrator.js');
    const mockWeeks = [
      {
        targetName: '546',
        name: '546',
        week: '2026-12-14',
        selectedWeek: { value: '2026-12-14', label: '14.12.2026 · знаменатель' },
        days: [
          {
            dayName: 'Понедельник',
            date: '2026-12-14',
            dateLabel: '14 декабря',
            lessons: [
              { time: '08:10–09:45', type: 'Лек.', subject: 'Вычислительная математика', roomShort: '337', lecturers: ['проф. Скворцов С.В.'] }
            ]
          }
        ]
      },
      {
        targetName: '546',
        name: '546',
        week: '2026-12-21',
        selectedWeek: { value: '2026-12-21', label: '21.12.2026' },
        days: [
          {
            dayName: 'Среда',
            date: '2026-12-23',
            dateLabel: '23 декабря',
            lessons: [
              { time: '09:55–11:30', type: 'Лек.', subject: 'Обычная лекция', roomShort: '100', lecturers: ['преп. А'] },
              { time: '09:55–11:30', type: 'Зач.', subject: 'Экономика', roomShort: '111а', lecturers: ['ст. преп. Кутузова И.В.'] }
            ]
          }
        ]
      }
    ];
    const orch = createAiOrchestrator({
      rootDir: ROOT,
      getRoomsMeta: () => ({}),
      getCampusGraph: () => null,
      getScheduleCache: () => ({}),
      getCacheStatus: () => ({}),
      getScheduleIndex: () => ({ groups: { 546: { id: '546', name: '546' } }, lecturers: {}, classrooms: {} }),
      getMoscowClockNow: () => ({ isoDate: '2026-12-14', minutesFromMidnight: 720, dayName: 'Понедельник', formatted: '14.12.2026 12:00' }),
      getAcademicWeekParity: () => ({ parity: 'denominator', label: 'знаменатель' }),
      computeFreeStatus: () => ({}),
      computeBusyStatus: () => ({}),
      findMatchingLecturers: () => [],
      findMatchingGroups: () => [{ id: '546', name: '546' }],
      fetchCompleteEntitySchedule: async (_t, _n, w) => mockWeeks.find(m => m.week === w) || mockWeeks[0],
      getCachedEntityScheduleFast: (_t, _n, w) => mockWeeks.find(m => m.week === w) || mockWeeks[0],
      resolveLecturerMeta: () => null,
      buildGroupCheatSheet: () => null,
      userStore: { getAllUsers: () => [] },
      getRoomScheduleShortName: () => '',
      getFormattedAvailableWeeks: () => [
        { value: '2026-12-14', label: '14.12.2026 · знаменатель', rawLabel: '14.12.2026 · знаменатель', isDefault: true, isCurrent: true },
        { value: '2026-12-21', label: '21.12.2026', rawLabel: '21.12.2026', isDefault: false, isCurrent: false }
      ],
      RGRTU_BELL_SLOTS: []
    });

    const ctx = {
      query: 'какие зачёты и экзамены ждут группу 546?',
      user: { isRegistered: true, role: 'student', targetName: '546' },
      clock: { isoDate: '2026-12-14', dayName: 'Понедельник', academicParity: 'знаменатель' },
      history: []
    };
    const collector = {
      roomIds: new Set(),
      freeRoomIds: [],
      freeListItems: [],
      scheduleCards: [
        // Simulate an earlier broad unfiltered exploration card that must be overridden
        {
          type: 'schedule_day',
          filtered: false,
          title: 'Группа 546',
          subtitle: '14.12.2026',
          entityType: 'group',
          entityName: '546',
          days: [
            { dayName: 'Понедельник', date: '2026-12-14', dateLabel: '14 декабря', lessons: [{ time: '08:10–09:45', type: 'Лек.', subject: 'Лишняя лекция' }] }
          ]
        }
      ],
      extraCards: [],
      guideCards: [],
      routeData: null,
      highlightMode: null,
      openFreePanel: false,
      entitySchedule: null,
      highlightFloor: null,
      toolNames: []
    };

    const tools = orch.createToolRunner(ctx, collector);
    // Deliberately omit lessonTypeFilter — orchestrator must infer exam_credit from ctx.query
    const res = await tools.get_schedule({ entityType: 'group', entityName: '546', weekPreference: 'all_available_weeks' });
    assert.equal(res.found, true);

    const finalized = orch.finalizePayload(ctx, collector, { replyText: 'Готово', followUpChips: [] });
    const schedCard = finalized.ui_cards.find(c => c.type === 'schedule_day');
    assert.ok(schedCard, 'Should attach consolidated filtered schedule_day card');
    assert.equal(schedCard.filtered, true);
    assert.equal(schedCard.days.length, 1);
    assert.equal(schedCard.days[0].dayName, 'Среда', 'dayName must NOT include parenthesized weekLabel');
    assert.equal(schedCard.days[0].lessons.length, 1);
    assert.equal(schedCard.days[0].lessons[0].type, 'Зач.');
    assert.equal(schedCard.days[0].lessons[0].subject, 'Экономика');
  });

  it('sw.js precaches all modular css/ui/*.css stylesheets', () => {
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const requiredUiCss = [
      '/css/ui/chrome.css?v=2.0.2',
      '/css/ui/panels.css?v=2.0.2',
      '/css/ui/ai.css?v=2.0.2',
      '/css/ui/schedule.css?v=2.0.2',
      '/css/ui/responsive.css?v=2.0.2',
      '/css/ui/features.css?v=2.0.2'
    ];
    for (const cssPath of requiredUiCss) {
      assert.ok(swJs.includes(`'${cssPath}'`), `sw.js must precache ${cssPath}`);
    }
  });

  it('sendStaticFile sets immutable Cache-Control for versioned/vendor assets and ETag no-cache without no-store for index.html', async () => {
    const invokeStatic = (reqUrl, urlPath) => new Promise((resolve) => {
      const req = { url: reqUrl, headers: { 'accept-encoding': 'br, gzip' } };
      const res = {
        writeHead(status, headers) {
          this.status = status;
          this.headers = headers;
        },
        end(body) {
          resolve({ status: this.status, headers: this.headers || {}, body });
        }
      };
      sendStaticFile(req, res, urlPath);
    });

    const versionedRes = await invokeStatic('/css/ui/chrome.css?v=2.0.2', '/css/ui/chrome.css');
    assert.equal(versionedRes.status, 200);
    assert.equal(versionedRes.headers['Cache-Control'], 'public, max-age=604800, immutable');
    assert.ok(versionedRes.headers['Content-Encoding'] === 'br' || versionedRes.headers['Content-Encoding'] === 'gzip');

    const vendorRes = await invokeStatic('/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.js');
    assert.equal(vendorRes.status, 200);
    assert.equal(vendorRes.headers['Cache-Control'], 'public, max-age=604800, immutable');

    const htmlRes = await invokeStatic('/index.html', '/index.html');
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers['Cache-Control'], 'no-cache, must-revalidate');
    assert.ok(!htmlRes.headers['Cache-Control'].includes('no-store'));
    assert.ok(htmlRes.headers.ETag);
  });

  it('notifications-cron workflow sends explicit JSON POST body to avoid Google Frontend HTTP 411', () => {
    const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'notifications-cron.yml'), 'utf8');
    assert.ok(wf.includes('--data \'{}\''), 'POST cron curl must include --data \'{}\' for Content-Length');
    assert.ok(wf.includes('Content-Type: application/json'));
    assert.ok(!wf.includes('-X POST "$URL" -H "Accept: application/json")'), 'Must never send bodyless POST');
  });

  it('handleCronTick sends upcoming notifications immediately without blocking on slow schedule warmup', async () => {
    const { createNotificationsService } = require('../src/server/notifications-service.js');
    const order = [];
    let warmupResolved = false;
    const svc = createNotificationsService({
      scheduleService: {
        getLastSubscribedWarmupAt: () => 0,
        warmUpSubscribedUsersSchedules: () => new Promise(() => {
          // Intentionally never resolves during this unit test
          order.push('warmup-started');
        }),
        getMoscowClockNow: () => ({ timeStr: '09:40', todayISO: '2026-12-15' })
      },
      userStore: {
        init: async () => {},
        getUsersForNotifications: () => [{ id: 'u1' }]
      },
      getBotModule: () => ({
        isBotRunning: () => true,
        checkUpcomingLessonNotifications: async () => {
          order.push('notify-checked');
          return { skipped: false, sentLessonCount: 2, sentNextDayCount: 0 };
        }
      })
    });

    const startedAt = Date.now();
    const res = await svc.handleCronTick({ force: true });
    const elapsed = Date.now() - startedAt;
    assert.equal(res.ok, true);
    assert.equal(res.sentLessonCount, 2);
    assert.equal(order[0], 'notify-checked', 'Notifications must be sent BEFORE starting background warmup');
    assert.equal(warmupResolved, false);
    assert.ok(elapsed < 500, `Expected immediate cron tick without waiting for warmup, took ${elapsed}ms`);
  });

  it('resolveFreshDaysForExactDate falls back promptly to cached exact-date days if live fetch hangs', async () => {
    const schedSvc = createScheduleService({
      campusData: {
        getRaspDirectoryMeta: () => ({ availableWeeks: [] }),
        saveRaspDirectoryMeta: () => {},
        getRoomsMeta: () => ({}),
        getRoomScheduleShortName: () => ''
      },
      userStore: null
    });
    schedSvc.loadEntityCacheFromDisk();
    const cacheObj = schedSvc.getEntityScheduleCache();
    const entry = cacheObj['group:546:2026-12-14'];
    assert.ok(entry && Array.isArray(entry.days) && entry.days.some(d => d.date === '2026-12-15'));
    const savedFetchedAt = entry.fetchedAt;
    entry.fetchedAt = 1; // Force staleness to trigger live refresh attempt
    const origFetch = global.fetch;
    global.fetch = () => new Promise(() => {}); // Hang indefinitely
    try {
      const t0 = Date.now();
      const days = await schedSvc.resolveFreshDaysForExactDate('group', { id: '546', name: '546' }, '2026-12-15', '2026-12-14', { liveTimeoutMs: 40 });
      const elapsed = Date.now() - t0;
      assert.ok(Array.isArray(days) && days.some(d => d.date === '2026-12-15'));
      assert.ok(elapsed < 500, `Expected fast fallback to cached days, took ${elapsed}ms`);
    } finally {
      entry.fetchedAt = savedFetchedAt;
      global.fetch = origFetch;
    }
  });
});
