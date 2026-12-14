const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const {
  dijkstra,
  computeRouteMetrics,
  searchRoomsInMeta,
  smartFindRooms,
  searchKnowledgeBase,
  computeCommonWindowsFromDays,
  evaluateMealFeasibility,
  detectUserTone,
  normalizeScheduleTimeSlot,
  normalizeLessonType
} = require('./graph-utils.js');

const AI_MODEL_NAME = (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.5-flash-lite';
const AI_MODEL_CHAIN = [
  { name: AI_MODEL_NAME, supportsThinking: !/^gemini-4-hydrogen$/i.test(AI_MODEL_NAME) },
  { name: 'gemini-4-hydrogen', supportsThinking: false },
  { name: 'gemini-3.1-flash-lite', supportsThinking: true }
].filter((m, idx, arr) => arr.findIndex(x => x.name === m.name) === idx);
const AI_HARD_TIMEOUT_MS = 26000;
const AI_CACHE_MAX_SIZE = 120;
const AI_CACHE_BUCKET_MS = 2 * 60 * 1000;

const FACULTY_TO_DEANERY = {
  'ФВТ': 'C_dekanat_FVT',
  'ФАИТУ': 'C_auditori_224',
  'ФЭ': 'C_auditori_224',
  'ФРТ': 'rektorat_7',
  'ВФ': 'C_auditori_257',
  'ИЭФ': 'C_auditori_224'
};

function detectWcGenderInQuery(q) {
  const s = String(q || '').toLowerCase().replace(/ё/g, 'е');
  const hasMale = /(?:^|[^а-яa-z])(?:мужск\S*|парн\S*|пацан\S*|для\s+мужчин|для\s+парней|\bм\b)(?:[^а-яa-z]|$)/i.test(s);
  const hasFemale = /(?:^|[^а-яa-z])(?:женск\S*|дамск\S*|девуш\S*|для\s+женщин|для\s+девушек|\bж\b)(?:[^а-яa-z]|$)/i.test(s);
  if (hasMale && !hasFemale) return 'male';
  if (hasFemale && !hasMale) return 'female';
  return 'any';
}

function detectNamedFacultyInQuery(q) {
  const s = String(q || '').toLowerCase().replace(/ё/g, 'е');
  if (/(?:\bфрт\b|радиотехн\S*|телекоммуникац\S*)/i.test(s)) return 'ФРТ';
  if (/(?:\bфвт\b|вычислительн\S*\s+техник\S*)/i.test(s)) return 'ФВТ';
  if (/(?:\bфаиту\b|автоматик\S*\s+и\s+информационн\S*\s+технолог\S*)/i.test(s)) return 'ФАИТУ';
  if (/(?:\bфэ\b|факультет\S*\s+электроник\S*)/i.test(s)) return 'ФЭ';
  if (/(?:\bиэф\b|инженерно-?экономич\S*)/i.test(s)) return 'ИЭФ';
  if (/(?:\bвф\b|вечерн\S*\s+факультет\S*)/i.test(s)) return 'ВФ';
  return null;
}

const HIGHLIGHT_ACTION_RX = /(?:выдел|подсвет|покаж\S*\s+на\s+карт|отмет\S*\s+на\s+карт|отобраз\S*\s+на\s+карт|найди\s+все|где\s+(?:находятся\s+)?все)/i;

const POI_SYNONYM_MAP = [
  { category: 'buffet', rx: /(?:столов|столовк|буфет|похават|поест|покушат|перекус|обед|завтрак|кафе(?!др)|кофе|кофейн|чай|выпечк|еда|голодн)/i },
  { category: 'wc', rx: /(?:туалет|тубзик|санузел|уборн|сортир|пописать|руки помыть|wc)/i },
  { category: 'dekanat', rx: /(?:деканат|декан|деконат|мой факультет|справка в деканат)/i },
  { category: 'medical', rx: /(?:медпункт|мед\.?\s*пункт|здравпункт|врач|доктор|таблетк|аптечк|медик|болит голова)/i },
  { category: 'wardrobe', rx: /(?:гардероб|раздевалк|сдать куртк|верхн\S+\s+одежд)/i },
  { category: 'gym', rx: /(?:спортзал|спортивный зал|физр|физкультур|самбо|качалк|стадион|манеж)/i },
  { category: 'entrance', rx: /(?:главный вход|вход в корпус|выход|вахта|турникет|крыльцо)/i }
];

const OUT_OF_DOMAIN_RX = /(?:погод|дождь|снег|температур\S*\s+на\s+улиц|курс\s+(?:доллар|евро|рубл|биткоин|крипт)|кто\s+президент|политик|новости\s+мир|рецепт|приготовить|анекдот|сочини\s+стих|напиши\s+код|переведи\s+на\s+английский|гороскоп|астролог|ставк\S+\s+на\s+спорт|казино)/i;

const PERSONAL_ASK_RX = /(?:^|[^а-яёa-z])(?:мо(?:[еёийяю]|его|ему|ей|их|им)\s+(?:расписан\S*|пар[аыуе]?|занят\S*|деканат\S*|факультет\S*|групп\S*|окн[ао]?|зач[её]т\S*|экзамен\S*|консультац\S*|лаб\S*|лекци\S*)|(?:где|когда|во\s+сколько|какие|какая|какое|что|сколько|есть\s+ли)\s+у\s+меня|у\s+меня\s+(?:сегодня|завтра|послезавтра|вчера|сейчас|есть|буд\S+|на\s+\S+|в\s+\S+|пар\S*|занят\S*|окн\S*|зач[её]т\S*|экзамен\S*|расписан\S*)|мне\s+(?:позавчера|вчера|завтра|сегодня|послезавтра|через\s+\S+\s*дн|на\s+(?:этой|следующей|прошлой)\s+недел|на\s+пар)|мой\s+деканат|куда\s+мне\s+идти|где\s+моя\s+пара)(?=$|[^а-яёa-z])/i;

function normalizeLessonTypeFilter(rawFilter) {
  const s = String(rawFilter || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!s || s === 'all' || s === 'все') return '';
  if (/(?:аттестац|сесси|зач.*экз|attestation)/i.test(s)) return 'attestation';
  if (/(?:^|\b)(?:зач[её]?т\S*|зач\.?|credit)/i.test(s)) return 'credit';
  if (/(?:^|\b)(?:экзам\S*|экз\.?|exam)/i.test(s)) return 'exam';
  if (/(?:^|\b)(?:консультац\S*|конс\.?|consult)/i.test(s)) return 'consultation';
  if (/(?:^|\b)(?:лекци\S*|лек\.?|lecture)/i.test(s)) return 'lecture';
  if (/(?:^|\b)(?:лаб(?:а|ы|у|е|ой|ок|оратор\S*|\.)?|lab)/i.test(s)) return 'lab';
  if (/(?:^|\b)(?:практ\S*|прак\.?|упр\S*|семинар\S*|practice)/i.test(s)) return 'practice';
  return '';
}

function detectLessonTypeFilterInQuery(q) {
  const s = String(q || '').toLowerCase().replace(/ё/g, 'е');
  const hasCredit = /(?:^|[^а-яa-z])зач[её]?т\S*(?=$|[^а-яa-z])/i.test(s);
  const hasExam = /(?:^|[^а-яa-z])экзам\S*(?=$|[^а-яa-z])/i.test(s);
  if ((hasCredit && hasExam) || /(?:аттестац|пересдач)/i.test(s)) return 'attestation';
  if (hasCredit) return 'credit';
  if (hasExam) return 'exam';
  if (/(?:^|[^а-яa-z])консультац\S*(?=$|[^а-яa-z])/i.test(s)) return 'consultation';
  if (/(?:^|[^а-яa-z])лаб(?:а|ы|у|е|ой|ок|оратор\S*)?(?=$|[^а-яa-z])/i.test(s)) return 'lab';
  if (/(?:^|[^а-яa-z])лекци[яиюей]\S*(?=$|[^а-яa-z])/i.test(s)) return 'lecture';
  if (/(?:^|[^а-яa-z])(?:практик\S*|упражнен\S*|семинар\S*)(?=$|[^а-яa-z])/i.test(s)) return 'practice';
  return '';
}

function lessonMatchesTypeFilter(lessonTypeRaw, filterKey) {
  if (!filterKey) return true;
  const norm = normalizeLessonType(lessonTypeRaw || '');
  const low = String(lessonTypeRaw || '').toLowerCase().replace(/ё/g, 'е');
  if (filterKey === 'credit') return norm === 'Зач.' || /зач/i.test(low);
  if (filterKey === 'exam') return norm === 'Экз.' || /экз/i.test(low);
  if (filterKey === 'consultation') return norm === 'Конс.' || /конс/i.test(low);
  if (filterKey === 'attestation') return ['Зач.', 'Экз.', 'Конс.'].includes(norm) || /(?:зач|экз|конс)/i.test(low);
  if (filterKey === 'lecture') return norm === 'Лек.' || /лек/i.test(low);
  if (filterKey === 'lab') return norm === 'Лаб.' || /лаб/i.test(low);
  if (filterKey === 'practice') return norm === 'Упр.' || norm === 'Прак.' || /(?:упр|прак|сем)/i.test(low);
  return true;
}

function getLessonTypeFilterDisplayLabel(filterKey) {
  const labels = {
    credit: 'зачётов',
    exam: 'экзаменов',
    consultation: 'консультаций',
    attestation: 'зачётов, экзаменов и консультаций',
    lecture: 'лекций',
    lab: 'лабораторных работ',
    practice: 'практических занятий'
  };
  return labels[filterKey] || '';
}

function isAnalyticalOrComplexQuery(qRaw, { matchedLecs = [], matchedGrps = [] } = {}) {
  const s = String(qRaw || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!s) return false;
  if (detectLessonTypeFilterInQuery(s)) return true;
  if (/(?:^|[^а-яa-z])(?:есть\s+ли|будут\s+ли|будет\s+ли|имеются\s+ли|проходят\s+ли|сколько\s+|во\s+сколько|когда\s+(?:начина|заканчив|перв|последн|свобод|ближайш|можно|будет|следующ)|до\s+скольк|с\s+какого\s+часа|самый|меньше|больше|сравни|отлич|свободн\S*\s+окн|когда\s+у\s+\S+\s+окн)(?=$|[^а-яa-z])/i.test(s)) {
    return true;
  }
  if (/(?:кто\s+вед[её]т|кто\s+читает|кто\s+препод|какие\s+предмет|какой\s+препод|на\s+какой\s+кафедр|у\s+каких\s+групп|кому\s+вед[её]т|какие\s+группы|кто\s+работает\s+на\s+кафедр|чья\s+пара|преподавател\S+\s+по\s+)/i.test(s)) {
    return true;
  }
  if (/(?:на\s+этой\s+и\s+след|обе\s+недел|две\s+недел|за\s+две\s+недел|в\s+этом\s+месяц|ближайш\S+\s+(?:зач|экз|лаб|лекц|конс)|в\s+семестр|на\s+нескольк\S*\s+недел)/i.test(s)) {
    return true;
  }
  if (/(?:отзыв\S*|рейтинг\S*|посоветуй|порекомендуй|расскажи\s+подробн|почему|зачем|можно\s+ли|какие\s+(?:аудитори|кабинет|кафедр|комнат|помещен)\S*\s+(?:есть\s+)?(?:в\s+корпус|на\s+[0-4]))/i.test(s)) {
    return true;
  }
  if (/(?:\s+и\s+(?:где|что|каки|успе|кто|когда|покажи|выдели|расскажи|ещ[её]|на\s+какой|сколько|есть\s+ли)|\s+а\s+(?:также|ещ[её]|потом|затем)|,\s*а\s+)/i.test(s)) {
    return true;
  }
  if ((matchedLecs.length > 0 && matchedGrps.length > 0) || matchedGrps.length >= 2 || matchedLecs.length >= 2) {
    return true;
  }
  return false;
}

let cachedGenAiClient = null;
let cachedGenAiKey = '';
let cachedGenAiType = null;
let cachedGenAiThinkingLevel = null;

async function getGenAiSdk(apiKey) {
  if (cachedGenAiClient && cachedGenAiKey === apiKey && cachedGenAiType) {
    return { ai: cachedGenAiClient, Type: cachedGenAiType, ThinkingLevel: cachedGenAiThinkingLevel };
  }
  const { GoogleGenAI, Type, ThinkingLevel } = await import('@google/genai');
  cachedGenAiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
  cachedGenAiKey = apiKey;
  cachedGenAiType = Type;
  cachedGenAiThinkingLevel = ThinkingLevel;
  return { ai: cachedGenAiClient, Type: cachedGenAiType, ThinkingLevel: cachedGenAiThinkingLevel };
}

/**
 * Extracts rough SVG bounding-box centroids for all room IDs across floor0..floor4 SVG plans.
 */
function buildSvgCentroidsFromDisk(rootDir, roomsMeta) {
  const centroids = {};
  const parseNums = (str) => (String(str || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(n => !isNaN(n));

  for (let floor = 0; floor <= 4; floor++) {
    const svgPath = path.join(rootDir, 'data', `floor${floor}.svg`);
    if (!fs.existsSync(svgPath)) continue;
    try {
      const svgText = fs.readFileSync(svgPath, 'utf8');
      const $ = cheerio.load(svgText, { xmlMode: true });
      $('[id]').each((_, el) => {
        const id = $(el).attr('id');
        if (!id || !roomsMeta[id] || centroids[id]) return;

        const tag = (el.tagName || el.name || '').toLowerCase();
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        const accumulatePoints = (nums) => {
          for (let i = 0; i + 1 < nums.length; i += 2) {
            const x = nums[i];
            const y = nums[i + 1];
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        };

        const inspectNode = ($node) => {
          const t = (($node[0] && ($node[0].tagName || $node[0].name)) || '').toLowerCase();
          if (t === 'rect') {
            const x = Number($node.attr('x')) || 0;
            const y = Number($node.attr('y')) || 0;
            const w = Number($node.attr('width')) || 0;
            const h = Number($node.attr('height')) || 0;
            accumulatePoints([x, y, x + w, y + h]);
          } else if (t === 'circle') {
            const cx = Number($node.attr('cx')) || 0;
            const cy = Number($node.attr('cy')) || 0;
            const r = Number($node.attr('r')) || 0;
            accumulatePoints([cx - r, cy - r, cx + r, cy + r]);
          } else if (t === 'ellipse') {
            const cx = Number($node.attr('cx')) || 0;
            const cy = Number($node.attr('cy')) || 0;
            const rx = Number($node.attr('rx')) || 0;
            const ry = Number($node.attr('ry')) || 0;
            accumulatePoints([cx - rx, cy - ry, cx + rx, cy + ry]);
          } else if (t === 'polygon' || t === 'polyline') {
            accumulatePoints(parseNums($node.attr('points')));
          } else if (t === 'path') {
            accumulatePoints(parseNums($node.attr('d')));
          } else if (t === 'g') {
            $node.children().each((__, ch) => inspectNode($(ch)));
          }
        };

        inspectNode($(el));
        if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minY) && Number.isFinite(maxY)) {
          // Account for simple ancestor translate(tx, ty) transforms if any
          let tx = 0;
          let ty = 0;
          $(el).parents('[transform]').each((__, pEl) => {
            const tr = $(pEl).attr('transform') || '';
            const m = tr.match(/translate\(\s*([-0-9.]+)(?:[\s,]+([-0-9.]+))?\s*\)/i);
            if (m) {
              tx += Number(m[1]) || 0;
              ty += Number(m[2]) || 0;
            }
          });
          centroids[id] = {
            building: 'C',
            floor,
            x: Math.round((minX + maxX) / 2 + tx),
            y: Math.round((minY + maxY) / 2 + ty)
          };
        }
      });
    } catch (e) {
      console.warn(`[ai/svg] Ошибка чтения floor${floor}.svg:`, e.message);
    }
  }
  return centroids;
}

function createAiOrchestrator(deps) {
  const {
    rootDir,
    getRoomsMeta,
    getCampusGraph,
    getScheduleCache,
    getCacheStatus,
    getScheduleIndex,
    getMoscowClockNow,
    getAcademicWeekParity,
    computeFreeStatus,
    computeBusyStatus,
    findMatchingLecturers,
    findMatchingGroups,
    fetchCompleteEntitySchedule,
    getCachedEntityScheduleFast,
    resolveLecturerMeta,
    buildGroupCheatSheet,
    userStore,
    getRoomScheduleShortName,
    getFormattedAvailableWeeks,
    RGRTU_BELL_SLOTS,
    _testGenAiClient = null,
    genAiClientOverride = null
  } = deps;

  const injectedGenAiClient = _testGenAiClient || genAiClientOverride || null;
  const aiResponseCache = new Map();
  let roomNodeIdCache = new Map();
  let shortestPathCache = new Map();
  let cachedGraphRef = null;
  let svgCentroidsCache = null;
  const modelCooldownUntil = new Map();

  function getAvailableGeminiModels(nowMs = Date.now()) {
    return AI_MODEL_CHAIN.filter(m => (modelCooldownUntil.get(m.name) || 0) <= nowMs);
  }

  function syncGraphRefCache(graph) {
    if (graph !== cachedGraphRef) {
      cachedGraphRef = graph;
      roomNodeIdCache.clear();
      shortestPathCache.clear();
    }
  }

  async function fetchScheduleFastOrLive(type, entityObj, dateParam = '') {
    if (typeof getCachedEntityScheduleFast === 'function') {
      const fast = getCachedEntityScheduleFast(type, entityObj, dateParam, {
        lite: true,
        allowStale: false,
        allowLocalFallback: false
      });
      if (fast) return fast;
    }
    return fetchCompleteEntitySchedule(type, entityObj, dateParam, { lite: true });
  }

  function ensureSvgCentroids() {
    if (!svgCentroidsCache) {
      svgCentroidsCache = buildSvgCentroidsFromDisk(rootDir, getRoomsMeta() || {});
    }
    return svgCentroidsCache;
  }

  function invalidateGraphCaches() {
    svgCentroidsCache = null;
    cachedGraphRef = null;
    roomNodeIdCache.clear();
    shortestPathCache.clear();
    aiResponseCache.clear();
  }

  function resolveGroupEntityByName(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const idx = getScheduleIndex();
    const upper = clean.toUpperCase().replace(/Ё/g, 'Е');
    if (idx && idx.groups && typeof idx.groups.get === 'function') {
      const direct = idx.groups.get(upper) || idx.groups.get(clean);
      if (direct) return direct;
    }
    const prefixed = findMatchingGroups(`группа ${clean}`);
    if (prefixed && prefixed.length > 0) return prefixed[0];
    const bare = findMatchingGroups(clean);
    return bare && bare.length > 0 ? bare[0] : null;
  }

  function resolveRoomNodeId(roomId) {
    const graph = getCampusGraph();
    syncGraphRefCache(graph);
    const roomsMeta = getRoomsMeta() || {};
    if (!graph || !graph.nodes || !roomId) return null;
    if (roomNodeIdCache.has(roomId)) return roomNodeIdCache.get(roomId);

    const remember = (val) => {
      if (roomNodeIdCache.size > 2000) roomNodeIdCache.clear();
      roomNodeIdCache.set(roomId, val);
      return val;
    };

    if (graph.nodes[roomId]) return remember(roomId);

    for (const [nid, n] of Object.entries(graph.nodes)) {
      if (n && n.roomId === roomId) return remember(nid);
    }

    const meta = roomsMeta[roomId];
    if (!meta) return remember(null);
    const centroids = ensureSvgCentroids();
    const c = centroids[roomId];
    const targetBld = String(meta.building || 'C');
    const targetFloor = Number(meta.floor != null ? meta.floor : 1);

    const floorNodes = Object.entries(graph.nodes).filter(([, n]) =>
      n && String(n.building || 'C') === targetBld && Number(n.floor) === targetFloor && n.type !== 'outdoor'
    );
    if (floorNodes.length === 0) return remember(null);

    if (c) {
      let bestId = null;
      let bestDist = Infinity;
      for (const [nid, n] of floorNodes) {
        if (meta.type !== 'stairs' && n.type === 'stairs') continue;
        const d = Math.hypot((n.x || 0) - c.x, (n.y || 0) - c.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = nid;
        }
      }
      if (bestId) return remember(bestId);
    }

    const nonStair = floorNodes.find(([, n]) => n.type !== 'stairs');
    return remember(nonStair ? nonStair[0] : floorNodes[0][0]);
  }

  function computeShortestPathBetweenNodes(fromNodeId, toNodeId) {
    const graph = getCampusGraph();
    syncGraphRefCache(graph);
    if (!graph || !fromNodeId || !toNodeId) return null;
    if (fromNodeId === toNodeId) {
      return {
        nodePath: [fromNodeId],
        meters: 0,
        seconds: 0,
        minutesText: '<1 мин',
        floorChanges: 0
      };
    }
    const cacheKey = `${fromNodeId}->${toNodeId}`;
    if (shortestPathCache.has(cacheKey)) {
      return shortestPathCache.get(cacheKey);
    }
    const pathNodes = dijkstra(graph, fromNodeId, toNodeId);
    if (!pathNodes || pathNodes.length === 0) {
      if (shortestPathCache.size > 1500) shortestPathCache.clear();
      shortestPathCache.set(cacheKey, null);
      return null;
    }
    const metrics = computeRouteMetrics(graph, pathNodes);
    const res = {
      nodePath: pathNodes,
      meters: metrics.meters,
      seconds: metrics.seconds,
      walkMinutesExact: Math.max(1, Math.ceil(metrics.seconds / 60)),
      minutesText: metrics.minutesText,
      floorChanges: metrics.floorChanges
    };
    if (shortestPathCache.size > 1500) shortestPathCache.clear();
    shortestPathCache.set(cacheKey, res);
    return res;
  }

  function parseLessonTimeBounds(timeStr) {
    const m = String(timeStr || '').match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return {
      startStr: `${m[1].padStart(2, '0')}:${m[2]}`,
      endStr: `${m[3].padStart(2, '0')}:${m[4]}`,
      startMin: parseInt(m[1], 10) * 60 + parseInt(m[2], 10),
      endMin: parseInt(m[3], 10) * 60 + parseInt(m[4], 10)
    };
  }

  function enrichRoomCard(id) {
    const roomsMeta = getRoomsMeta() || {};
    const cacheStatus = getCacheStatus();
    const meta = roomsMeta[id];
    if (!meta) return null;

    let statusType = null;
    let statusText = '';
    if (meta.classroom && cacheStatus.ready) {
      const freeSt = computeFreeStatus(id);
      if (freeSt) {
        statusType = 'free';
        statusText = `Свободна (${freeSt.untilText})`;
      } else {
        const busySt = computeBusyStatus(id);
        if (busySt) {
          statusType = 'busy';
          statusText = `Занята до ${busySt.untilText} · ${busySt.subject}`;
        }
      }
    }

    return {
      id,
      name: meta.name,
      shortName: meta.shortName || getRoomScheduleShortName(meta),
      floor: meta.floor,
      building: meta.building || 'C',
      type: meta.type || 'room',
      description: meta.description || null,
      statusType,
      statusText
    };
  }

  const WEEK_DAYS_ORDER = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const ALL_SEVEN_DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

  function parseRussianNumWord(word) {
    const w = String(word || '').toLowerCase().replace(/ё/g, 'е').trim();
    if (/^\d+$/.test(w)) return parseInt(w, 10);
    const map = {
      'один': 1, 'одну': 1, 'одного': 1,
      'два': 2, 'две': 2, 'двух': 2,
      'три': 3, 'трех': 3,
      'четыре': 4, 'четырех': 4,
      'пять': 5, 'пяти': 5,
      'шесть': 6, 'шести': 6,
      'семь': 7, 'семи': 7
    };
    return map[w] || null;
  }

  function shiftDayByOffset(clock, offsetDays) {
    if (!clock) return null;
    let curIdx = ALL_SEVEN_DAYS.findIndex(
      d => d.toLowerCase() === String(clock.todayDayName || '').toLowerCase()
    );
    if (curIdx === -1 && clock.todayISO) {
      const dt = new Date(`${clock.todayISO}T12:00:00Z`);
      if (!Number.isNaN(dt.getTime())) {
        const dow = dt.getUTCDay(); // 0=Sun..6=Sat
        curIdx = dow === 0 ? 6 : dow - 1;
      }
    }
    if (curIdx === -1) curIdx = 0;
    const rawTarget = curIdx + Number(offsetDays || 0);
    const targetIdx = ((rawTarget % 7) + 7) % 7;
    const weekShift = Math.floor(rawTarget / 7);
    return {
      dayName: ALL_SEVEN_DAYS[targetIdx],
      weekShift,
      offsetDays: Number(offsetDays || 0)
    };
  }

  function extractRelativeDayMentions(text, clock) {
    const s = String(text || '').toLowerCase().replace(/ё/g, 'е');
    if (!s || !clock) return [];
    const results = [];

    if (/(?:^|[^а-яa-z])позавчера(?=$|[^а-яa-z])/i.test(s)) {
      const sh = shiftDayByOffset(clock, -2);
      if (sh) results.push({ ...sh, relLabel: 'Позавчера' });
    }
    if (/(?:^|[^а-яa-z])(?<!поза)вчера(?=$|[^а-яa-z])/i.test(s)) {
      const sh = shiftDayByOffset(clock, -1);
      if (sh) results.push({ ...sh, relLabel: 'Вчера' });
    }
    if (/(?:^|[^а-яa-z])сегодня(?=$|[^а-яa-z])/i.test(s)) {
      const sh = shiftDayByOffset(clock, 0);
      if (sh) results.push({ ...sh, relLabel: 'Сегодня' });
    }
    if (/(?:^|[^а-яa-z])(?<!после)завтра(?=$|[^а-яa-z])/i.test(s)) {
      const sh = shiftDayByOffset(clock, 1);
      if (sh) results.push({ ...sh, relLabel: 'Завтра' });
    }
    if (/(?:^|[^а-яa-z])послезавтра(?=$|[^а-яa-z])/i.test(s)) {
      const sh = shiftDayByOffset(clock, 2);
      if (sh) results.push({ ...sh, relLabel: 'Послезавтра' });
    }

    const inDaysRx = /через\s+(\d+|один|одну|два|две|три|четыре|пять|шесть|семь)\s*дн(?:я|ей|ень)/gi;
    let m;
    while ((m = inDaysRx.exec(s)) !== null) {
      const n = parseRussianNumWord(m[1]);
      if (n != null) {
        const sh = shiftDayByOffset(clock, n);
        if (sh) results.push({ ...sh, relLabel: `Через ${n} дн.` });
      }
    }

    const agoDaysRx = /(\d+|один|одну|два|две|три|четыре|пять|шесть|семь)\s*дн(?:я|ей|ень)\s+назад/gi;
    while ((m = agoDaysRx.exec(s)) !== null) {
      const n = parseRussianNumWord(m[1]);
      if (n != null) {
        const sh = shiftDayByOffset(clock, -n);
        if (sh) results.push({ ...sh, relLabel: `${n} дн. назад` });
      }
    }

    return results;
  }

  function mapTokenToDayName(token, clock) {
    const t = String(token || '').toLowerCase().replace(/ё/g, 'е').trim();
    if (!t) return null;
    if (/^(?:понедельник[а-я]*|пн)$/i.test(t)) return 'Понедельник';
    if (/^(?:вторник[а-я]*|вт)$/i.test(t)) return 'Вторник';
    if (/^(?:сред[ауеыой][а-я]*|ср)$/i.test(t)) return 'Среда';
    if (/^(?:четверг[а-я]*|чт)$/i.test(t)) return 'Четверг';
    if (/^(?:пятниц[ауеыой][а-я]*|пт)$/i.test(t)) return 'Пятница';
    if (/^(?:суббот[ауеыой][а-я]*|сб)$/i.test(t)) return 'Суббота';
    if (/^(?:воскресень[еяюем][а-я]*|вс)$/i.test(t)) return 'Воскресенье';
    if (/^позавчера$/i.test(t) && clock) return shiftDayByOffset(clock, -2)?.dayName || null;
    if (/^вчера$/i.test(t) && clock) return shiftDayByOffset(clock, -1)?.dayName || null;
    if (/^сегодня$/i.test(t) && clock) return clock.todayDayName;
    if (/^завтра$/i.test(t) && clock) return clock.tomorrowDayName || shiftDayByOffset(clock, 1)?.dayName || null;
    if (/^послезавтра$/i.test(t) && clock) return shiftDayByOffset(clock, 2)?.dayName || null;
    return null;
  }

  function detectDaySliceInQuery(q, clockOverride = null) {
    const s = String(q || '').toLowerCase().replace(/ё/g, 'е');
    if (!s) return [];
    const clock = clockOverride || getMoscowClockNow();
    const matchedSet = new Set();

    // 1. Range patterns: "вторник-четверг", "со вторника по четверг", "пн - ср", "с понедельника до пятницы"
    const dayTokPattern = '(?:понедельник[а-я]*|вторник[а-я]*|сред[а-я]+|четверг[а-я]*|пятниц[а-я]+|суббот[а-я]+|воскресень[а-я]+|позавчера|вчера|сегодня|послезавтра|завтра|пн|вт|ср|чт|пт|сб|вс)';
    const rangeRx = new RegExp(`(?:\\b(?:с|со)\\s+)?(${dayTokPattern})\\s*(?:[-–—]|\\bпо\\b|\\bдо\\b)\\s*(${dayTokPattern})`, 'gi');
    let m;
    while ((m = rangeRx.exec(s)) !== null) {
      const d1 = mapTokenToDayName(m[1], clock);
      const d2 = mapTokenToDayName(m[2], clock);
      if (d1 && d2) {
        const i1 = ALL_SEVEN_DAYS.indexOf(d1);
        const i2 = ALL_SEVEN_DAYS.indexOf(d2);
        if (i1 !== -1 && i2 !== -1) {
          const start = Math.min(i1, i2);
          const end = Math.max(i1, i2);
          for (let i = start; i <= end; i++) {
            matchedSet.add(ALL_SEVEN_DAYS[i]);
          }
        } else {
          matchedSet.add(d1);
          matchedSet.add(d2);
        }
      }
    }

    // 2. Individual day mentions: "понедельник и четверг", "во вторник, среду и пятницу", "пн, чт", single day
    const singleMatchers = [
      { rx: /(?:^|[^а-яa-z])(?:понедельник[а-я]*|пн)(?=$|[^а-яa-z])/i, dayName: 'Понедельник' },
      { rx: /(?:^|[^а-яa-z])(?:вторник[а-я]*|вт)(?=$|[^а-яa-z])/i, dayName: 'Вторник' },
      { rx: /(?:^|[^а-яa-z])(?:сред[ауеыой][а-я]*|ср)(?=$|[^а-яa-z])/i, dayName: 'Среда' },
      { rx: /(?:^|[^а-яa-z])(?:четверг[а-я]*|чт)(?=$|[^а-яa-z])/i, dayName: 'Четверг' },
      { rx: /(?:^|[^а-яa-z])(?:пятниц[ауеыой][а-я]*|пт)(?=$|[^а-яa-z])/i, dayName: 'Пятница' },
      { rx: /(?:^|[^а-яa-z])(?:суббот[ауеыой][а-я]*|сб)(?=$|[^а-яa-z])/i, dayName: 'Суббота' },
      { rx: /(?:^|[^а-яa-z])(?:воскресень[еяюем][а-я]*|вс)(?=$|[^а-яa-z])/i, dayName: 'Воскресенье' }
    ];
    for (const dm of singleMatchers) {
      if (dm.rx.test(s)) matchedSet.add(dm.dayName);
    }

    const relMentions = extractRelativeDayMentions(s, clock);
    for (const rm of relMentions) {
      if (rm.dayName) matchedSet.add(rm.dayName);
    }

    return ALL_SEVEN_DAYS.filter(d => matchedSet.has(d));
  }

  function formatDaySliceLabel(daysList) {
    if (!Array.isArray(daysList) || daysList.length === 0) return '';
    if (daysList.length === 1) return daysList[0];
    const indices = daysList.map(d => ALL_SEVEN_DAYS.indexOf(d)).filter(i => i !== -1);
    const isContiguous = indices.length === daysList.length && indices.every((val, idx) => idx === 0 || val === indices[idx - 1] + 1);
    if (isContiguous && daysList.length >= 3) {
      return `${daysList[0]}–${daysList[daysList.length - 1]}`;
    }
    return daysList.join(', ');
  }

  function resolveRequestedDays(dayFilter, queryFallback = '', tomorrowOverride = '', dayAfterOverride = '') {
    const isClockOverrideSig = Boolean(tomorrowOverride || dayAfterOverride) && ALL_SEVEN_DAYS.includes(String(queryFallback || '').trim());
    const clockOverride = isClockOverrideSig
      ? { todayDayName: String(queryFallback).trim(), tomorrowDayName: String(tomorrowOverride || '').trim() }
      : null;
    const effectiveQueryFallback = isClockOverrideSig ? '' : queryFallback;

    const fromArg = Array.isArray(dayFilter)
      ? dayFilter.flatMap(x => detectDaySliceInQuery(String(x), clockOverride))
      : detectDaySliceInQuery(String(dayFilter || ''), clockOverride);
    const fromQuery = effectiveQueryFallback ? detectDaySliceInQuery(effectiveQueryFallback, clockOverride) : [];
    if (fromQuery.length > fromArg.length) {
      return fromQuery;
    }
    if (fromArg.length > 0) {
      return ALL_SEVEN_DAYS.filter(d => fromArg.includes(d));
    }
    const rawTrim = String(dayFilter || '').trim();
    return rawTrim ? [rawTrim] : [];
  }

  function detectDayFilterInQuery(q) {
    const slice = detectDaySliceInQuery(q);
    if (slice.length === 0) return null;
    if (slice.length === 1) return slice[0];
    return formatDaySliceLabel(slice);
  }

  function detectWeekPreferenceInQuery(q) {
    const s = String(q || '').toLowerCase().replace(/ё/g, 'е');
    if (/(?:на\s+этой\s+и\s+след|ближайш\S*\s+дв[еу]\S*\s+недел|обе\s+недел|за\s+две\s+недел|2\s+недел)/i.test(s)) {
      return 'next_2_weeks';
    }
    if (/(?:ближайшие\s+недел|в\s+этом\s+месяц|на\s+нескольк\S*\s+недел|до\s+конца\s+семестр)/i.test(s)) {
      return 'all_available_weeks';
    }
    if (/знаменател/i.test(s)) return 'znamenatel';
    if (/числител/i.test(s)) return 'chislitel';
    if (/след(?:ующ\S+)?\s+недел/i.test(s)) return 'next';
    if (/прошл\S*\s+недел|предыдущ\S*\s+недел/i.test(s)) return 'prev';
    const dMatch = s.match(/\b(\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})\b/);
    if (dMatch) return dMatch[1];

    const clock = getMoscowClockNow();
    const relMentions = extractRelativeDayMentions(s, clock);
    if (relMentions.length === 1 && relMentions[0].weekShift !== 0) {
      if (relMentions[0].weekShift < 0) return 'prev';
      if (Math.abs(relMentions[0].weekShift) % 2 === 1) return 'next';
    }
    return 'current';
  }

  function resolveWeekDateParams(weekPreference) {
    const weeks = getFormattedAvailableWeeks() || [];
    if (!weeks.length) return [{ value: '', label: '' }];
    const pref = String(weekPreference || 'current').trim();
    const defIdx = Math.max(0, weeks.findIndex(x => x && x.isDefault));
    const defWeek = weeks[defIdx] || weeks[0];

    if (pref === 'chislitel') {
      const w = weeks.find(x => String(x.label || x.rawLabel || '').toLowerCase().includes('числ') && x.isDefault)
        || weeks.find(x => String(x.label || x.rawLabel || '').toLowerCase().includes('числ'))
        || defWeek;
      return [{ value: w.value, label: w.label || w.rawLabel || '' }];
    }
    if (pref === 'znamenatel') {
      const w = weeks.find(x => String(x.label || x.rawLabel || '').toLowerCase().includes('знам') && x.isDefault)
        || weeks.find(x => String(x.label || x.rawLabel || '').toLowerCase().includes('знам'))
        || defWeek;
      return [{ value: w.value, label: w.label || w.rawLabel || '' }];
    }
    if (pref === 'next') {
      const w = weeks[defIdx + 1] || defWeek;
      return [{ value: w.value, label: w.label || w.rawLabel || '' }];
    }
    if (pref === 'prev') {
      const w = defIdx > 0 ? weeks[defIdx - 1] : defWeek;
      return [{ value: w.value, label: w.label || w.rawLabel || '' }];
    }
    if (pref === 'next_2_weeks') {
      const slice = [weeks[defIdx], weeks[defIdx + 1]].filter(Boolean);
      const seen = new Set();
      return slice.filter(w => {
        if (seen.has(w.value)) return false;
        seen.add(w.value);
        return true;
      }).map(w => ({ value: w.value, label: w.label || w.rawLabel || '' }));
    }
    if (pref === 'all_available_weeks') {
      const slice = weeks.slice(defIdx, defIdx + 4).filter(Boolean);
      const seen = new Set();
      return slice.filter(w => {
        if (seen.has(w.value)) return false;
        seen.add(w.value);
        return true;
      }).map(w => ({ value: w.value, label: w.label || w.rawLabel || '' }));
    }
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(pref) || /^\d{4}-\d{2}-\d{2}$/.test(pref)) {
      const isoTarget = /^\d{2}\.\d{2}\.\d{4}$/.test(pref)
        ? pref.split('.').reverse().join('-')
        : pref;
      const targetMs = Date.parse(`${isoTarget}T12:00:00Z`);
      if (Number.isFinite(targetMs)) {
        let best = defWeek;
        let bestDiff = Infinity;
        for (const w of weeks) {
          if (!w || !w.value) continue;
          const wIso = /^\d{2}\.\d{2}\.\d{4}$/.test(w.value) ? w.value.split('.').reverse().join('-') : w.value;
          const wMs = Date.parse(`${wIso}T12:00:00Z`);
          if (!Number.isFinite(wMs)) continue;
          const diff = targetMs - wMs;
          if (diff >= 0 && diff < 7 * 86400 * 1000) {
            best = w;
            break;
          }
          if (Math.abs(diff) < bestDiff) {
            bestDiff = Math.abs(diff);
            best = w;
          }
        }
        return [{ value: best.value, label: best.label || best.rawLabel || '' }];
      }
    }
    return [{ value: defWeek.value, label: defWeek.label || defWeek.rawLabel || '' }];
  }

  function pickWeekDateParam(weekPreference) {
    const resolved = resolveWeekDateParams(weekPreference);
    return (resolved[0] && resolved[0].value) || '';
  }

  function resolveOriginPoint(userContext, gps = {}) {
    const roomsMeta = getRoomsMeta() || {};
    const graph = getCampusGraph();

    // 1. GPS active
    if (gps && gps.active) {
      const hasX = gps.x != null && gps.x !== '' && Number.isFinite(Number(gps.x));
      const hasY = gps.y != null && gps.y !== '' && Number.isFinite(Number(gps.y));
      const gpsFloorNum = (gps.floor != null && gps.floor !== '' && Number.isFinite(Number(gps.floor))) ? Number(gps.floor) : 1;
      let gpsNodeId = (gps.nearestNodeId && graph && graph.nodes && graph.nodes[gps.nearestNodeId]) ? gps.nearestNodeId : null;
      if (!gpsNodeId && hasX && hasY && graph && graph.nodes) {
        let bestD = Infinity;
        for (const [nid, n] of Object.entries(graph.nodes)) {
          if (n && Number(n.floor) === gpsFloorNum && String(n.building || 'C') === String(gps.building || 'C')) {
            const d = Math.hypot((n.x || 0) - Number(gps.x), (n.y || 0) - Number(gps.y));
            if (d < bestD) { bestD = d; gpsNodeId = nid; }
          }
        }
      }
      return {
        kind: 'gps',
        roomId: '__GPS__',
        nodeId: gpsNodeId,
        floor: gpsFloorNum,
        building: String(gps.building || 'C'),
        shortLabel: `GPS (${gpsFloorNum} эт.)`,
        detailLabel: 'ваша точка GPS'
      };
    }

    // 2. Registered user's current active class room
    if (userContext.currentLessonRoomId && roomsMeta[userContext.currentLessonRoomId]) {
      const rm = roomsMeta[userContext.currentLessonRoomId];
      const short = getRoomScheduleShortName(rm);
      return {
        kind: 'current_room',
        roomId: userContext.currentLessonRoomId,
        nodeId: resolveRoomNodeId(userContext.currentLessonRoomId),
        floor: rm.floor ?? 1,
        building: rm.building || 'C',
        shortLabel: `Ауд. ${short} (текущая пара)`,
        detailLabel: `ауд. ${short} (${rm.floor} эт.)`
      };
    }

    // 3. Wing Entrance / Foyer fallback
    const entrances = ['C_entrance_c', 'C_entrance_l', 'C_entrance_r', 'C_hall_f1_main', 'C_hall_f1_l', 'C_hall_f1_r'].filter(id => roomsMeta[id]);
    const defaultEntrId = entrances[0] || Object.keys(roomsMeta).find(k => roomsMeta[k].type === 'entrance') || 'C_hall_f1_main';
    const entMeta = roomsMeta[defaultEntrId];
    const rawShort = entMeta && entMeta.shortName ? String(entMeta.shortName).trim() : '';
    const cleanShort = (rawShort && !/[\u{1F300}-\u{1FAFF}🚪]/u.test(rawShort)) ? rawShort : 'Главный вход';
    return {
      kind: 'entrance',
      roomId: defaultEntrId,
      nodeId: resolveRoomNodeId(defaultEntrId),
      floor: entMeta ? (entMeta.floor ?? 1) : 1,
      building: entMeta ? (entMeta.building || 'C') : 'C',
      shortLabel: cleanShort,
      detailLabel: entMeta ? `${entMeta.name} (1 эт.)` : 'Главный вход (1 эт.)'
    };
  }

  /**
   * Builds full authoritative system context for a request.
   */
  async function buildAiSystemContext(payload = {}) {
    const query = String(payload.query || payload.message || '').trim();
    const currentBuilding = String(payload.currentBuilding || 'C').trim() || 'C';
    const currentFloor = (payload.currentFloor != null && payload.currentFloor !== '' && Number.isFinite(Number(payload.currentFloor)))
      ? Number(payload.currentFloor)
      : 1;
    const userId = String(payload.userId || '').trim();
    const clientProfile = (payload.clientProfile && typeof payload.clientProfile === 'object') ? payload.clientProfile : {};
    const gps = (payload.gps && typeof payload.gps === 'object') ? payload.gps : {};
    const history = Array.isArray(payload.history) ? payload.history : [];

    const clock = getMoscowClockNow();
    const hh = String(Math.floor(clock.nowMin / 60)).padStart(2, '0');
    const mm = String(clock.nowMin % 60).padStart(2, '0');
    const timeStr = `${hh}:${mm}`;
    const parity = getAcademicWeekParity();
    const bellSlots = RGRTU_BELL_SLOTS || [];

    const activeSlot = bellSlots.find(s => clock.nowMin >= s.startMin && clock.nowMin <= s.endMin) || null;
    const nextSlot = bellSlots.find(s => s.startMin > clock.nowMin) || null;
    const breakRemainingMin = activeSlot
      ? 0
      : (nextSlot ? Math.max(0, nextSlot.startMin - clock.nowMin) : 0);

    // Resolve registered user profile
    const dbUser = userId ? userStore.getUser(userId) : null;
    const telegramLinked = Boolean(
      (dbUser && (dbUser.telegramId || dbUser.username)) || clientProfile.telegramLinked
    );
    const targetName = String((dbUser && dbUser.targetName) || clientProfile.targetName || '').trim();
    const role = (dbUser && dbUser.role === 'lecturer') || clientProfile.role === 'lecturer' ? 'lecturer' : 'student';
    const firstName = String((dbUser && dbUser.firstName) || clientProfile.firstName || '').trim();
    const isRegistered = Boolean(telegramLinked || targetName);

    let facultyCode = '';
    let deaneryId = '';
    let deaneryName = '';
    let currentLesson = null;
    let nextLessonToday = null;
    let userTodaySchedule = null;
    let resolvedEntityObj = null;
    let personalScheduleLoadAttempted = false;

    const applyPersonalSchedule = (sched) => {
      if (!sched || !Array.isArray(sched.days)) return;
      const todayDay = sched.days.find(d =>
        d.date === clock.todayISO || String(d.dayName || '').toLowerCase() === clock.todayDayName.toLowerCase()
      );
      if (todayDay && Array.isArray(todayDay.lessons)) {
        userTodaySchedule = todayDay;
        currentLesson = null;
        nextLessonToday = null;
        for (const l of todayDay.lessons) {
          const b = parseLessonTimeBounds(l.time);
          if (!b) continue;
          if (clock.nowMin >= b.startMin && clock.nowMin <= b.endMin) {
            currentLesson = { ...l, bounds: b };
          } else if (b.startMin > clock.nowMin && !nextLessonToday) {
            nextLessonToday = { ...l, bounds: b };
          }
        }
        // If currently on break just after a class (< 45 min ago), treat just-ended class room as fallback origin
        if (!currentLesson) {
          const recentEnded = [...todayDay.lessons]
            .map(l => ({ l, b: parseLessonTimeBounds(l.time) }))
            .filter(x => x.b && clock.nowMin >= x.b.endMin && (clock.nowMin - x.b.endMin) <= 45)
            .sort((a, b) => b.b.endMin - a.b.endMin)[0];
          if (recentEnded) {
            currentLesson = { ...recentEnded.l, bounds: recentEnded.b, justEnded: true };
          }
        }
      }
    };

    const entityType = role === 'lecturer' ? 'lecturer' : 'group';

    if (targetName && getCacheStatus().ready) {
      const entityMatches = role === 'lecturer'
        ? findMatchingLecturers(targetName)
        : [resolveGroupEntityByName(targetName)].filter(Boolean);
      if (entityMatches.length > 0) {
        resolvedEntityObj = entityMatches[0];
        facultyCode = resolvedEntityObj.facultyCode || resolvedEntityObj.faculty || '';
        const facUpper = String(facultyCode).toUpperCase();
        deaneryId = FACULTY_TO_DEANERY[facUpper] || '';
        const roomsMeta = getRoomsMeta() || {};
        if (deaneryId && roomsMeta[deaneryId]) {
          deaneryName = roomsMeta[deaneryId].name;
        }

        // 0ms synchronous cache lookup first — eliminates blocking HTTP waits on fast queries
        if (typeof getCachedEntityScheduleFast === 'function') {
          try {
            const syncSched = getCachedEntityScheduleFast(entityType, resolvedEntityObj, '', {
              lite: true,
              allowStale: true,
              allowLocalFallback: true
            });
            if (syncSched) {
              applyPersonalSchedule(syncSched);
              personalScheduleLoadAttempted = true;
            }
          } catch (e) {}
        }
      }
    }

    const userContext = {
      userId,
      isRegistered,
      telegramLinked,
      firstName,
      role,
      targetName,
      facultyCode,
      deaneryId,
      deaneryName,
      currentLesson,
      currentLessonRoomId: currentLesson && currentLesson.roomId ? currentLesson.roomId : null,
      nextLessonToday,
      userTodaySchedule
    };

    let origin = resolveOriginPoint(userContext, gps);
    const tone = detectUserTone(query);

    const recentTurns = history.slice(-10).map(item => ({
      role: item && item.role === 'user' ? 'user' : 'assistant',
      text: String((item && (item.text || item.answer || item.reply_text)) || '').trim().slice(0, 600),
      roomIds: Array.isArray(item && item.roomIds) ? item.roomIds.filter(Boolean).slice(0, 6) : [],
      entitySchedule: (item && item.entitySchedule && item.entitySchedule.type && item.entitySchedule.name)
        ? { type: String(item.entitySchedule.type), name: String(item.entitySchedule.name) }
        : null
    })).filter(t => t.text);

    let lastEntitySchedule = null;
    let lastRoomIds = [];
    for (let i = recentTurns.length - 1; i >= 0; i--) {
      if (!lastEntitySchedule && recentTurns[i].entitySchedule) lastEntitySchedule = recentTurns[i].entitySchedule;
      if (!lastRoomIds.length && recentTurns[i].roomIds.length) lastRoomIds = recentTurns[i].roomIds;
    }

    const profileSummary = targetName
      ? `${role === 'lecturer' ? 'Преп.' : 'Группа'} ${targetName}`
      : (telegramLinked ? (firstName || 'Авторизован') : 'Гость');

    const ctxObj = {
      query,
      currentBuilding,
      currentFloor,
      clock: {
        ...clock,
        timeStr,
        academicWeek: parity.weekNumber,
        academicParity: parity.type,
        activeSlot,
        nextSlot,
        breakRemainingMin
      },
      user: userContext,
      origin,
      tone,
      history: recentTurns,
      lastEntitySchedule,
      lastRoomIds,
      contextMeta: {
        profileSummary,
        originSummary: origin.shortLabel,
        isRegistered,
        originKind: origin.kind,
        currentLessonRoomId: userContext.currentLessonRoomId || null,
        academicParity: parity.type,
        timeStr
      },
      async ensureUserTodayScheduleLoaded() {
        if (personalScheduleLoadAttempted || userContext.userTodaySchedule || !resolvedEntityObj) return;
        personalScheduleLoadAttempted = true;
        try {
          const sched = await fetchCompleteEntitySchedule(entityType, resolvedEntityObj, '', { lite: true });
          applyPersonalSchedule(sched);
          userContext.currentLesson = currentLesson;
          userContext.currentLessonRoomId = currentLesson && currentLesson.roomId ? currentLesson.roomId : null;
          userContext.nextLessonToday = nextLessonToday;
          userContext.userTodaySchedule = userTodaySchedule;
          origin = resolveOriginPoint(userContext, gps);
          ctxObj.origin = origin;
          ctxObj.contextMeta.originSummary = origin.shortLabel;
          ctxObj.contextMeta.originKind = origin.kind;
          ctxObj.contextMeta.currentLessonRoomId = userContext.currentLessonRoomId;
        } catch (e) {}
      }
    };

    // Only await live personal schedule upfront if sync cache missed AND the query itself depends on personal today's lessons/origin
    const needsPersonalTodayNow = /(?:успе[юе]\S*\s+.*(?:поесть|покушать|похавать|перекус|в\s+столов|в\s+буфет)|хватит\s+ли\s+времени|где\s+(?:ближайш\S*\s+(?:буфет|столов|туалет|wc|медпункт)|моя\s+пара)|куда\s+мне\s+идти|маршрут\s+до)/i.test(query);
    if (!personalScheduleLoadAttempted && resolvedEntityObj && needsPersonalTodayNow) {
      await ctxObj.ensureUserTodayScheduleLoaded();
    }

    return ctxObj;
  }

  // ==================== DETERMINISTIC TOOL SUITE ====================

  function createToolRunner(ctx, collector) {
    const roomsMeta = getRoomsMeta() || {};
    const scheduleCache = getScheduleCache() || {};
    const scheduleIndex = getScheduleIndex();

    const tools = {
      async get_schedule({
        entityType = '',
        entityName = '',
        dayFilter = '',
        weekPreference = 'current',
        lessonTypeFilter = '',
        subjectFilter = '',
        peerFilter = '',
        attachCard = true
      } = {}) {
        const cleanName = String(entityName || '').trim();
        let targetObj = null;
        let resolvedType = entityType === 'lecturer' || entityType === 'group' ? entityType : '';

        if (!cleanName && ctx.user.targetName) {
          resolvedType = ctx.user.role === 'lecturer' ? 'lecturer' : 'group';
          targetObj = resolvedType === 'lecturer'
            ? (findMatchingLecturers(ctx.user.targetName)[0] || null)
            : resolveGroupEntityByName(ctx.user.targetName);
        } else if (cleanName) {
          if (resolvedType === 'lecturer') {
            targetObj = findMatchingLecturers(cleanName)[0] || null;
          } else if (resolvedType === 'group') {
            targetObj = resolveGroupEntityByName(cleanName);
          } else {
            const lec = findMatchingLecturers(cleanName);
            const grp = findMatchingGroups(cleanName);
            if (lec.length > 0 && (!grp.length || /[а-яё]{3,}/i.test(cleanName))) {
              resolvedType = 'lecturer';
              targetObj = lec[0];
            } else if (grp.length > 0) {
              resolvedType = 'group';
              targetObj = grp[0];
            }
          }
        }

        if (!targetObj || !resolvedType) {
          return { found: false, reason: 'Не найдена группа или преподаватель с таким названием.' };
        }

        const weekSpecs = resolveWeekDateParams(weekPreference || 'current');
        const schedResults = await Promise.all(
          weekSpecs.map(w => fetchScheduleFastOrLive(resolvedType, targetObj, w.value || '').catch(() => null))
        );
        const validScheds = schedResults.filter(Boolean);
        if (validScheds.length === 0) {
          return { found: false, reason: 'Расписание временно недоступно.' };
        }

        const primarySched = validScheds[0];
        const multiWeek = validScheds.length > 1;
        const combinedDays = [];
        const weeksChecked = [];
        for (const sc of validScheds) {
          const wLbl = sc.selectedWeek ? (sc.selectedWeek.label || sc.selectedWeek.rawLabel || '') : '';
          if (wLbl && !weeksChecked.includes(wLbl)) weeksChecked.push(wLbl);
          for (const d of (sc.days || [])) {
            if (!d) continue;
            combinedDays.push({
              ...d,
              _weekLabel: wLbl
            });
          }
        }

        const requestedDays = resolveRequestedDays(dayFilter, ctx.query);
        const requestedDaySet = new Set(requestedDays.map(d => String(d).toLowerCase()));
        const sliceLabel = formatDaySliceLabel(requestedDays);
        const filteredDays = requestedDaySet.size > 0
          ? combinedDays.filter(d => requestedDaySet.has(String(d.dayName || '').toLowerCase()))
          : combinedDays.filter(d => Array.isArray(d.lessons) && d.lessons.length > 0);

        const wantsFullSchedule = /\b(?:полн\S*\s+расписани|вс[её]\s+расписани|все\s+пары)\b/i.test(String(ctx?.query || ''));
        const inferredTypeFilter = (!lessonTypeFilter && !wantsFullSchedule) ? detectLessonTypeFilterInQuery(ctx?.query) : null;
        const normTypeFilter = normalizeLessonTypeFilter(lessonTypeFilter || inferredTypeFilter);
        const subjTokens = String(subjectFilter || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .split(/[^a-zа-я0-9]+/i)
          .filter(t => t.length >= 2);
        const peerClean = String(peerFilter || '').toLowerCase().replace(/ё/g, 'е').trim();
        const hasFilter = Boolean(normTypeFilter || subjTokens.length > 0 || peerClean);

        const byLessonType = {};
        let totalLessonsBeforeFilter = 0;
        let matchedLessonsCount = 0;
        let hasCredits = false;
        let hasExams = false;
        let hasConsultations = false;
        const standardSlots = (Array.isArray(RGRTU_BELL_SLOTS) && RGRTU_BELL_SLOTS.length > 0)
          ? RGRTU_BELL_SLOTS.slice(0, 6)
          : [
              { num: 1, start: '08:10', end: '09:45' },
              { num: 2, start: '09:55', end: '11:30' },
              { num: 3, start: '11:40', end: '13:15' },
              { num: 4, start: '13:35', end: '15:10' },
              { num: 5, start: '15:20', end: '16:55' },
              { num: 6, start: '17:05', end: '18:40' }
            ];
        const dayBounds = [];
        const freeSlotsByDay = [];

        const mapLessonRow = (l) => {
          const roomMeta = l.roomId ? roomsMeta[l.roomId] : null;
          const roomLabel = l.roomShort || (roomMeta ? getRoomScheduleShortName(roomMeta) : '');
          const extra = resolvedType === 'lecturer'
            ? [l.group, l.subgroup].filter(Boolean).join(' · ')
            : [l.lecturer, l.subgroup].filter(Boolean).join(' · ');
          return {
            time: normalizeScheduleTimeSlot(String(l.time || '')),
            subject: String(l.subject || ''),
            type: String(l.type || ''),
            subgroup: l.subgroup || '',
            group: l.group || '',
            lecturer: l.lecturer || '',
            lecturers: Array.isArray(l.lecturers) ? l.lecturers : (l.lecturer ? [l.lecturer] : []),
            roomId: l.roomId || null,
            roomShort: roomLabel,
            roomName: roomLabel,
            floor: roomMeta ? roomMeta.floor : (l.floor ?? null),
            building: (roomMeta && roomMeta.building) || l.building || 'C',
            buildingName: l.buildingName || '',
            meta: extra
          };
        };

        const weekLabel = multiWeek
          ? weeksChecked.filter(Boolean).join(' + ') || ctx.clock.academicParity
          : (primarySched.selectedWeek ? (primarySched.selectedWeek.label || primarySched.selectedWeek.rawLabel || '') : ctx.clock.academicParity);
        const roomIds = new Set();
        const cardDaysAll = [];

        for (const d of filteredDays) {
          const rawLessons = Array.isArray(d.lessons) ? d.lessons : [];
          const occupiedStartSet = new Set();
          let minStart = Infinity;
          let maxEnd = -Infinity;
          let firstStart = '';
          let lastEnd = '';

          for (const l of rawLessons) {
            totalLessonsBeforeFilter++;
            const tNorm = normalizeLessonType(l.type || '') || String(l.type || 'Занятие').trim() || 'Занятие';
            byLessonType[tNorm] = (byLessonType[tNorm] || 0) + 1;
            if (lessonMatchesTypeFilter(l.type, 'credit')) hasCredits = true;
            if (lessonMatchesTypeFilter(l.type, 'exam')) hasExams = true;
            if (lessonMatchesTypeFilter(l.type, 'consultation')) hasConsultations = true;

            const bounds = parseLessonTimeBounds(l.time);
            if (bounds) {
              occupiedStartSet.add(bounds.startStr);
              if (bounds.startMin < minStart) { minStart = bounds.startMin; firstStart = bounds.startStr; }
              if (bounds.endMin > maxEnd) { maxEnd = bounds.endMin; lastEnd = bounds.endStr; }
            }
          }

          const daySlotsCount = new Set(rawLessons.map(r => String(r.time || '').trim()).filter(Boolean)).size || rawLessons.length;
          if (rawLessons.length > 0) {
            dayBounds.push({
              dayName: d.dayName || '',
              date: d.date || '',
              pairsCount: daySlotsCount,
              firstStart: firstStart || null,
              lastEnd: lastEnd || null
            });
          }

          if (String(d.dayName || '').toLowerCase() !== 'воскресенье') {
            const freeSlots = standardSlots
              .filter(s => !occupiedStartSet.has(s.start))
              .map(s => ({ pairNum: s.num, time: `${s.start}–${s.end}` }));
            freeSlotsByDay.push({
              dayName: d.dayName || '',
              date: d.date || '',
              freeSlots
            });
          }

          const matchingRaw = hasFilter
            ? rawLessons.filter(l => {
                if (normTypeFilter && !lessonMatchesTypeFilter(l.type, normTypeFilter)) return false;
                if (subjTokens.length > 0) {
                  const sLow = String(l.subject || '').toLowerCase().replace(/ё/g, 'е');
                  if (!subjTokens.every(t => sLow.includes(t))) return false;
                }
                if (peerClean) {
                  const peerHay = [
                    l.group,
                    l.lecturer,
                    ...(Array.isArray(l.lecturers) ? l.lecturers : [])
                  ].join(' ').toLowerCase().replace(/ё/g, 'е');
                  if (!peerHay.includes(peerClean)) return false;
                }
                return true;
              })
            : rawLessons;

          matchedLessonsCount += matchingRaw.length;
          const rows = matchingRaw.map(l => {
            if (l.roomId && roomsMeta[l.roomId]) roomIds.add(l.roomId);
            return mapLessonRow(l);
          });
          if (hasFilter && rows.length === 0) continue;

          const uniqueSlotCount = new Set(rows.map(r => String(r.time || '').trim()).filter(Boolean)).size || rows.length;
          cardDaysAll.push({
            dayName: d.dayName || '',
            date: d.date || '',
            dateText: d.dateText || '',
            dateLabel: d.dateLabel || '',
            pairsCount: uniqueSlotCount,
            lessons: rows
          });
        }

        const matchedPairsCount = cardDaysAll.reduce((acc, d) => acc + (d.pairsCount ?? d.lessons.length), 0);
        collector.entitySchedule = { type: resolvedType, name: targetObj.name };
        const shouldAttachCard = attachCard !== false && (!hasFilter || matchedLessonsCount > 0);
        if (shouldAttachCard) {
          const filterLabel = normTypeFilter ? getLessonTypeFilterDisplayLabel(normTypeFilter) : '';
          collector.scheduleCards.push({
            type: 'schedule_day',
            filtered: Boolean(hasFilter),
            title: resolvedType === 'lecturer'
              ? (primarySched.fullName || primarySched.name)
              : `Группа ${primarySched.name}`,
            subtitle: [filterLabel ? `фильтр: ${filterLabel}` : '', sliceLabel, weekLabel || ctx.clock.academicParity].filter(Boolean).join(' · '),
            entityType: resolvedType,
            entityName: targetObj.name,
            days: cardDaysAll
          });
          [...roomIds].slice(0, 6).forEach(id => collector.roomIds.add(id));
        }

        return {
          found: true,
          entityType: resolvedType,
          name: targetObj.name,
          fullName: primarySched.fullName || primarySched.name,
          department: primarySched.department || targetObj.department || '',
          weekLabel,
          sliceLabel: sliceLabel || null,
          lessonTypeFilter: normTypeFilter || null,
          lessonTypeFilterLabel: normTypeFilter ? getLessonTypeFilterDisplayLabel(normTypeFilter) : null,
          subjectFilter: subjectFilter || null,
          peerFilter: peerFilter || null,
          nowStatus: primarySched.nowStatus,
          daysCountWithLessons: cardDaysAll.filter(d => d.lessons.length > 0).length,
          days: cardDaysAll,
          analytics: {
            totalLessonsBeforeFilter,
            matchedLessonsCount,
            matchedPairsCount,
            byLessonType,
            hasCredits,
            hasExams,
            hasConsultations,
            dayBounds,
            freeSlotsByDay: freeSlotsByDay.slice(0, 7),
            weeksChecked: weeksChecked.length ? weeksChecked : [weekLabel].filter(Boolean)
          }
        };
      },

      async check_room_status({ roomQuery = '', dayFilter = '' } = {}) {
        const res = smartFindRooms(roomsMeta, roomQuery, 8);
        if (!res.candidates.length) {
          return { found: false, reason: `Помещение «${roomQuery}» не найдено в справочнике кампуса.` };
        }

        if (res.ambiguous) {
          const candCards = res.candidates.slice(0, 5).map(c => enrichRoomCard(c.id)).filter(Boolean);
          candCards.forEach(c => collector.roomIds.add(c.id));
          collector.ambiguousCandidates = candCards;
          return {
            found: true,
            ambiguous: true,
            candidates: candCards.map(c => ({ id: c.id, name: c.name, shortName: c.shortName, floor: c.floor, statusText: c.statusText }))
          };
        }

        const primary = res.exact[0] || res.candidates[0];
        const card = enrichRoomCard(primary.id);
        if (card) collector.roomIds.add(card.id);

        const meta = primary.meta;
        const entry = scheduleCache[primary.id];
        const requestedDays = resolveRequestedDays(dayFilter, ctx.query);
        const requestedDaySet = new Set(requestedDays.map(d => String(d).toLowerCase()));
        const sliceLabel = formatDaySliceLabel(requestedDays);
        const days = entry && Array.isArray(entry.days)
          ? (requestedDaySet.size > 0
              ? entry.days.filter(d => requestedDaySet.has(String(d.dayName || '').toLowerCase()))
              : entry.days.filter(d => Array.isArray(d.lessons) && d.lessons.length > 0))
          : [];

        if (requestedDaySet.size > 0 && days.length > 0) {
          collector.scheduleCards.push({
            type: 'schedule_day',
            title: meta.name,
            subtitle: `${meta.floor} этаж · ${sliceLabel || days[0].dayName}`,
            entityType: 'classroom',
            entityName: getRoomScheduleShortName(meta),
            days: days.map(d => ({
              dayName: d.dayName,
              date: d.date,
              dateText: d.dateText || '',
              dateLabel: d.dateLabel || '',
              lessons: (d.lessons || []).map(l => ({
                time: l.time,
                subject: l.subject,
                type: l.type,
                subgroup: l.subgroup || '',
                group: l.group || '',
                lecturer: l.lecturer || '',
                lecturers: Array.isArray(l.lecturers) ? l.lecturers : (l.lecturer ? [l.lecturer] : []),
                subgroups: Array.isArray(l.subgroups) ? l.subgroups : undefined,
                roomId: primary.id,
                roomShort: getRoomScheduleShortName(meta),
                roomName: getRoomScheduleShortName(meta),
                floor: meta.floor,
                building: meta.building || 'C',
                meta: [l.group, l.lecturer].filter(Boolean).join(' · ')
              }))
            }))
          });
        }

        const reviews = userStore.getApprovedRoomReviews(primary.id).slice(0, 3);
        return {
          found: true,
          ambiguous: false,
          room: card,
          scheduleDays: days.slice(0, 3).map(d => ({
            dayName: d.dayName,
            lessons: (d.lessons || []).map(l => `${l.time} ${l.type || ''} ${l.subject} (${l.group || ''} ${l.lecturer || ''})`.trim())
          })),
          reviews: reviews.map(r => `${r.rating}/5: ${r.text}`)
        };
      },

      async get_free_rooms({ floor = null, dayFilter = '', pairNumber = null } = {}) {
        if (!getCacheStatus().ready) {
          return { ready: false, progress: getCacheStatus().progress };
        }
        const targetFloor = (floor !== null && floor !== undefined && floor !== '') ? Number(floor) : null;
        let customMin = null;
        if (pairNumber) {
          const slot = (RGRTU_BELL_SLOTS || []).find(s => s.num === Number(pairNumber));
          if (slot) customMin = slot.startMin + 5;
        }
        let customDay = null;
        if (dayFilter && String(dayFilter).trim()) {
          const resolvedDays = resolveRequestedDays(String(dayFilter).trim(), ctx.query);
          const candidateDay = resolvedDays.find(d => ALL_SEVEN_DAYS.includes(d));
          customDay = candidateDay || null;
        }

        const freeList = [];
        for (const [id, meta] of Object.entries(roomsMeta)) {
          if (!meta || !meta.classroom) continue;
          if (targetFloor !== null && !isNaN(targetFloor) && Number(meta.floor) !== targetFloor) continue;
          const st = computeFreeStatus(id, customDay, customMin);
          if (st && !st.noSchedule) {
            const tm = st.untilText.match(/(\d{1,2}):(\d{2})/);
            const priority = tm ? (parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10)) : 24 * 60;
            freeList.push({
              id,
              priority,
              floorDiff: Math.abs((meta.floor ?? 1) - ctx.currentFloor)
            });
          }
        }
        freeList.sort((a, b) => b.priority - a.priority || a.floorDiff - b.floorDiff);
        const topRooms = freeList.slice(0, 6).map(x => enrichRoomCard(x.id)).filter(Boolean);
        topRooms.forEach(r => collector.roomIds.add(r.id));

        const isNowQuery = !customDay && !pairNumber;
        if (isNowQuery) {
          collector.openFreePanel = true;
          collector.freeWidget = {
            type: 'free_rooms_widget',
            floor: (targetFloor !== null && !isNaN(targetFloor)) ? targetFloor : 'all',
            totalFree: freeList.length
          };
        }

        return {
          ready: true,
          floor: targetFloor,
          dayFilter: customDay || 'сегодня/сейчас',
          totalFree: freeList.length,
          topRooms
        };
      },

      async find_poi({ category = 'buffet', onlyCurrentFloor = false, targetFloor = null, wcGender = '', facultyHint = '', highlightAll = false } = {}) {
        const cat = String(category || 'buffet').toLowerCase();
        const originNode = ctx.origin.nodeId || resolveRoomNodeId(ctx.origin.roomId);

        const flFilter = (targetFloor !== null && targetFloor !== undefined && !isNaN(Number(targetFloor)))
          ? Number(targetFloor)
          : (onlyCurrentFloor ? ctx.currentFloor : null);

        let candidateIds = [];
        let resolvedWcGender = 'any';
        let wcFallbackNotice = '';
        let resolvedFaculty = null;

        if (cat === 'dekanat') {
          const allDeaneryIds = Object.keys(roomsMeta).filter(id =>
            roomsMeta[id] && (roomsMeta[id].type === 'dekanat' || /деканат/i.test(roomsMeta[id].name || ''))
          );
          const namedFac = detectNamedFacultyInQuery(facultyHint) || detectNamedFacultyInQuery(ctx.query);
          const wantsAll = Boolean(highlightAll) || /(?:деканат(?:ы|ов|ам|ах)|все\s+деканат)/i.test(ctx.query);

          if (wantsAll && !namedFac) {
            candidateIds = allDeaneryIds;
            collector.maxRoomsCap = 10;
          } else if (namedFac && FACULTY_TO_DEANERY[namedFac] && roomsMeta[FACULTY_TO_DEANERY[namedFac]]) {
            candidateIds = [FACULTY_TO_DEANERY[namedFac]];
            resolvedFaculty = namedFac;
          } else if (ctx.user.deaneryId && roomsMeta[ctx.user.deaneryId] && (/мо[йя]|у\s+меня|сво[йя]/i.test(ctx.query) || !namedFac)) {
            candidateIds = [ctx.user.deaneryId];
            resolvedFaculty = ctx.user.facultyCode || null;
          } else {
            candidateIds = allDeaneryIds;
          }
        } else if (cat === 'wc') {
          const allWcIds = Object.keys(roomsMeta).filter(id => roomsMeta[id] && roomsMeta[id].type === 'wc');
          resolvedWcGender = (wcGender === 'male' || wcGender === 'female')
            ? wcGender
            : detectWcGenderInQuery(ctx.query);

          const isMaleRoom = (id) => /мужск/i.test(roomsMeta[id]?.name || '');
          const isFemaleRoom = (id) => /женск/i.test(roomsMeta[id]?.name || '');
          const isUnlabeledWc = (id) => !isMaleRoom(id) && !isFemaleRoom(id);

          if (resolvedWcGender === 'male') {
            const onRequestedFloorMale = flFilter !== null
              ? allWcIds.filter(id => Number(roomsMeta[id]?.floor) === flFilter && isMaleRoom(id))
              : allWcIds.filter(isMaleRoom);
            if (onRequestedFloorMale.length > 0) {
              candidateIds = onRequestedFloorMale;
            } else {
              const allMale = allWcIds.filter(isMaleRoom);
              const unlabeledOnFloor = flFilter !== null
                ? allWcIds.filter(id => Number(roomsMeta[id]?.floor) === flFilter && isUnlabeledWc(id))
                : [];
              candidateIds = allMale.length > 0 ? [...unlabeledOnFloor, ...allMale] : allWcIds.filter(id => !isFemaleRoom(id));
              if (flFilter !== null) {
                wcFallbackNotice = unlabeledOnFloor.length > 0
                  ? `На ${flFilter} этаже туалеты на схеме без указания пола (мужской или женский). Отметил ближайшие подписанные мужские туалеты и общие метки этажа.`
                  : `На ${flFilter} этаже нет туалетов с пометкой «Мужской»; показаны мужские туалеты на ближайших этажах.`;
              }
            }
          } else if (resolvedWcGender === 'female') {
            const onRequestedFloorFemale = flFilter !== null
              ? allWcIds.filter(id => Number(roomsMeta[id]?.floor) === flFilter && isFemaleRoom(id))
              : allWcIds.filter(isFemaleRoom);
            if (onRequestedFloorFemale.length > 0) {
              candidateIds = onRequestedFloorFemale;
            } else {
              const allFemale = allWcIds.filter(isFemaleRoom);
              const unlabeledOnFloor = flFilter !== null
                ? allWcIds.filter(id => Number(roomsMeta[id]?.floor) === flFilter && isUnlabeledWc(id))
                : [];
              candidateIds = allFemale.length > 0 ? [...unlabeledOnFloor, ...allFemale] : allWcIds.filter(id => !isMaleRoom(id));
              if (flFilter !== null) {
                wcFallbackNotice = unlabeledOnFloor.length > 0
                  ? `На ${flFilter} этаже туалеты на схеме без указания пола (женский или мужской). Отметил ближайшие подписанные женские туалеты и общие метки этажа.`
                  : `На ${flFilter} этаже нет туалетов с пометкой «Женский»; показаны женские туалеты на ближайших этажах.`;
              }
            }
          } else {
            candidateIds = allWcIds;
          }
        } else if (cat === 'buffet' || cat === 'medical' || cat === 'wardrobe' || cat === 'gym' || cat === 'entrance') {
          candidateIds = Object.keys(roomsMeta).filter(id => roomsMeta[id] && roomsMeta[id].type === cat);
        } else {
          candidateIds = searchRoomsInMeta(roomsMeta, cat, 8).map(r => r.id);
        }

        const allRanked = candidateIds.map(id => {
          const node = resolveRoomNodeId(id);
          const metrics = (originNode && node) ? computeShortestPathBetweenNodes(originNode, node) : null;
          const card = enrichRoomCard(id);
          return {
            id,
            card,
            meters: metrics ? metrics.meters : 9999,
            minutesText: metrics ? metrics.minutesText : null,
            floorDiff: Math.abs((roomsMeta[id]?.floor ?? 1) - ctx.origin.floor)
          };
        }).filter(x => x.card).sort((a, b) => a.meters - b.meters || a.floorDiff - b.floorDiff);

        const filteredRanked = flFilter !== null
          ? allRanked.filter(x => Number(x.card.floor) === flFilter)
          : allRanked;

        const ranked = filteredRanked.length > 0 ? filteredRanked : allRanked;

        const capLimit = (cat === 'dekanat' && ranked.length > 1) || highlightAll ? 10 : 5;
        const top = ranked.slice(0, capLimit);
        top.forEach(item => {
          if (item.meters < 9000) {
            item.card.statusText = `~${item.meters} м (${item.minutesText}) · ${item.card.floor} эт.`;
          }
          collector.roomIds.add(item.id);
        });

        // Always highlight across the ENTIRE building so the user can freely switch floors or open 2.5D mode
        const allBuildingIds = allRanked.map(r => r.id);
        if (allBuildingIds.length > 0) {
          let initialFloor = ctx.currentFloor;
          if (flFilter !== null && allRanked.some(x => Number(x.card.floor) === flFilter)) {
            initialFloor = flFilter;
          } else if (cat === 'dekanat') {
            if (allRanked.length === 1) {
              initialFloor = allRanked[0].card.floor ?? ctx.currentFloor;
            } else if (!allRanked.some(r => Number(r.card.floor) === Number(ctx.currentFloor))) {
              initialFloor = allRanked.filter(r => Number(r.card.floor) === 2).length >= allRanked.filter(r => Number(r.card.floor) === 1).length
                ? 2
                : (allRanked[0]?.card?.floor ?? ctx.currentFloor);
            }
          } else if (!allRanked.some(r => Number(r.card.floor) === Number(ctx.currentFloor))) {
            initialFloor = top[0]?.card?.floor ?? allRanked[0]?.card?.floor ?? ctx.currentFloor;
          }

          let catLabel = 'Объекты на карте';
          if (cat === 'wc') {
            catLabel = resolvedWcGender === 'male' ? 'Мужские туалеты' : (resolvedWcGender === 'female' ? 'Женские туалеты' : 'Туалеты');
          } else if (cat === 'buffet') {
            catLabel = 'Буфеты и столовые';
          } else if (cat === 'dekanat') {
            catLabel = allRanked.length === 1 ? allRanked[0].card.name : 'Деканаты';
          } else if (cat === 'medical') {
            catLabel = 'Медпункт';
          } else if (cat === 'wardrobe') {
            catLabel = 'Гардероб';
          } else if (cat === 'gym') {
            catLabel = 'Спортзалы';
          } else if (cat === 'entrance') {
            catLabel = 'Входы в корпус';
          }

          collector.mapHighlightCategory = {
            roomIds: allBuildingIds,
            floor: initialFloor,
            label: catLabel,
            category: cat
          };
        }

        if (top[0] && (cat !== 'wc' || !onlyCurrentFloor) && ranked.length === 1) {
          collector.suggestedRoute = {
            fromRoomId: ctx.origin.roomId,
            toRoomId: top[0].id
          };
        } else if (top[0] && cat === 'buffet') {
          collector.suggestedRoute = {
            fromRoomId: ctx.origin.roomId,
            toRoomId: top[0].id
          };
        }

        return {
          category: cat,
          wcGender: resolvedWcGender,
          needsGenderClarification: cat === 'wc' && resolvedWcGender === 'any' && !highlightAll,
          wcFallbackNotice: wcFallbackNotice || null,
          originLabel: ctx.origin.detailLabel,
          personalizedFaculty: resolvedFaculty,
          nearest: top[0] ? { ...top[0].card, meters: top[0].meters, minutesText: top[0].minutesText } : null,
          items: top.map(x => ({ ...x.card, meters: x.meters, minutesText: x.minutesText }))
        };
      },

      async highlight_map_objects({ category = 'kafedra', departmentQuery = '', onlyCurrentFloor = false, targetFloor = null } = {}) {
        const cat = String(category || '').toLowerCase();
        const flFilter = (targetFloor !== null && targetFloor !== undefined && !isNaN(Number(targetFloor)))
          ? Number(targetFloor)
          : (onlyCurrentFloor ? ctx.currentFloor : null);
        const deptIndex = (scheduleIndex && scheduleIndex.departmentRoomsIndex) || {};

        let matchedIds = [];
        let label = 'Объекты на карте';

        if (departmentQuery || cat === 'department') {
          const rawDept = String(departmentQuery || ctx.query || '').trim();
          const normDept = rawDept.toLowerCase().replace(/ё/g, 'е')
            .replace(/(?:выдели|подсвети|покажи|найди|отметь|все|аудитории|помещения|кабинеты|кафедры|кафедра|на\s+карте|на\s+этом\s+этаже)/gi, ' ')
            .replace(/\s+/g, ' ').trim();

          const deptKeys = Object.keys(deptIndex);
          const matchedDeptKeys = [];
          for (const key of deptKeys) {
            const info = deptIndex[key];
            const candidates = [key.toLowerCase(), String(info?.deptName || '').toLowerCase()].filter(Boolean);
            const isExactOrSub = normDept && candidates.some(c => normDept.includes(c) || c.includes(normDept));
            if (isExactOrSub) matchedDeptKeys.push(key);
          }

          if (matchedDeptKeys.length === 0 && normDept) {
            const matchedLecs = findMatchingLecturers(normDept);
            const lecDept = matchedLecs[0]?.department || resolveLecturerMeta(matchedLecs[0]?.name)?.department || '';
            const normLecDept = lecDept.toLowerCase().replace(/^каф\.?\s*/i, '').replace(/ё/g, 'е').trim();
            if (normLecDept) {
              for (const key of deptKeys) {
                const info = deptIndex[key];
                const candidates = [key.toLowerCase(), String(info?.deptName || '').toLowerCase()].filter(Boolean);
                if (candidates.some(c => normLecDept.includes(c) || c.includes(normLecDept))) {
                  matchedDeptKeys.push(key);
                }
              }
            }
          }

          if (matchedDeptKeys.length > 0) {
            const firstInfo = deptIndex[matchedDeptKeys[0]];
            label = `Кафедра ${firstInfo?.deptName || matchedDeptKeys[0]}`;
            for (const key of matchedDeptKeys) {
              const info = deptIndex[key];
              (info?.ownedRooms || []).forEach(o => {
                if (o.roomId && roomsMeta[o.roomId]) matchedIds.push(o.roomId);
              });
            }
          }

          if (normDept.length >= 2 && matchedIds.length === 0) {
            const tokens = normDept.split(/\s+/).filter(t => t.length >= 2);
            for (const [id, meta] of Object.entries(roomsMeta)) {
              if (!meta || meta.type === 'stairs') continue;
              const hay = `${id} ${meta.name || ''} ${meta.shortName || ''} ${meta.description || ''}`.toLowerCase().replace(/ё/g, 'е');
              if (tokens.length > 0 && tokens.every(t => hay.includes(t))) {
                matchedIds.push(id);
              }
            }
          }
          matchedIds = [...new Set(matchedIds)];
        } else if (cat === 'kafedra') {
          label = 'Кафедры';
          matchedIds = Object.keys(roomsMeta).filter(id => {
            const m = roomsMeta[id];
            return m && (m.type === 'kafedra' || /^кафедр[аы](?=$|[^а-яёa-z0-9])/i.test(m.name || ''));
          });
        } else if (cat === 'dekanat') {
          label = 'Деканаты';
          matchedIds = Object.keys(roomsMeta).filter(id => {
            const m = roomsMeta[id];
            return m && (m.type === 'dekanat' || /деканат/i.test(m.name || ''));
          });
        } else if (cat === 'rectorate') {
          label = 'Ректорские помещения';
          matchedIds = Object.keys(roomsMeta).filter(id => {
            const m = roomsMeta[id];
            if (!m) return false;
            return /^(?:ректор|проректор)(?=$|[^а-яёa-z0-9])/i.test(String(m.name || '').trim());
          });
        } else if (cat === 'technical') {
          label = 'Технические и служебные помещения';
          matchedIds = Object.keys(roomsMeta).filter(id => {
            const m = roomsMeta[id];
            if (!m) return false;
            return m.type === 'utility' || m.type === 'archive' || /(?:электрощит|элеватор|бойлер|серверн|служебн|кладов|склад|архив|охран|подсоб|ахр|тсо|электрик)/i.test(m.name || '');
          });
        } else if (cat === 'wc') {
          return tools.find_poi({ category: 'wc', onlyCurrentFloor, targetFloor, highlightAll: true });
        } else if (cat === 'buffet') {
          return tools.find_poi({ category: 'buffet', onlyCurrentFloor, targetFloor, highlightAll: true });
        }

        if (matchedIds.length === 0) {
          return { found: false, reason: `Не нашёл подходящих объектов на плане для «${departmentQuery || cat}».` };
        }

        const filteredByFloor = flFilter !== null
          ? matchedIds.filter(id => Number(roomsMeta[id]?.floor) === flFilter)
          : matchedIds;

        let effectiveFloor = flFilter;
        let floorIds = filteredByFloor;
        let usedOtherFloor = false;

        if (effectiveFloor === null || filteredByFloor.length === 0) {
          if (flFilter !== null && filteredByFloor.length === 0) {
            usedOtherFloor = true;
          }
          const floorCounts = new Map();
          for (const id of matchedIds) {
            const fl = Number(roomsMeta[id]?.floor ?? 1);
            floorCounts.set(fl, (floorCounts.get(fl) || 0) + 1);
          }
          const sortedFloors = [...floorCounts.entries()].sort((a, b) =>
            b[1] - a[1] || (a[0] === ctx.currentFloor ? -1 : b[0] === ctx.currentFloor ? 1 : a[0] - b[0])
          );
          effectiveFloor = (floorCounts.get(ctx.currentFloor) > 0 && flFilter === null)
            ? ctx.currentFloor
            : (sortedFloors[0]?.[0] ?? ctx.currentFloor);
          floorIds = matchedIds.filter(id => Number(roomsMeta[id]?.floor) === effectiveFloor);
        }

        collector.maxRoomsCap = 15;
        collector.roomListTitle = flFilter !== null && !usedOtherFloor
          ? `${label} (${effectiveFloor} этаж)`
          : label;

        const displayIds = (flFilter !== null && !usedOtherFloor) ? floorIds : matchedIds;
        displayIds.slice(0, 15).forEach(id => collector.roomIds.add(id));

        // Highlight ALL matched rooms across the entire building so floor switching and 2.5D mode work seamlessly
        collector.mapHighlightCategory = {
          roomIds: matchedIds,
          floor: effectiveFloor,
          label,
          category: cat
        };

        const cards = displayIds.slice(0, 15).map(enrichRoomCard).filter(Boolean);
        return {
          found: true,
          category: cat,
          label,
          requestedFloor: flFilter,
          usedOtherFloor,
          highlightedFloor: effectiveFloor,
          highlightedCount: matchedIds.length,
          floorMatchCount: floorIds.length,
          totalFound: matchedIds.length,
          rooms: cards
        };
      },

      async search_subject_rooms({ subjectQuery = '' } = {}) {
        const stopWords = new Set(['где', 'проходит', 'проходят', 'ведет', 'пары', 'предмет', 'дисциплина', 'по', 'аудитории', 'аудиториях', 'у', 'в', 'на']);
        const tokens = String(subjectQuery || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .split(/[^a-zа-я0-9]+/i)
          .filter(w => w.length >= 3 && !stopWords.has(w));
        if (!tokens.length || !getCacheStatus().ready) {
          return { found: false, reason: 'Не удалось распознать название предмета.' };
        }

        const roomFreq = new Map();
        const lecturers = new Set();
        const subjectsMatched = new Set();

        for (const [roomId, entry] of Object.entries(scheduleCache)) {
          if (!entry || entry.empty || !Array.isArray(entry.days)) continue;
          const meta = roomsMeta[roomId];
          if (!meta) continue;
          for (const day of entry.days) {
            for (const lesson of (day.lessons || [])) {
              const subj = String(lesson.subject || '').trim();
              if (!subj) continue;
              const subjLow = subj.toLowerCase().replace(/ё/g, 'е');
              if (tokens.every(t => subjLow.includes(t))) {
                subjectsMatched.add(subj);
                roomFreq.set(roomId, (roomFreq.get(roomId) || 0) + 1);
                if (lesson.lecturer) lecturers.add(lesson.lecturer);
              }
            }
          }
        }

        if (roomFreq.size === 0) {
          return { found: false, reason: `Дисциплина «${subjectQuery}» не найдена в расписании Главного корпуса.` };
        }

        // Strict cap: max 3 rooms!
        const topRoomIds = [...roomFreq.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([id]) => id);
        const cards = topRoomIds.map(enrichRoomCard).filter(Boolean);
        cards.forEach(c => collector.roomIds.add(c.id));

        return {
          found: true,
          subjects: [...subjectsMatched].slice(0, 3),
          lecturers: [...lecturers].slice(0, 5),
          rooms: cards.slice(0, 3)
        };
      },

      async find_lecturer_now({ lecturerQuery = '' } = {}) {
        const matches = findMatchingLecturers(lecturerQuery);
        if (!matches.length) {
          return { found: false, reason: `Преподаватель «${lecturerQuery}» не найден в индексе.` };
        }
        const lec = matches[0];
        const sched = await fetchScheduleFastOrLive('lecturer', lec, '');
        const lMeta = resolveLecturerMeta(lec.name) || {};
        const deptName = sched?.department || lMeta.department || lec.department || '';

        const nowSt = sched ? sched.nowStatus : null;
        let activeOrNextRoomId = (nowSt && nowSt.roomId && roomsMeta[nowSt.roomId]) ? nowSt.roomId : null;
        let nextLessonInfo = null;

        if (!activeOrNextRoomId && sched && Array.isArray(sched.days)) {
          const todayIdx = sched.days.findIndex(d =>
            d.date === ctx.clock.todayISO || String(d.dayName || '').toLowerCase() === String(ctx.clock.todayDayName || '').toLowerCase()
          );
          const orderedDays = todayIdx >= 0
            ? [...sched.days.slice(todayIdx), ...sched.days.slice(0, todayIdx)]
            : sched.days;

          for (let offset = 0; offset < orderedDays.length; offset++) {
            const d = orderedDays[offset];
            if (!d || !Array.isArray(d.lessons) || !d.lessons.length) continue;
            for (const l of d.lessons) {
              const b = parseLessonTimeBounds(l.time);
              if (offset === 0 && b && b.endMin <= ctx.clock.nowMin) continue;
              if (l.roomId && roomsMeta[l.roomId]) {
                activeOrNextRoomId = l.roomId;
                nextLessonInfo = {
                  dayName: d.dayName || '',
                  time: l.time || '',
                  subject: l.subject || '',
                  roomId: l.roomId,
                  roomShort: l.roomShort || getRoomScheduleShortName(roomsMeta[l.roomId])
                };
                break;
              }
            }
            if (activeOrNextRoomId) break;
          }
        }

        if (activeOrNextRoomId && roomsMeta[activeOrNextRoomId]) {
          collector.roomIds.add(activeOrNextRoomId);
          collector.roomListTitle = nowSt && (nowSt.type === 'busy' || nowSt.status === 'busy')
            ? 'Аудитория преподавателя сейчас'
            : 'Аудитория ближайшей пары';
        }

        let deptRoomCards = [];
        if (deptName) {
          const deptKey = deptName.replace(/^каф\.?\s*/i, '').trim().toUpperCase();
          const deptInfo = scheduleIndex.departmentRoomsIndex[deptKey];
          if (deptInfo && Array.isArray(deptInfo.ownedRooms)) {
            deptRoomCards = deptInfo.ownedRooms.slice(0, 2).map(r => enrichRoomCard(r.roomId)).filter(Boolean);
          }
        }

        collector.entitySchedule = { type: 'lecturer', name: lec.name };

        return {
          found: true,
          name: lec.name,
          fullName: (sched && sched.fullName) || lec.fullName || lec.name,
          regalia: (sched && sched.regalia) || lec.regalia || '',
          department: deptName,
          nowStatus: nowSt,
          nextLesson: nextLessonInfo,
          departmentRoomsNote: deptRoomCards.map(r => `${r.name} (${r.floor} эт.)`)
        };
      },

      async check_meal_time() {
        const originNode = ctx.origin.nodeId || resolveRoomNodeId(ctx.origin.roomId);
        const buffetIds = Object.keys(roomsMeta).filter(id => roomsMeta[id] && roomsMeta[id].type === 'buffet');
        if (!buffetIds.length) {
          return { found: false, reason: 'В справочнике нет столовых и буфетов.' };
        }

        const hasPersonalScheduleToday = Boolean(ctx.user.isRegistered && ctx.user.targetName && ctx.user.userTodaySchedule);
        const hasNextPersonalLesson = Boolean(ctx.user.nextLessonToday && ctx.user.nextLessonToday.bounds);

        let nextRoomId = (hasNextPersonalLesson && ctx.user.nextLessonToday.roomId && roomsMeta[ctx.user.nextLessonToday.roomId])
          ? ctx.user.nextLessonToday.roomId
          : ctx.origin.roomId;
        const nextRoomNode = nextRoomId === '__GPS__' ? originNode : resolveRoomNodeId(nextRoomId);

        let breakMin = 0;
        let hasLiveBreak = false;
        let hasMoreClassesToday = null;

        if (hasPersonalScheduleToday) {
          if (hasNextPersonalLesson) {
            breakMin = Math.max(0, ctx.user.nextLessonToday.bounds.startMin - ctx.clock.nowMin);
            hasLiveBreak = breakMin > 0 && breakMin <= 180;
            hasMoreClassesToday = true;
          } else {
            hasMoreClassesToday = false;
            hasLiveBreak = false;
            breakMin = 0;
          }
        } else {
          // Гость или пользователь без сохранённого расписания на сегодня
          if (ctx.clock.activeSlot) {
            const nextBell = (RGRTU_BELL_SLOTS || []).find(s => s.num === ctx.clock.activeSlot.num + 1);
            if (nextBell) {
              breakMin = Math.max(0, nextBell.startMin - ctx.clock.activeSlot.endMin);
              hasLiveBreak = breakMin > 0 && breakMin <= 25;
            }
          } else if (ctx.clock.nextSlot && ctx.clock.nowMin >= 7 * 60 + 45) {
            const gap = ctx.clock.nextSlot.startMin - ctx.clock.nowMin;
            // Считаем активной переменой только паузу между парами (обычно <= 25 мин)
            if (gap > 0 && gap <= 25) {
              breakMin = gap;
              hasLiveBreak = true;
            }
          }
        }

        const evaluated = buffetIds.map(bid => {
          const bNode = resolveRoomNodeId(bid);
          const leg1 = (originNode && bNode) ? computeShortestPathBetweenNodes(originNode, bNode) : null;
          const leg2 = (bNode && nextRoomNode) ? computeShortestPathBetweenNodes(bNode, nextRoomNode) : leg1;
          const totalMeters = (leg1 ? leg1.meters : 120) + (leg2 ? leg2.meters : 120);
          const roundTripWalkMin = Math.max(2, Math.ceil(((leg1 ? leg1.seconds : 100) + (leg2 ? leg2.seconds : 100)) / 60));
          const evalRes = evaluateMealFeasibility({
            breakRemainingMin: hasLiveBreak ? breakMin : 0,
            roundTripWalkMin,
            queueBufferMin: 7,
            targetCanteenName: roomsMeta[bid].name
          });
          return {
            buffetId: bid,
            buffetName: roomsMeta[bid].name,
            floor: roomsMeta[bid].floor,
            totalMeters,
            ...evalRes
          };
        }).sort((a, b) => a.totalMeters - b.totalMeters);

        const best = evaluated[0];
        collector.roomIds.add(best.buffetId);
        collector.suggestedRoute = {
          fromRoomId: ctx.origin.roomId,
          toRoomId: best.buffetId
        };

        const verdictLabel = hasLiveBreak
          ? best.verdictLabel
          : (hasMoreClassesToday === false ? 'Пары на сегодня закончились' : 'Вне перемены');

        const card = {
          type: 'meal_feasibility',
          verdict: hasLiveBreak ? best.verdict : 'info',
          verdictLabel,
          hasMoreClassesToday,
          breakRemainingMin: hasLiveBreak ? best.breakRemainingMin : null,
          targetName: best.buffetName,
          targetRoomId: best.buffetId,
          floor: best.floor,
          totalMeters: best.totalMeters,
          roundTripWalkMin: best.roundTripWalkMin,
          queueBufferMin: best.queueBufferMin,
          nextRoomLabel: (nextRoomId && roomsMeta[nextRoomId]) ? `ауд. ${getRoomScheduleShortName(roomsMeta[nextRoomId])}` : ctx.origin.shortLabel
        };
        collector.mealCard = card;
        return card;
      },

      async find_common_windows({ peerName = '', dayFilter = '' } = {}) {
        if (!ctx.user.targetName) {
          return { found: false, needsProfile: true, reason: 'Для сравнения окон нужна ваша группа в профиле или вход через Telegram.' };
        }
        const peerLec = findMatchingLecturers(peerName);
        const peerGrp = [resolveGroupEntityByName(peerName)].filter(Boolean);
        const peerType = (peerGrp.length > 0 && (!peerLec.length || /\d/.test(peerName))) ? 'group' : (peerLec.length > 0 ? 'lecturer' : null);
        const peerObj = peerType === 'group' ? peerGrp[0] : (peerType === 'lecturer' ? peerLec[0] : null);
        if (!peerObj) {
          return { found: false, reason: `Не найдена группа или преподаватель «${peerName}».` };
        }

        const myMatches = ctx.user.role === 'lecturer'
          ? findMatchingLecturers(ctx.user.targetName)
          : [resolveGroupEntityByName(ctx.user.targetName)].filter(Boolean);
        if (!myMatches.length) {
          return { found: false, reason: `Не найдено расписание для ${ctx.user.targetName}.` };
        }

        const myEntityType = ctx.user.role === 'lecturer' ? 'lecturer' : 'group';
        const [mySched, peerSched] = await Promise.all([
          fetchScheduleFastOrLive(myEntityType, myMatches[0], ''),
          fetchScheduleFastOrLive(peerType, peerObj, '')
        ]);
        const daysRes = computeCommonWindowsFromDays(mySched?.days || [], peerSched?.days || [], RGRTU_BELL_SLOTS, dayFilter || null);
        const card = {
          type: 'common_windows',
          myName: myMatches[0].name,
          peerName: peerObj.name,
          peerType,
          days: daysRes.slice(0, 6)
        };
        collector.commonWindowsCard = card;
        return { found: true, ...card };
      },

      async find_study_spots_with_outlets({ preferredFloor = null } = {}) {
        if (!getCacheStatus().ready) {
          return { found: false, reason: 'Кэш аудиторий ещё загружается.' };
        }
        const approvedMarkers = userStore.getApprovedMapMarkers() || [];
        const techMarkers = approvedMarkers.filter(m => ['socket', 'wifi', 'coffee'].includes(m.category));
        if (techMarkers.length === 0) {
          return {
            found: false,
            noApprovedMarkers: true,
            spots: [],
            markersCount: 0,
            reason: 'На карте сейчас нет одобренных модератором меток розеток и Wi-Fi.'
          };
        }

        const centroids = ensureSvgCentroids();
        const targetFl = (preferredFloor !== null && preferredFloor !== undefined && preferredFloor !== '') ? Number(preferredFloor) : null;

        const candidates = [];
        for (const [id, meta] of Object.entries(roomsMeta)) {
          if (!meta || !meta.classroom) continue;
          if (targetFl !== null && !isNaN(targetFl) && Number(meta.floor) !== targetFl) continue;
          const st = computeFreeStatus(id);
          if (!st || st.noSchedule) continue;

          const rc = centroids[id];
          let markerBonus = 0;
          let nearbyTags = [];
          for (const m of techMarkers) {
            if (Number(m.floor) !== Number(meta.floor)) continue;
            const dist = rc ? Math.hypot((m.x || 0) - rc.x, (m.y || 0) - rc.y) : Infinity;
            if (dist <= 320) {
              markerBonus += m.category === 'socket' ? 40 : 20;
              nearbyTags.push(m.title || (m.category === 'socket' ? 'Розетка' : (m.category === 'wifi' ? 'Wi-Fi' : 'Кофе')));
            }
          }
          if (markerBonus === 0) continue;

          const isQuietType = (meta.description || '').toLowerCase().includes('читальн') || Number(meta.floor) >= 3;
          candidates.push({
            id,
            score: markerBonus + (isQuietType ? 15 : 0) + (st.untilText.includes('конца') ? 25 : 5),
            untilText: st.untilText,
            nearbyTags: Array.from(new Set(nearbyTags)).slice(0, 2)
          });
        }

        candidates.sort((a, b) => b.score - a.score);
        const top = candidates.slice(0, 4).map(c => {
          const card = enrichRoomCard(c.id);
          if (card && c.nearbyTags.length) {
            card.statusText = `Свободна (${c.untilText}) · Рядом: ${c.nearbyTags.join(', ')}`;
          }
          return card;
        }).filter(Boolean);
        top.forEach(r => collector.roomIds.add(r.id));

        return {
          found: top.length > 0,
          noApprovedMarkers: false,
          spots: top,
          markersCount: techMarkers.length
        };
      },

      async search_site_guide({ topicQuery = '', includeAllTopics = false } = {}) {
        const kb = userStore.getKnowledgeBase() || {};
        const customFacts = Array.isArray(kb.customFacts) ? kb.customFacts : [];
        const guideChunks = String(kb.siteGuide || '')
          .split(/\n(?=#{2,3}\s+)/)
          .map(s => s.trim())
          .filter(Boolean);

        const availableTopics = [
          ...customFacts.map(f => f && f.title ? String(f.title).trim() : '').filter(Boolean),
          ...guideChunks.map(c => (c.split('\n')[0] || '').replace(/^#{1,4}\s*/, '').trim()).filter(Boolean)
        ];

        let hits = searchKnowledgeBase(kb, topicQuery, 5).map(h => ({
          ...h,
          excerpt: String(h.excerpt || '').slice(0, 1200)
        }));

        const isOverviewIntent = !topicQuery || Boolean(includeAllTopics) || /(?:как\s+(?:пользоват|работает).*сайт|инструкц|функционал|возможност|что\s+(?:ты\s+|тут\s+)?умее|справка|помощ|все\s+тем|база\s+знани)/i.test(topicQuery);
        if (hits.length === 0 && isOverviewIntent) {
          const factHits = customFacts.slice(0, 4).map(f => {
            const ans = String(f?.answer ?? f?.content ?? f?.text ?? '').trim();
            return ans ? {
              source: 'custom_fact',
              id: f.id || f.title,
              title: f.title || 'Справка кампуса',
              excerpt: ans.slice(0, 1200),
              score: 110
            } : null;
          }).filter(Boolean);

          const guideHits = guideChunks.slice(0, 4).map(chunk => {
            const lines = chunk.split('\n');
            const title = (lines[0] || '').replace(/^#{1,4}\s*/, '').trim() || 'Возможности RadikMap';
            const body = lines.slice(1).join('\n').trim();
            return { title, excerpt: body.slice(0, 1200), source: 'site_guide', score: 100 };
          });
          hits = [...factHits, ...guideHits].slice(0, 5);
        }

        // Also surface approved room reviews / community markers when query asks about reviews or community impressions
        let communityReviews = [];
        if (/(?:отзыв|рейтинг|оценк|мнен|впечатл|метк)/i.test(topicQuery || '')) {
          const allReviews = typeof userStore.getApprovedRoomReviews === 'function'
            ? (userStore.getApprovedRoomReviews(null) || [])
            : [];
          const qToks = String(topicQuery || '')
            .toLowerCase()
            .replace(/ё/g, 'е')
            .split(/[^a-zа-я0-9]+/i)
            .filter(w => w.length >= 3 && !/^(?:отзыв\S*|рейтинг\S*|оценк\S*|метк\S*|какие|про)$/.test(w));
          communityReviews = allReviews
            .filter(r => {
              if (!qToks.length) return true;
              const rMeta = r.roomId ? roomsMeta[r.roomId] : null;
              const hay = `${r.text || ''} ${rMeta?.name || ''} ${rMeta?.shortName || ''}`.toLowerCase().replace(/ё/g, 'е');
              return qToks.some(t => hay.includes(t));
            })
            .slice(-6)
            .reverse()
            .map(r => {
              const rMeta = r.roomId ? roomsMeta[r.roomId] : null;
              return {
                roomId: r.roomId,
                roomName: rMeta ? rMeta.name : r.roomId,
                rating: r.rating,
                text: String(r.text || '').slice(0, 300)
              };
            });
        }

        if (hits.length > 0) {
          collector.guideCards.push({
            type: 'guide_excerpt',
            title: hits[0].title,
            excerpt: hits[0].excerpt,
            source: hits[0].source
          });
        }
        return {
          found: hits.length > 0 || communityReviews.length > 0,
          hits,
          communityReviews,
          availableTopics: [...new Set(availableTopics)].slice(0, 25)
        };
      },

      async get_group_teachers_and_subjects({ groupName = '', subjectFilter = '', lecturerFilter = '' } = {}) {
        const cleanGrp = String(groupName || ctx.user.targetName || '').trim();
        if (!cleanGrp) {
          return { found: false, needsProfile: true, reason: 'Укажите номер группы или войдите через Telegram, чтобы определить вашу группу.' };
        }
        const grpObj = resolveGroupEntityByName(cleanGrp);
        if (!grpObj) {
          return { found: false, reason: `Группа «${cleanGrp}» не найдена.` };
        }

        const weekSpecs = resolveWeekDateParams('next_2_weeks');
        const scheds = (await Promise.all(
          weekSpecs.map(w => fetchScheduleFastOrLive('group', grpObj, w.value || '').catch(() => null))
        )).filter(Boolean);
        if (!scheds.length) {
          return { found: false, reason: `Расписание группы ${grpObj.name} временно недоступно.` };
        }

        const mergedDays = scheds.flatMap(sc => Array.isArray(sc.days) ? sc.days : []);
        const cheatSheet = typeof buildGroupCheatSheet === 'function'
          ? buildGroupCheatSheet(mergedDays, resolveLecturerMeta)
          : null;

        const subjFilterLow = String(subjectFilter || '').toLowerCase().replace(/ё/g, 'е').trim();
        const lecFilterLow = String(lecturerFilter || '').toLowerCase().replace(/ё/g, 'е').trim();

        const roomBySubject = new Map();
        const fallbackSubjects = new Map();
        for (const d of mergedDays) {
          for (const l of (d.lessons || [])) {
            const subj = String(l.subject || '').trim();
            if (!subj) continue;
            const key = subj.toLowerCase().replace(/ё/g, 'е');
            if (l.roomId && roomsMeta[l.roomId]) {
              if (!roomBySubject.has(key)) roomBySubject.set(key, new Set());
              roomBySubject.get(key).add(l.roomId);
            }
            if (!fallbackSubjects.has(key)) {
              fallbackSubjects.set(key, { subject: subj, items: new Map() });
            }
            const tStr = String(l.type || 'Занятие').trim();
            const lecs = Array.isArray(l.lecturers) && l.lecturers.length ? l.lecturers : (l.lecturer ? [l.lecturer] : ['—']);
            for (const ln of lecs) {
              const pairKey = `${tStr}|${ln}`;
              if (!fallbackSubjects.get(key).items.has(pairKey)) {
                const lMeta = (ln && ln !== '—' && typeof resolveLecturerMeta === 'function') ? (resolveLecturerMeta(ln) || {}) : {};
                fallbackSubjects.get(key).items.set(pairKey, {
                  type: tStr,
                  shortName: ln,
                  fullName: lMeta.fullFio || lMeta.fullName || ln,
                  department: lMeta.department || '',
                  position: lMeta.regalia || [lMeta.degreeShort, lMeta.positionShort].filter(Boolean).join(', ') || lMeta.position || lMeta.degree || ''
                });
              }
            }
          }
        }

        const cheatSheetList = Array.isArray(cheatSheet)
          ? cheatSheet
          : (cheatSheet && Array.isArray(cheatSheet.subjects) ? cheatSheet.subjects : []);
        let subjectsOut = [];
        if (cheatSheetList.length > 0) {
          subjectsOut = cheatSheetList.map(s => {
            const sKey = String(s.subject || s.shortSubject || '').toLowerCase().replace(/ё/g, 'е');
            const rIds = new Set();
            for (const [rk, rs] of roomBySubject.entries()) {
              if (rk.includes(sKey) || sKey.includes(rk)) rs.forEach(id => rIds.add(id));
            }
            return {
              subject: s.subject || s.shortSubject || '',
              teachers: (s.rows || []).map(r => {
                const typeText = Array.isArray(r.types) ? r.types.join(', ') : (r.type || '');
                const lecturersList = Array.isArray(r.lecturers)
                  ? r.lecturers.map(l => ({
                      shortName: l.shortName || '',
                      fullName: l.displayTitle || l.fullFio || l.fullName || l.shortName || '',
                      department: l.department || '',
                      position: l.metaLine || l.regalia || l.position || ''
                    }))
                  : [{
                      shortName: r.lecturerShort || '',
                      fullName: r.lecturerDisplay || r.lecturerShort || '',
                      department: r.department || '',
                      position: r.metaLine || ''
                    }];
                return {
                  type: typeText,
                  lecturers: lecturersList
                };
              }),
              rooms: [...rIds].slice(0, 4).map(id => getRoomScheduleShortName(roomsMeta[id]))
            };
          });
        } else {
          subjectsOut = [...fallbackSubjects.values()].map(s => ({
            subject: s.subject,
            teachers: [...s.items.values()],
            rooms: [...(roomBySubject.get(s.subject.toLowerCase().replace(/ё/g, 'е')) || [])]
              .slice(0, 4)
              .map(id => getRoomScheduleShortName(roomsMeta[id]))
          }));
        }

        if (subjFilterLow) {
          const toks = subjFilterLow.split(/[^a-zа-я0-9]+/i).filter(t => t.length >= 2);
          subjectsOut = subjectsOut.filter(s => {
            const h = String(s.subject || '').toLowerCase().replace(/ё/g, 'е');
            return toks.every(t => h.includes(t));
          });
        }
        if (lecFilterLow) {
          subjectsOut = subjectsOut.filter(s => JSON.stringify(s.teachers).toLowerCase().replace(/ё/g, 'е').includes(lecFilterLow));
        }

        collector.entitySchedule = { type: 'group', name: grpObj.name };
        return {
          found: subjectsOut.length > 0,
          groupName: grpObj.name,
          faculty: grpObj.faculty || scheds[0].faculty || '',
          subjectsCount: subjectsOut.length,
          subjects: subjectsOut.slice(0, 18)
        };
      },

      async get_lecturer_profile({ lecturerQuery = '', includeDepartmentColleagues = false } = {}) {
        const cleanQ = String(lecturerQuery || '').trim();
        const deptMap = (scheduleIndex && scheduleIndex.departmentRoomsIndex) ? scheduleIndex.departmentRoomsIndex : {};
        const matches = cleanQ ? findMatchingLecturers(cleanQ) : [];

        // If query asks for a department directly (no lecturer matched, or includeDepartmentColleagues requested)
        if (!matches.length) {
          const deptQueryKey = cleanQ.replace(/^(?:кафедр[ауые]|каф\.?)\s*/i, '').trim().toUpperCase();
          let matchedDept = null;
          for (const [dk, dv] of Object.entries(deptMap)) {
            if (!dk || !deptQueryKey) continue;
            if (dk === deptQueryKey || dk.includes(deptQueryKey) || deptQueryKey.includes(dk)) {
              matchedDept = dv;
              break;
            }
          }
          if (!matchedDept) {
            return { found: false, reason: `Преподаватель или кафедра «${lecturerQuery}» не найдены.` };
          }
          const colleagues = [];
          if (scheduleIndex && scheduleIndex.lecturers && typeof scheduleIndex.lecturers.values === 'function') {
            for (const l of scheduleIndex.lecturers.values()) {
              const ld = String(l.department || '').replace(/^каф\.?\s*/i, '').trim().toUpperCase();
              if (ld && matchedDept.deptName && ld === matchedDept.deptName.toUpperCase()) {
                colleagues.push(l.name);
              }
            }
          }
          const deptRooms = (matchedDept.ownedRooms || []).slice(0, 6).map(r => enrichRoomCard(r.roomId)).filter(Boolean);
          return {
            found: true,
            mode: 'department',
            department: matchedDept.deptName,
            departmentRooms: deptRooms,
            departmentColleagues: colleagues.slice(0, 20)
          };
        }

        const lec = matches[0];
        const lMeta = (typeof resolveLecturerMeta === 'function' ? resolveLecturerMeta(lec.name) : null) || {};
        const weekSpecs = resolveWeekDateParams('next_2_weeks');
        const scheds = (await Promise.all(
          weekSpecs.map(w => fetchScheduleFastOrLive('lecturer', lec, w.value || '').catch(() => null))
        )).filter(Boolean);
        const primary = scheds[0] || null;
        const deptName = (primary && primary.department) || lMeta.department || lec.department || '';

        const groupsSet = new Set();
        const subjectsSet = new Set();
        const byLessonType = {};
        const roomsUsed = new Set();

        for (const sc of scheds) {
          for (const d of (sc.days || [])) {
            for (const l of (d.lessons || [])) {
              if (l.subject) subjectsSet.add(String(l.subject).trim());
              if (l.group) {
                String(l.group).split(/[,;]+/).map(x => x.trim()).filter(Boolean).forEach(g => groupsSet.add(g));
              }
              const tNorm = normalizeLessonType(l.type || '') || String(l.type || 'Занятие').trim();
              byLessonType[tNorm] = (byLessonType[tNorm] || 0) + 1;
              if (l.roomId && roomsMeta[l.roomId]) roomsUsed.add(getRoomScheduleShortName(roomsMeta[l.roomId]));
              else if (l.roomShort) roomsUsed.add(String(l.roomShort).trim());
            }
          }
        }

        let departmentRooms = [];
        const deptColleagues = [];
        const deptKey = String(deptName || '').replace(/^каф\.?\s*/i, '').trim().toUpperCase();
        if (deptKey && deptMap[deptKey]) {
          departmentRooms = (deptMap[deptKey].ownedRooms || []).slice(0, 6).map(r => enrichRoomCard(r.roomId)).filter(Boolean);
        }
        if (includeDepartmentColleagues && deptKey && scheduleIndex && scheduleIndex.lecturers && typeof scheduleIndex.lecturers.values === 'function') {
          for (const l of scheduleIndex.lecturers.values()) {
            const ld = String(l.department || '').replace(/^каф\.?\s*/i, '').trim().toUpperCase();
            if (ld === deptKey && l.name !== lec.name) deptColleagues.push(l.name);
          }
        }

        collector.entitySchedule = { type: 'lecturer', name: lec.name };
        return {
          found: true,
          mode: 'lecturer',
          shortName: lec.name,
          fullName: (primary && primary.fullName) || lMeta.fullFio || lMeta.fullName || lec.fullName || lec.name,
          position: lMeta.position || lMeta.degree || (primary && primary.regalia) || lec.regalia || '',
          department: deptName,
          departmentRooms,
          nowStatus: primary ? primary.nowStatus : null,
          groupsTaught: [...groupsSet].sort(),
          subjectsTaught: [...subjectsSet],
          byLessonType,
          roomsUsed: [...roomsUsed].slice(0, 10),
          departmentColleagues: includeDepartmentColleagues ? deptColleagues.slice(0, 20) : undefined
        };
      },

      async search_campus_rooms({ query = '', floor = null, roomType = '', nearRoomQuery = '', limit = 8 } = {}) {
        const targetFloor = (floor !== null && floor !== undefined && floor !== '' && !isNaN(Number(floor))) ? Number(floor) : null;
        const typeFilter = String(roomType || '').toLowerCase().trim();
        const qClean = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
        const qToks = qClean.split(/[^a-zа-я0-9]+/i).filter(t => t.length >= 2);
        const safeLimit = Math.max(1, Math.min(15, Number(limit) || 8));

        let refNode = ctx.origin.nodeId || resolveRoomNodeId(ctx.origin.roomId);
        if (nearRoomQuery) {
          const nearHit = smartFindRooms(roomsMeta, nearRoomQuery, 2);
          const nearItem = nearHit.exact[0] || nearHit.candidates[0];
          if (nearItem) refNode = resolveRoomNodeId(nearItem.id) || refNode;
        }

        const allReviews = typeof userStore.getApprovedRoomReviews === 'function'
          ? (userStore.getApprovedRoomReviews(null) || [])
          : [];
        const allMarkers = typeof userStore.getApprovedMapMarkers === 'function'
          ? (userStore.getApprovedMapMarkers() || [])
          : [];
        const reviewsByRoom = new Map();
        for (const r of allReviews) {
          if (!r || !r.roomId) continue;
          if (!reviewsByRoom.has(r.roomId)) reviewsByRoom.set(r.roomId, []);
          reviewsByRoom.get(r.roomId).push(r);
        }

        const matches = [];
        for (const [id, meta] of Object.entries(roomsMeta)) {
          if (!meta || meta.type === 'stairs' || meta.hidden) continue;
          if (targetFloor !== null && Number(meta.floor) !== targetFloor) continue;
          if (typeFilter) {
            const mType = String(meta.type || '').toLowerCase();
            const mName = String(meta.name || '').toLowerCase();
            if (typeFilter === 'technical') {
              const isTech = mType === 'utility' || mType === 'archive'
                || /(?:технич|служеб|венткамер|электрощит|подсоб|архив|хозяйств)/i.test(mName);
              if (!isTech) continue;
            } else if (mType !== typeFilter && !mName.includes(typeFilter)) {
              continue;
            }
          }

          const rRevs = reviewsByRoom.get(id) || [];
          const rMarkers = allMarkers.filter(m => m && Number(m.floor) === Number(meta.floor));
          const hay = [
            meta.name,
            meta.shortName,
            meta.classroom,
            meta.description,
            meta.category,
            meta.notes,
            ...rRevs.map(r => r.text)
          ].filter(Boolean).join(' ').toLowerCase().replace(/ё/g, 'е');

          let score = 0;
          if (qToks.length > 0) {
            let hitCount = 0;
            for (const t of qToks) {
              const stem = t.length > 4 ? t.slice(0, -1) : t;
              if (hay.includes(t)) { score += 30; hitCount++; }
              else if (stem.length >= 3 && hay.includes(stem)) { score += 15; hitCount++; }
            }
            if (hitCount === 0) continue;
          } else {
            score = meta.classroom ? 10 : 15;
          }

          if (rRevs.length > 0) score += 5;
          let walkInfo = null;
          if (refNode) {
            const rn = resolveRoomNodeId(id);
            const pathRes = rn ? computeShortestPathBetweenNodes(refNode, rn) : null;
            if (pathRes) walkInfo = { meters: pathRes.meters, minutesText: pathRes.minutesText };
          }

          matches.push({ id, meta, score, rRevs, markersCount: rMarkers.length, walkInfo });
        }

        matches.sort((a, b) =>
          b.score - a.score
          || ((a.walkInfo?.meters ?? Infinity) - (b.walkInfo?.meters ?? Infinity))
          || String(a.meta.name || '').localeCompare(String(b.meta.name || ''), 'ru', { numeric: true })
        );

        const sliced = matches.slice(0, safeLimit);
        const cards = sliced.map(m => {
          const card = enrichRoomCard(m.id);
          if (!card) return null;
          return {
            ...card,
            metersFromOrigin: m.walkInfo ? m.walkInfo.meters : null,
            walkTime: m.walkInfo ? m.walkInfo.minutesText : null,
            reviews: m.rRevs.slice(-2).map(r => `${r.rating}/5: ${String(r.text || '').slice(0, 160)}`)
          };
        }).filter(Boolean);

        if (cards.length > 0 && (qToks.length > 0 || typeFilter)) {
          collector.maxRoomsCap = Math.max(collector.maxRoomsCap || 6, safeLimit);
          collector.roomListTitle = targetFloor !== null
            ? `Помещения (${targetFloor} этаж)`
            : 'Найденные помещения';
          cards.slice(0, 6).forEach(c => collector.roomIds.add(c.id));
        }

        return {
          found: cards.length > 0,
          totalMatched: matches.length,
          floor: targetFloor,
          rooms: cards
        };
      },

      async calculate_campus_route({ fromQuery = '', toQuery = '' } = {}) {
        let fromId = ctx.origin.roomId;
        if (fromQuery && !/^(?:текущ|мо[её]|gps|старт|origin)/i.test(fromQuery)) {
          const fHit = smartFindRooms(roomsMeta, fromQuery, 2);
          if (fHit.exact[0] || fHit.candidates[0]) fromId = (fHit.exact[0] || fHit.candidates[0]).id;
        }
        const tHit = smartFindRooms(roomsMeta, toQuery, 3);
        const toItem = tHit.exact[0] || tHit.candidates[0];
        if (!toItem) return { found: false, reason: `Точка назначения «${toQuery}» не найдена.` };

        const fromNode = fromId === '__GPS__' ? ctx.origin.nodeId : resolveRoomNodeId(fromId);
        const toNode = resolveRoomNodeId(toItem.id);
        const metrics = (fromNode && toNode) ? computeShortestPathBetweenNodes(fromNode, toNode) : null;

        collector.roomIds.add(toItem.id);
        collector.suggestedRoute = { fromRoomId: fromId, toRoomId: toItem.id };
        return {
          found: true,
          fromLabel: fromId === '__GPS__' ? 'Моё местоположение (GPS)' : (roomsMeta[fromId]?.name || fromId),
          toRoom: enrichRoomCard(toItem.id),
          meters: metrics ? metrics.meters : null,
          minutesText: metrics ? metrics.minutesText : null,
          floorChanges: metrics ? metrics.floorChanges : null
        };
      }
    };

    return tools;
  }

  // ==================== BUILD FINAL STRUCTURED RESPONSE ====================

  function finalizePayload(ctx, collector, {
    replyText,
    followUpChips = [],
    mapActionOverride = null,
    extraButtons = [],
    modelUsed = AI_MODEL_NAME
  }) {
    const roomsMeta = getRoomsMeta() || {};
    const uiCards = [];

    if (collector.ambiguousCandidates && collector.ambiguousCandidates.length > 0) {
      uiCards.push({
        type: 'room_list',
        title: 'Уточните, какая аудитория нужна',
        rooms: collector.ambiguousCandidates.slice(0, 6)
      });
    } else if (collector.scheduleCards.length > 0) {
      const groupedCards = new Map();
      for (const card of collector.scheduleCards) {
        if (!card || card.type !== 'schedule_day') continue;
        const entityKey = `${card.entityType || ''}:${card.entityName || ''}`;
        if (!groupedCards.has(entityKey)) groupedCards.set(entityKey, []);
        groupedCards.get(entityKey).push(card);
      }
      const consolidatedCards = [];
      for (const cards of groupedCards.values()) {
        const hasFiltered = cards.some(c => c.filtered);
        const kept = hasFiltered ? cards.filter(c => c.filtered) : cards;
        const dayMap = new Map();
        const subParts = [];
        for (const c of kept) {
          for (const part of String(c.subtitle || '').split(' · ').map(s => s.trim()).filter(Boolean)) {
            if (!subParts.includes(part)) subParts.push(part);
          }
          for (const d of (Array.isArray(c.days) ? c.days : [])) {
            const lessons = Array.isArray(d.lessons) ? d.lessons : [];
            if (hasFiltered && lessons.length === 0) continue;
            const dayKey = String(d.date || `${d.dayName || ''}|${d.dateLabel || ''}`).trim();
            if (!dayMap.has(dayKey)) {
              dayMap.set(dayKey, {
                ...d,
                lessons: [],
                _lessonSeen: new Set()
              });
            }
            const targetDay = dayMap.get(dayKey);
            for (const l of lessons) {
              const lKey = [
                l.time,
                l.type,
                l.subject,
                l.roomShort || l.roomName || '',
                l.subgroup || '',
                Array.isArray(l.lecturers) ? l.lecturers.join(',') : (l.lecturer || '')
              ].map(v => String(v || '').trim().toLowerCase()).join('|');
              if (!targetDay._lessonSeen.has(lKey)) {
                targetDay._lessonSeen.add(lKey);
                targetDay.lessons.push(l);
              }
            }
          }
        }
        const mergedDays = [...dayMap.values()]
          .map(({ _lessonSeen, ...rest }) => ({
            ...rest,
            pairsCount: new Set(rest.lessons.map(r => String(r.time || '').trim()).filter(Boolean)).size || rest.lessons.length
          }))
          .sort((a, b) => String(a.date || '9999-99-99').localeCompare(String(b.date || '9999-99-99')));
        if (hasFiltered && mergedDays.every(d => d.lessons.length === 0)) continue;
        const base = kept[0];
        consolidatedCards.push({
          ...base,
          filtered: hasFiltered,
          subtitle: subParts.join(' · '),
          days: mergedDays
        });
      }
      uiCards.push(...consolidatedCards.slice(0, 2));
    }

    if (collector.mealCard) uiCards.push(collector.mealCard);
    if (collector.commonWindowsCard) uiCards.push(collector.commonWindowsCard);
    if (collector.freeWidget) uiCards.push(collector.freeWidget);

    if (collector.guideCards.length > 0) {
      uiCards.push(collector.guideCards[0]);
    }

    const roomListIds = [...collector.roomIds].filter(id => roomsMeta[id]);
    const cappedRoomIds = roomListIds.slice(0, collector.maxRoomsCap || 6);
    const enrichedRooms = cappedRoomIds.map(enrichRoomCard).filter(Boolean);

    const hasRoomListCard = !collector.ambiguousCandidates && !collector.openFreePanel && enrichedRooms.length > 0 && collector.scheduleCards.length === 0;
    if (hasRoomListCard) {
      uiCards.push({
        type: 'room_list',
        title: collector.roomListTitle || 'Подходящие места',
        rooms: enrichedRooms
      });
    }

    const actionButtons = [];
    if (collector.needsLogin) {
      actionButtons.push({ type: 'open_login', label: 'Войти через Telegram' });
    }
    if (collector.entitySchedule) {
      actionButtons.push({
        type: 'open_schedule',
        entityType: collector.entitySchedule.type,
        entityName: collector.entitySchedule.name,
        label: collector.entitySchedule.type === 'lecturer'
          ? `Расписание: ${collector.entitySchedule.name}`
          : `Расписание гр. ${collector.entitySchedule.name}`
      });
    }
    const routeTargetAlreadyListed = hasRoomListCard && collector.suggestedRoute?.toRoomId
      && enrichedRooms.some(r => r.id === collector.suggestedRoute.toRoomId);
    if (collector.suggestedRoute && collector.suggestedRoute.fromRoomId && collector.suggestedRoute.toRoomId && roomsMeta[collector.suggestedRoute.toRoomId] && !routeTargetAlreadyListed) {
      const toM = roomsMeta[collector.suggestedRoute.toRoomId];
      actionButtons.push({
        type: 'build_route',
        fromRoomId: collector.suggestedRoute.fromRoomId,
        toRoomId: collector.suggestedRoute.toRoomId,
        label: `Маршрут → ${getRoomScheduleShortName(toM) || toM.name}`
      });
    }
    if (collector.guideCards.length > 0) {
      actionButtons.push({ type: 'open_guide', label: 'Открыть полную инструкцию' });
    }
    for (const eb of extraButtons) {
      if (eb && eb.type && eb.label) actionButtons.push(eb);
    }

    let mapAction = mapActionOverride || { type: 'none' };
    if (!mapActionOverride) {
      if (collector.openFreePanel) {
        mapAction = {
          type: 'open_free_mode',
          floor: collector.freeWidget && collector.freeWidget.floor !== 'all' ? collector.freeWidget.floor : null
        };
      } else if (collector.mapHighlightCategory && collector.mapHighlightCategory.roomIds.length > 0) {
        mapAction = {
          type: 'highlight_category_floor',
          roomIds: collector.mapHighlightCategory.roomIds,
          floor: collector.mapHighlightCategory.floor,
          label: collector.mapHighlightCategory.label,
          category: collector.mapHighlightCategory.category || ''
        };
      } else if (cappedRoomIds.length >= 1 && !collector.suggestedRoute && collector.scheduleCards.length === 0) {
        mapAction = {
          type: 'highlight_rooms',
          roomIds: cappedRoomIds,
          floor: roomsMeta[cappedRoomIds[0]]?.floor ?? ctx.currentFloor
        };
      }
    }

    const normChipKey = (str) => String(str || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim();
    const curQueryNorm = normChipKey(ctx.query);
    const seenChips = new Set();
    const filteredFollowUps = [];
    for (const rawChip of (Array.isArray(followUpChips) ? followUpChips : [])) {
      const chip = String(rawChip || '').trim();
      const chipNorm = normChipKey(chip);
      if (!chip || !chipNorm || seenChips.has(chipNorm)) continue;
      if (curQueryNorm && (curQueryNorm === chipNorm || curQueryNorm.includes(chipNorm) || chipNorm.includes(curQueryNorm))) {
        continue;
      }
      seenChips.add(chipNorm);
      filteredFollowUps.push(chip);
    }
    const backupChips = [
      'Какие аудитории сейчас свободны?',
      'Где ближайшая столовая?',
      'Расписание звонков'
    ];
    for (const fb of backupChips) {
      if (filteredFollowUps.length >= 2) break;
      const fbNorm = normChipKey(fb);
      if (!seenChips.has(fbNorm) && (!curQueryNorm || !curQueryNorm.includes(fbNorm))) {
        seenChips.add(fbNorm);
        filteredFollowUps.push(fb);
      }
    }
    const cleanFollowUps = filteredFollowUps.slice(0, 3);

    const cleanText = String(replyText || 'Готово!').trim();
    return {
      // v1.5 Structured fields
      reply_text: cleanText,
      ui_cards: uiCards,
      map_action: mapAction,
      action_buttons: actionButtons,
      follow_up_chips: cleanFollowUps,
      context_meta: ctx.contextMeta,

      // Backward compatibility fields
      reply: cleanText,
      answer: cleanText,
      rooms: enrichedRooms,
      roomIds: enrichedRooms.map(r => r.id),
      route: collector.suggestedRoute || null,
      entitySchedule: collector.entitySchedule || null,
      openFreePanel: Boolean(collector.openFreePanel),
      modelUsed
    };
  }

  // ==================== BELL SCHEDULE CARD ====================

  function buildBellScheduleText(ctx) {
    const slots = RGRTU_BELL_SLOTS || [];
    let lead = '';
    if (ctx.clock.activeSlot) {
      const left = ctx.clock.activeSlot.endMin - ctx.clock.nowMin;
      lead = `Сейчас идёт ${ctx.clock.activeSlot.num}-я пара (${ctx.clock.activeSlot.start}–${ctx.clock.activeSlot.end}), до конца ${left} мин.`;
    } else if (ctx.clock.nextSlot && ctx.clock.nowMin >= 7 * 60 + 20) {
      const wait = ctx.clock.nextSlot.startMin - ctx.clock.nowMin;
      lead = `Сейчас перемена, до ${ctx.clock.nextSlot.num}-й пары (${ctx.clock.nextSlot.start}) осталось ${wait} мин.`;
    } else {
      lead = `Сейчас учебные пары по основному расписанию не идут (${ctx.clock.timeStr} МСК).`;
    }
    const listStr = slots.map(s => `• ${s.num} пара: ${s.start}–${s.end}${s.note ? ` (${s.note})` : ''}`).join('\n');
    return `${lead}\n\n${listStr}`;
  }

  // ==================== FAST-PATH / OFFLINE DETERMINISTIC ENGINE ====================

  function matchGreetingOrSmallTalk(q, qRaw, ctx, roomsMeta) {
    const hasCampusAnchor = /(?:ауд|кафедр|каф\b|групп|преп|свободн|столов|буфет|туалет|wc|деканат|медпункт|спортзал|маршрут|расписан|пар[аыуе]|звонк|недел|рпгту|ргрту|корпус|сайт|карт|gps|розетк|ректор|техническ|служебн|ноут|лаб|посидеть)/i.test(q);
    if (hasCampusAnchor) return null;
    if (findMatchingLecturers(qRaw).length > 0 || findMatchingGroups(qRaw).length > 0) return null;
    if (/\d/.test(q) && smartFindRooms(roomsMeta, qRaw, 2).candidates.length > 0) return null;

    const clean = q.replace(/[!?,.;:()"\-—«»🙂😊👋✨❤️👍]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > 75) return null;

    if (ctx.tone === 'rude') {
      return {
        replyText: 'Сильная критика, записал на полях. Когда понадобится найти аудиторию, преподавателя или столовую — пиши по делу.',
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где столовая?']
      };
    }

    const greetingRx = /^(?:привет(?:ик(?:и)?|ули|ус|ствую)?|здравствуй(?:те)?|здраст(?:е|и)|здаров(?:а|о)?|даров(?:а)?|добр(?:ое\s+утро|ый\s+день|ый\s+вечер|ого\s+времени(?:\s+суток)?|ой\s+ночи)|утречко|вечер\s+в\s+хату|хай(?:шки|юшки)?|хаю\s+хай|хелло(?:у)?|хэлло(?:у)?|аллоха|алоха|салют|салам(?:\s+алейкум)?|шалом|бонжур|гутен\s+таг|хола|ола|ку(?:\s+ку)?|йо(?:у)?|хей|хэй|дратути|трям|прив|hi(?:\s+there)?|hello(?:\s+there)?|hey(?:\s+there)?|good\s+(?:morning|afternoon|evening)|sup|wassup|what'?s\s+up|yo)(?:\s+(?:ии(?:шка|'шка)?|бот|друг|дружище|брат|бро|народ|всем|как\s+дела|че\s+как|ч[её]\s+каво|как\s+жизнь|как\s+ты|как\s+сам))?$/i;

    const howAreYouRx = /^(?:как\s+(?:у\s+тебя\s+)?дела|как\s+(?:ты|жизнь|сам|оно|настроение|успехи|поживаешь)|ч[её]\s+как|че\s+каво|что\s+нового|кто\s+ты(?:\s+такой)?|ты\s+кто)$/i;

    const thanksRx = /^(?:спасибо(?:\s+большое|\s+огромное)?|спасиб(?:ки|очки)|благодарю|благодарствую|пасиб(?:о|ки)?|сяп(?:ки)?|спс|от\s+души|респект|лучший|красав(?:а|чик)|круто|отлично|молодец|супер|кайф|топ(?:чик)?|огонь|имба|класс|четко|ч[её]тко|хорош|норм(?:ально)?|ок(?:ей)?|ладн(?:о|енько)|понял(?:\s+принял)?|ясно|понятно|принято|спасибо\s+понял)$/i;

    const byeRx = /^(?:пока(?:\s+пока)?|до\s+(?:свидания|встречи|связи|завтра)|увидимся|прощай|бывай|бб|спокойной\s+ночи|доброй\s+ночи|удачи|всего\s+(?:хорошего|доброго)|чао|бай|bye|goodbye|see\s+ya)$/i;

    if (greetingRx.test(clean)) {
      return {
        replyText: `Привет${ctx.user.firstName ? `, ${ctx.user.firstName}` : ''}! Сейчас ${ctx.clock.academicWeek}-я неделя (${ctx.clock.academicParity}), ${ctx.clock.timeStr} МСК. Чем помочь по корпусу или расписанию?`,
        followUpChips: ctx.user.isRegistered
          ? ['Какие у меня завтра пары?', 'Какие аудитории сейчас свободны?', 'Успею ли поесть?']
          : ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?', 'Расписание звонков']
      };
    }

    if (howAreYouRx.test(clean)) {
      return {
        replyText: `Все системы в норме! Слежу за расписанием (${ctx.clock.academicWeek}-я неделя, ${ctx.clock.academicParity}) и свободными аудиториями в Главном корпусе. Что подскажем или найдём?`,
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?', 'Как пользоваться сайтом?']
      };
    }

    if (thanksRx.test(clean)) {
      return {
        replyText: 'Всегда на связи! Лёгких пар и удачного дня в корпусе.',
        followUpChips: ['Какие аудитории сейчас свободны?', 'Расписание звонков']
      };
    }

    if (byeRx.test(clean)) {
      return {
        replyText: 'До связи! Если понадобятся расписание, свободная аудитория или маршрут — заглядывай.',
        followUpChips: ['Какие аудитории сейчас свободны?', 'Расписание звонков']
      };
    }

    return null;
  }

  async function tryFastPath(ctx, collector, tools) {
    const qRaw = ctx.query;
    const q = qRaw.toLowerCase().replace(/ё/g, 'е').trim();
    const roomsMeta = getRoomsMeta() || {};
    const tonePrefix = ctx.tone === 'rude'
      ? 'Ого, сколько напора. Выдохни, держи точный ответ: '
      : '';

    if (!q) {
      return finalizePayload(ctx, collector, {
        replyText: 'Напиши вопрос: про расписание группы или преподавателя, свободные аудитории, столовую, туалеты, или спроси «как пользоваться сайтом».',
        followUpChips: ['Какие аудитории сейчас свободны?', 'Расписание звонков', 'Успею ли поесть?'],
        modelUsed: 'local-fast-path'
      });
    }

    // 1. Out-of-domain guard (weather, crypto, politics, general trivia)
    const hasCampusAnchor = /(?:ауд|кафедр|каф\b|групп|преп|свободн|столов|буфет|туалет|wc|деканат|медпункт|спортзал|маршрут|расписан|пар[аыуе]|звонк|недел|рпгту|ргрту|корпус|сайт|карт|gps|розетк|ректор|техническ|служебн|ноут|лаб|посидеть)/i.test(q);
    if (!hasCampusAnchor && OUT_OF_DOMAIN_RX.test(q)) {
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}Я навигатор РГРТУ — за погодой, новостями и курсом доллара лучше в браузер. Зато подскажу, какие пары сегодня, где поесть или куда пойти учиться.`,
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?', 'Какая сейчас неделя?'],
        modelUsed: 'local-fast-path'
      });
    }

    // 2. Pure conversational greetings / small talk / thanks / bye
    const smallTalk = matchGreetingOrSmallTalk(q, qRaw, ctx, roomsMeta);
    if (smallTalk) {
      return finalizePayload(ctx, collector, {
        replyText: smallTalk.replyText,
        followUpChips: smallTalk.followUpChips,
        modelUsed: 'local-fast-path'
      });
    }

    // 3. Pure bell schedule
    if (/^(?:расписание\s+звонков|во\s+сколько\s+(?:начинаются\s+)?пары|звонки|какая\s+сейчас\s+пара(?:\s+по\s+счету)?|сколько\s+до\s+конца\s+пары)[?!.\s]*$/i.test(q)) {
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}${buildBellScheduleText(ctx)}`,
        followUpChips: ['Какая сейчас неделя?', 'Какие аудитории сейчас свободны?'],
        modelUsed: 'local-fast-path'
      });
    }

    // 4. Pure academic week parity
    if (/^(?:какая\s+(?:сейчас|сегодня|эта)\s+неделя|числитель\s+или\s+знаменатель|сейчас\s+числитель|сейчас\s+знаменатель)[?!.\s]*$/i.test(q)) {
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}Сейчас идёт ${ctx.clock.academicWeek}-я учебная неделя — ${ctx.clock.academicParity} (${ctx.clock.todayDayName}, ${ctx.clock.timeStr} МСК).`,
        followUpChips: ['Расписание звонков', 'Какие аудитории сейчас свободны?'],
        modelUsed: 'local-fast-path'
      });
    }

    // 5. Pure live free-room queries ("Какие аудитории сейчас свободны?", "свободные аудитории на 3 этаже")
    const fastFreeMatch = q.match(/^(?:(?:какие|где|покажи)\s+)?(?:сейчас\s+)?(?:свободн\S*\s+аудитори\S*|аудитори\S*\s+(?:сейчас\s+)?свободн\S*)(?:\s+сейчас)?(?:\s+на\s+([0-4])(?:-м|-й)?\s*этаж\S*)?[?!.\s]*$/i);
    if (fastFreeMatch) {
      const fl = fastFreeMatch[1] != null ? Number(fastFreeMatch[1]) : null;
      const freeRes = await tools.get_free_rooms({ floor: fl });
      return finalizePayload(ctx, collector, {
        replyText: freeRes.ready
          ? `${tonePrefix}Сейчас свободно учебных аудиторий${fl != null ? ` на ${fl} этаже` : ''}: ${freeRes.totalFree}. Включил подсветку на карте и фильтр по этажам.`
          : `${tonePrefix}Кэш аудиторий ещё прогревается (${freeRes.progress}). Повторите запрос через пару секунд.`,
        followUpChips: fl === 3 ? ['Все свободные аудитории', 'Аудитории с розетками'] : ['Свободные на 3 этаже', 'Аудитории с розетками'],
        modelUsed: 'local-fast-path'
      });
    }

    // 6. Instant personal / generic schedule queries ("расписание", "моё расписание", "мои пары", "какие пары послезавтра", "мой деканат")
    const isPersonalFast = PERSONAL_ASK_RX.test(q);
    const isGenericScheduleFast = !/(?:звонк|аудитор|кабин|кафедр|деканат|столов|буфет|туалет|сайт|окн)/i.test(q)
      && /^(?:(?:а\s+)?(?:какое|какие|покажи|дай|выведи|подскажи|глянь|скажи)\s+)?(?:(?:мо[её]|сво[её]|наш[еа]?|у\s+меня)\s+)?(?:расписани[ея]|пары|заняти[яй])(?:\s+(?:на|в|во|за|с|со|по|до|через|назад)?\s*(?:позавчера|вчера|сегодня|завтра|послезавтра|\d+|один|одну|два|две|три|четыре|пять|шесть|семь|дн(?:я|ей|ень)|недел[юяи]|всю\s+неделю|эт[уой]\s+недел[юяи]|следующ\S*\s+недел\S*|прошл\S*\s+недел\S*|понедельник\S*|вторник\S*|сред[уаы]\S*|четверг\S*|пятниц\S*|суббот\S*|воскресень\S*|пн|вт|ср|чт|пт|сб|вс|числитель|знаменатель|[-–—\sи,]+))*[?!.\s]*$/i.test(q);

    const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || '').trim() || injectedGenAiClient) && getAvailableGeminiModels().length > 0;
    const isComplexPersonal = hasGeminiKey && isAnalyticalOrComplexQuery(qRaw);

    if (isPersonalFast || isGenericScheduleFast) {
      const matchedGrpsFast = findMatchingGroups(qRaw);
      const matchedLecsFast = findMatchingLecturers(qRaw);
      if (matchedGrpsFast.length === 0 && matchedLecsFast.length === 0) {
        if (!ctx.user.targetName) {
          collector.needsLogin = true;
          return finalizePayload(ctx, collector, {
            replyText: isGenericScheduleFast && !isPersonalFast
              ? `${tonePrefix}Чтобы показать ваше расписание, войдите через Telegram или укажите свою группу в профиле. Либо сразу напишите номер группы или фамилию преподавателя (например, «расписание 546» или «расписание Устюкова»).`
              : `${tonePrefix}Я пока вас не узнаю — вы не вошли через Telegram и не указали свою группу в профиле. Авторизуйтесь в один клик, чтобы я видел ваше расписание и деканат.`,
            followUpChips: ['Какие аудитории сейчас свободны?', 'Расписание звонков'],
            modelUsed: 'local-fast-path'
          });
        }
        if (!isComplexPersonal && (isGenericScheduleFast || /(?:расписан|пар[аыу]?|заняти)/i.test(q))) {
          const dayFilter = detectDayFilterInQuery(q) || '';
          const weekPref = detectWeekPreferenceInQuery(q);
          const schedRes = await tools.get_schedule({
            entityType: ctx.user.role === 'lecturer' ? 'lecturer' : 'group',
            entityName: ctx.user.targetName,
            dayFilter,
            weekPreference: weekPref
          });
          if (schedRes.found) {
            const count = schedRes.days.reduce((a, d) => a + (d.pairsCount ?? d.lessons.length), 0);
            const periodNote = schedRes.sliceLabel || dayFilter;
            const eLabel = ctx.user.role === 'lecturer' ? schedRes.fullName : `Группа ${schedRes.name}`;
            return finalizePayload(ctx, collector, {
              replyText: count > 0
                ? `${tonePrefix}${eLabel} (${schedRes.weekLabel}): ${count} ${count === 1 ? 'пара' : (count < 5 ? 'пары' : 'пар')}${periodNote ? ` (${periodNote})` : ''}.`
                : `${tonePrefix}У ${ctx.user.role === 'lecturer' ? schedRes.fullName : `группы ${schedRes.name}`} ${periodNote ? `в выбранные дни (${periodNote})` : 'на выбранной неделе'} пар нет.`,
              followUpChips: ['Успею ли поесть?', 'Где ближайший буфет?'],
              modelUsed: 'local-fast-path'
            });
          }
        }
      }
    }

    // 6.5 Quick direct entity lookup ("расписание 546", "пары Устюкова на завтра") and clear single-intent campus fast-paths
    const matchedLecsPre = findMatchingLecturers(qRaw);
    const matchedGrpsPre = findMatchingGroups(qRaw);
    const isComplexConversational = (hasGeminiKey && (
      q.length > 90
      || ctx.tone === 'rude'
      || isAnalyticalOrComplexQuery(qRaw, { matchedLecs: matchedLecsPre, matchedGrps: matchedGrpsPre })
    )) || q.length > 120;

    if (!isComplexConversational) {
      const quickIntent = await resolveDeterministicCampusIntent(ctx, collector, tools, {
        allowUnknownRefusal: false,
        skipSmallTalk: true,
        modelUsed: 'local-fast-path',
        fastPathOnly: true
      });
      if (quickIntent) return quickIntent;
    }

    return null;
  }

  /**
   * Shared deterministic intent resolver: used in low-latency fast-path (strict unambiguous intents)
   * and as full offline/timeout fallback (including anti-hallucination refusal).
   */
  async function resolveDeterministicCampusIntent(ctx, collector, tools, options = {}) {
    const {
      allowUnknownRefusal = true,
      skipSmallTalk = false,
      modelUsed = 'local-deterministic',
      fastPathOnly = false
    } = options;
    const qRaw = ctx.query;
    const q = qRaw.toLowerCase().replace(/ё/g, 'е').trim();
    const roomsMeta = getRoomsMeta() || {};
    const tonePrefix = ctx.tone === 'rude' ? 'Ладно, без лишней драмы — вот точный ответ: ' : '';

    if (!skipSmallTalk) {
      // 0. Greetings & small talk fallback
      const smallTalk = matchGreetingOrSmallTalk(q, qRaw, ctx, roomsMeta);
      if (smallTalk) {
        return finalizePayload(ctx, collector, {
          replyText: smallTalk.replyText,
          followUpChips: smallTalk.followUpChips,
          modelUsed
        });
      }
    }

    // 1. Personal profile check when user asks about "my classes / my deanery" as Guest
    const isPersonalAsk = PERSONAL_ASK_RX.test(q);
    if (isPersonalAsk && !ctx.user.targetName) {
      collector.needsLogin = true;
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}Я пока вас не узнаю — вы не вошли через Telegram и не указали свою группу в профиле. Авторизуйтесь в один клик, чтобы я видел ваше расписание и деканат.`,
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?'],
        modelUsed
      });
    }

    // 2. Smart Scenario: Check meal time
    if (/(?:успе[юе]\S*\s+(?:ли\s+)?(?:я\s+|мне\s+)?(?:сбегать\s+|сходить\s+)?(?:поесть|покушать|похавать|перекус|в\s+столов|в\s+буфет)|хватит\s+ли\s+времени\s+(?:поесть|перекус|на\s+столов|в\s+буфет))/i.test(q)) {
      if (typeof ctx.ensureUserTodayScheduleLoaded === 'function') {
        await ctx.ensureUserTodayScheduleLoaded();
      }
      const meal = await tools.check_meal_time();
      if (meal.found === false) {
        return finalizePayload(ctx, collector, { replyText: meal.reason, modelUsed });
      }
      let timeNote = '';
      if (meal.hasMoreClassesToday === false) {
        timeNote = `На сегодня у вас пар больше нет — можно спокойно сходить в «${meal.targetName}» (${meal.floor} эт.), путь туда-обратно займёт ~${meal.roundTripWalkMin} мин (${meal.totalMeters} м).`;
      } else if (meal.breakRemainingMin != null) {
        timeNote = `${meal.verdictLabel}! Перемена заканчивается через ${meal.breakRemainingMin} мин. Путь туда-обратно до «${meal.targetName}» займёт ~${meal.roundTripWalkMin} мин (${meal.totalMeters} м).`;
      } else {
        timeNote = `Сейчас вне стандартной перемены: путь туда-обратно до «${meal.targetName}» занимает ~${meal.roundTripWalkMin} мин (${meal.totalMeters} м).`;
      }
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}${timeNote}`,
        followUpChips: ['Где ближайший туалет?', 'Какие аудитории сейчас свободны?'],
        modelUsed
      });
    }

    // 3. Smart Scenario: Common windows with a peer group/lecturer
    const winMatch = q.match(/(?:общие\s+окна|когда\s+пересечемся|когда\s+свободны\s+(?:мы\s+)?с\s+|окна\s+с\s+(?:групп\S+|другом)?\s*)([а-яёa-z0-9\s.-]{2,30})/i);
    if (winMatch || (/окн[оа]/i.test(q) && /\b\d{2,4}[а-я]?\b/i.test(q) && ctx.user.targetName)) {
      const peerQuery = winMatch ? winMatch[1].trim() : (q.match(/\b(\d{2,4}[а-я]?)\b/i)?.[1] || '');
      const dayFilter = detectDayFilterInQuery(q);
      const res = await tools.find_common_windows({ peerName: peerQuery, dayFilter: dayFilter || '' });
      if (res.needsProfile) {
        collector.needsLogin = true;
        return finalizePayload(ctx, collector, { replyText: `${tonePrefix}Я пока вас не узнаю. Войдите через Telegram или выберите группу в профиле, чтобы сравнить окна.`, modelUsed });
      }
      if (res.found) {
        const count = (res.days || []).reduce((s, d) => s + (d.commonSlots ? d.commonSlots.length : 0), 0);
        return finalizePayload(ctx, collector, {
          replyText: count > 0
            ? `${tonePrefix}Нашёл ${count} общих свободных слотов между ${res.myName} и ${res.peerName} на этой неделе:`
            : `${tonePrefix}Совпадающих окон между парой и парой у ${res.myName} и ${res.peerName} не нашлось — посмотри время после окончания занятий.`,
          followUpChips: [`Где аудитории с розетками?`, 'Успею ли поесть?'],
          modelUsed
        });
      }
    }

    // 4. Smart Scenario: Quiet rooms / outlets / wifi / work with laptop
    const asksOutletsOrWifi = /(?:розетк|где\s+зарядить|вайфай|wi-?fi)/i.test(q);
    const asksSitOrLaptop = /(?:посидеть|сесть|позанимат|поработать|с\s+ноут|лаб[уыа]?\s+(?:поделать|сделать)|поделать\s+лаб|тихая\s+аудитор)/i.test(q);
    if (asksOutletsOrWifi) {
      const floorMatch = q.match(/([0-4])\s*(?:-м|-й|м|й)?\s*этаж/);
      const res = await tools.find_study_spots_with_outlets({ preferredFloor: floorMatch ? Number(floorMatch[1]) : null });
      collector.roomListTitle = 'Свободные места с розетками';
      if (res.noApprovedMarkers) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Сейчас на карте нет одобренных модератором меток розеток и Wi-Fi, поэтому не могу подтвердить их наличие в конкретных аудиториях. Посмотрите свободные аудитории прямо сейчас или добавьте метку после входа через Telegram.`,
          followUpChips: ['Какие аудитории сейчас свободны?', 'Где сейчас можно посидеть?'],
          modelUsed
        });
      }
      return finalizePayload(ctx, collector, {
        replyText: res.found
          ? `${tonePrefix}Подобрал свободные аудитории рядом с одобренными метками розеток и Wi-Fi:`
          : `${tonePrefix}Рядом с одобренными метками розеток и Wi-Fi на этом фильтре сейчас нет свободных аудиторий.`,
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где ближайший кофе/буфет?'],
        modelUsed
      });
    }

    if (asksSitOrLaptop) {
      const floorMatch = q.match(/([0-4])\s*(?:-м|-й|м|й)?\s*этаж/);
      const freeRes = await tools.get_free_rooms({ floor: floorMatch ? Number(floorMatch[1]) : null });
      return finalizePayload(ctx, collector, {
        replyText: freeRes.ready
          ? `${tonePrefix}Для учёбы или работы за ноутбуком сейчас свободно аудиторий: ${freeRes.totalFree}. Включил подсветку свободных помещений на карте (наличие розеток уточняйте по меткам на карте).`
          : `${tonePrefix}Кэш аудиторий ещё прогревается (${freeRes.progress}). Повторите запрос через пару секунд.`,
        followUpChips: ['Свободные на 3 этаже', 'Где аудитории с розетками и Wi-Fi?'],
        modelUsed
      });
    }

    // 6. Site guide & Admin Custom Knowledge Base
    const kbHits = searchKnowledgeBase(userStore.getKnowledgeBase(), qRaw, 2);
    const hasExplicitGuideIntent = /(?:как\s+(?:пользоват|работает|включ|настро|поставить|добавить|войти|построить|открыть|сохранить|установить)|инструкц|функционал|шпаргалк|что\s+(?:ты\s+|тут\s+)?умее|возможност\S*\s+сайт|2\.5d|gps|офлайн)/i.test(q);
    const hasCustomFactHit = kbHits.length > 0 && kbHits[0].source === 'custom_fact' && kbHits[0].score >= 85;
    if (hasExplicitGuideIntent || hasCustomFactHit) {
      const guideRes = await tools.search_site_guide({ topicQuery: qRaw });
      if (guideRes.found) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Вот краткая справка по RadikMap. Полный список возможностей доступен по кнопке ниже:`,
          followUpChips: ['Как работает 2.5D маршрут?', 'Как включить GPS?'],
          modelUsed
        });
      }
    }

    // 6.5 Highlight categories / departments / rectorate / technical rooms on map
    const floorMatchCat = q.match(/([0-4])\s*(?:-м|-й|м|й)?\s*этаж/);
    const onlyCurrFloorCat = /(?:на\s+(?:этом|моем)\s+этаже)/i.test(q);
    if (/(?:^|[^а-яёa-z0-9])(?:ректор(?:ат\S*|ск\S*)?|проректор\S*)(?=$|[^а-яёa-z0-9])/i.test(q) && !/совет\s+ректоров/i.test(q)) {
      const hl = await tools.highlight_map_objects({ category: 'rectorate', onlyCurrentFloor: onlyCurrFloorCat && !floorMatchCat, targetFloor: floorMatchCat ? Number(floorMatchCat[1]) : null });
      if (hl.found) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Подсветил ректорские помещения (ректор и проректоры) по всему корпусу (${hl.totalFound} шт., сейчас открыт ${hl.highlightedFloor} эт. — можно переключать этажи или включить 2.5D).`,
          followUpChips: ['Выдели деканаты', 'Выдели кафедры'],
          modelUsed
        });
      }
    }
    if (/(?:техническ\S*|служебн\S*|электрощит|подсобн\S*)\s*(?:помещен\S*|комнат\S*|кабинет\S*)?/i.test(q)) {
      const hl = await tools.highlight_map_objects({ category: 'technical', onlyCurrentFloor: onlyCurrFloorCat && !floorMatchCat, targetFloor: floorMatchCat ? Number(floorMatchCat[1]) : null });
      if (hl.found) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Подсветил технические и служебные помещения по всему корпусу (всего ${hl.totalFound} шт., на ${hl.highlightedFloor} эт. — ${hl.floorMatchCount}). Можно переключать этажи или открыть 2.5D.`,
          followUpChips: ['Выдели кафедры', 'Туалеты на этом этаже'],
          modelUsed
        });
      }
    }
    if (/(?:кафедр|лаборатори\S*\s+кафедр|аудитори\S*\s+кафедр)/i.test(q)) {
      const strippedDept = q
        .replace(/(?:выдели|подсвети|покажи|найди|отметь|где|какие|есть|наход\S*|расположен\S*|все|аудитории|помещения|кабинеты|по\s+всему\s+корпусу|корпуса|на\s+карте|на\s+этом\s+этаже|на\s+[0-4](?:-м|-й)?\s*этаже)/gi, ' ')
        .replace(/кафедр[аыуе]?\s*/gi, ' ')
        .trim();
      const hasNamedDept = strippedDept.length >= 2;
      const hl = await tools.highlight_map_objects({
        category: hasNamedDept ? 'department' : 'kafedra',
        departmentQuery: hasNamedDept ? strippedDept : '',
        onlyCurrentFloor: onlyCurrFloorCat && !floorMatchCat,
        targetFloor: floorMatchCat ? Number(floorMatchCat[1]) : null
      });
      if (hl.found) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Подсветил по всему корпусу: ${hl.label} (всего ${hl.totalFound} шт., на ${hl.highlightedFloor} эт. — ${hl.floorMatchCount}). Переключайте этажи или откройте 2.5D-режим.`,
          followUpChips: ['Выдели деканаты', 'Выдели ректорские помещения'],
          modelUsed
        });
      }
    }

    // 7. POI Categories (buffet, wc, dekanat, medical, wardrobe, gym, entrance)
    for (const rule of POI_SYNONYM_MAP) {
      if (rule.rx.test(q)) {
        const floorMatch = q.match(/([0-4])\s*(?:-м|-й|м|й)?\s*этаж/);
        const onlyCurrFloor = /(?:на\s+(?:этом|моем)\s+этаже|здесь|рядом|покажи\s+(?:все\s+)?туалет)/i.test(q);
        const wantsHighlightAll = HIGHLIGHT_ACTION_RX.test(q) || /(?:все\s+|деканат(?:ы|ов|ам|ах))/i.test(q);
        const wcGender = rule.category === 'wc' ? detectWcGenderInQuery(q) : '';
        const poiRes = await tools.find_poi({
          category: rule.category,
          onlyCurrentFloor: onlyCurrFloor && !floorMatch,
          targetFloor: floorMatch ? Number(floorMatch[1]) : null,
          wcGender,
          facultyHint: qRaw,
          highlightAll: wantsHighlightAll
        });
        if (poiRes.nearest) {
          collector.roomListTitle = rule.category === 'buffet'
            ? 'Ближайшие столовые и буфеты'
            : (rule.category === 'wc'
                ? (poiRes.wcGender === 'male' ? 'Мужские туалеты' : (poiRes.wcGender === 'female' ? 'Женские туалеты' : 'Ближайшие туалеты'))
                : (rule.category === 'dekanat' && poiRes.items.length > 1 ? 'Деканаты факультетов' : 'Подходящие объекты'));

          let replyMsg = '';
          if (rule.category === 'dekanat' && poiRes.items.length > 1) {
            replyMsg = `${tonePrefix}Выделил деканаты на плане (показаны факультеты на карте и в списке ниже):`;
          } else if (rule.category === 'wc') {
            const clarify = poiRes.needsGenderClarification ? ' Уточните, нужен мужской или женский туалет?' : '';
            const fbNote = poiRes.wcFallbackNotice ? `${poiRes.wcFallbackNotice} ` : '';
            replyMsg = `${tonePrefix}${fbNote}Ближе всего «${poiRes.nearest.name}» — ~${poiRes.nearest.meters} м (${poiRes.nearest.minutesText}, ${poiRes.nearest.floor} эт.).${clarify}`;
          } else {
            replyMsg = `${tonePrefix}От вашей точки (${poiRes.originLabel}) ближе всего «${poiRes.nearest.name}» — ~${poiRes.nearest.meters} м (${poiRes.nearest.minutesText}, ${poiRes.nearest.floor} эт.).`;
          }

          return finalizePayload(ctx, collector, {
            replyText: replyMsg,
            followUpChips: rule.category === 'buffet'
              ? ['Успею ли поесть до пары?', 'Показать туалеты на этаже']
              : (rule.category === 'wc' && poiRes.needsGenderClarification
                  ? ['Мужские туалеты', 'Женские туалеты', 'Где ближайшая столовая?']
                  : ['Где ближайшая столовая?', 'Какие аудитории сейчас свободны?']),
            modelUsed
          });
        }
      }
    }

    // 8. "Where is lecturer X right now?"
    if (/(?:где\s+сейчас|в\s+какой\s+аудитории\s+сейчас|найти\s+препод)/i.test(q) && !asksSitOrLaptop) {
      const explicitLec = findMatchingLecturers(qRaw)[0];
      const hasPersonAnaphora = /(?:преподавател|он\b|она\b|у\s+него|у\s+нее)/i.test(q);
      const lec = explicitLec || (hasPersonAnaphora && ctx.lastEntitySchedule?.type === 'lecturer'
        ? findMatchingLecturers(ctx.lastEntitySchedule.name)[0]
        : null);
      if (lec) {
        const res = await tools.find_lecturer_now({ lecturerQuery: lec.name });
        if (res.found) {
          const stText = res.nowStatus ? `${res.nowStatus.title}. ${res.nowStatus.details}.` : 'Пар по расписанию сейчас нет.';
          const isBusyNow = Boolean(res.nowStatus && (res.nowStatus.type === 'busy' || res.nowStatus.status === 'busy'));
          const nextHint = (!res.nowStatus || !isBusyNow) && res.nextLesson
            ? ` Ближайшая пара: ${res.nextLesson.dayName} в ${res.nextLesson.time} · ауд. ${res.nextLesson.roomShort} (${res.nextLesson.subject}).`
            : '';
          const deptHint = res.department ? ` Кафедра: ${res.department}.` : '';
          return finalizePayload(ctx, collector, {
            replyText: `${tonePrefix}${res.fullName}: ${stText}${nextHint}${deptHint}`,
            followUpChips: [`Расписание ${lec.name} на завтра`, `Кафедра ${res.department || lec.name}`],
            modelUsed
          });
        }
      }
    }

    // 9. Lecturer / Group / Personal Schedule (supports single day, multi-day slices, lesson-type filters, and full week)
    const matchedLecs = findMatchingLecturers(qRaw);
    const matchedGrps = findMatchingGroups(qRaw);
    const dayFilter = detectDayFilterInQuery(q) || '';
    const weekPref = detectWeekPreferenceInQuery(q);
    const lessonTypeFilter = detectLessonTypeFilterInQuery(q);

    const buildFilteredScheduleReply = (schedRes, eLabel, periodNote) => {
      if (!lessonTypeFilter) {
        const count = schedRes.days.reduce((a, d) => a + (d.pairsCount ?? d.lessons.length), 0);
        return count > 0
          ? `${tonePrefix}${eLabel} (${schedRes.weekLabel}): ${eLabel.startsWith('Группа') ? '' : 'нашёл '}${count} ${count === 1 ? (eLabel.startsWith('Группа') ? 'пара' : 'пару') : (count < 5 ? 'пары' : 'пар')}${periodNote ? ` (${periodNote})` : ''}.`
          : `${tonePrefix}У ${eLabel.startsWith('Группа') ? eLabel.replace(/^Группа\s+/, 'группы ') : schedRes.fullName} ${periodNote ? `в выбранные дни (${periodNote})` : 'на выбранной неделе'} пар по расписанию нет.`;
      }
      const typeLbl = getLessonTypeFilterDisplayLabel(lessonTypeFilter) || 'подходящих занятий';
      const matched = schedRes.analytics?.matchedLessonsCount || 0;
      const totalBefore = schedRes.analytics?.totalLessonsBeforeFilter || 0;
      const subjOwner = eLabel.startsWith('Группа') ? eLabel.replace(/^Группа\s+/, 'группы ') : schedRes.fullName;
      if (matched > 0) {
        return `${tonePrefix}У ${subjOwner} (${schedRes.weekLabel}${periodNote ? `, ${periodNote}` : ''}) найдено ${typeLbl}: ${matched}.`;
      }
      const totalHint = totalBefore > 0 ? ` (всего занятий в расписании на этом периоде: ${totalBefore})` : '';
      return `${tonePrefix}У ${subjOwner} (${schedRes.weekLabel}${periodNote ? `, ${periodNote}` : ''}) ${typeLbl} не найдено${totalHint}.`;
    };

    if (matchedLecs.length > 0 && (!fastPathOnly || matchedLecs.length === 1 || /(?:расписан|пары|занят|у\s+|в\s+|на\s+|завтра|сегодня|послезавтра|вчера)/i.test(q))) {
      const schedRes = await tools.get_schedule({ entityType: 'lecturer', entityName: matchedLecs[0].name, dayFilter, weekPreference: weekPref, lessonTypeFilter });
      if (schedRes.found) {
        const periodNote = schedRes.sliceLabel || dayFilter;
        return finalizePayload(ctx, collector, {
          replyText: buildFilteredScheduleReply(schedRes, schedRes.fullName, periodNote),
          followUpChips: [`Где сейчас ${matchedLecs[0].name}?`, 'Расписание звонков'],
          modelUsed
        });
      }
    }

    if (matchedGrps.length > 0 || (isPersonalAsk && ctx.user.targetName)) {
      const targetName = matchedGrps.length > 0 ? matchedGrps[0].name : ctx.user.targetName;
      const eType = matchedGrps.length > 0 ? 'group' : (ctx.user.role === 'lecturer' ? 'lecturer' : 'group');
      const schedRes = await tools.get_schedule({ entityType: eType, entityName: targetName, dayFilter, weekPreference: weekPref, lessonTypeFilter });
      if (schedRes.found) {
        const periodNote = schedRes.sliceLabel || dayFilter;
        const eLabel = eType === 'lecturer' ? schedRes.fullName : `Группа ${schedRes.name}`;
        return finalizePayload(ctx, collector, {
          replyText: buildFilteredScheduleReply(schedRes, eLabel, periodNote),
          followUpChips: ['Успею ли поесть?', 'Где ближайший буфет?'],
          modelUsed
        });
      }
    }

    // Follow-up on previous entity ("а в четверг?", "а во вторник-четверг?", "а послезавтра?", "а вчера?", "а на следующей неделе?")
    const followEntity = ctx.lastEntitySchedule || (ctx.user.targetName
      ? { type: ctx.user.role === 'lecturer' ? 'lecturer' : 'group', name: ctx.user.targetName }
      : null);
    const blocksFollowUpToOtherIntent = /(?:свободн|пуст|посидет|ауд|каб|этаж|маршрут|от\s+.+\s+до|туд[ау]|там\b|в\s+ней)/i.test(q);
    const isEntityFollowUp = followEntity && !blocksFollowUpToOtherIntent && (
      /^(?:а\s+(?:в|во|на|со?|через)\s+|а\s+позавчера|а\s+вчера|а\s+завтра|а\s+сегодня|а\s+послезавтра)/i.test(q)
      || ((Boolean(dayFilter) || weekPref !== 'current') && q.length <= 40)
      || /(?:у\s+него|у\s+нее|у\s+них|его\s+расписание|ее\s+расписание|всю\s+неделю)/i.test(q)
    );
    if (isEntityFollowUp) {
      const schedRes = await tools.get_schedule({
        entityType: followEntity.type,
        entityName: followEntity.name,
        dayFilter,
        weekPreference: weekPref
      });
      if (schedRes.found) {
        const count = schedRes.days.reduce((a, d) => a + (d.pairsCount ?? d.lessons.length), 0);
        const periodNote = schedRes.sliceLabel || dayFilter;
        const eLabel = followEntity.type === 'lecturer' ? schedRes.fullName : `Группа ${schedRes.name}`;
        return finalizePayload(ctx, collector, {
          replyText: count > 0
            ? `${tonePrefix}${eLabel} (${schedRes.weekLabel}): ${count} ${count === 1 ? 'пара' : (count < 5 ? 'пары' : 'пар')}${periodNote ? ` (${periodNote})` : ''}.`
            : `${tonePrefix}У ${followEntity.type === 'lecturer' ? schedRes.fullName : `группы ${schedRes.name}`} ${periodNote ? `в выбранные дни (${periodNote})` : 'на выбранной неделе'} пар нет.`,
          followUpChips: followEntity.type === 'lecturer'
            ? ['Открыть всю неделю', `Где сейчас ${followEntity.name}?`]
            : ['Успею ли поесть?', 'Где ближайший буфет?'],
          modelUsed
        });
      }
    }

    // Room anaphora follow-up ("маршрут туда", "какие там пары?", "она свободна?")
    if (ctx.lastRoomIds && ctx.lastRoomIds.length > 0 && /(?:туд[ау]|там\b|в\s+ней|в\s+этой\s+ауд|она\s+свободн|какие\s+там\s+пар)/i.test(q)) {
      const targetRoomId = ctx.lastRoomIds[0];
      if (/(?:маршрут|дойти|добрать|как\s+пройти|туд[ау])/i.test(q) && !/пар/i.test(q)) {
        const rRes = await tools.calculate_campus_route({ toQuery: targetRoomId });
        if (rRes.found) {
          return finalizePayload(ctx, collector, {
            replyText: `${tonePrefix}Маршрут до «${rRes.toRoom.name}» готов (${rRes.meters ? `~${rRes.meters} м, ${rRes.minutesText}` : 'построен'}). Нажмите кнопку маршрута ниже:`,
            followUpChips: ['Какие там пары сегодня?', 'Где ближайший туалет?'],
            modelUsed
          });
        }
      } else {
        const roomCheck = await tools.check_room_status({ roomQuery: targetRoomId, dayFilter });
        if (roomCheck.found && roomCheck.room) {
          const r = roomCheck.room;
          return finalizePayload(ctx, collector, {
            replyText: `${tonePrefix}${r.name} находится на ${r.floor} этаже${r.statusText ? `. ${r.statusText}` : '.'}`,
            followUpChips: [`Маршрут до ${r.shortName || r.name}`, 'Где ближайшая столовая?'],
            modelUsed
          });
        }
      }
    }

    // 10. Free rooms
    if (/(?:свободн|пуст|где\s+посидеть|сесть\s+с\s+ноут)/i.test(q)) {
      const floorMatch = q.match(/([0-4])\s*(?:-м|-й|м|й)?\s*этаж/);
      const pairMatch = q.match(/([1-8])\s*(?:-й|-я|й|я|ой)?\s*пар[еуа]/);
      const freeRes = await tools.get_free_rooms({
        floor: floorMatch ? Number(floorMatch[1]) : null,
        dayFilter,
        pairNumber: pairMatch ? Number(pairMatch[1]) : null
      });
      return finalizePayload(ctx, collector, {
        replyText: freeRes.ready
          ? `${tonePrefix}Сейчас свободно учебных аудиторий: ${freeRes.totalFree}. Включил подсветку на карте и фильтр по этажам.`
          : `${tonePrefix}Кэш аудиторий ещё прогревается (${freeRes.progress}). Повторите запрос через пару секунд.`,
        followUpChips: ['Свободные на 3 этаже', 'Аудитории с розетками'],
        modelUsed
      });
    }

    // 11. Route intent
    const routeFromTo = q.match(/(?:от|из)\s+(.+?)\s+(?:до|в|к)\s+(.+?)(?:[?.!]|$)/i);
    if (routeFromTo) {
      const rRes = await tools.calculate_campus_route({ fromQuery: routeFromTo[1], toQuery: routeFromTo[2] });
      if (rRes.found) {
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}Маршрут до «${rRes.toRoom.name}» готов (${rRes.meters ? `~${rRes.meters} м, ${rRes.minutesText}` : 'построен'}). Нажмите кнопку маршрута ниже:`,
          followUpChips: ['Какие пары в этой аудитории?', 'Где ближайший туалет?'],
          modelUsed
        });
      }
    }

    // 12. Room status / ambiguity (50 <-> 050)
    const looksLikeRoomQuery = !fastPathOnly || /(?:ауд|каб|\d{2,4}[а-яa-z]?|актов|читальн|клоповник)/i.test(q);
    if (looksLikeRoomQuery) {
      const roomCheck = await tools.check_room_status({ roomQuery: qRaw, dayFilter });
      if (roomCheck.found && (!fastPathOnly || !roomCheck.ambiguous || /\d/.test(q))) {
        if (roomCheck.ambiguous) {
          return finalizePayload(ctx, collector, {
            replyText: `${tonePrefix}По запросу нашлось несколько аудиторий — уточните, какая именно вам нужна:`,
            followUpChips: roomCheck.candidates.slice(0, 3).map(c => `Аудитория ${c.shortName || c.name}`),
            modelUsed
          });
        }
        const r = roomCheck.room;
        return finalizePayload(ctx, collector, {
          replyText: `${tonePrefix}${r.name} находится на ${r.floor} этаже${r.statusText ? `. ${r.statusText}` : '.'}`,
          followUpChips: [`Маршрут до ${r.shortName || r.name}`, `Пары в ${r.shortName || r.name} сегодня`],
          modelUsed
        });
      }
    }

    // 13. Subject rooms (MAX 3!)
    const subjRes = await tools.search_subject_rooms({ subjectQuery: qRaw });
    if (subjRes.found) {
      collector.maxRoomsCap = 3;
      collector.roomListTitle = `Где проходит «${subjRes.subjects[0]}»`;
      return finalizePayload(ctx, collector, {
        replyText: `${tonePrefix}Дисциплина «${subjRes.subjects[0]}» проходит в ${subjRes.rooms.length} ${subjRes.rooms.length === 1 ? 'аудитории' : 'аудиториях'}${subjRes.lecturers.length ? ` (${subjRes.lecturers.slice(0, 2).join(', ')})` : ''}.`,
        followUpChips: ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?'],
        modelUsed
      });
    }

    if (!allowUnknownRefusal) {
      return null;
    }

    // 14. Anti-hallucination honest refusal
    return finalizePayload(ctx, collector, {
      replyText: `${tonePrefix}У меня нет актуальной информации об этом в базе кампуса и справочнике. Спроси про расписание группы или преподавателя, номер аудитории, столовую, туалеты или как пользоваться сайтом.`,
      followUpChips: ['Какие аудитории сейчас свободны?', 'Как пользоваться сайтом?', 'Расписание звонков'],
      modelUsed
    });
  }

  /**
   * Complete deterministic fallback used when GEMINI_API_KEY is absent or Gemini errors/times out.
   */
  async function runDeterministicFallback(ctx, collector, tools) {
    return resolveDeterministicCampusIntent(ctx, collector, tools, {
      allowUnknownRefusal: true,
      skipSmallTalk: false,
      modelUsed: 'local-deterministic',
      fastPathOnly: false
    });
  }

  // ==================== GEMINI MULTI-MODEL ORCHESTRATOR ====================

  function buildGeminiFunctionDeclarations(Type) {
    return [
      {
        name: 'get_schedule',
        description: 'Получить расписание группы или преподавателя (день, срез дней, неделю, 2 недели или все ближайшие недели) с аналитикой (byLessonType, dayBounds, freeSlotsByDay) и фильтрацией по типу пары, предмету или группе/преподавателю.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            entityType: { type: Type.STRING, description: 'group или lecturer (если очевидно)' },
            entityName: { type: Type.STRING, description: 'Номер группы (напр. 546, 546М) или фамилия преподавателя (напр. Скворцов, Устюков). Пусто = профиль пользователя.' },
            dayFilter: { type: Type.STRING, description: 'День недели или срез дней (напр. Понедельник, «вторник-четверг», «понедельник и четверг» или пусто для всей недели).' },
            weekPreference: { type: Type.STRING, description: 'current, next, prev, chislitel, znamenatel, next_2_weeks, all_available_weeks или дата YYYY-MM-DD' },
            lessonTypeFilter: { type: Type.STRING, description: 'Фильтр типа занятия: credit (зачёт), exam (экзамен), consultation (консультация), attestation (зачёт/экз/конс), lecture (лекция), lab (лабораторная), practice (практика/упражнение) или пусто.' },
            subjectFilter: { type: Type.STRING, description: 'Фильтр по названию предмета (подстрока), опционально.' },
            peerFilter: { type: Type.STRING, description: 'Фильтр по группе (для преподавателя) или преподавателю (для группы), опционально.' },
            attachCard: { type: Type.BOOLEAN, description: 'false — не прикреплять карточку расписания (удобно при промежуточной аналитике); по умолчанию true.' }
          }
        }
      },
      {
        name: 'get_group_teachers_and_subjects',
        description: 'Узнать, какие предметы идут у учебной группы и кто из преподавателей (с должностями, кафедрами и аудиториями) ведёт лекции, практики, лабы, зачёты/экзамены.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            groupName: { type: Type.STRING, description: 'Номер группы (пусто = группа из профиля пользователя)' },
            subjectFilter: { type: Type.STRING, description: 'Фильтр по предмету (напр. Операционные системы), опционально' },
            lecturerFilter: { type: Type.STRING, description: 'Фильтр по фамилии преподавателя, опционально' }
          }
        }
      },
      {
        name: 'get_lecturer_profile',
        description: 'Полная сводка по преподавателю или кафедре: ФИО, должность/степень, кафедра, кабинеты кафедры, у каких групп и какие предметы ведёт, статистика пар и (опционально) коллеги по кафедре.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            lecturerQuery: { type: Type.STRING, description: 'Фамилия/ФИО преподавателя ИЛИ название кафедры (напр. Скворцов или САПР ВС)' },
            includeDepartmentColleagues: { type: Type.BOOLEAN, description: 'true — вернуть также список преподавателей этой кафедры' }
          },
          required: ['lecturerQuery']
        }
      },
      {
        name: 'search_campus_rooms',
        description: 'Поиск и фильтрация помещений/аудиторий кампуса по этажу, типу (kafedra, room, dekanat, buffet, hall, medical, wardrobe, gym, technical), ключевым словам описания, отзывам студентов и расстоянию.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: { type: Type.STRING, description: 'Ключевые слова (напр. актовый зал, музей, профком, библиотека, тихая, сапр) или пусто при фильтре по этажу/типу' },
            floor: { type: Type.INTEGER, description: 'Этаж 0..4 (опционально)' },
            roomType: { type: Type.STRING, description: 'Тип помещения: room | kafedra | dekanat | buffet | wc | gym | hall | medical | wardrobe | technical (опционально)' },
            nearRoomQuery: { type: Type.STRING, description: 'Аудитория, рядом с которой считать расстояние (опционально)' },
            limit: { type: Type.INTEGER, description: 'Сколько результатов вернуть (1..15, по умолчанию 8)' }
          }
        }
      },
      {
        name: 'check_room_status',
        description: 'Проверить статус, отзывы и расписание конкретной аудитории или кабинета (нормализует форматы вроде 50->050, выявляет неоднозначность).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            roomQuery: { type: Type.STRING, description: 'Номер или название помещения (напр. 50, 050, 116, клоповник)' },
            dayFilter: { type: Type.STRING, description: 'Опционально день недели' }
          },
          required: ['roomQuery']
        }
      },
      {
        name: 'get_free_rooms',
        description: 'Найти свободные учебные аудитории прямо сейчас, на нужном этаже или на конкретной паре.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            floor: { type: Type.INTEGER, description: 'Этаж 0..4 (или пусто для всего корпуса)' },
            dayFilter: { type: Type.STRING, description: 'День недели или пусто для сейчас' },
            pairNumber: { type: Type.INTEGER, description: 'Номер пары 1..7 или пусто' }
          }
        }
      },
      {
        name: 'find_poi',
        description: 'Найти объекты инфраструктуры по категории: buffet (столовая/буфет/поесть), wc (туалет/санузел с учётом мужского/женского пола), dekanat (деканат указанного факультета или всех факультетов), medical (медпункт), wardrobe (гардероб), gym (спортзал), entrance (вход).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING, description: 'buffet | wc | dekanat | medical | wardrobe | gym | entrance' },
            onlyCurrentFloor: { type: Type.BOOLEAN, description: 'true, если просят показать только на текущем этаже' },
            targetFloor: { type: Type.INTEGER, description: 'Конкретный этаж 0..4, если указан' },
            wcGender: { type: Type.STRING, description: 'male | female | any — пол для категории wc (если пользователь уточнил мужской/женский)' },
            facultyHint: { type: Type.STRING, description: 'Упомянутый факультет для категории dekanat (напр. ФРТ, ФВТ, ФАИТУ, ФЭ, ИЭФ, ВФ)' },
            highlightAll: { type: Type.BOOLEAN, description: 'true, если просят выделить все объекты категории (напр. все деканаты)' }
          },
          required: ['category']
        }
      },
      {
        name: 'highlight_map_objects',
        description: 'Выделить/подсветить на карте группы помещений по категории или конкретной кафедре: kafedra (все кафедры этажа), department (аудитории конкретной кафедры, например САПР ВС), dekanat (все деканаты), rectorate (ректорские помещения/ректорат), technical (технические/служебные помещения), wc, buffet.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING, description: 'kafedra | department | dekanat | rectorate | technical | wc | buffet' },
            departmentQuery: { type: Type.STRING, description: 'Название кафедры, если запрошены аудитории конкретной кафедры (напр. САПР ВС, АСУ, ЭВМ)' },
            onlyCurrentFloor: { type: Type.BOOLEAN, description: 'true, если сказано «на этом этаже»' },
            targetFloor: { type: Type.INTEGER, description: 'Конкретный этаж 0..4, если указан' }
          },
          required: ['category']
        }
      },
      {
        name: 'search_subject_rooms',
        description: 'Найти до 3 основных аудиторий и преподавателей по названию учебного предмета/дисциплины.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            subjectQuery: { type: Type.STRING, description: 'Название предмета (напр. Физика, Вычислительная математика)' }
          },
          required: ['subjectQuery']
        }
      },
      {
        name: 'find_lecturer_now',
        description: 'Узнать, в какой аудитории прямо сейчас находится преподаватель (или где ближайшая пара), когда закончится/начнётся пара.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            lecturerQuery: { type: Type.STRING, description: 'Фамилия или ФИО преподавателя' }
          },
          required: ['lecturerQuery']
        }
      },
      {
        name: 'check_meal_time',
        description: 'Рассчитать по графу кампуса (Дейкстра), успеет ли пользователь дойти до ближайшей столовой/буфета и вернуться к следующей паре за оставшееся время перемены.',
        parameters: {
          type: Type.OBJECT,
          properties: {}
        }
      },
      {
        name: 'find_common_windows',
        description: 'Найти общие свободные окна в расписании между текущим пользователем и другой группой или преподавателем.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            peerName: { type: Type.STRING, description: 'Номер группы или фамилия преподавателя собеседника' },
            dayFilter: { type: Type.STRING, description: 'Конкретный день недели или пусто' }
          },
          required: ['peerName']
        }
      },
      {
        name: 'find_study_spots_with_outlets',
        description: 'Подобрать свободные тихие аудитории ТОЛЬКО рядом с реально одобренными метками розеток и Wi-Fi. Если одобренных меток нет (noApprovedMarkers: true) — честно сообщи пользователю, не выдумывая аудитории!',
        parameters: {
          type: Type.OBJECT,
          properties: {
            preferredFloor: { type: Type.INTEGER, description: 'Предпочитаемый этаж 0..4 или пусто' }
          }
        }
      },
      {
        name: 'search_site_guide',
        description: 'Поиск в полной базе знаний сайта, фактах администратора и отзывах студентов: инструкция по сайту, функции (2.5D, GPS, шпаргалка, офлайн), факты кампуса и отзывы.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            topicQuery: { type: Type.STRING, description: 'Тема вопроса о сайте, факте или отзывах (пусто = общая обзорная инструкция)' },
            includeAllTopics: { type: Type.BOOLEAN, description: 'true — вернуть общий обзор и перечень всех доступных разделов базы знаний' }
          }
        }
      },
      {
        name: 'calculate_campus_route',
        description: 'Построить кратчайший маршрут между двумя точками или от текущей позиции пользователя (origin) до помещения.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            fromQuery: { type: Type.STRING, description: 'Начальная точка (оставь пустым для старта от GPS/текущей пары/входа)' },
            toQuery: { type: Type.STRING, description: 'Целевая аудитория или место' }
          },
          required: ['toQuery']
        }
      }
    ];
  }

  function buildSystemPrompt(ctx) {
    const u = ctx.user;
    const toneInstruction = ctx.tone === 'rude'
      ? 'Пользователь общается грубо/с наездом: ответь с лёгким сухим студенческим сарказмом и самоиронией (СТРОГО без мата, оскорблений и токсичности), но обязательно дай точный полезный ответ по существу!'
      : 'Отвечай живо, по-студенчески дружелюбно, точно и строго по фактам из инструментов.';

    const todaySummary = ctx.user.userTodaySchedule && Array.isArray(ctx.user.userTodaySchedule.lessons) && ctx.user.userTodaySchedule.lessons.length > 0
      ? ctx.user.userTodaySchedule.lessons.map(l => `${l.time} ${l.subject} (${l.roomShort || '?'})`).join('; ')
      : 'пар не найдено или гость';

    const kb = userStore.getKnowledgeBase() || {};
    const customFacts = Array.isArray(kb.customFacts) ? kb.customFacts : [];
    const factsSummary = customFacts.length > 0
      ? customFacts
          .slice(0, 15)
          .map(f => {
            const ansText = String(f?.answer ?? f?.content ?? f?.text ?? '').replace(/\s+/g, ' ').trim();
            return `${f?.title || 'Факт'}: ${ansText.slice(0, 240)}`;
          })
          .filter(Boolean)
          .join(' | ')
      : '';
    const guideHeadings = String(kb.siteGuide || '')
      .split(/\n/)
      .filter(line => /^#{2,3}\s+/.test(line.trim()))
      .map(line => line.replace(/^#{2,3}\s+/, '').trim())
      .filter(Boolean)
      .slice(0, 15);

    const sysCtx = [
      `[SYSTEM_CONTEXT]`,
      `- Дата и время (МСК): ${ctx.clock.todayISO} (${ctx.clock.todayDayName}), ${ctx.clock.timeStr}`,
      `- Учебная неделя: №${ctx.clock.academicWeek} (${ctx.clock.academicParity})`,
      `- Текущий звонок: ${ctx.clock.activeSlot ? `${ctx.clock.activeSlot.num}-я пара (${ctx.clock.activeSlot.start}–${ctx.clock.activeSlot.end})` : `перемена / вне пар (до след. пары ${ctx.clock.breakRemainingMin} мин)`}`,
      `- Профиль пользователя: ${u.isRegistered ? `Авторизован (${u.role === 'lecturer' ? 'Преподаватель' : 'Студент'}${u.targetName ? `, цель: ${u.targetName}` : ''}${u.facultyCode ? `, факультет: ${u.facultyCode}` : ''}${u.deaneryName ? `, деканат: ${u.deaneryName}` : ''})` : 'Гость (не авторизован, группа не выбрана)'}`,
      `- Сегодняшние пары пользователя: ${todaySummary}`,
      `- Текущая точка старта (иерархия GPS > текущая пара > вход): ${ctx.origin.detailLabel} [${ctx.origin.kind}]`,
      `- Открытый этаж на карте: ${ctx.currentFloor} эт. (корпус ${ctx.currentBuilding})`,
      `- Тональность собеседника: ${ctx.tone}`,
      ctx.lastEntitySchedule ? `- Предыдущая сущность в диалоге: ${ctx.lastEntitySchedule.type} = ${ctx.lastEntitySchedule.name}` : '',
      (ctx.lastRoomIds && ctx.lastRoomIds.length > 0) ? `- Недавние аудитории в диалоге: ${ctx.lastRoomIds.slice(0, 4).join(', ')}` : '',
      factsSummary ? `- База знаний кампуса (customFacts): ${factsSummary}` : '',
      guideHeadings.length > 0 ? `- Разделы справки сайта (siteGuide): ${guideHeadings.join('; ')}` : '',
      `[/SYSTEM_CONTEXT]`
    ].filter(Boolean).join('\n');

    return `${sysCtx}

Ты — "ИИ'шка", интеллектуальный кампусный ИИ-навигатор РГРТУ (Главный корпус).
${toneInstruction}

ЖЁСТКИЕ ПРАВИЛА БЕЗОПАСНОСТИ И ТОЧНОСТИ (НАРУШЕНИЕ ЗАПРЕЩЕНО):
1. Никогда не выдумывай факты, даты, время пар, номера аудиторий, кафедры, зачёты/экзамены или наличие розеток/Wi-Fi. Всегда вызывай подходящий инструмент (можно вызывать несколько инструментов сразу!).
2. Если спрашивают про зачёты, экзамены, консультации, лабы или лекции («есть ли зачёты у X на следующей неделе?», «сколько лаб у 546?») — вызывай get_schedule с нужным lessonTypeFilter и weekPreference, проверяй analytics (byLessonType, matchedLessonsCount, hasCredits, hasExams, dayBounds). Если matchedLessonsCount === 0, чётко скажи, что таких занятий не найдено, и кратко перечисли, какие пары есть в этом периоде (или что их нет).
3. Если спрашивают «кто ведёт [предмет] у [группы]» или «какие предметы у группы» — вызывай get_group_teachers_and_subjects. Если спрашивают про преподавателя, кафедру, должность, группы или коллег — вызывай get_lecturer_profile. Если ищут помещения по этажу/типу/отзывам/описанию — вызывай search_campus_rooms.
4. Если пользователь спрашивает «мои пары / у меня / мой деканат», а в [SYSTEM_CONTEXT] «Гость» или нет группы/ФИО — НЕ вызывай get_schedule для случайной группы, предложи войти через Telegram.
5. Поиск по предмету (search_subject_rooms) — максимум 3 аудитории. При ambiguous: true — коротко уточни у пользователя.
6. Офтоп-вопросы (погода, политика, рецепты, курсы валют) — вежливо отклоняй в одном предложении.
7. Для вопросов «где сейчас можно посидеть / сесть с ноутом» вызывай get_free_rooms (а если просят розетки/Wi-Fi — find_study_spots_with_outlets; при noApprovedMarkers: true честно скажи, что одобренных меток пока нет!). НИКОГДА не подставляй преподавателя из lastEntitySchedule к вопросам про свободные места, еду или туалеты! lastEntitySchedule используй ТОЛЬКО при явных местоимениях (у него/она) или уточнении дня («а в четверг?»).
8. При вопросе «где туалет» без уточнения пола коротко уточни в ответе (мужской или женский) и предложи оба варианта; при запросе «мужские/женские туалеты» — передай wcGender.
9. При запросе деканата конкретного факультета обязательно передай facultyHint и НЕ подменяй факультетом пользователя! Для «выдели деканаты / кафедры / ректорские / технические помещения / аудитории кафедры ...» вызывай highlight_map_objects. Для справки по сайту или фактам — search_site_guide.
10. Для простых запросов (1 факт / карта / расписание с прикреплённой карточкой) пиши сжато: 1–3 предложения без сырых таблиц. Для сложных, аналитических или составных вопросов (несколько подвопросов, фильтрация зачётов/экзаменов, сравнение, профили, маршруты) отвечай ПОЛНО и структурированно: дай точный ответ на КАЖДЫЙ подвопрос, используя краткие пункты \`• **...**\` с конкретными датами, временем и аудиториями из результатов инструментов.`;
  }

  function buildContextualFollowUps(collector, ctx = null) {
    const qLow = String(ctx?.query || '').toLowerCase().replace(/ё/g, 'е');
    if (collector.mealCard) {
      return ['Где ближайший туалет?', 'Какие аудитории сейчас свободны?'];
    }
    if (collector.openFreePanel || collector.freeWidget) {
      return ['Свободные на 3 этаже', 'Аудитории с розетками'];
    }
    if (collector.mapHighlightCategory) {
      return ['Выдели деканаты', 'Где ближайшая столовая?'];
    }
    if (collector.entitySchedule && collector.entitySchedule.type === 'lecturer') {
      const name = collector.entitySchedule.name;
      const list = [];
      if (!/где\s+сейчас/i.test(qLow)) list.push(`Где сейчас ${name}?`);
      if (!/кафедр/i.test(qLow)) list.push(`На какой кафедре ${name}?`);
      list.push(`Расписание ${name} на завтра`);
      return list.slice(0, 3);
    }
    if (collector.entitySchedule && collector.entitySchedule.type === 'group') {
      const name = collector.entitySchedule.name;
      const list = [];
      if (!/кто\s+вед[её]т|какие\s+предмет/i.test(qLow)) list.push(`Кто ведёт пары у ${name}?`);
      else list.push(`Расписание ${name} на завтра`);
      list.push('Успею ли поесть?');
      return list.slice(0, 3);
    }
    if (collector.scheduleCards.length > 0) {
      return ['Успею ли поесть?', 'Где ближайший буфет?'];
    }
    if (collector.guideCards.length > 0) {
      return ['Как работает 2.5D маршрут?', 'Какие аудитории сейчас свободны?'];
    }
    return ['Какие аудитории сейчас свободны?', 'Где ближайшая столовая?'];
  }

  async function processWithGemini(ctx, collector, tools) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey && !injectedGenAiClient) return null;

    const availableModels = getAvailableGeminiModels();
    if (availableModels.length === 0) return null;

    if (typeof ctx.ensureUserTodayScheduleLoaded === 'function') {
      await ctx.ensureUserTodayScheduleLoaded();
    }

    let ai;
    let Type;
    let ThinkingLevel;
    if (injectedGenAiClient) {
      ai = injectedGenAiClient;
      try {
        const sdk = await import('@google/genai');
        Type = sdk.Type;
        ThinkingLevel = sdk.ThinkingLevel;
      } catch (e) {
        Type = { OBJECT: 'OBJECT', STRING: 'STRING', INTEGER: 'INTEGER', BOOLEAN: 'BOOLEAN', ARRAY: 'ARRAY' };
        ThinkingLevel = { LOW: 'LOW', MEDIUM: 'MEDIUM' };
      }
    } else {
      const sdk = await getGenAiSdk(apiKey);
      ai = sdk.ai;
      Type = sdk.Type;
      ThinkingLevel = sdk.ThinkingLevel;
    }

    const functionDeclarations = buildGeminiFunctionDeclarations(Type);
    const systemInstruction = buildSystemPrompt(ctx);

    const historyMsgs = ctx.history.slice(-10).map(h => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.text }]
    }));
    const contents = [
      ...historyMsgs,
      { role: 'user', parts: [{ text: ctx.query }] }
    ];

    let toolCallsExecuted = 0;
    let draftText = '';
    let activeModelName = availableModels[0].name;
    const MAX_TOOL_TURNS = 6;
    const wantsMediumThinking = isAnalyticalOrComplexQuery(ctx.query);

    const deadline = Date.now() + AI_HARD_TIMEOUT_MS;
    const withRemainingTimeout = (promise) => {
      const left = Math.max(1000, deadline - Date.now());
      let t;
      return Promise.race([
        promise,
        new Promise((_, reject) => {
          t = setTimeout(() => reject(new Error('gemini timeout')), left);
        })
      ]).finally(() => clearTimeout(t));
    };

    const generateWithFailover = async ({ reqContents, extraConfig = {} }) => {
      const candidates = getAvailableGeminiModels();
      if (candidates.length === 0) {
        throw new Error('429 All free Gemini models are currently on cooldown');
      }
      let lastErr = null;
      for (let i = 0; i < candidates.length; i++) {
        const modelSpec = candidates[i];
        const leftMs = deadline - Date.now();
        if (leftMs <= 1200) break;

        const cfg = {
          systemInstruction,
          ...extraConfig
        };
        if (modelSpec.supportsThinking && ThinkingLevel) {
          cfg.thinkingConfig = {
            thinkingLevel: wantsMediumThinking ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW
          };
        }

        const attemptCall = async () => withRemainingTimeout(ai.models.generateContent({
          model: modelSpec.name,
          contents: reqContents,
          config: cfg
        }));

        try {
          const resp = await attemptCall();
          activeModelName = modelSpec.name;
          return resp;
        } catch (err) {
          lastErr = err;
          const msg = String((err && err.message) || err || '');
          const status = Number(err && err.status);
          const isQuota = status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
          const isMissing = status === 404 || /404|NOT_FOUND|no longer available/i.test(msg);
          const isTransient = status === 503 || /503|UNAVAILABLE|overloaded|high demand|ECONNRESET|ETIMEDOUT|gemini timeout/i.test(msg);

          if (isQuota) {
            modelCooldownUntil.set(modelSpec.name, Date.now() + 5 * 60 * 1000);
            console.warn(`[ai/gemini] Модель ${modelSpec.name} достигла лимита (429), переключаюсь на резервную модель.`);
            continue;
          }
          if (isMissing) {
            modelCooldownUntil.set(modelSpec.name, Date.now() + 30 * 60 * 1000);
            continue;
          }
          if (isTransient) {
            if (i < candidates.length - 1) {
              console.warn(`[ai/gemini] Модель ${modelSpec.name} недоступна (${msg.slice(0, 60)}), переключаюсь на резервную.`);
              continue;
            }
            if ((deadline - Date.now()) >= 4500) {
              await new Promise(r => setTimeout(r, 550));
              const retryResp = await attemptCall();
              activeModelName = modelSpec.name;
              return retryResp;
            }
          }
          throw err;
        }
      }
      throw lastErr || new Error('Gemini unavailable');
    };

    for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
      const response = await generateWithFailover({
        reqContents: contents,
        extraConfig: { tools: [{ functionDeclarations }] }
      });

      const calls = response.functionCalls;
      if (!calls || calls.length === 0) {
        draftText = (response.text || '').trim();
        break;
      }

      // Preserve verbatim model content (retaining thoughtSignature)
      const modelContent = response.candidates && response.candidates[0] && response.candidates[0].content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const fnResponseParts = await Promise.all(calls.map(async (call) => {
        toolCallsExecuted++;
        let toolOutput = { error: `Unknown tool: ${call.name}` };
        try {
          if (typeof tools[call.name] === 'function') {
            toolOutput = await tools[call.name](call.args || {});
            if (call.name === 'search_subject_rooms') collector.maxRoomsCap = 3;
            if (toolOutput && toolOutput.needsProfile) collector.needsLogin = true;
          }
        } catch (err) {
          toolOutput = { error: err.message };
        }
        return {
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { result: toolOutput }
          }
        };
      }));

      contents.push({ role: 'user', parts: fnResponseParts });
    }

    // Personal guest guard if user asked personal question and Gemini didn't trigger login button
    const qLow = ctx.query.toLowerCase();
    if (!ctx.user.targetName && /(?:мо[ийя]|у\s+меня|мой\s+деканат|где\s+моя\s+пара)/i.test(qLow)) {
      collector.needsLogin = true;
    }

    // Skip redundant LLM JSON formatting round-trip whenever draftText is already formed
    let parsedJson = {};
    const remainingForFormat = deadline - Date.now();
    if (!draftText && remainingForFormat >= 3500) {
      const formatPrompt = `Сформулируй финальный JSON-ответ пользователю на запрос "${ctx.query}".
Собранные данные инструментов: ${JSON.stringify({
        schedulesCount: collector.scheduleCards.length,
        roomsCount: collector.roomIds.size,
        ambiguous: Boolean(collector.ambiguousCandidates),
        mealCard: collector.mealCard || null,
        openFreePanel: collector.openFreePanel,
        needsLogin: collector.needsLogin,
        guideFound: collector.guideCards.length > 0
      })}
Правила:
- reply_text: точный полезный ответ на русском языке в нужном тоне (${ctx.tone}). Не дублируй сырые таблицы расписания, если карточки прикреплены. Если mealCard.hasMoreClassesToday === false, чётко напиши, что пары на сегодня уже закончились.
- follow_up_chips: ровно 2–3 коротких вопроса-продолжения (до 5 слов каждый) по теме диалога.`;

      try {
        const structuredResp = await generateWithFailover({
          reqContents: [{ role: 'user', parts: [{ text: formatPrompt }] }],
          extraConfig: {
            systemInstruction: `Ты генератор структурированного вывода чата ИИ'шки. Верни строго JSON по схеме.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply_text: {
                  type: Type.STRING,
                  description: 'Финальный точный текст ответа пользователю.'
                },
                follow_up_chips: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2-3 короткие кнопки-подсказки следующего вопроса.'
                },
                room_list_title: {
                  type: Type.STRING,
                  description: 'Короткий заголовок для списка аудиторий (если есть комнаты).'
                }
              },
              required: ['reply_text', 'follow_up_chips']
            }
          }
        });
        parsedJson = JSON.parse((structuredResp.text || '{}').trim());
      } catch (fmtErr) {
        if (!draftText) throw fmtErr;
      }
    }

    if (parsedJson.room_list_title) {
      collector.roomListTitle = parsedJson.room_list_title;
    }

    const fallbackFollowUps = buildContextualFollowUps(collector, ctx);

    return finalizePayload(ctx, collector, {
      replyText: parsedJson.reply_text || draftText || 'Готово!',
      followUpChips: (Array.isArray(parsedJson.follow_up_chips) && parsedJson.follow_up_chips.length > 0)
        ? parsedJson.follow_up_chips
        : fallbackFollowUps,
      modelUsed: toolCallsExecuted > 0 ? `${activeModelName}+tools` : activeModelName
    });
  }

  // ==================== PUBLIC ENTRY POINT ====================

  async function processAiQuery(payload = {}) {
    const ctx = await buildAiSystemContext(payload);
    const timeBucket = Math.floor(Date.now() / AI_CACHE_BUCKET_MS);
    const approvedMarkersCount = (userStore.getApprovedMapMarkers() || []).length;
    const kb = userStore.getKnowledgeBase() || {};
    const kbFactsCount = (kb.customFacts || []).length;
    const historySig = ctx.history.map(h => `${h.role}:${h.text.slice(0, 40)}`).join('^');
    const cacheKey = [
      ctx.query.toLowerCase(),
      `b:${ctx.currentBuilding}`,
      `f:${ctx.currentFloor}`,
      `u:${ctx.user.userId || ctx.user.firstName || 'guest'}:${ctx.user.role}:${ctx.user.targetName || ''}`,
      `o:${ctx.origin.kind}:${ctx.origin.roomId}:${ctx.origin.nodeId || ''}`,
      `e:${ctx.lastEntitySchedule ? `${ctx.lastEntitySchedule.type}:${ctx.lastEntitySchedule.name}` : ''}`,
      `r:${(ctx.lastRoomIds || []).slice(0, 3).join(',')}`,
      `h:${historySig}`,
      `m:${approvedMarkersCount}:${kbFactsCount}:${kb.updatedAt || 0}`,
      `t:${timeBucket}`
    ].join('|');

    if (ctx.query && aiResponseCache.has(cacheKey)) {
      return aiResponseCache.get(cacheKey);
    }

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

    const tools = createToolRunner(ctx, collector);

    // 1. Instant <5ms Fast-Path for trivial queries (greetings, bell schedule, week parity)
    const fastResult = await tryFastPath(ctx, collector, tools);
    if (fastResult) {
      if (ctx.query && !collector.openFreePanel) {
        if (aiResponseCache.size >= AI_CACHE_MAX_SIZE) {
          const oldest = aiResponseCache.keys().next().value;
          if (oldest) aiResponseCache.delete(oldest);
        }
        aiResponseCache.set(cacheKey, fastResult);
      }
      return fastResult;
    }

    // 2. Hybrid Smart Router -> Gemini Free Model Chain with Function Calling & Automatic Failover
    let result = null;
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if ((apiKey || injectedGenAiClient) && getAvailableGeminiModels().length > 0) {
      try {
        result = await processWithGemini(ctx, collector, tools);
      } catch (e) {
        const errMsg = String((e && e.message) || e || '');
        if (/429|RESOURCE_EXHAUSTED|quota/i.test(errMsg)) {
          console.warn('[ai/gemini] Все доступные модели исчерпали лимит (429), использован локальный режим.');
        } else if (/503|UNAVAILABLE|overloaded|high demand/i.test(errMsg)) {
          console.warn('[ai/gemini] Сервер Gemini временно перегружен (503), ответ сформирован локально.');
        } else {
          console.warn('[ai/gemini] Локальный fallback:', errMsg.replace(/\s+/g, ' ').slice(0, 120));
        }
        result = null;
      }
    }

    // 3. Offline / Timeout / No-key deterministic fallback
    if (!result) {
      // Reset collector cleanly before deterministic fallback so partial failed tool turns don't pollute
      const freshCollector = {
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
      const freshTools = createToolRunner(ctx, freshCollector);
      result = await runDeterministicFallback(ctx, freshCollector, freshTools);
    }

    if (ctx.query && result) {
      if (aiResponseCache.size >= AI_CACHE_MAX_SIZE) {
        const oldest = aiResponseCache.keys().next().value;
        if (oldest) aiResponseCache.delete(oldest);
      }
      aiResponseCache.set(cacheKey, result);
    }

    return result;
  }

  return {
    processAiQuery,
    invalidateGraphCaches,
    ensureSvgCentroids,
    resolveRoomNodeId,
    buildAiSystemContext,
    buildSystemPrompt,
    createToolRunner,
    finalizePayload,
    detectDaySliceInQuery,
    resolveRequestedDays
  };
}

module.exports = {
  AI_MODEL_NAME,
  AI_MODEL_CHAIN,
  FACULTY_TO_DEANERY,
  normalizeLessonTypeFilter,
  isAnalyticalOrComplexQuery,
  createAiOrchestrator
};
