const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { UserStore } = require('./user-store.js');
const { buildGroupCheatSheet } = require('./graph-utils.js');
const {
  AI_MODEL_NAME,
  AI_MODEL_CHAIN,
  normalizeLessonTypeFilter,
  isAnalyticalOrComplexQuery,
  createAiOrchestrator
} = require('./ai-orchestrator.js');
const {
  getTelegramAiHistory,
  appendTelegramAiTurn,
  clearTelegramAiHistory,
  registerTelegramAiFollowUp,
  resolveTelegramAiFollowUp,
  extractGroupAiQuestion
} = require('../src/bot/ai-session.js');
const { createBotFormatters } = require('../src/bot/formatters.js');

function createTestEnv({ genAiClient = null } = {}) {
  const tmpUsers = path.join(os.tmpdir(), `radikmap-stage4-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const roomsMeta = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'rooms.json'), 'utf8'));
  const campusGraph = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'graph.json'), 'utf8'));
  const userStore = new UserStore(tmpUsers);

  userStore.saveKnowledgeBase({
    siteGuide: [
      '## Построение маршрута 2D и 2.5D',
      'Нажмите на кнопку Маршрут и выберите Откуда и Куда. Доступна 2.5D визуализация между этажами.',
      '',
      '## Офлайн-доступ',
      'Откройте карту один раз с интернетом, чтобы планы этажей работали без сети.'
    ].join('\n'),
    customFacts: [
      {
        id: 'f-cafe',
        title: 'Кофейный автомат в холле',
        keywords: 'кофе автомат кипяток',
        answer: 'Круглосуточный кофейный автомат работает на 1 этаже у главного входа.'
      },
      {
        id: 'f-lib',
        title: 'Читальный зал и библиотека',
        keywords: 'библиотека книги',
        content: 'Научная библиотека открыта пн-пт 09:00-18:00.'
      }
    ]
  });

  userStore.upsertUser('u-546', {
    telegramId: 900100200,
    isTelegramLinked: true,
    role: 'student',
    targetName: '546',
    firstName: 'Роман'
  });

  const bellSlots = [
    { num: 1, start: '08:10', end: '09:45', startMin: 490, endMin: 585 },
    { num: 2, start: '09:55', end: '11:30', startMin: 595, endMin: 690 },
    { num: 3, start: '11:40', end: '13:15', startMin: 700, endMin: 795 },
    { num: 4, start: '13:35', end: '15:10', startMin: 815, endMin: 910 },
    { num: 5, start: '15:20', end: '16:55', startMin: 920, endMin: 1015 },
    { num: 6, start: '17:05', end: '18:40', startMin: 1025, endMin: 1120 }
  ];

  const weeks = [
    { value: '2026-11-02', label: '02.11.2026 · числитель', rawLabel: 'числитель', isDefault: true },
    { value: '2026-11-09', label: '09.11.2026 · знаменатель', rawLabel: 'знаменатель', isDefault: false },
    { value: '2026-11-16', label: '16.11.2026 · числитель', rawLabel: 'числитель', isDefault: false }
  ];

  const scheduleIndex = {
    lecturers: new Map([
      ['скворцов с.в.', { name: 'Скворцов С.В.', fullName: 'Скворцов Сергей Владимирович', department: 'САПР ВС' }],
      ['хрипунов ю.в.', { name: 'Хрипунов Ю.В.', fullName: 'Хрипунов Юрий Викторович', department: 'САПР ВС' }],
      ['костров б.в.', { name: 'Костров Б.В.', fullName: 'Костров Борис Васильевич', department: 'ЭВМ' }]
    ]),
    departmentRoomsIndex: {
      'САПР ВС': { deptName: 'САПР ВС', ownedRooms: [{ roomId: 'C_auditori_403' }, { roomId: 'C_auditori_404' }] }
    }
  };

  const fetchCompleteEntitySchedule = async (type, obj, dateParam) => {
    const week = dateParam || '2026-11-02';
    const isNext = week === '2026-11-09';
    const weekLbl = isNext ? '09.11.2026 · знаменатель' : '02.11.2026 · числитель';

    if (type === 'lecturer' && /скворц/i.test(obj.name)) {
      if (isNext) {
        return {
          name: 'Скворцов С.В.',
          fullName: 'Скворцов Сергей Владимирович',
          department: 'САПР ВС',
          selectedWeek: { label: weekLbl },
          nowStatus: { status: 'free', title: 'Сейчас пар нет', details: 'Свободен' },
          days: [
            {
              dayName: 'Понедельник',
              date: '2026-11-09',
              lessons: [
                { time: '09:55–11:30', subject: 'Системы ИИ', type: 'Лек.', roomId: 'C_auditori_403', roomShort: '403', group: '546' },
                { time: '13:35–15:10', subject: 'Системы ИИ', type: 'Лаб.', roomId: 'C_auditori_404', roomShort: '404', group: '546' }
              ]
            },
            {
              dayName: 'Четверг',
              date: '2026-11-12',
              lessons: [
                { time: '11:40–13:15', subject: 'Методы оптимизации', type: 'Лек.', roomId: 'C_auditori_403', roomShort: '403', group: '545' }
              ]
            }
          ]
        };
      }
      return {
        name: 'Скворцов С.В.',
        fullName: 'Скворцов Сергей Владимирович',
        department: 'САПР ВС',
        selectedWeek: { label: weekLbl },
        nowStatus: { status: 'busy', title: 'Пара в 403', details: '09:55–11:30', roomId: 'C_auditori_403' },
        days: [
          {
            dayName: 'Среда',
            date: '2026-11-04',
            lessons: [
              { time: '09:55–11:30', subject: 'Системы ИИ', type: 'Зач.', roomId: 'C_auditori_403', roomShort: '403', group: '546' }
            ]
          }
        ]
      };
    }

    if (type === 'group' && obj.name === '546') {
      return {
        name: '546',
        fullName: 'Группа 546',
        faculty: 'ФВТ',
        selectedWeek: { label: weekLbl },
        days: [
          {
            dayName: 'Понедельник',
            date: isNext ? '2026-11-09' : '2026-11-02',
            lessons: [
              { time: '08:10–09:45', subject: 'Операционные системы', type: 'Лек.', roomId: 'C_auditori_220', roomShort: '220', lecturer: 'Костров Б.В.' },
              { time: '09:55–11:30', subject: 'Системы ИИ', type: isNext ? 'Лек.' : 'Зач.', roomId: 'C_auditori_403', roomShort: '403', lecturer: 'Скворцов С.В.' }
            ]
          }
        ]
      };
    }
    return null;
  };

  const orchestrator = createAiOrchestrator({
    rootDir: path.join(__dirname, '..'),
    getRoomsMeta: () => roomsMeta,
    getCampusGraph: () => campusGraph,
    getScheduleCache: () => ({}),
    getCacheStatus: () => ({ ready: true, progress: 100 }),
    getScheduleIndex: () => scheduleIndex,
    getMoscowClockNow: () => ({ nowMin: 10 * 60 + 5, timeStr: '10:05', todayDayName: 'Среда', todayISO: '2026-11-04' }),
    getAcademicWeekParity: () => ({ weekNumber: 10, type: 'числитель' }),
    computeFreeStatus: () => ({ untilText: 'до 15:10', noSchedule: false }),
    computeBusyStatus: () => null,
    findMatchingLecturers: (q) => /скворц/i.test(q)
      ? [{ name: 'Скворцов С.В.', fullName: 'Скворцов Сергей Владимирович', department: 'САПР ВС' }]
      : (/костров/i.test(q) ? [{ name: 'Костров Б.В.', department: 'ЭВМ' }] : []),
    findMatchingGroups: (q) => /\b546\b/.test(q) ? [{ name: '546', faculty: 'ФВТ' }] : [],
    fetchCompleteEntitySchedule,
    getCachedEntityScheduleFast: null,
    resolveLecturerMeta: (name) => /скворц/i.test(name)
      ? { department: 'САПР ВС', position: 'проф.', fullFio: 'Скворцов Сергей Владимирович' }
      : { department: 'ЭВМ', position: 'проф.', fullFio: 'Костров Борис Васильевич' },
    buildGroupCheatSheet,
    userStore,
    getRoomScheduleShortName: (m) => m.shortName || m.classroom || m.name,
    getFormattedAvailableWeeks: () => weeks,
    RGRTU_BELL_SLOTS: bellSlots,
    _testGenAiClient: genAiClient
  });

  const cleanup = () => {
    if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
  };

  return { orchestrator, userStore, roomsMeta, cleanup };
}

describe('Stage 4 AI Assistant & Telegram Bot Chat', () => {
  it('detects analytical/complex/filtered queries vs simple fast-path queries accurately', () => {
    assert.equal(isAnalyticalOrComplexQuery('Есть ли зачёты у Скворцова на следующей неделе?'), true);
    assert.equal(isAnalyticalOrComplexQuery('Кто ведёт операционные системы у 546?'), true);
    assert.equal(isAnalyticalOrComplexQuery('Во сколько заканчиваются пары у 445 в пятницу?'), true);
    assert.equal(isAnalyticalOrComplexQuery('Какие аудитории есть на 4 этаже и где ближайший буфет?'), true);
    assert.equal(isAnalyticalOrComplexQuery('Скворцов', { matchedLecs: [{ name: 'Скворцов С.В.' }], matchedGrps: [{ name: '546' }] }), true);

    assert.equal(isAnalyticalOrComplexQuery('Привет!'), false);
    assert.equal(isAnalyticalOrComplexQuery('Расписание звонков'), false);
    assert.equal(isAnalyticalOrComplexQuery('Расписание 445 во вторник-четверг'), false);

    assert.equal(normalizeLessonTypeFilter('зачёты'), 'credit');
    assert.equal(normalizeLessonTypeFilter('экзамены'), 'exam');
    assert.equal(normalizeLessonTypeFilter('консультации'), 'consultation');
    assert.equal(normalizeLessonTypeFilter('лабы'), 'lab');
  });

  it('handles offline filtered lesson-type queries accurately without bogus schedule cards', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    const env = createTestEnv();
    try {
      // Next week for Скворцов has NO credits (0 Зач., only Лек. and Лаб.)
      const noCredits = await env.orchestrator.processAiQuery({
        query: 'Есть ли зачёты у Скворцова на следующей неделе?',
        userId: 'guest-stage4'
      });
      assert.ok(/не найдено/i.test(noCredits.reply_text), `Expected 0 credits reply, got: ${noCredits.reply_text}`);
      assert.equal(noCredits.ui_cards.some(c => c.type === 'schedule_day'), false, 'Should NOT attach an empty schedule card when 0 matching credits');

      // Current week for Скворцов HAS 1 credit (Зач.)
      const hasCredits = await env.orchestrator.processAiQuery({
        query: 'Есть ли зачёты у Скворцова на этой неделе?',
        userId: 'guest-stage4'
      });
      assert.ok(/найдено зачётов: 1/i.test(hasCredits.reply_text), `Expected 1 credit reply, got: ${hasCredits.reply_text}`);
      const schedCard = hasCredits.ui_cards.find(c => c.type === 'schedule_day');
      assert.ok(schedCard, 'Should attach schedule_day card when credits exist');
      assert.equal(schedCard.days[0].lessons[0].type, 'Зач.');
    } finally {
      process.env.GEMINI_API_KEY = prevKey || '';
      env.cleanup();
    }
  });

  it('runs new tools: get_schedule analytics, get_group_teachers_and_subjects, get_lecturer_profile, search_campus_rooms & KB bugfix', async () => {
    const env = createTestEnv();
    try {
      const ctx = await env.orchestrator.buildAiSystemContext({
        query: 'Комплексный вопрос',
        userId: 'u-546',
        clientProfile: { role: 'student', targetName: '546', telegramLinked: true }
      });

      // 1. KB customFacts bugfix: reads answer AND content instead of legacy f.text
      const sysPrompt = env.orchestrator.buildSystemPrompt(ctx);
      assert.ok(sysPrompt.includes('Круглосуточный кофейный автомат'), 'System prompt must surface customFact.answer');
      assert.ok(sysPrompt.includes('09:00-18:00'), 'System prompt must surface customFact.content');
      assert.ok(sysPrompt.includes('Офлайн-доступ'), 'System prompt must include siteGuide section headings');

      const collector = {
        scheduleCards: [],
        roomIds: new Set(),
        ambiguousCandidates: null,
        freeWidget: null,
        openFreePanel: false,
        mealCard: null,
        commonWindowsCard: null,
        guideCards: [],
        suggestedRoute: null,
        entitySchedule: null,
        mapHighlightCategory: null,
        needsLogin: false,
        maxRoomsCap: 6,
        roomListTitle: 'Подходящие места'
      };
      const tools = env.orchestrator.createToolRunner(ctx, collector);

      // 2. Upgraded get_schedule analytics on next week
      const schedNext = await tools.get_schedule({
        entityType: 'lecturer',
        entityName: 'Скворцов',
        weekPreference: 'next',
        lessonTypeFilter: 'credit'
      });
      assert.equal(schedNext.found, true);
      assert.equal(schedNext.analytics.totalLessonsBeforeFilter, 3);
      assert.equal(schedNext.analytics.matchedLessonsCount, 0);
      assert.equal(schedNext.analytics.byLessonType['Лек.'], 2);
      assert.equal(schedNext.analytics.byLessonType['Лаб.'], 1);
      assert.equal(schedNext.analytics.hasCredits, false);
      assert.equal(schedNext.analytics.dayBounds[0].firstStart, '09:55');
      assert.equal(schedNext.analytics.dayBounds[0].lastEnd, '15:10');

      // 3. get_group_teachers_and_subjects powered by buildGroupCheatSheet
      const teachersRes = await tools.get_group_teachers_and_subjects({
        groupName: '546',
        subjectFilter: 'операцион'
      });
      assert.equal(teachersRes.found, true);
      assert.equal(teachersRes.groupName, '546');
      assert.equal(teachersRes.subjectsCount, 1);
      assert.ok(JSON.stringify(teachersRes.subjects[0]).includes('Костров'));

      // 4. get_lecturer_profile for lecturer AND department colleagues
      const lecProfile = await tools.get_lecturer_profile({
        lecturerQuery: 'Скворцов',
        includeDepartmentColleagues: true
      });
      assert.equal(lecProfile.found, true);
      assert.equal(lecProfile.department, 'САПР ВС');
      assert.ok(lecProfile.groupsTaught.includes('546'));
      assert.ok(lecProfile.groupsTaught.includes('545'));
      assert.ok(lecProfile.departmentColleagues.some(n => /хрипунов/i.test(n)));

      // 5. search_campus_rooms on real rooms.json
      const floor4Rooms = await tools.search_campus_rooms({ floor: 4, limit: 6 });
      assert.equal(floor4Rooms.found, true);
      assert.ok(floor4Rooms.rooms.every(r => Number(r.floor) === 4));

      // 6. Upgraded search_site_guide exposes availableTopics & full excerpts
      const guideRes = await tools.search_site_guide({ topicQuery: '2.5D', includeAllTopics: true });
      assert.equal(guideRes.found, true);
      assert.ok(guideRes.availableTopics.includes('Кофейный автомат в холле'));
      assert.ok(guideRes.availableTopics.includes('Офлайн-доступ'));
    } finally {
      env.cleanup();
    }
  });

  it('fails over from primary model (429) to secondary Gemini model without thinkingConfig on gemini-4-hydrogen', async () => {
    const callsLog = [];
    const mockGenAiClient = {
      models: {
        async generateContent({ model, config }) {
          callsLog.push({ model, hasThinkingConfig: Boolean(config && config.thinkingConfig) });
          if (model === AI_MODEL_NAME) {
            const err = new Error('429 RESOURCE_EXHAUSTED quota exceeded');
            err.status = 429;
            throw err;
          }
          // Turn 1: call get_schedule with lessonTypeFilter
          if (callsLog.filter(c => c.model === model).length === 1) {
            return {
              functionCalls: [
                { id: 'c1', name: 'get_schedule', args: { entityName: 'Скворцов', weekPreference: 'next', lessonTypeFilter: 'credit' } }
              ],
              candidates: [{ content: { role: 'model', parts: [{ text: '' }] } }]
            };
          }
          // Turn 2: synthesize structured answer
          return {
            text: 'На следующей неделе у Скворцова С.В. зачётов нет — запланированы 2 лекции и 1 лабораторная работа.'
          };
        }
      }
    };

    const env = createTestEnv({ genAiClient: mockGenAiClient });
    try {
      assert.ok(AI_MODEL_CHAIN.length >= 2);
      const res = await env.orchestrator.processAiQuery({
        query: 'Есть ли зачёты у Скворцова на следующей неделе?',
        userId: 'guest-failover'
      });
      assert.ok(callsLog.some(c => c.model === AI_MODEL_NAME && c.hasThinkingConfig === true));
      const hCall = callsLog.find(c => c.model === 'gemini-4-hydrogen');
      assert.ok(hCall, 'Should fail over to gemini-4-hydrogen on 429');
      assert.equal(hCall.hasThinkingConfig, false, 'gemini-4-hydrogen must omit thinkingConfig to stay ~3s');
      assert.equal(res.modelUsed, 'gemini-4-hydrogen+tools');
      assert.ok(res.reply_text.includes('зачётов нет'));
    } finally {
      env.cleanup();
    }
  });

  it('Telegram bot AI session & formatter support 30-min history, clickable follow-up chips, group mentions & route deep-links', () => {
    const tmpUsers = path.join(os.tmpdir(), `radikmap-bot-s4-${Date.now()}.json`);
    const userStore = new UserStore(tmpUsers);
    try {
      // 1. Session 30-min TTL & 12-turn retention
      clearTelegramAiHistory(777, 888);
      const t0 = Date.now();
      for (let i = 1; i <= 7; i++) {
        appendTelegramAiTurn(777, 888, {
          query: `Вопрос ${i}`,
          data: { reply_text: `Ответ ${i}` }
        }, t0 + i * 1000);
      }
      const hist = getTelegramAiHistory(777, 888, t0 + 5 * 60 * 1000);
      assert.equal(hist.length, 12, 'Should keep up to 12 turns within 10 min TTL');
      const expired = getTelegramAiHistory(777, 888, t0 + 11 * 60 * 1000);
      assert.equal(expired.length, 0, 'Should expire after 10 min idle TTL');

      // 2. Follow-up callback store with chat isolation & 30-min TTL
      const chipId = registerTelegramAiFollowUp(777, 888, 'Есть ли зачёты у Скворцова?', t0);
      assert.ok(chipId && chipId.length <= 16);
      assert.equal(resolveTelegramAiFollowUp(chipId, 777, 888, t0 + 1000)?.query, 'Есть ли зачёты у Скворцова?');
      assert.equal(resolveTelegramAiFollowUp(chipId, 999, 888, t0 + 1000), null, 'Other chatId must be rejected');
      assert.equal(resolveTelegramAiFollowUp(chipId, 777, 888, t0 + 31 * 60 * 1000), null, 'Expired chip must return null');

      // 3. Group mention / reply gating
      assert.deepEqual(extractGroupAiQuestion('Привет, какие пары?', { chatType: 'private' }), {
        shouldRespond: true,
        query: 'Привет, какие пары?'
      });
      assert.deepEqual(extractGroupAiQuestion('просто болтовня в группе', { chatType: 'supergroup', botUsername: 'radikmap_bot' }), {
        shouldRespond: false,
        query: ''
      });
      assert.deepEqual(extractGroupAiQuestion('@radikmap_bot, есть ли зачёты у Скворцова?', { chatType: 'supergroup', botUsername: 'radikmap_bot' }), {
        shouldRespond: true,
        query: 'есть ли зачёты у Скворцова?'
      });
      assert.deepEqual(extractGroupAiQuestion('ИИ\'шка, какие аудитории свободны?', { chatType: 'group', botUsername: 'radikmap_bot' }), {
        shouldRespond: true,
        query: 'какие аудитории свободны?'
      });
      assert.deepEqual(extractGroupAiQuestion('а на следующей неделе?', { chatType: 'group', botUsername: 'radikmap_bot', isReplyToBot: true }), {
        shouldRespond: true,
        query: 'а на следующей неделе?'
      });

      // 4. Formatter: follow-up buttons + ?from=&to= route deep-link + markdown bullets
      const formatters = createBotFormatters({
        userStore,
        getWebAppUrl: () => 'https://radikmap.ai.studio/',
        getScheduleWebAppUrl: (q = '') => `https://radikmap.ai.studio/?view=schedule${q ? `&${q}` : ''}`,
        getProfileWebAppUrl: () => 'https://radikmap.ai.studio/?view=profile',
        getFreeRoomsWebAppUrl: () => 'https://radikmap.ai.studio/?view=free',
        getMainReplyKeyboard: () => ({}),
        buildInlineButtonObject: (b) => b,
        buildTelegramMarkupFromTemplateButtons: (btns) => ({ reply_markup: { inline_keyboard: btns.map(b => [b]) } })
      });

      const formatted = formatters.formatAiPayloadForTelegram({
        reply_text: 'У Скворцова на следующей неделе:\n- **Зачёты:** не найдены\n- **Пары:** 2 лекции',
        action_buttons: [
          { type: 'build_route', fromRoomId: 'C_hall_f1_main', toRoomId: 'C_auditori_403', label: 'Маршрут в 403' }
        ],
        follow_up_chips: ['Где сейчас Скворцов?', 'На какой кафедре Скворцов?']
      }, {
        chatType: 'private',
        registerFollowUp: (q) => registerTelegramAiFollowUp(777, 888, q)
      });

      assert.ok(formatted.html.includes('• <b>Зачёты:</b>'));
      assert.ok(formatted.inlineButtons.some(b => b.type === 'webapp' && b.value.includes('?from=C_hall_f1_main&to=C_auditori_403')));
      const followBtns = formatted.inlineButtons.filter(b => b.type === 'callback' && b.value.startsWith('ai_q:'));
      assert.equal(followBtns.length, 2);
      const chipCode = followBtns[0].value.slice(5);
      assert.equal(resolveTelegramAiFollowUp(chipCode, 777, 888)?.query, 'Где сейчас Скворцов?');
    } finally {
      if (fs.existsSync(tmpUsers)) fs.unlinkSync(tmpUsers);
    }
  });
});
