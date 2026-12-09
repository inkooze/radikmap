const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  generateNextNodeId,
  dijkstra,
  computeRouteLength,
  computeRouteMetrics,
  computeTurn,
  searchRoomsInMeta
} = require('./graph-utils.js');

describe('RadikMap Graph, Editor & Smart Search Logic', () => {
  it('generateNextNodeId fills gaps and scopes by building and floor', () => {
    const nodes = {
      n1_c_f1: { x: 10, y: 10, building: 'C', floor: 1, type: 'hallway' },
      n3_c_f1: { x: 20, y: 20, building: 'C', floor: 1, type: 'hallway' },
      n1_c_f2: { x: 10, y: 10, building: 'C', floor: 2, type: 'hallway' }
    };
    assert.equal(generateNextNodeId(nodes, 'C', 1), 'n2_c_f1');
    nodes.n2_c_f1 = { x: 15, y: 15, building: 'C', floor: 1, type: 'hallway' };
    assert.equal(generateNextNodeId(nodes, 'C', 1), 'n4_c_f1');
    assert.equal(generateNextNodeId(nodes, 'C', 2), 'n2_c_f2');
    assert.equal(generateNextNodeId(nodes, 'C', 3), 'n1_c_f3');
  });

  it('dijkstra finds shortest path across hallways and cross-floor stairs and computes meters & time', () => {
    const sampleGraph = {
      nodes: {
        n1_c_f1: { x: 0, y: 0, building: 'C', floor: 1, type: 'entrance' },
        n2_c_f1: { x: 100, y: 0, building: 'C', floor: 1, type: 'hallway' },
        s1_c_f1: { x: 200, y: 0, building: 'C', floor: 1, type: 'stairs', group: 'stairs_left' },
        s1_c_f2: { x: 200, y: 0, building: 'C', floor: 2, type: 'stairs', group: 'stairs_left' },
        n1_c_f2: { x: 300, y: 0, building: 'C', floor: 2, type: 'hallway' }
      },
      edges: [
        { from: 'n1_c_f1', to: 'n2_c_f1', weight: 100 },
        { from: 'n2_c_f1', to: 's1_c_f1', weight: 100 },
        { from: 's1_c_f1', to: 's1_c_f2', weight: 40 },
        { from: 's1_c_f2', to: 'n1_c_f2', weight: 100 }
      ]
    };

    const route = dijkstra(sampleGraph, 'n1_c_f1', 'n1_c_f2');
    assert.deepEqual(route, ['n1_c_f1', 'n2_c_f1', 's1_c_f1', 's1_c_f2', 'n1_c_f2']);
    assert.equal(computeRouteLength(sampleGraph, route), 300);

    // 300 px = 30m flat + 8m stairs = 38m, 24s flat + 22s stairs = 46s (~1 мин)
    const metrics = computeRouteMetrics(sampleGraph, route);
    assert.equal(metrics.meters, 38);
    assert.equal(metrics.floorChanges, 1);
    assert.equal(metrics.minutesText, '~1 мин');
    assert.equal(metrics.transitions.length, 1);
    assert.equal(metrics.transitions[0].direction, 'up');
  });

  it('computeTurn accurately classifies straight, left, right, and u-turn movements', () => {
    const g = {
      nodes: {
        a: { x: 0, y: 0, floor: 1, building: 'C' },
        b: { x: 100, y: 0, floor: 1, building: 'C' },
        straight: { x: 200, y: 0, floor: 1, building: 'C' },
        left: { x: 100, y: 100, floor: 1, building: 'C' },
        right: { x: 100, y: -100, floor: 1, building: 'C' },
        uturn: { x: 0, y: 5, floor: 1, building: 'C' }
      }
    };

    assert.equal(computeTurn(g, 'a', 'b', 'straight'), 'прямо');
    assert.equal(computeTurn(g, 'a', 'b', 'left'), 'поверните налево');
    assert.equal(computeTurn(g, 'a', 'b', 'right'), 'поверните направо');
    assert.equal(computeTurn(g, 'a', 'b', 'uturn'), 'разворот');
  });

  it('validates real data/graph.json integrity and cross-floor routing', () => {
    const raw = fs.readFileSync(path.join(__dirname, '..', 'data', 'graph.json'), 'utf8');
    const realGraph = JSON.parse(raw);
    assert.ok(Object.keys(realGraph.nodes).length > 50, 'graph.json should contain campus nodes');
    assert.ok(realGraph.edges.length > 50, 'graph.json should contain campus edges');

    for (const edge of realGraph.edges) {
      assert.ok(realGraph.nodes[edge.from], `Missing from node: ${edge.from}`);
      assert.ok(realGraph.nodes[edge.to], `Missing to node: ${edge.to}`);
      assert.ok(typeof edge.weight === 'number' && edge.weight > 0, `Invalid weight on ${edge.from}->${edge.to}`);
    }

    const path1to0 = dijkstra(realGraph, 'n1_c_f1', 'n228_c_f0');
    assert.ok(Array.isArray(path1to0) && path1to0.length > 3, 'Should find valid multi-floor route from n1_c_f1 to n228_c_f0');
    assert.equal(path1to0[0], 'n1_c_f1');
    assert.equal(path1to0[path1to0.length - 1], 'n228_c_f0');
  });

  it('searchRoomsInMeta returns only real buffets/cafeterias for "столовая" and never department labs', () => {
    const rawRooms = fs.readFileSync(path.join(__dirname, '..', 'data', 'rooms.json'), 'utf8');
    const roomsMeta = JSON.parse(rawRooms);

    const results = searchRoomsInMeta(roomsMeta, 'столовая', 20);
    assert.ok(results.length >= 3, 'Should find campus cafeterias and buffets');
    for (const item of results) {
      assert.equal(item.meta.type, 'buffet', `Expected buffet type for "столовая", got ${item.id} (${item.meta.name})`);
      assert.ok(!item.meta.name.toLowerCase().includes('кафедр'), `Should NEVER return department labs for "столовая": ${item.meta.name}`);
    }

    // Also test searching by slang/description ("клоповник", "копицентр") and exact room number ("110")
    const klop = searchRoomsInMeta(roomsMeta, 'клоповник', 5);
    assert.ok(klop.length >= 1);
    assert.ok(klop.some(k => k.id === 'C_hall_f1_main'));

    const copy = searchRoomsInMeta(roomsMeta, 'копицентр', 5);
    assert.equal(copy.length, 1);
    assert.equal(copy[0].id, 'C_spec_prep_courses');

    const r110 = searchRoomsInMeta(roomsMeta, '110', 5);
    assert.ok(r110.length >= 1);
    assert.equal(r110[0].id, 'C_auditori_110');
  });

  it('splitGroupAndLecturer preserves Cyrillic suffixes like 546М and separates 546 from 546М in real cache', () => {
    const { splitGroupAndLecturer } = require('./user-store.js');
    const parsedM = splitGroupAndLecturer('546М', 'проф. Скворцов С.В.');
    assert.deepEqual(parsedM.groups, ['546М']);
    assert.equal(parsedM.lecturer, 'проф. Скворцов С.В.');

    const parsedSubgroup = splitGroupAndLecturer('546, 1 п.г., 546М, 2 п.г.', 'проф. Пржегорлинский В.Н.');
    assert.deepEqual(parsedSubgroup.groups, ['546', '546М']);
    assert.equal(parsedSubgroup.lecturer, 'проф. Пржегорлинский В.Н.');

    const cachePath = path.join(__dirname, '..', 'data', 'cache.json');
    if (fs.existsSync(cachePath)) {
      const rawCache = JSON.parse(fs.readFileSync(cachePath, 'utf8')).cache || {};
      const groupsMap = new Map();
      for (const entry of Object.values(rawCache)) {
        if (!entry || !Array.isArray(entry.days)) continue;
        for (const d of entry.days) {
          for (const l of (d.lessons || [])) {
            const fixed = splitGroupAndLecturer(l.group, l.lecturer);
            for (const g of fixed.groups) {
              groupsMap.set(g, (groupsMap.get(g) || 0) + 1);
            }
          }
        }
      }
      assert.ok(groupsMap.has('546'), 'Real schedule cache should contain group 546');
      assert.ok(groupsMap.has('546М'), 'Real schedule cache should contain group 546М as a separate group');
      assert.ok(!groupsMap.has('1'), 'Real schedule cache should NEVER contain phantom group "1"');
      assert.ok(!groupsMap.has('2'), 'Real schedule cache should NEVER contain phantom group "2"');
    }
  });

  it('UserStore persists student/lecturer profile, theme, notifications, and one-click Telegram browser auth sessions', () => {
    const os = require('node:os');
    const { UserStore } = require('./user-store.js');
    const tmpFile = path.join(os.tmpdir(), `radikmap-users-test-${Date.now()}.json`);
    try {
      const store = new UserStore(tmpFile);
      const token = store.createBrowserAuthSession();
      assert.ok(typeof token === 'string' && token.length >= 16);

      const completed = store.completeBrowserAuthSession(token, {
        telegramId: 777888999,
        firstName: 'Иван',
        username: 'ivan_rgrtu'
      });
      assert.equal(completed, true);

      const sessionRes = store.checkBrowserAuthSession(token);
      assert.equal(sessionRes.status, 'verified');
      const authed = store.upsertUser(sessionRes.user.id, {
        role: 'student',
        targetName: '546М',
        theme: 'dark'
      });
      assert.ok(authed);
      assert.equal(authed.telegramId, 777888999);
      assert.equal(authed.role, 'student');
      assert.equal(authed.targetName, '546М');
      assert.equal(authed.theme, 'dark');
      assert.equal(authed.isTelegramLinked, true);

      store.upsertUser(authed.id, { notificationsEnabled: true });
      const notifyList = store.getUsersForNotifications();
      assert.equal(notifyList.length, 1);
      assert.equal(notifyList[0].targetName, '546М');

      const guest = store.upsertUser('guest-123', {});
      assert.equal(guest.theme, 'system');

      // Проверка конструктора шаблонов сообщений бота и Markdown-рендерера
      const catalog = store.getBotTemplatesCatalog();
      assert.ok(catalog.length >= 14);
      assert.ok(!catalog.some(t => t.id === 'login_command' || t.id === 'login_callback'));
      store.saveBotTemplate('start_welcome', 'Привет, *{{name}}* (@{{username}})!\n>>> Выносная цитата\n||секрет||');
      const rendered = store.renderBotMessage('start_welcome', {
        name: 'Иван <1>',
        username: 'ivan_rgrtu_test'
      });
      assert.ok(rendered.html.includes('<b>Иван &lt;1&gt;</b>'));
      assert.ok(rendered.html.includes('@ivan_rgrtu_test'));
      assert.ok(rendered.richHtml.includes('<aside>Выносная цитата</aside>'));
      assert.ok(rendered.html.includes('<tg-spoiler>секрет</tg-spoiler>'));

      store.resetBotTemplate('start_welcome');
      const afterReset = store.getBotTemplatesCatalog().find(t => t.id === 'start_welcome');
      assert.equal(afterReset.isModified, false);
      assert.ok(!afterReset.defaultText.includes('{{code}}'));

      // Проверка чистых переменных в шаблонах напоминания о паре (без скобок, без \n и без зашитых префиксов)
      const reminderTpl = store.getBotTemplatesCatalog().find(t => t.id === 'lesson_reminder');
      assert.ok(reminderTpl);
      const varKeys = reminderTpl.variables.map(v => v.key);
      for (const reqKey of ['minutesLeft', 'typeTagEmoji', 'typeTag', 'breakTime', 'room', 'building', 'floor', 'lecturer', 'group', 'subgroup', 'extraInfo', 'locationLine']) {
        assert.ok(varKeys.includes(reqKey), `Missing variable ${reqKey} in lesson_reminder`);
      }
      for (const v of reminderTpl.variables) {
        assert.ok(!String(v.sample || '').startsWith('\n'), `Variable ${v.key} should not start with newline`);
        assert.ok(!String(v.sample || '').includes('👤 Преподаватель'), `Variable ${v.key} should not contain static label "👤 Преподаватель"`);
      }
      const typeTagVar = reminderTpl.variables.find(v => v.key === 'typeTag');
      assert.equal(typeTagVar.sample, 'Лаб.');

      // Проверка личных заметок к парам и очередей премодерации
      const notes = store.saveUserLessonNote(authed.id, 'Понедельник|08:10–09:45|Физика', 'Принести лабу №2');
      assert.equal(notes['Понедельник|08:10–09:45|Физика'], 'Принести лабу №2');

      const marker = store.addCommunityMarker({
        building: 'C',
        floor: 1,
        x: 320,
        y: 450,
        category: 'socket',
        title: 'Розетка у деканата',
        authorId: authed.id
      });
      assert.equal(marker.status, 'pending');
      store.moderateCommunityMarker(marker.id, 'approve');
      assert.equal(store.getApprovedMapMarkers().some(m => m.id === marker.id), true);

      const review = store.addRoomReview({
        roomId: 'C_buffet_1',
        rating: 5,
        text: 'Отличная выпечка!',
        authorId: authed.id
      });
      assert.equal(review.status, 'pending');
      store.moderateRoomReview(review.id, 'approve');
      assert.equal(store.getApprovedRoomReviews('C_buffet_1').length, 1);
      assert.ok(store.getModerationData().markers.length >= 1);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('normalizeLessonType and snapPointToGraphCorridor handle exam/credit/consultation types and corridor map-matching', () => {
    const { normalizeLessonType, snapPointToGraphCorridor } = require('./graph-utils.js');
    assert.equal(normalizeLessonType('Консультация'), 'Конс.');
    assert.equal(normalizeLessonType('Зачёт'), 'Зач.');
    assert.equal(normalizeLessonType('Дифференцированный зачет'), 'Зач.');
    assert.equal(normalizeLessonType('Экзамен'), 'Экз.');
    assert.equal(normalizeLessonType('Лекция'), 'Лек.');

    const sampleGraph = {
      nodes: {
        a: { x: 100, y: 100, building: 'C', floor: 1 },
        b: { x: 300, y: 100, building: 'C', floor: 1 }
      },
      edges: [{ from: 'a', to: 'b', weight: 200 }]
    };
    const snapped = snapPointToGraphCorridor(sampleGraph, 'C', 1, 185, 142);
    assert.equal(snapped.x, 185);
    assert.equal(snapped.y, 100);
    assert.equal(snapped.nearestNodeId, 'a');
  });

  it('v1.5 smart AI helpers handle 50/050 room normalization, ambiguity, KB search, common windows & meal time', () => {
    const {
      normalizeRoomCodeQuery,
      smartFindRooms,
      searchKnowledgeBase,
      computeCommonWindowsFromDays,
      evaluateMealFeasibility
    } = require('./graph-utils.js');

    const norm50 = normalizeRoomCodeQuery('ауд. 50');
    assert.ok(norm50.variants.includes('50'));
    assert.ok(norm50.variants.includes('050'));

    const rawRooms = fs.readFileSync(path.join(__dirname, '..', 'data', 'rooms.json'), 'utf8');
    const roomsMeta = JSON.parse(rawRooms);

    const hit50 = smartFindRooms(roomsMeta, '50');
    assert.ok(hit50.exact.length >= 1, 'Query "50" should normalize to exact classroom 050');
    assert.equal(hit50.ambiguous, false);

    const hitAmbigMock = smartFindRooms({
      r141: { shortName: '141', name: 'Аудитория 141', classroom: '141', floor: 1, type: 'room' },
      r241: { shortName: '241', name: 'Аудитория 241', classroom: '241', floor: 2, type: 'room' }
    }, '41');
    assert.equal(hitAmbigMock.ambiguous, true, 'Bare "41" without exact match should flag ambiguity across 141/241');

    const kb = {
      siteGuide: '## Построение маршрута 2D и 2.5D\nНажмите на синюю кнопку Маршрут в правом верхнем углу и выберите Откуда и Куда.\n\n## Гибридный GPS\nНажмите на иконку геопозиции для привязки к коридору.',
      customFacts: [
        { id: 'lib', title: 'Научная библиотека', keywords: 'библиотека, книжки, читальный зал', answer: 'Работает пн-пт с 09:00 до 18:00 на 1 этаже.' }
      ]
    };
    const kbHit1 = searchKnowledgeBase(kb, 'до скольки работает библиотека');
    assert.equal(kbHit1[0].source, 'custom_fact');
    assert.ok(kbHit1[0].excerpt.includes('09:00'));

    const kbHit2 = searchKnowledgeBase(kb, 'как построить маршрут 2.5d');
    assert.equal(kbHit2[0].source, 'site_guide');

    const daysA = [
      { dayName: 'Среда', date: '2026-11-04', lessons: [{ time: '08:10–09:45' }, { time: '11:40–13:15' }] }
    ];
    const daysB = [
      { dayName: 'Среда', date: '2026-11-04', lessons: [{ time: '08:10–09:45' }, { time: '13:35–15:10' }] }
    ];
    const windows = computeCommonWindowsFromDays(daysA, daysB);
    assert.equal(windows.length, 1);
    assert.equal(windows[0].commonSlots[0].pairNum, 2);
    assert.equal(windows[0].commonSlots[0].time, '09:55–11:30');

    const mealFits = evaluateMealFeasibility({ breakRemainingMin: 20, roundTripWalkMin: 4, queueBufferMin: 8, targetCanteenName: 'Столовая' });
    assert.equal(mealFits.verdict, 'fits');
    assert.equal(mealFits.marginMin, 8);

    const mealUnlikely = evaluateMealFeasibility({ breakRemainingMin: 9, roundTripWalkMin: 5, queueBufferMin: 8, targetCanteenName: 'Буфет' });
    assert.equal(mealUnlikely.verdict, 'unlikely');
  });

  it('v1.5 createAiOrchestrator enforces fast-paths, guest guard, faculty deanery, subject cap <= 3, KB & anti-hallucination', async () => {
    const os = require('node:os');
    const { UserStore } = require('./user-store.js');
    const { createAiOrchestrator } = require('./ai-orchestrator.js');

    const tmpUsers = path.join(os.tmpdir(), `radikmap-ai-test-${Date.now()}.json`);
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';

    try {
      const roomsMeta = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'rooms.json'), 'utf8'));
      const campusGraph = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'graph.json'), 'utf8'));
      const userStore = new UserStore(tmpUsers);

      userStore.saveKnowledgeBase({
        customFacts: [
          {
            id: 'f-cafe',
            title: 'Кофейный автомат в холле',
            keywords: 'кофе автомат кипяток эспрессо',
            content: 'Круглосуточный кофейный автомат стоит на 1 этаже возле главного входа.'
          }
        ]
      });

      userStore.upsertUser('u-fvt', {
        telegramId: 100200300,
        isTelegramLinked: true,
        role: 'student',
        targetName: '445',
        firstName: 'Алексей'
      });

      const bellSlots = [
        { num: 1, start: '08:10', end: '09:45', startMin: 490, endMin: 585 },
        { num: 2, start: '09:55', end: '11:30', startMin: 595, endMin: 690 },
        { num: 3, start: '11:40', end: '13:15', startMin: 700, endMin: 795 },
        { num: 4, start: '13:35', end: '15:10', startMin: 815, endMin: 910, note: 'большая перемена 20 мин' }
      ];

      const sampleScheduleCache = {
        C_auditori_110: {
          days: [{
            dayName: 'Среда',
            lessons: [
              { time: '08:10–09:45', subject: 'Вычислительная математика', type: 'Лек.', group: '445', lecturer: 'Устюков Д.И.' }
            ]
          }]
        },
        C_auditori_114: {
          days: [{
            dayName: 'Среда',
            lessons: [
              { time: '09:55–11:30', subject: 'Вычислительная математика', type: 'Лаб.', group: '445', lecturer: 'Устюков Д.И.' }
            ]
          }]
        },
        C_auditori_220: {
          days: [{
            dayName: 'Четверг',
            lessons: [
              { time: '08:10–09:45', subject: 'Вычислительная математика', type: 'Прак.', group: '445', lecturer: 'Устюков Д.И.' }
            ]
          }]
        },
        C_auditori_301: {
          days: [{
            dayName: 'Пятница',
            lessons: [
              { time: '11:40–13:15', subject: 'Вычислительная математика', type: 'Конс.', group: '445', lecturer: 'Устюков Д.И.' }
            ]
          }]
        }
      };

      const orchestrator = createAiOrchestrator({
        rootDir: path.join(__dirname, '..'),
        getRoomsMeta: () => roomsMeta,
        getCampusGraph: () => campusGraph,
        getScheduleCache: () => sampleScheduleCache,
        getCacheStatus: () => ({ ready: true, progress: 100 }),
        getScheduleIndex: () => ({ departmentRoomsIndex: {} }),
        getMoscowClockNow: () => ({ nowMin: 10 * 60 + 5, timeStr: '10:05', todayDayName: 'Среда', todayISO: '2026-11-04' }),
        getAcademicWeekParity: () => ({ weekNumber: 10, type: 'знаменатель' }),
        computeFreeStatus: (id) => id === 'C_auditori_114' ? null : { untilText: 'до 15:10', noSchedule: false },
        computeBusyStatus: (id) => id === 'C_auditori_114' ? { subject: 'Вычислительная математика', untilText: 'до 11:30' } : null,
        findMatchingLecturers: (q) => /устюк/i.test(q) ? [{ name: 'Устюков Д.И.', department: 'ВМ' }] : [],
        findMatchingGroups: (q) => /\b445\b/.test(q) ? [{ name: '445', faculty: 'ФВТ' }] : (/\b441\b/.test(q) ? [{ name: '441', faculty: 'ФВТ' }] : []),
        fetchCompleteEntitySchedule: async (type, obj) => {
          if (type === 'group' && obj.name === '445') {
            return {
              name: '445',
              fullName: 'Группа 445',
              faculty: 'ФВТ',
              selectedWeek: { label: 'знаменатель (10 нед.)' },
              days: [
                {
                  dayName: 'Среда',
                  lessons: [
                    { time: '08:10–09:45', subject: 'Вычислительная математика', type: 'Лек.', roomId: 'C_auditori_110', roomShort: '110', lecturer: 'Устюков Д.И.' },
                    { time: '11:40–13:15', subject: 'Операционные системы', type: 'Лек.', roomId: 'C_auditori_220', roomShort: '220', lecturer: 'Скворцов С.В.' }
                  ]
                }
              ]
            };
          }
          if (type === 'group' && obj.name === '441') {
            return {
              name: '441',
              fullName: 'Группа 441',
              faculty: 'ФВТ',
              selectedWeek: { label: 'знаменатель (10 нед.)' },
              days: [
                {
                  dayName: 'Среда',
                  lessons: [
                    { time: '08:10–09:45', subject: 'Базы данных', type: 'Лек.', roomId: 'C_auditori_301', roomShort: '301' },
                    { time: '13:35–15:10', subject: 'Сети ЭВМ', type: 'Прак.', roomId: 'C_auditori_301', roomShort: '301' }
                  ]
                }
              ]
            };
          }
          return {
            name: 'Устюков Д.И.',
            fullName: 'Устюков Дмитрий Игоревич',
            department: 'ВМ',
            selectedWeek: { label: 'знаменатель (10 нед.)' },
            nowStatus: { title: 'Пара в 114', details: 'Вычислительная математика, 09:55–11:30', roomId: 'C_auditori_114' },
            days: [
              {
                dayName: 'Среда',
                lessons: [
                  { time: '08:10–09:45', subject: 'Вычислительная математика', type: 'Лек.', roomId: 'C_auditori_110', roomShort: '110', group: '445' },
                  { time: '09:55–11:30', subject: 'Вычислительная математика', type: 'Лаб.', roomId: 'C_auditori_114', roomShort: '114', group: '445' }
                ]
              }
            ]
          };
        },
        resolveLecturerMeta: () => ({ department: 'ВМ' }),
        buildGroupCheatSheet: () => null,
        userStore,
        getRoomScheduleShortName: (m) => m.shortName || m.classroom || m.name,
        getFormattedAvailableWeeks: () => [],
        RGRTU_BELL_SLOTS: bellSlots
      });

      // 1. Out-of-domain guard
      const weather = await orchestrator.processAiQuery({ query: 'Какая сегодня погода на улице?', userId: 'guest-1' });
      assert.equal(weather.modelUsed, 'local-fast-path');
      assert.ok(weather.reply_text.includes('навигатор РГРТУ'));

      // 2. Bell schedule fast-path
      const bells = await orchestrator.processAiQuery({ query: 'Расписание звонков', userId: 'guest-1' });
      assert.equal(bells.modelUsed, 'local-fast-path');
      assert.ok(bells.reply_text.includes('08:10'));

      // 3. Guest personal ask guard -> open_login CTA
      const guestPersonal = await orchestrator.processAiQuery({ query: 'Какие у меня сегодня пары?', userId: 'guest-1' });
      assert.ok(guestPersonal.action_buttons.some(b => b.type === 'open_login'));

      // 4. Registered student faculty -> deanery resolution (445 -> ФВТ -> C_dekanat_FVT)
      const deanery = await orchestrator.processAiQuery({
        query: 'Где мой деканат?',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.ok(deanery.roomIds.includes('C_dekanat_FVT'));

      // 5. Subject room search strict cap <= 3 rooms (4 rooms in sample cache, max returned = 3)
      const subj = await orchestrator.processAiQuery({ query: 'Где проходит Вычислительная математика?', userId: 'guest-2' });
      assert.ok(subj.roomIds.length >= 1 && subj.roomIds.length <= 3, `Expected <= 3 subject rooms, got ${subj.roomIds.length}`);

      // 6. Lecturer schedule returns structured schedule_day card
      const lecSched = await orchestrator.processAiQuery({ query: 'Какие пары у Устюкова в среду?', userId: 'guest-2' });
      assert.ok(lecSched.ui_cards.some(c => c.type === 'schedule_day'));
      assert.equal(lecSched.entitySchedule?.name, 'Устюков Д.И.');

      // 7. WC highlight_category_floor map_action
      const wc = await orchestrator.processAiQuery({ query: 'Где ближайший тубзик на этом этаже?', currentFloor: 1, userId: 'guest-2' });
      assert.equal(wc.map_action.type, 'highlight_category_floor');
      assert.ok(wc.map_action.roomIds.length > 0);

      // 8. Custom Knowledge Base fact retrieval
      const kb = await orchestrator.processAiQuery({ query: 'Где есть кофейный автомат?', userId: 'guest-2' });
      assert.ok(kb.ui_cards.some(c => c.type === 'guide_excerpt' && c.excerpt.includes('перв') || c.excerpt.includes('1 этаже')));

      // 9. Common windows between 445 and 441
      const win = await orchestrator.processAiQuery({
        query: 'Общие окна с группой 441',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.ok(win.ui_cards.some(c => c.type === 'common_windows' && c.days.length > 0));

      // 10. Meal time calculation returns meal_feasibility card
      const meal = await orchestrator.processAiQuery({
        query: 'Успею ли поесть?',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.ok(meal.ui_cards.some(c => c.type === 'meal_feasibility'));

      // 11. Anti-hallucination refusal on unanswerable unknown campus fact
      const unknown = await orchestrator.processAiQuery({ query: 'Какой пароль от секретного бункера ректора?', userId: 'guest-2' });
      assert.ok(unknown.reply_text.includes('нет актуальной информации'));

      // 12. WC strict gender filtering & neutral clarification
      const maleWc = await orchestrator.processAiQuery({ query: 'дай мужские туалеты на этом этаже', currentFloor: 1, userId: 'guest-2' });
      assert.ok(maleWc.roomIds.length >= 1);
      for (const r of maleWc.rooms) {
        assert.ok(!/женск/i.test(r.name), `Male WC query must not include female WC: ${r.name}`);
      }
      const neutralWc = await orchestrator.processAiQuery({ query: 'Где туалет?', currentFloor: 1, userId: 'guest-2' });
      assert.ok(neutralWc.follow_up_chips.some(c => /мужск/i.test(c)) && neutralWc.follow_up_chips.some(c => /женск/i.test(c)));

      // 13. Named faculty deanery (ФРТ -> rektorat_7) even when user profile belongs to ФВТ, plus plural deaneries highlight
      const frtDeanery = await orchestrator.processAiQuery({
        query: 'Деканат факультета радиотехники и телекоммуникаций',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.equal(frtDeanery.roomIds[0], 'rektorat_7');

      const allDeaneries = await orchestrator.processAiQuery({ query: 'выдели деканаты', currentFloor: 1, userId: 'guest-2' });
      assert.equal(allDeaneries.map_action.type, 'highlight_category_floor');
      assert.ok(allDeaneries.roomIds.length >= 2);

      // 14. highlight_map_objects for rectorate, technical, kafedra, and department ("САПР ВС")
      const saprRooms = Object.keys(roomsMeta).filter(id => /сапр/i.test(roomsMeta[id]?.name || '')).slice(0, 4).map(roomId => ({ roomId }));
      const orchWithDepts = createAiOrchestrator({
        rootDir: path.join(__dirname, '..'),
        getRoomsMeta: () => roomsMeta,
        getCampusGraph: () => campusGraph,
        getScheduleCache: () => sampleScheduleCache,
        getCacheStatus: () => ({ ready: true, progress: 100 }),
        getScheduleIndex: () => ({
          departmentRoomsIndex: {
            'САПР ВС': { deptName: 'САПР ВС', ownedRooms: saprRooms.length ? saprRooms : [{ roomId: 'C_auditori_114' }] }
          }
        }),
        getMoscowClockNow: () => ({ nowMin: 10 * 60 + 5, timeStr: '10:05', todayDayName: 'Среда', todayISO: '2026-11-04' }),
        getAcademicWeekParity: () => ({ weekNumber: 10, type: 'знаменатель' }),
        computeFreeStatus: (id) => id === 'C_auditori_114' ? null : { untilText: 'до 15:10', noSchedule: false },
        computeBusyStatus: (id) => id === 'C_auditori_114' ? { subject: 'Вычислительная математика', untilText: 'до 11:30' } : null,
        findMatchingLecturers: (q) => /устюк/i.test(q) ? [{ name: 'Устюков Д.И.', department: 'ВМ' }] : (/скворц/i.test(q) ? [{ name: 'Скворцов С.В.', department: 'САПР ВС' }] : []),
        findMatchingGroups: (q) => /\b445\b/.test(q) ? [{ name: '445', faculty: 'ФВТ' }] : [],
        fetchCompleteEntitySchedule: async () => ({
          name: 'Скворцов С.В.',
          fullName: 'Скворцов Сергей Владимирович',
          department: 'САПР ВС',
          selectedWeek: { label: 'знаменатель (10 нед.)' },
          nowStatus: { status: 'free', title: 'Сейчас пар нет', details: 'Свободен' },
          days: [{
            dayName: 'Четверг',
            lessons: [{ time: '17:05–18:40', subject: 'Методы анализа', type: 'Лек.', roomId: 'C_auditori_403', roomShort: '403', group: '445' }]
          }]
        }),
        resolveLecturerMeta: (name) => /скворц/i.test(name || '') ? { department: 'САПР ВС' } : { department: 'ВМ' },
        buildGroupCheatSheet: () => null,
        userStore,
        getRoomScheduleShortName: (m) => m.shortName || m.classroom || m.name,
        getFormattedAvailableWeeks: () => [],
        RGRTU_BELL_SLOTS: bellSlots
      });

      const kafedraHl = await orchWithDepts.processAiQuery({ query: 'выдели кафедры на этом этаже', currentFloor: 1, userId: 'guest-2' });
      assert.equal(kafedraHl.map_action.type, 'highlight_category_floor');
      assert.ok(kafedraHl.map_action.roomIds.length > 0);

      const saprHl = await orchWithDepts.processAiQuery({ query: 'выдели аудитории кафедры сапр вс', currentFloor: 1, userId: 'guest-2' });
      assert.equal(saprHl.map_action.type, 'highlight_category_floor');
      assert.ok(saprHl.roomIds.length > 0);

      const lecByDeptHl = await orchWithDepts.processAiQuery({ query: 'выдели кафедру Скворцова', currentFloor: 1, userId: 'guest-2' });
      assert.equal(lecByDeptHl.map_action.type, 'highlight_category_floor');
      assert.ok(lecByDeptHl.roomIds.length > 0);

      const rectHl = await orchWithDepts.processAiQuery({ query: 'выдели ректорские помещения', currentFloor: 2, userId: 'guest-2' });
      assert.equal(rectHl.map_action.type, 'highlight_category_floor');
      assert.ok(!rectHl.map_action.roomIds.includes('rektorat_7'), 'Rectorate highlight should exclude deanery rektorat_7');

      const techHl = await orchWithDepts.processAiQuery({ query: 'выдели технические помещения', currentFloor: 1, userId: 'guest-2' });
      assert.equal(techHl.map_action.type, 'highlight_category_floor');
      assert.ok(techHl.map_action.roomIds.length > 0);

      // 15. find_lecturer_now only outputs active/next lesson room, not unrelated department labs
      const skvorcovNow = await orchWithDepts.processAiQuery({ query: 'Где сейчас Скворцов?', userId: 'guest-2' });
      assert.deepEqual(skvorcovNow.roomIds, ['C_auditori_403']);
      assert.ok(skvorcovNow.reply_text.includes('403'));

      // 16. Outlets honesty when approved markers exist vs when no approved markers exist + general site guide fallback
      const outletsWithMarkers = await orchestrator.processAiQuery({ query: 'Где аудитории с розетками и Wi-Fi?', userId: 'guest-2' });
      assert.ok(outletsWithMarkers.roomIds.length >= 1, 'With seeded approved markers it should find nearby free rooms');

      userStore.data.mapMarkers = [];
      const outletsHonest = await orchestrator.processAiQuery({ query: 'Где аудитории с розетками и Wi-Fi?', userId: 'guest-2' });
      assert.equal(outletsHonest.roomIds.length, 0);
      assert.ok(outletsHonest.reply_text.includes('нет одобренных'));

      const siteGuideGeneral = await orchestrator.processAiQuery({ query: 'Как пользоваться сайтом?', userId: 'guest-2' });
      assert.ok(siteGuideGeneral.ui_cards.some(c => c.type === 'guide_excerpt'));

      // 17. Enriched schedule_day card preserves group/lecturer/roomShort & non-sticky lecturer context
      assert.ok(lecSched.ui_cards[0].days[0].lessons[0].roomShort);
      assert.ok(lecSched.ui_cards[0].days[0].lessons[0].group);
      const sitLaptop = await orchestrator.processAiQuery({
        query: 'где сейчас можно сесть с ноутом поделать лабу',
        userId: 'guest-2',
        history: [
          { role: 'user', text: 'Какие пары у Устюкова?' },
          { role: 'assistant', text: 'Расписание Устюкова', entitySchedule: { type: 'lecturer', name: 'Устюков Д.И.' } }
        ]
      });
      assert.equal(sitLaptop.entitySchedule, null, 'Laptop study spot query must NOT stick to prior lecturer Устюков');
      assert.equal(sitLaptop.openFreePanel, true);

      // 18. Duplicate build_route button suppressed when room_list displays suggestedRoute
      assert.ok(meal.roomIds.length > 0);
      assert.ok(!meal.action_buttons.some(b => b.type === 'build_route'), 'Should not duplicate build_route button when room_list already renders inline Маршрут button');

      // 19. Expanded greetings & small talk ("хеллоу", "приветик", "дратути", "как дела")
      for (const greetWord of ['хеллоу', 'приветик', 'дратути', 'hello!', 'здарова']) {
        const gRes = await orchestrator.processAiQuery({ query: greetWord, userId: 'guest-2' });
        assert.ok(gRes.reply_text.includes('Привет'), `Greeting "${greetWord}" should return a friendly greeting`);
        assert.ok(!gRes.reply_text.includes('нет актуальной информации'), `Greeting "${greetWord}" must not fall through to refusal`);
      }
      const howRes = await orchestrator.processAiQuery({ query: 'как дела?', userId: 'guest-2' });
      assert.ok(howRes.reply_text.includes('норме'));

      // 20. Schedule slices: ranges ("вторник-четверг") and combinations ("понедельник и четверг")
      assert.deepEqual(
        orchestrator.resolveRequestedDays('расписание во вторник-четверг', 'Вторник', 'Среда', 'Четверг'),
        ['Вторник', 'Среда', 'Четверг']
      );
      assert.deepEqual(
        orchestrator.resolveRequestedDays('какие пары в понедельник и четверг', 'Вторник', 'Среда', 'Четверг'),
        ['Понедельник', 'Четверг']
      );
      const sliceSched = await orchestrator.processAiQuery({
        query: 'расписание 445 во вторник-четверг',
        userId: 'guest-2'
      });
      assert.ok(sliceSched.ui_cards.some(c => c.type === 'schedule_day'));
      assert.ok(sliceSched.reply_text.includes('Вторник–Четверг'));

      // 21. Whole-building highlight includes rooms across multiple floors so switching floors preserves highlight
      const hlFloors = new Set(kafedraHl.map_action.roomIds.map(id => roomsMeta[id]?.floor).filter(f => f != null));
      assert.ok(hlFloors.size >= 2, 'Category highlight should include matching rooms across multiple floors of the building');

      // 22. Morning lesson reminders for pair 1 (08:10) and pair 2 (09:55) with 1..15 min lead window
      const { findUpcomingLessonRemindersForUser } = require('./graph-utils.js');
      const remUser = { telegramId: 555111, notificationsEnabled: true, targetName: '445', notifiedSlots: [] };
      const remDays = [{
        dayName: 'Среда',
        date: '2026-11-04',
        lessons: [
          { time: '08:10–09:45', subject: 'Физика', type: 'Лек.', roomShort: '110' },
          { time: '09:55–11:30', subject: 'Математика', type: 'Прак.', roomShort: '114' }
        ]
      }];
      const rem1 = findUpcomingLessonRemindersForUser({
        user: remUser,
        days: remDays,
        todayISO: '2026-11-04',
        todayDayName: 'Среда',
        nowMin: 7 * 60 + 55 // 07:55 -> 15 min before 08:10
      });
      assert.equal(rem1.length, 1);
      assert.equal(rem1[0].minutesLeft, 15);
      assert.equal(rem1[0].lesson.subject, 'Физика');

      const rem2 = findUpcomingLessonRemindersForUser({
        user: { ...remUser, notifiedSlots: [rem1[0].slotKey] },
        days: remDays,
        todayISO: '2026-11-04',
        todayDayName: 'Среда',
        nowMin: 9 * 60 + 40 // 09:40 -> 15 min before 09:55
      });
      assert.equal(rem2.length, 1);
      assert.equal(rem2[0].minutesLeft, 15);
      assert.equal(rem2[0].lesson.subject, 'Математика');

      // 23. Telegram Rich HTML quotes support dash/asterisk bullets inside both > and **> quotes
      const { renderTelegramMarkdownToHtml } = require('./user-store.js');
      const richQuoteHtml = renderTelegramMarkdownToHtml('> - Первый *пункт*\n> * Второй `код`\n**> - Свернутая строка');
      assert.ok(richQuoteHtml.includes('<blockquote>• Первый <b>пункт</b>\n• Второй <code>код</code></blockquote>'));
      assert.ok(richQuoteHtml.includes('<blockquote expandable>• Свернутая строка</blockquote>'));

      // 24. Meal check after all classes finish must not invent a false 5-minute break
      const afterClassesOrch = createAiOrchestrator({
        rootDir: path.join(__dirname, '..'),
        getRoomsMeta: () => roomsMeta,
        getCampusGraph: () => campusGraph,
        getScheduleCache: () => sampleScheduleCache,
        getCacheStatus: () => ({ ready: true, progress: 100 }),
        getScheduleIndex: () => ({ departmentRoomsIndex: {} }),
        getMoscowClockNow: () => ({ nowMin: 15 * 60 + 20, timeStr: '15:20', todayDayName: 'Среда', todayISO: '2026-11-04' }),
        getAcademicWeekParity: () => ({ weekNumber: 10, type: 'знаменатель' }),
        computeFreeStatus: () => ({ untilText: 'до конца дня', noSchedule: false }),
        computeBusyStatus: () => null,
        findMatchingLecturers: () => [],
        findMatchingGroups: (q) => /\b445\b/.test(q) ? [{ name: '445', faculty: 'ФВТ' }] : [],
        fetchCompleteEntitySchedule: async () => ({
          name: '445',
          fullName: 'Группа 445',
          faculty: 'ФВТ',
          days: [{
            dayName: 'Среда',
            lessons: [
              { time: '08:10–09:45', subject: 'Вычислительная математика', type: 'Лек.', roomId: 'C_auditori_110', roomShort: '110' },
              { time: '11:40–13:15', subject: 'Операционные системы', type: 'Лек.', roomId: 'C_auditori_220', roomShort: '220' }
            ]
          }]
        }),
        resolveLecturerMeta: () => ({}),
        buildGroupCheatSheet: () => null,
        userStore,
        getRoomScheduleShortName: (m) => m.shortName || m.classroom || m.name,
        getFormattedAvailableWeeks: () => [],
        RGRTU_BELL_SLOTS: bellSlots
      });
      const mealDone = await afterClassesOrch.processAiQuery({
        query: 'Успею ли поесть?',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      const mealDoneCard = mealDone.ui_cards.find(c => c.type === 'meal_feasibility');
      assert.ok(mealDoneCard);
      assert.equal(mealDoneCard.hasMoreClassesToday, false);
      assert.equal(mealDoneCard.breakRemainingMin, null);
      assert.ok(!/Не успеть/i.test(mealDone.reply_text));

      // 25. Workload analysis ("Анализ нагрузки") is completely removed
      const workloadRes = await orchestrator.processAiQuery({
        query: 'Анализ нагрузки на сегодня',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.ok(!workloadRes.ui_cards.some(c => c.type === 'workload_summary'));

      // 26. Telegram Bot API 10.x Rich HTML renderer converts tables, collapse, footer, mark, lists, checklists, aside
      const {
        DEFAULT_BOT_TEMPLATES,
        renderTelegramMarkdownToRichHtml,
        renderTelegramPlainText
      } = require('./user-store.js');

      const sampleRichMd = [
        '### Заголовок раздела',
        '',
        'Обычный ==выделенный== H~{2}O и x^{2}',
        '',
        '| Параметр | Значение | Оценка |',
        '| :--- | :---: | ---: |',
        '| Первая | `08:10` | **ОК** |',
        '| Пустая |  |  |',
        '',
        ':::collapse open Раскрываемый блок',
        '- [x] Выполнено',
        '- [ ] Ожидает',
        '1. Шаг первый',
        ':::',
        '',
        '> Обычная цитата',
        '>>> Цитата по центру',
        '',
        ':::pullquote',
        'Первая строка выносной цитаты',
        'Вторая строка выносной цитаты',
        ':::',
        '',
        '[--Подпись в футере--]'
      ].join('\n');

      const richOut = renderTelegramMarkdownToRichHtml(sampleRichMd, {});
      assert.ok(richOut.includes('<h3>Заголовок раздела</h3>'));
      assert.ok(richOut.includes('<mark>выделенный</mark>'));
      assert.ok(richOut.includes('<sub>2</sub>'));
      assert.ok(richOut.includes('<sup>2</sup>'));
      assert.ok(richOut.includes('<table bordered striped compact>'));
      assert.ok(richOut.includes('<th align="center">Значение</th>'));
      assert.ok(richOut.includes('<th align="right">Оценка</th>'));
      assert.ok(!richOut.includes('Пустая'), 'Empty-value table rows should be pruned');
      assert.ok(richOut.includes('<details open><summary>Раскрываемый блок</summary>'));
      assert.ok(richOut.includes('<input type="checkbox" checked>Выполнено'));
      assert.ok(richOut.includes('<input type="checkbox">Ожидает'));
      assert.ok(richOut.includes('<ol><li>Шаг первый</li></ol>'));
      assert.ok(richOut.includes('<blockquote>Обычная цитата</blockquote><aside>Цитата по центру</aside>'));
      assert.ok(richOut.includes('<aside>Первая строка выносной цитаты<br>Вторая строка выносной цитаты</aside>'));
      assert.ok(richOut.includes('<footer>Подпись в футере</footer>'));
      assert.ok(!/&(laquo|raquo|bull|mdash);/.test(richOut), 'Must not emit forbidden named HTML entities for Rich HTML');

      // Ensure <td>/<th> never contain block-level tags
      const tdMatches = [...richOut.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)];
      assert.ok(tdMatches.length > 0);
      for (const m of tdMatches) {
        assert.ok(!/<(?:p|div|table|details|blockquote|ul|ol|h[1-6]|footer|aside)\b/i.test(m[1]), `Block tag forbidden inside table cell: ${m[1]}`);
      }

      // Plain text conversion preserves readable fallback
      const plainOut = renderTelegramPlainText(sampleRichMd, {});
      assert.ok(plainOut.includes('Заголовок раздела'));
      assert.ok(plainOut.includes('Первая — 08:10 — ОК'));

      // 27. Every DEFAULT_BOT_TEMPLATES item renders cleanly with sample variables and valid richHtml/html/text
      for (const tpl of Object.values(DEFAULT_BOT_TEMPLATES)) {
        const sampleVars = {
          webappUrl: 'https://radikmap.ai.studio/',
          scheduleUrl: 'https://radikmap.ai.studio/?view=schedule',
          roomUrl: 'https://radikmap.ai.studio/?room=c_f2_210'
        };
        for (const v of (tpl.variables || [])) {
          sampleVars[v.key] = v.sample || '';
        }
        const rendered = userStore.renderBotMessage(tpl.id, sampleVars);
        assert.ok(rendered.richHtml.length > 0, `Template ${tpl.id} must produce non-empty richHtml`);
        assert.ok(rendered.html.length > 0, `Template ${tpl.id} must produce non-empty fallback html`);
        assert.ok(rendered.text.length > 0, `Template ${tpl.id} must produce non-empty plain text`);
        assert.ok(!/\{\{[a-zA-Z0-9_]+\}\}/.test(rendered.richHtml), `Template ${tpl.id} left unreplaced {{...}} in richHtml`);
      }

      // Missing optional lesson reminder fields drop empty rows gracefully
      const lessonPartial = userStore.renderBotMessage('lesson_reminder', {
        minutesLeft: '12',
        typeTagEmoji: '📖',
        typeTag: 'Лек.',
        subject: 'Матан',
        time: '08:10–09:45',
        breakTime: '',
        room: '337',
        building: 'Главный корпус',
        floor: '3',
        lecturer: '',
        target: '546',
        roomUrl: 'https://radikmap.ai.studio/?room=337',
        scheduleUrl: 'https://radikmap.ai.studio/?view=schedule'
      });
      assert.ok(!lessonPartial.richHtml.includes('Перерыв'), 'Empty breakTime row must be pruned from lesson_reminder table');
      assert.ok(!lessonPartial.richHtml.includes('Преподаватель'), 'Empty lecturer row must be pruned from lesson_reminder table');
      assert.ok(lessonPartial.richHtml.includes('337'));

      // 28. bot.js Rich Messages builders, styled/copy_text buttons, group downgrade, AI formatter & sendRichOrFallback
      const botMod = require('../bot.js');
      const {
        buildInlineButtonObject,
        buildRichButtonRowsHtml,
        buildTelegramMarkupFromTemplateButtons,
        buildScheduleDaysRichHtml,
        buildFreeRoomsMarkdownTable,
        buildFreeRoomsViewPayload,
        groupDayLessonsByTimeSlot,
        formatAiPayloadForTelegram,
        sendRichOrFallback,
        editRichOrFallback,
        buildNextDayReminderVariables
      } = botMod;

      const copyBtnObj = buildInlineButtonObject({ text: '📋 Код', type: 'copy_text', value: '123456', style: 'primary' });
      assert.deepEqual(copyBtnObj, { text: '📋 Код', copy_text: { text: '123456' }, style: 'primary' });

      const groupBtnObj = buildInlineButtonObject({ text: '🗺 Карта', type: 'webapp', value: 'https://radikmap.ai.studio/', style: 'success' }, { chatType: 'group' });
      assert.deepEqual(groupBtnObj, { text: '🗺 Карта', url: 'https://radikmap.ai.studio/', style: 'success' });

      const btnRowsHtml = buildRichButtonRowsHtml([
        { text: '📋 Копировать', type: 'copy_text', value: '482910', style: 'primary' },
        { text: '🗺 Карта', type: 'webapp', value: 'https://radikmap.ai.studio/', style: 'success' }
      ]);
      assert.ok(btnRowsHtml.includes('<tg-button-row align="center">'));
      assert.ok(btnRowsHtml.includes('<tg-button type="copy_text" text="482910" style="primary">📋 Копировать</tg-button>'));
      assert.ok(btnRowsHtml.includes('<tg-button type="web_app" url="https://radikmap.ai.studio/" style="success">🗺 Карта</tg-button>'));

      // Verify subgroup merging into 1 slot & 2-column schedule table with break time in Время and classroom in Занятие
      const mergedSlots = groupDayLessonsByTimeSlot([
        { time: '08:10–09:45', subject: 'Интеллектуальные методы оптимизации', type: 'Лаб.', subgroup: 'п.г. 1', lecturer: 'проф. Скворцов С.В.', roomShort: '204а' },
        { time: '08:10–09:45', subject: 'Интеллектуальные методы оптимизации', type: 'Лаб.', subgroup: 'п.г. 2', lecturer: 'асс. Анисимов К.В.', roomShort: '204а' }
      ]);
      assert.equal(mergedSlots.length, 1, 'Two subgroups in the same time slot must merge into 1 pair');

      const schedRichHtml = buildScheduleDaysRichHtml([
        {
          dayName: 'Понедельник',
          date: '16.11',
          lessons: [
            { time: '08:10–09:45', subject: 'Интеллектуальные методы оптимизации', type: 'Лаб.', subgroup: 'п.г. 1', lecturer: 'проф. Скворцов С.В.', roomShort: '204а' },
            { time: '08:10–09:45', subject: 'Интеллектуальные методы оптимизации', type: 'Лаб.', subgroup: 'п.г. 2', lecturer: 'асс. Анисимов К.В.', roomShort: '204а' }
          ]
        },
        { dayName: 'Вторник', date: '17.11', lessons: [{ time: '09:55–11:30', subject: 'Математика', type: 'Прак.', roomShort: '214' }] }
      ], { title: 'Группа 546', subtitle: 'знаменатель' });
      assert.ok(schedRichHtml.includes('<blockquote><b>📅 Группа 546</b>'));
      assert.ok(schedRichHtml.includes('<details open><summary><b>Понедельник</b> · 16.11 <i>(1 пара)</i></summary>'));
      assert.ok(schedRichHtml.includes('<details><summary><b>Вторник</b> · 17.11 <i>(1 пара)</i></summary>'));
      assert.ok(schedRichHtml.includes('<table bordered striped compact><tr><th>Время</th><th>Занятие</th></tr>'));
      assert.ok(!schedRichHtml.includes('<br/>'), 'Rich HTML schedule must use <br> instead of <br/>');
      assert.ok(!schedRichHtml.includes('>Ауд.<'), 'Schedule table must not have a separate Ауд. column');
      assert.ok(schedRichHtml.includes('пер. 08:55–09:00'), 'Schedule table Waktu column must include break time');
      assert.ok(schedRichHtml.includes('ауд. 204а'), 'Classroom must be displayed inside the Занятие column');

      const freeMd = buildFreeRoomsMarkdownTable([
        { name: '210', floor: 2, untilText: 'до конца дня' },
        { name: '337', floor: 3, untilText: 'до 13:15' }
      ]);
      assert.ok(freeMd.includes('| Ауд. | Статус |'));
      assert.ok(!freeMd.includes('| Этаж |'), 'Free rooms table must not have an Этаж column');
      assert.ok(freeMd.includes('| *210* | ==до конца дня== |'));
      assert.ok(freeMd.includes('| *337* | `до 13:15` |'));

      // Verify 10-per-page pagination and floor filter buttons in buildFreeRoomsViewPayload
      const mockManyRooms = Array.from({ length: 15 }, (_, idx) => ({
        name: String(100 + idx),
        building: 'C',
        floor: idx < 8 ? 1 : 2,
        untilText: 'до конца дня'
      }));
      const freePage1 = buildFreeRoomsViewPayload({ free: mockManyRooms }, { floorFilter: 'all', page: 1 });
      assert.equal(freePage1.isEmpty, false);
      assert.equal(freePage1.variables.pageInfo, 'Стр. 1 из 2');
      const kbRows = freePage1.replyMarkup.reply_markup.inline_keyboard;
      assert.ok(kbRows.some(row => row.some(b => b.callback_data && b.callback_data.startsWith('free_nav:1:'))));
      assert.ok(kbRows.some(row => row.some(b => b.callback_data === 'free_nav:all:2')));

      const nextDayVars = buildNextDayReminderVariables({
        targetName: '546',
        dayName: 'Четверг',
        date: '19.11.2026',
        lessons: [
          { time: '08:10–09:45', type: 'Лаб.', subject: 'Базы данных', subgroup: 'п.г. 1', roomShort: '358', lecturer: 'Гринченко Н.Н.' },
          { time: '08:10–09:45', type: 'Лаб.', subject: 'Базы данных', subgroup: 'п.г. 2', roomShort: '358', lecturer: 'Гринченко Н.Н.' }
        ]
      });
      assert.equal(nextDayVars.lessonsCount, '1', 'Merged subgroups must count as 1 pair in nextDayVars');
      assert.ok(nextDayVars.lessonsList.includes('| Время | Занятие |'));
      assert.ok(!nextDayVars.lessonsList.includes('| Ауд. |'));
      assert.ok(nextDayVars.lessonsList.includes('пер. 08:55–09:00'));
      assert.ok(nextDayVars.lessonsList.includes('Базы данных'));

      const aiFormatted = formatAiPayloadForTelegram({
        reply_text: 'У вас сегодня **2 пары**.\n- Первая в `337`',
        ui_cards: [
          { type: 'meal_feasibility', verdictLabel: 'Успеваете', targetName: 'Столовая', floor: 1, breakRemainingMin: 20, roundTripWalkMin: 4, totalMeters: 160 }
        ],
        action_buttons: [
          { type: 'open_schedule', label: 'Расписание' },
          { type: 'build_route', toRoomId: 'C_canteen', label: 'Маршрут' }
        ]
      });
      assert.ok(aiFormatted.richHtml.includes('<ul><li>Первая в <code>337</code></li></ul>'));
      assert.ok(aiFormatted.richHtml.includes('<table bordered striped compact>'));
      assert.ok(aiFormatted.richHtml.includes('<mark><b>Успеваете</b></mark>'));
      assert.equal(aiFormatted.inlineButtons[0].style, 'primary');
      assert.equal(aiFormatted.inlineButtons[1].style, 'success');

      // Mock Telegram API spy verifying sendRichMessage + bottom inline_keyboard buttons + HTML fallback
      const apiCalls = [];
      const mockTelegram = {
        async callApi(method, params) {
          apiCalls.push({ kind: 'callApi', method, params });
          return { message_id: 99 };
        },
        async sendMessage(chatId, text, extra) {
          apiCalls.push({ kind: 'sendMessage', chatId, text, extra });
          return { message_id: 100 };
        },
        async editMessageText(chatId, messageId, inlineId, text, extra) {
          apiCalls.push({ kind: 'editMessageText', chatId, messageId, text, extra });
          return { message_id: messageId };
        }
      };

      const startRendered = userStore.renderBotMessage('start_welcome', {
        name: 'Роман',
        webappUrl: 'https://radikmap.ai.studio/',
        scheduleUrl: 'https://radikmap.ai.studio/?view=schedule'
      });
      assert.ok(!startRendered.richHtml.includes('Код быстрого входа'));
      await sendRichOrFallback(mockTelegram, 12345, {
        richHtml: startRendered.richHtml,
        html: startRendered.html,
        plain: startRendered.text,
        inlineButtons: startRendered.buttons,
        buttonMode: 'inline',
        buttonsPerRow: 1
      });
      assert.equal(apiCalls.length, 1);
      assert.equal(apiCalls[0].method, 'sendRichMessage');
      assert.equal(apiCalls[0].params.chat_id, 12345);
      assert.ok(apiCalls[0].params.rich_message.html.includes('<h3>👋 Добро пожаловать в RadikMap, Роман!</h3>'));
      assert.ok(apiCalls[0].params.rich_message.html.includes('<blockquote>'));
      assert.ok(Array.isArray(apiCalls[0].params.reply_markup.inline_keyboard));
      assert.equal(apiCalls[0].params.reply_markup.inline_keyboard[0][0].web_app.url, 'https://radikmap.ai.studio/');

      await editRichOrFallback(mockTelegram, 12345, 99, {
        richHtml: '<h3>🟢 Готово</h3><table bordered striped compact><tr><th>Ауд.</th></tr><tr><td>337</td></tr></table>',
        html: '<b>Готово</b>',
        plain: 'Готово',
        inlineButtons: [{ text: '🗺 Карта', type: 'webapp', value: 'https://radikmap.ai.studio/', style: 'success' }]
      });
      assert.equal(apiCalls[1].method, 'editMessageText');
      assert.ok(apiCalls[1].params.rich_message.html.includes('<table bordered striped compact>'));
      assert.equal(apiCalls[1].params.reply_markup.inline_keyboard[0][0].style, 'success');

      // Verify every template produces zero <br/> in richHtml and clean legacy HTML for next_day_reminder
      for (const tpl of Object.values(DEFAULT_BOT_TEMPLATES)) {
        const sv = { webappUrl: 'https://radikmap.ai.studio/', scheduleUrl: 'https://radikmap.ai.studio/?view=schedule', roomUrl: 'https://radikmap.ai.studio/?room=204a' };
        for (const v of (tpl.variables || [])) sv[v.key] = v.sample || '';
        const ren = userStore.renderBotMessage(tpl.id, sv);
        assert.ok(!/<br\s*\/>/i.test(ren.richHtml), `Template ${tpl.id} must NOT emit <br/> in richHtml`);
      }
      const nextDayRendered = userStore.renderBotMessage('next_day_reminder', nextDayVars);
      assert.ok(!/<br\s*\/>/i.test(nextDayRendered.richHtml), 'next_day_reminder richHtml must not contain <br/>');
      assert.ok(!/&lt;br/i.test(nextDayRendered.html), 'next_day_reminder legacy HTML must not leak &lt;br');
      assert.ok(!/\[--/.test(nextDayRendered.html), 'next_day_reminder legacy HTML must not leak [--');
      assert.ok(!/\*Базы данных\*/.test(nextDayRendered.html), 'next_day_reminder legacy HTML must not leak raw *...* markdown');
      assert.ok(nextDayRendered.html.includes('<b>ауд. 358</b>'), 'next_day_reminder legacy HTML must render bold room');

      // Verify automatic fallback & progressive retries in sendRichOrFallback / editRichOrFallback
      const fallbackCalls = [];
      const failingRichTelegram = {
        async callApi() { throw new Error('400 Bad Request: method sendRichMessage not found'); },
        async sendMessage(chatId, text, extra) {
          fallbackCalls.push({ chatId, text, extra });
          return { message_id: 201 };
        }
      };
      await sendRichOrFallback(failingRichTelegram, 54321, {
        richHtml: '<h3>Тест</h3>',
        html: '<b>Тест</b>',
        plain: 'Тест',
        inlineButtons: [{ text: 'OK', type: 'callback', value: 'ok' }]
      });
      assert.equal(fallbackCalls.length, 1);
      assert.equal(fallbackCalls[0].extra.parse_mode, 'HTML');
      assert.equal(fallbackCalls[0].text, '<b>Тест</b>');

      // Style rejection must retry sendRichMessage WITHOUT style instead of abandoning Rich Messages
      const styleRetryCalls = [];
      const styleStrictTelegram = {
        async callApi(method, params) {
          styleRetryCalls.push({ method, params });
          const hasStyle = params.reply_markup?.inline_keyboard?.some(r => r.some(b => b.style));
          if (hasStyle) throw new Error('400 Bad Request: BUTTON_STYLE_INVALID');
          return { message_id: 301 };
        },
        async sendMessage() { throw new Error('Should not drop to sendMessage when style-strip sendRichMessage succeeds'); }
      };
      await sendRichOrFallback(styleStrictTelegram, 77777, {
        richHtml: '<h3>Профиль</h3>',
        html: '<b>Профиль</b>',
        plain: 'Профиль',
        inlineButtons: [{ text: '🗺 Карта', type: 'webapp', value: 'https://radikmap.ai.studio/', style: 'primary' }]
      });
      assert.equal(styleRetryCalls.length, 2);
      assert.equal(styleRetryCalls[1].method, 'sendRichMessage');
      assert.equal(styleRetryCalls[1].params.reply_markup.inline_keyboard[0][0].style, undefined);

      // HTML complex tag rejection must retry sendRichMessage with simplified safe Rich HTML
      const simpleRetryCalls = [];
      const strictRichHtmlTelegram = {
        async callApi(method, params) {
          simpleRetryCalls.push({ method, params });
          if (params.rich_message.html.includes('<table')) {
            throw new Error('400 Bad Request: unsupported HTML tag');
          }
          return { message_id: 401 };
        },
        async sendMessage() { throw new Error('Should not drop to sendMessage when simple sendRichMessage succeeds'); }
      };
      await sendRichOrFallback(strictRichHtmlTelegram, 88888, {
        richHtml: '<h3>Таблица</h3><table bordered striped compact><tr><th>Колонка</th></tr><tr><td>Значение</td></tr></table>',
        html: '<b>Таблица</b>',
        plain: 'Таблица'
      });
      assert.equal(simpleRetryCalls.length, 2);
      assert.equal(simpleRetryCalls[1].method, 'sendRichMessage');
      assert.ok(simpleRetryCalls[1].params.rich_message.html.includes('<blockquote>'));

      // editRichOrFallback retries without style before falling back to HTML
      const editRetryCalls = [];
      const editStyleStrictTelegram = {
        async callApi(method, params) {
          editRetryCalls.push({ method, params });
          const hasStyle = params.reply_markup?.inline_keyboard?.some(r => r.some(b => b.style));
          if (hasStyle) throw new Error('400 Bad Request: BUTTON_STYLE_INVALID');
          return { message_id: 99 };
        }
      };
      await editRichOrFallback(editStyleStrictTelegram, 99999, 99, {
        richHtml: '<p>Обновлено</p>',
        html: 'Обновлено',
        plain: 'Обновлено',
        inlineButtons: [{ text: '🗺 Карта', type: 'webapp', value: 'https://radikmap.ai.studio/', style: 'success' }]
      });
      assert.equal(editRetryCalls.length, 2);
      assert.equal(editRetryCalls[1].params.reply_markup.inline_keyboard[0][0].style, undefined);

      assert.ok(buildTelegramMarkupFromTemplateButtons([{ text: 'Копировать', type: 'copy_text', value: '999999', style: 'primary' }]).reply_markup.inline_keyboard[0][0].copy_text.text === '999999');

      // 29. Schedule time normalization (7th pair 18:50–20:15 -> 18:45–20:10, 8th pair 20:25–21:50) & relative days ("послезавтра", "вчера", "позавчера", "через 2 дня")
      const { normalizeScheduleTimeSlot } = require('./graph-utils.js');
      assert.equal(normalizeScheduleTimeSlot('18:50–20:15'), '18:45–20:10');
      assert.equal(normalizeScheduleTimeSlot('18:50 - 20:15'), '18:45–20:10');
      assert.equal(normalizeScheduleTimeSlot('20:20–21:45'), '20:25–21:50');
      assert.equal(normalizeScheduleTimeSlot('20:25–21:50'), '20:25–21:50');
      assert.equal(normalizeScheduleTimeSlot('8:10-9:45'), '08:10–09:45');

      // Relative days when today = Вторник, tomorrow = Среда
      assert.deepEqual(
        orchestrator.resolveRequestedDays('какие пары послезавтра', 'Вторник', 'Среда', 'Четверг'),
        ['Четверг']
      );
      assert.deepEqual(
        orchestrator.resolveRequestedDays('расписание вчера', 'Вторник', 'Среда', 'Четверг'),
        ['Понедельник']
      );
      assert.deepEqual(
        orchestrator.resolveRequestedDays('расписание позавчера', 'Среда', 'Четверг', 'Пятница'),
        ['Понедельник']
      );
      assert.deepEqual(
        orchestrator.resolveRequestedDays('какие пары через 2 дня', 'Вторник', 'Среда', 'Четверг'),
        ['Четверг']
      );

      const poslezavtraRes = await orchestrator.processAiQuery({
        query: 'какие пары послезавтра',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.ok(poslezavtraRes.ui_cards.some(c => c.type === 'schedule_day'), 'Query "какие пары послезавтра" must return schedule_day card');
      assert.ok(poslezavtraRes.reply_text.includes('Пятница') || poslezavtraRes.ui_cards[0].subtitle.includes('Пятница'));

      // 30. Zero-latency optimizations: UserStore zero-write upsertUser, bot.js internalApi + shouldSyncTelegramUserPatch, and <5ms sync AI fast-path
      const createdU = userStore.upsertUser('tg_777001', {
        telegramId: 777001,
        firstName: 'Роман',
        username: 'roman_dev'
      });
      const initialUpdatedAt = createdU.updatedAt;
      const prevSaveCalls = { count: 0 };
      const origSave = userStore.save.bind(userStore);
      userStore.save = () => { prevSaveCalls.count++; return origSave(); };
      try {
        const unchangedU = userStore.upsertUser('tg_777001', {
          telegramId: 777001,
          firstName: 'Роман',
          username: 'roman_dev'
        });
        assert.equal(prevSaveCalls.count, 0, 'Unchanged upsertUser must NOT trigger save()');
        assert.equal(unchangedU.updatedAt, initialUpdatedAt, 'Unchanged upsertUser must preserve updatedAt');

        userStore.upsertUser('tg_777001', { firstName: 'Роман Сергеевич' });
        assert.equal(prevSaveCalls.count, 1, 'Changed firstName must trigger save()');
      } finally {
        userStore.save = origSave;
      }

      assert.equal(botMod.shouldSyncTelegramUserPatch({ firstName: 'Роман', username: 'roman_dev' }, { id: 1, first_name: 'Роман', username: 'roman_dev' }), false);
      assert.equal(botMod.shouldSyncTelegramUserPatch({ firstName: 'Роман', username: 'roman_dev' }, { id: 1, first_name: 'Иван', username: 'roman_dev' }), true);
      assert.equal(botMod.shouldSyncTelegramUserPatch(null, { id: 1, first_name: 'Роман' }), true);

      // bot.js internalApi avoids HTTP loopback for free rooms & entity schedule
      let internalFreeCalled = 0;
      let internalSchedCalled = 0;
      botMod.setBotInternalApi({
        getFreeRoomsSnapshot: () => {
          internalFreeCalled++;
          return { ready: true, payload: { free: [{ name: '337', building: 'C', floor: 3, untilText: 'до конца дня' }] } };
        },
        getEntitySchedule: async (t, n) => {
          internalSchedCalled++;
          return { name: n, fullName: `Группа ${n}`, days: [] };
        }
      });
      const internalFreeRes = await botMod.fetchFreeRoomsCached();
      assert.equal(internalFreeRes.status, 200);
      assert.equal(internalFreeRes.data.free[0].name, '337');
      assert.equal(internalFreeCalled, 1);
      const internalSchedRes = await botMod.fetchEntityScheduleCached('group', '546-test-fast');
      assert.equal(internalSchedRes.name, '546-test-fast');
      assert.equal(internalSchedCalled, 1);
      botMod.setBotInternalApi(null);

      // AI orchestrator resolves common single-intent campus queries via local-fast-path even when GEMINI_API_KEY is set, and uses 0ms sync cache
      let asyncFetchCalled = 0;
      const syncFirstOrch = createAiOrchestrator({
        rootDir: path.join(__dirname, '..'),
        getRoomsMeta: () => roomsMeta,
        getCampusGraph: () => campusGraph,
        getScheduleCache: () => sampleScheduleCache,
        getCacheStatus: () => ({ ready: true, progress: 100 }),
        getScheduleIndex: () => ({ departmentRoomsIndex: {} }),
        getMoscowClockNow: () => ({ nowMin: 10 * 60 + 5, timeStr: '10:05', todayDayName: 'Среда', todayISO: '2026-11-04' }),
        getAcademicWeekParity: () => ({ weekNumber: 10, type: 'знаменатель' }),
        computeFreeStatus: () => ({ untilText: 'до 15:10', noSchedule: false }),
        computeBusyStatus: () => null,
        findMatchingLecturers: (q) => /устюк/i.test(q) ? [{ name: 'Устюков Д.И.', department: 'ВМ' }] : [],
        findMatchingGroups: (q) => /\b445\b/.test(q) ? [{ name: '445', faculty: 'ФВТ' }] : [],
        getCachedEntityScheduleFast: (type, obj) => {
          if (type === 'group' && obj.name === '445') {
            return {
              name: '445',
              fullName: 'Группа 445',
              faculty: 'ФВТ',
              selectedWeek: { label: 'знаменатель' },
              days: [{ dayName: 'Среда', lessons: [{ time: '08:10–09:45', subject: 'Математика', type: 'Лек.', roomId: 'C_auditori_110', roomShort: '110' }] }]
            };
          }
          return null;
        },
        fetchCompleteEntitySchedule: async () => {
          asyncFetchCalled++;
          return {
            name: 'Устюков Д.И.',
            fullName: 'Устюков Дмитрий Игоревич',
            days: [{ dayName: 'Среда', lessons: [{ time: '09:55–11:30', subject: 'Математика', roomId: 'C_auditori_114', roomShort: '114' }] }]
          };
        },
        resolveLecturerMeta: () => ({ department: 'ВМ' }),
        buildGroupCheatSheet: () => null,
        userStore,
        getRoomScheduleShortName: (m) => m.shortName || m.classroom || m.name,
        getFormattedAvailableWeeks: () => [],
        RGRTU_BELL_SLOTS: bellSlots
      });

      process.env.GEMINI_API_KEY = 'fake-key-for-fastpath-test';
      const syncFastRes = await syncFirstOrch.processAiQuery({
        query: 'Где ближайший туалет?',
        userId: 'u-fvt',
        clientProfile: { role: 'student', targetName: '445', telegramLinked: true }
      });
      assert.equal(syncFastRes.modelUsed, 'local-fast-path');
      assert.equal(asyncFetchCalled, 0, 'Sync cached schedule + POI fast-path must NOT invoke async fetch or Gemini');
      assert.ok(syncFastRes.roomIds.length > 0);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }

    // 31. Telegram short-term AI conversation memory (10 min TTL, >= 3 exchanges), identical payload builder & multi-turn orchestrator follow-ups
    const botMod = require('../bot');
    const chatA = 9001001;
    const userA = 7001001;
    botMod.clearTelegramAiHistory(chatA, userA);

    const tStart = 1_700_000_000_000;
    botMod.appendTelegramAiTurn(chatA, userA, {
      query: 'привет',
      data: { reply_text: 'Привет! Чем помочь?' }
    }, tStart);
    botMod.appendTelegramAiTurn(chatA, userA, {
      query: 'какие пары завтра у Иванова',
      data: {
        reply_text: 'Иванов И.И.: нашёл 1 пару.',
        entitySchedule: { type: 'lecturer', name: 'Иванов И.И.' },
        roomIds: ['C_auditori_109']
      }
    }, tStart + 10_000);
    botMod.appendTelegramAiTurn(chatA, userA, {
      query: 'а послезавтра?',
      data: {
        reply_text: 'Иванов И.И.: 2 пары.',
        entitySchedule: { type: 'lecturer', name: 'Иванов И.И.' },
        roomIds: ['C_auditori_109']
      }
    }, tStart + 20_000);

    const hAlive = botMod.getTelegramAiHistory(chatA, userA, tStart + 5 * 60 * 1000);
    assert.equal(hAlive.length, 6, 'Keeps 3 recent user+assistant exchanges within 10 minutes');
    assert.deepEqual(hAlive[3].entitySchedule, { type: 'lecturer', name: 'Иванов И.И.' });
    assert.deepEqual(hAlive[3].roomIds, ['C_auditori_109']);

    const payloadParity = botMod.buildTelegramAiPayload({
      text: 'а в пятницу?',
      chatId: chatA,
      from: { id: userA, first_name: 'Роман', username: 'rom' },
      storedUser: { id: 'web_u_1', role: 'student', targetName: '445', firstName: 'Роман', username: 'rom' },
      history: hAlive
    });
    assert.equal(payloadParity.userId, 'web_u_1');
    assert.equal(payloadParity.clientProfile.targetName, '445');
    assert.equal(payloadParity.clientProfile.telegramLinked, true);
    assert.equal(payloadParity.gps.building, 'C');
    assert.equal(payloadParity.history.length, 6);

    const hExpired = botMod.getTelegramAiHistory(chatA, userA, tStart + 20_000 + 10 * 60 * 1000 + 1);
    assert.equal(hExpired.length, 0, 'Clears session history cleanly after 10-minute idle TTL');
    botMod.clearTelegramAiHistory(chatA, userA);

    // Multi-turn follow-up + subgroup pairsCount verification inside orchestrator
    const tmpUsers2 = path.join(os.tmpdir(), `radikmap-ai-parity-${Date.now()}.json`);
    const userStore2 = new UserStore(tmpUsers2);
    await userStore2.init();
    userStore2.upsertUser('web_u_1', {
      role: 'student',
      targetName: '546',
      firstName: 'Роман',
      telegramId: userA
    });
    const moscowNow2 = (() => {
      const shifted = new Date(Date.now() + 3 * 3600 * 1000);
      const dayIdx = (shifted.getUTCDay() + 6) % 7;
      const daysList = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
      return {
        todayName: daysList[dayIdx],
        tomorrowName: daysList[(dayIdx + 1) % 7],
        dayAfterName: daysList[(dayIdx + 2) % 7]
      };
    })();
    const mockWeeks = [
      { value: 'w1', label: '16.11.2026 - знаменатель', rawLabel: '16.11.2026 - знаменатель', isDefault: true },
      { value: 'w2', label: '23.11.2026 - числитель', rawLabel: '23.11.2026 - числитель', isDefault: false }
    ];
    const mockSchedules2 = {
      'group:546:': {
        entityType: 'group',
        name: '546',
        fullName: '546',
        selectedWeek: mockWeeks[0],
        days: [
          {
            dayName: moscowNow2.tomorrowName,
            date: '2026-11-19',
            lessons: [
              { time: '08:10-09:45', subject: 'ИМО', type: 'Лаб.', subgroup: 'п.г. 1', lecturer: 'Скворцов С.В.', roomId: 'C_auditori_109', roomShort: '109' },
              { time: '08:10-09:45', subject: 'ИМО', type: 'Лаб.', subgroup: 'п.г. 2', lecturer: 'Анисимов К.В.', roomId: 'C_auditori_109', roomShort: '109' }
            ]
          },
          {
            dayName: moscowNow2.dayAfterName,
            date: '2026-11-20',
            lessons: [
              { time: '09:55-11:30', subject: 'Вышмат', type: 'Лек.', roomId: 'C_auditori_109', roomShort: '109' }
            ]
          }
        ]
      },
      'lecturer:Скворцов С.В.:': {
        entityType: 'lecturer',
        name: 'Скворцов С.В.',
        fullName: 'проф. Скворцов С.В.',
        selectedWeek: mockWeeks[0],
        days: [
          {
            dayName: moscowNow2.tomorrowName,
            date: '2026-11-19',
            lessons: [{ time: '08:10-09:45', subject: 'ИМО', group: '546', roomId: 'C_auditori_109', roomShort: '109' }]
          },
          {
            dayName: moscowNow2.dayAfterName,
            date: '2026-11-20',
            lessons: [{ time: '11:40-13:15', subject: 'ИМО', group: '546', roomId: 'C_auditori_109', roomShort: '109' }]
          }
        ]
      },
      'lecturer:Скворцов С.В.:w2': {
        entityType: 'lecturer',
        name: 'Скворцов С.В.',
        fullName: 'проф. Скворцов С.В.',
        selectedWeek: mockWeeks[1],
        days: [
          {
            dayName: 'Понедельник',
            date: '2026-11-23',
            lessons: [{ time: '09:55-11:30', subject: 'Алгоритмы', group: '546', roomId: 'C_auditori_109', roomShort: '109' }]
          }
        ]
      }
    };
    const parityOrch = createAiOrchestrator({
      rootDir: path.join(__dirname, '..'),
      getRoomsMeta: () => ({
        C_auditori_109: { name: 'Ауд. 109', shortName: '109', floor: 1, building: 'C', classroom: true },
        C_entrance_main: { name: 'Главный вход', shortName: 'Вход', floor: 1, building: 'C', type: 'entrance' }
      }),
      getCampusGraph: () => ({
        nodes: {
          n1: { id: 'n1', floor: 1, building: 'C', x: 100, y: 100, roomId: 'C_entrance_main' },
          n2: { id: 'n2', floor: 1, building: 'C', x: 150, y: 100, roomId: 'C_auditori_109' }
        },
        edges: [{ from: 'n1', to: 'n2', weight: 50 }]
      }),
      getScheduleCache: () => ({}),
      getScheduleIndex: () => ({
        groups: new Map([['546', { name: '546', facultyCode: 'ФВТ', url: 'g546' }]]),
        lecturers: new Map([['СКВОРЦОВ С.В.', { name: 'Скворцов С.В.', department: 'ЭВМ', url: 'l1' }]]),
        departmentRoomsIndex: {}
      }),
      getCacheStatus: () => ({ ready: true, progress: '100%' }),
      getMoscowClockNow: () => ({ nowMin: 10 * 60 + 5, timeStr: '10:05', todayDayName: moscowNow2.todayName, todayISO: '2026-11-18' }),
      getAcademicWeekParity: () => ({ weekNumber: 12, type: 'знаменатель' }),
      computeFreeStatus: () => ({ untilText: 'до конца дня' }),
      computeBusyStatus: () => null,
      findMatchingGroups: (q) => /546/.test(q) ? [{ name: '546', facultyCode: 'ФВТ', url: 'g546' }] : [],
      findMatchingLecturers: (q) => /скворцов/i.test(q) ? [{ name: 'Скворцов С.В.', department: 'ЭВМ', url: 'l1' }] : [],
      resolveLecturerMeta: () => ({ department: 'ЭВМ' }),
      getCachedEntityScheduleFast: (t, obj, dateParam) => mockSchedules2[`${t}:${obj.name}:${dateParam || ''}`] || (dateParam === 'w1' ? mockSchedules2[`${t}:${obj.name}:`] : null) || null,
      fetchCompleteEntitySchedule: async (t, obj, dateParam) => mockSchedules2[`${t}:${obj.name}:${dateParam || ''}`] || (dateParam === 'w1' ? mockSchedules2[`${t}:${obj.name}:`] : null) || null,
      buildGroupCheatSheet: () => null,
      userStore: userStore2,
      getRoomScheduleShortName: (m) => m.shortName || m.name,
      getFormattedAvailableWeeks: () => mockWeeks,
      RGRTU_BELL_SLOTS: [
        { num: 1, start: '08:10', end: '09:45', startMin: 490, endMin: 585 },
        { num: 2, start: '09:55', end: '11:30', startMin: 595, endMin: 690 },
        { num: 3, start: '11:40', end: '13:15', startMin: 700, endMin: 795 }
      ]
    });
    try {
      const rSub = await parityOrch.processAiQuery({
        query: 'какое у меня завтра расписание',
        userId: 'web_u_1'
      });
      assert.ok(rSub.reply_text.includes('1 пара'), `Subgroups in one slot must count as 1 pair, got: ${rSub.reply_text}`);

      const r1 = await parityOrch.processAiQuery({
        query: 'какие пары завтра у Скворцова',
        userId: 'web_u_1'
      });
      assert.deepEqual(r1.entitySchedule, { type: 'lecturer', name: 'Скворцов С.В.' });
      const hist1 = botMod.appendTelegramAiTurn(chatA, userA, { query: 'какие пары завтра у Скворцова', data: r1 });

      const r2 = await parityOrch.processAiQuery({
        query: 'а послезавтра?',
        userId: 'web_u_1',
        history: hist1
      });
      assert.ok(r2.reply_text.includes('Скворцов'), `Follow-up "а послезавтра?" should preserve lecturer context, got: ${r2.reply_text}`);
      assert.equal(r2.ui_cards[0].days[0].lessons[0].subject, 'ИМО');
      const hist2 = botMod.appendTelegramAiTurn(chatA, userA, { query: 'а послезавтра?', data: r2 });

      const r3 = await parityOrch.processAiQuery({
        query: 'а на следующей неделе?',
        userId: 'web_u_1',
        history: hist2
      });
      assert.ok(r3.reply_text.includes('Скворцов') && r3.reply_text.includes('числитель'), `Follow-up "а на следующей неделе?" should keep lecturer & switch week, got: ${r3.reply_text}`);

      const r4 = await parityOrch.processAiQuery({
        query: 'а какие аудитории сейчас свободны?',
        userId: 'web_u_1',
        history: hist2
      });
      assert.equal(r4.openFreePanel, true, 'Free rooms query must NOT be hijacked by lecturer history');

      botMod.clearTelegramAiHistory(chatA, userA);

      // Verify profileUrl, freeUrl, lowercase notifStatus, and testMessageTemplateCache preservation on toggle_notif
      const profileRendered = userStore2.renderBotMessage('profile_card', {
        name: 'Роман',
        role: 'Студент',
        target: '546',
        notifStatus: 'включены ✅',
        webappUrl: 'https://radikmap.ai.studio/',
        profileUrl: 'https://radikmap.ai.studio/?view=profile',
        scheduleUrl: 'https://radikmap.ai.studio/?view=schedule&type=group&name=546'
      });
      assert.ok(profileRendered.richHtml.includes('включены ✅'), 'profile_card must render lowercase notifStatus');
      assert.ok(profileRendered.buttons.some(b => b.value === 'https://radikmap.ai.studio/?view=profile'), 'profile_card button must deep-link to ?view=profile');

      botMod.registerTestMessageTemplate(777, 888, {
        templateId: 'profile_card',
        markdownText: '### Твой профиль, {{name}}\n\n| *{{role}} {{target}}* |\n| :--- |\n| Напоминания (за сутки и за 15 минут) *{{notifStatus}}* |\n\n>>> Сменить учебную группу или преподавателя можно на сайте в меню профиля.',
        customButtons: [
          { text: 'Вкл/Выкл уведомления', type: 'callback', style: '', value: 'toggle_notif' },
          { text: 'Открыть (Профиль)', type: 'webapp', style: '', value: '{{profileUrl}}' }
        ],
        buttonMode: 'inline',
        buttonsPerRow: 1
      });
      const cachedSnap = botMod.getTestMessageTemplate(777, 888);
      assert.ok(cachedSnap, 'Test message snapshot must be cached by chatId:messageId');
      assert.ok(cachedSnap.markdownText.includes('| *{{role}} {{target}}* |'), 'Cached snapshot must preserve custom 1-column table');
      assert.equal(cachedSnap.customButtons[0].style, '', 'Cached snapshot must preserve non-primary button style');
    } finally {
      if (fs.existsSync(tmpUsers2)) fs.unlinkSync(tmpUsers2);
    }
  });
});

