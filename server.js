const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { URL } = require('url');
const cheerio = require('cheerio');
const { WebSocketServer } = require('ws');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });
const {
  formatWeekTriggerLabel,
  normalizeLessonType,
  normalizeScheduleTimeSlot,
  normalizeSubjectNameForCheatSheet,
  parseRaspSchedulePageHtml,
  buildGroupCheatSheet,
  consolidateSameSlotLessons,
  findUpcomingLessonRemindersForUser,
  findNextDayScheduleReminderForUser
} = require('./js/graph-utils.js');
const { splitGroupAndLecturer, defaultUserStore, verifyTelegramWebAppInitData } = require('./js/user-store.js');
const { createAiOrchestrator } = require('./js/ai-orchestrator.js');

const PORT = parseInt(process.env.PORT || '3000', 10);
const ROOT = __dirname;
const CACHE_FILE = path.join(ROOT, 'data', 'cache.json');
const ENTITY_CACHE_FILE = path.join(ROOT, 'data', 'entity-schedule-cache.json');
const GRAPH_FILE = path.join(ROOT, 'data', 'graph.json');
const GRAPH_BACKUP_FILE = path.join(ROOT, 'data', 'graph.backup.json');
const USERS_FILE = path.join(ROOT, 'data', 'users.json');
const REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const ENTITY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const CAMPUS_CHAT_ENABLED = false;

const userStore = defaultUserStore;

function getEditorPassword() {
  return String(process.env.EDITOR_PASSWORD || process.env.ADMIN_TOKEN || 'radik-admin-2026').trim();
}

function getValidEditorToken() {
  return crypto
    .createHmac('sha256', getEditorPassword())
    .update('radikmap-editor-auth-v1')
    .digest('hex');
}

function isEditorAuthorized(req) {
  const headerToken = String(req.headers['x-editor-token'] || '').trim();
  const validToken = getValidEditorToken();
  if (!headerToken || headerToken.length !== validToken.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(validToken));
  } catch (e) {
    return false;
  }
}

const DAY_NAMES_GENITIVE = {
  'понедельник': 'понедельника',
  'вторник':     'вторника',
  'среда':       'среды',
  'четверг':     'четверга',
  'пятница':     'пятницы',
  'суббота':     'субботы',
  'воскресенье': 'воскресенья'
};

const FACULTY_FULL_NAMES = {
  'ФРТ': 'Факультет радиотехники и телекоммуникаций',
  'ФЭ': 'Факультет электроники',
  'ФАИТУ': 'Факультет автоматики и информационных технологий в управлении',
  'ФВТ': 'Факультет вычислительной техники',
  'ИЭФ': 'Инженерно-экономический факультет',
  'ОА': 'Отдел аспирантуры',
  'ИДО': 'Институт дополнительного образования'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.ttf':  'font/ttf',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest']);

let roomsMeta = {};
let classroomToRoomMap = {};
let raspDirectoryMeta = {
  departments: [],
  lecturersInRasp: [],
  groupsInRasp: [],
  groupIdByName: {},
  deptByFullFio: {},
  facultyByGroup: {},
  classroomById: {},
  availableWeeks: []
};
let lecturersReportList = [];
let scheduleCache = {};
let entityScheduleCache = {};
let entityCacheKeysByPrefix = new Map(); // `${type}:${entityName}` -> Set<fullCacheKey>
const entityScheduleInflight = new Map();
let freeNowSnapshotCache = new Map(); // buildingKey -> { data, expiresAt }
let cacheStatus = { ready: false, warming: false, progress: '0/0', lastUpdate: null };
let universitySyncStatus = { running: false, done: 0, total: 0, lastCompletedAt: null };
let scheduleIndex = {
  lecturers: new Map(), // name -> { name, shortName, fullName, regalia, department, surname, rooms: Set, lessons: [] }
  groups: new Map(),    // group -> { name, faculty, facultyCode, rooms: Set, lessons: [] }
  orderedDates: [],     // [{ date, dayName }]
  departmentRoomsIndex: {} // deptUpper -> { deptName, ownedRooms: [], frequentRooms: [] }
};

const BUILDING_NAMES_BY_CODE = {
  C: 'Главный корпус',
  L: 'Лабораторный корпус',
  B: 'Бизнес-инкубатор',
  F: 'Первый корпус'
};

function getRoomScheduleShortName(meta) {
  if (!meta) return '';
  const rawShort = String(meta.shortName || '').trim();
  if (rawShort && /[0-9А-Яа-яЁёA-Za-z]/.test(rawShort)) {
    return rawShort;
  }
  return String(meta.name || '').replace(/^Аудитория\s+/i, '').trim() || rawShort || String(meta.classroom || '');
}

function rebuildClassroomMap() {
  classroomToRoomMap = {};
  if (raspDirectoryMeta && raspDirectoryMeta.classroomById && typeof raspDirectoryMeta.classroomById === 'object') {
    for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
      if (!cInfo) continue;
      const bCode = String(cInfo.building || 'C').trim().toUpperCase();
      classroomToRoomMap[String(cid)] = {
        roomId: null,
        roomShort: String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim(),
        roomName: `Аудитория ${cInfo.shortName || cid}`,
        floor: cInfo.floor !== undefined ? cInfo.floor : null,
        building: bCode,
        buildingName: cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус'
      };
    }
  }
  for (const [roomId, meta] of Object.entries(roomsMeta)) {
    if (meta && meta.classroom) {
      const bCode = String(meta.building || 'C').trim().toUpperCase();
      classroomToRoomMap[String(meta.classroom)] = {
        roomId,
        roomShort: getRoomScheduleShortName(meta),
        roomName: meta.name,
        floor: meta.floor,
        building: bCode,
        buildingName: BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус'
      };
    }
  }
}

try {
  const raspMetaPath = path.join(ROOT, 'data', 'rasp-directory-meta.json');
  if (fs.existsSync(raspMetaPath)) {
    raspDirectoryMeta = {
      ...raspDirectoryMeta,
      ...JSON.parse(fs.readFileSync(raspMetaPath, 'utf8'))
    };
  }
  const repPath = path.join(ROOT, 'data', 'lecturers-report.json');
  if (fs.existsSync(repPath)) {
    lecturersReportList = JSON.parse(fs.readFileSync(repPath, 'utf8'));
  }
} catch (e) {
  console.warn('[init] Не удалось загрузить метаданные справочника:', e.message);
}

let campusGraph = { nodes: {}, edges: [] };

function loadCampusGraphFromDisk() {
  try {
    if (fs.existsSync(GRAPH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(GRAPH_FILE, 'utf8'));
      if (parsed && typeof parsed.nodes === 'object' && Array.isArray(parsed.edges)) {
        campusGraph = parsed;
      }
    }
  } catch (e) {
    console.warn('[init] Не удалось загрузить graph.json:', e.message);
  }
}

try {
  const roomsPath = path.join(ROOT, 'data', 'rooms.json');
  roomsMeta = JSON.parse(fs.readFileSync(roomsPath, 'utf8'));
  rebuildClassroomMap();
  console.log(`[init] Помещения: ${Object.keys(roomsMeta).length}, аудиторий в карте: ${Object.keys(classroomToRoomMap).length}`);
} catch (e) {
  console.error('[init] Ошибка чтения rooms.json:', e.message);
}

loadCampusGraphFromDisk();

function sanitizeEntityCacheRoomShorts(cacheObj) {
  if (!cacheObj || typeof cacheObj !== 'object') return;
  const nonMainByShort = new Map();
  if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
    for (const cInfo of Object.values(raspDirectoryMeta.classroomById)) {
      if (cInfo && cInfo.building && cInfo.building !== 'C' && cInfo.shortName) {
        nonMainByShort.set(String(cInfo.shortName).toLowerCase(), cInfo);
      }
    }
  }

  for (const entry of Object.values(cacheObj)) {
    if (!entry || !Array.isArray(entry.days)) continue;
    for (const day of entry.days) {
      for (const lesson of (day.lessons || [])) {
        if (lesson.subject) {
          lesson.subject = normalizeSubjectNameForCheatSheet(lesson.subject);
        }
        if (lesson.roomShort === '🏀' || lesson.roomId === 'C_gym_main') {
          lesson.roomShort = 'Спортзал';
        } else if (lesson.roomId === 'C_auditori_50c' && /оптимизац/i.test(lesson.subject || '')) {
          lesson.roomShort = '50а';
        } else if (!lesson.roomShort && lesson.roomId && roomsMeta[lesson.roomId]) {
          lesson.roomShort = getRoomScheduleShortName(roomsMeta[lesson.roomId]);
        }

        // Извлекаем или восстанавливаем корпус (C, L, B, F)
        const rawShort = String(lesson.roomShort || '').trim();
        const bldSuffixMatch = rawShort.match(/\s+([CBFLСВФЛ])$/i);
        if (bldSuffixMatch) {
          const ch = bldSuffixMatch[1].toUpperCase();
          lesson.building = (ch === 'L' || ch === 'Л') ? 'L' : (ch === 'B' || ch === 'В') ? 'B' : (ch === 'F' || ch === 'Ф') ? 'F' : 'C';
          lesson.roomShort = rawShort.replace(/\s+[CBFLСВФЛ]$/i, '').trim();
        } else if (lesson.roomId && roomsMeta[lesson.roomId]) {
          lesson.building = String(roomsMeta[lesson.roomId].building || 'C').toUpperCase();
        } else if (!lesson.roomId && rawShort) {
          const nonMain = nonMainByShort.get(rawShort.toLowerCase());
          if (nonMain) {
            lesson.building = nonMain.building;
            if (lesson.floor == null && nonMain.floor != null) {
              lesson.floor = nonMain.floor;
            }
          }
        }
        if (!lesson.building || lesson.building === 'С') {
          lesson.building = 'C';
        }
        lesson.buildingName = BUILDING_NAMES_BY_CODE[lesson.building] || lesson.buildingName || 'Главный корпус';
        if (lesson.time) {
          lesson.time = normalizeScheduleTimeSlot(lesson.time);
        }
      }
    }
  }
}

function getEntityCachePrefixFromKey(cacheKey) {
  const s = String(cacheKey || '');
  const lastColon = s.lastIndexOf(':');
  return lastColon > 0 ? s.slice(0, lastColon + 1) : '';
}

function indexEntityScheduleCacheKey(cacheKey) {
  const prefix = getEntityCachePrefixFromKey(cacheKey);
  if (!prefix) return;
  let set = entityCacheKeysByPrefix.get(prefix);
  if (!set) {
    set = new Set();
    entityCacheKeysByPrefix.set(prefix, set);
  }
  set.add(cacheKey);
}

function rebuildEntityCacheIndex() {
  entityCacheKeysByPrefix = new Map();
  for (const k of Object.keys(entityScheduleCache || {})) {
    indexEntityScheduleCacheKey(k);
  }
}

function setEntityScheduleCacheEntry(cacheKey, entry) {
  if (!cacheKey || !entry) return;
  entityScheduleCache[cacheKey] = entry;
  indexEntityScheduleCacheKey(cacheKey);
}

function loadEntityCacheFromDisk() {
  try {
    if (fs.existsSync(ENTITY_CACHE_FILE)) {
      entityScheduleCache = JSON.parse(fs.readFileSync(ENTITY_CACHE_FILE, 'utf8'));
      sanitizeEntityCacheRoomShorts(entityScheduleCache);
      rebuildEntityCacheIndex();
    }
  } catch (e) {
    entityScheduleCache = {};
    entityCacheKeysByPrefix = new Map();
  }
}

let _entityCacheTimer = null;
let _entityCacheWriting = false;
let _entityCacheDirty = false;
function saveEntityCacheToDisk() {
  _entityCacheDirty = true;
  if (_entityCacheTimer) return;
  _entityCacheTimer = setTimeout(async () => {
    _entityCacheTimer = null;
    if (_entityCacheWriting || !_entityCacheDirty) return;
    _entityCacheWriting = true;
    try {
      while (_entityCacheDirty) {
        _entityCacheDirty = false;
        const serialized = JSON.stringify(entityScheduleCache);
        const tmp = `${ENTITY_CACHE_FILE}.tmp`;
        await fs.promises.writeFile(tmp, serialized, 'utf8');
        await fs.promises.rename(tmp, ENTITY_CACHE_FILE);
      }
    } catch (e) {
    } finally {
      _entityCacheWriting = false;
    }
  }, 5000);
  if (_entityCacheTimer && typeof _entityCacheTimer.unref === 'function') {
    _entityCacheTimer.unref();
  }
}

function getCurrentMoscowMondayISO() {
  try {
    const { todayISO } = getMoscowClockNow();
    if (!todayISO) return '';
    const d = new Date(`${todayISO}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return '';
    const dow = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const diffToMonday = dow === 0 ? -6 : (1 - dow);
    const mon = new Date(d);
    mon.setUTCDate(d.getUTCDate() + diffToMonday);
    return mon.toISOString().slice(0, 10);
  } catch (e) {
    return '';
  }
}

function getFormattedAvailableWeeks() {
  const rawWeeks = Array.isArray(raspDirectoryMeta.availableWeeks) ? raspDirectoryMeta.availableWeeks : [];
  const currentMondayISO = getCurrentMoscowMondayISO();
  const hasExactMondayMatch = Boolean(currentMondayISO && rawWeeks.some(w => w && w.value === currentMondayISO));
  return rawWeeks.map(w => ({
    value: w.value,
    rawLabel: w.label || w.rawLabel || '',
    label: formatWeekTriggerLabel(w.value, w.label || w.rawLabel || ''),
    isDefault: hasExactMondayMatch
      ? w.value === currentMondayISO
      : Boolean(w.isDefault || w.isCurrent || /текущ/i.test(w.label || w.rawLabel || ''))
  }));
}

function getDefaultWeekValue() {
  const weeks = getFormattedAvailableWeeks();
  const def = weeks.find(w => w.isDefault) || weeks[0];
  return def ? def.value : '';
}

function resolveLecturerMeta(lecName) {
  const raw = String(lecName || '').trim();
  const prefixMatch = raw.match(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)/i);
  const posShort = prefixMatch ? prefixMatch[1].toLowerCase().replace(/\s+/g, ' ') : 'преп.';
  const clean = raw
    .replace(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*(?:ИнЯз\s+)?/i, '')
    .trim();

  let fullName = clean;
  let department = '';
  let repMatch = null;
  let raspId = null;

  const m = clean.match(/^([А-ЯЁа-яё-]+)\s+([А-ЯЁа-яё])\.\s*([А-ЯЁа-яё])\.?/);
  if (m) {
    const [, sur, i1, i2] = m;
    const surNorm = sur.toLowerCase().replace(/ё/g, 'е');
    const i1Norm = i1.toLowerCase().replace(/ё/g, 'е');
    const i2Norm = i2.toLowerCase().replace(/ё/g, 'е');

    const matchFio = (fio) => {
      const parts = String(fio || '').trim().split(/\s+/);
      if (parts.length < 3) return false;
      return parts[0].toLowerCase().replace(/ё/g, 'е') === surNorm &&
             parts[1][0].toLowerCase().replace(/ё/g, 'е') === i1Norm &&
             parts[2][0].toLowerCase().replace(/ё/g, 'е') === i2Norm;
    };

    const raspEntry = (raspDirectoryMeta.lecturersInRasp || []).find(x => matchFio(x.label));
    repMatch = (lecturersReportList || []).find(x => matchFio(x.fio));

    if (raspEntry && raspEntry.label) {
      fullName = raspEntry.label.trim();
      raspId = raspEntry.value || null;
    } else if (repMatch && repMatch.fio) {
      fullName = repMatch.fio.trim();
    }
    if (fullName && raspDirectoryMeta.deptByFullFio && raspDirectoryMeta.deptByFullFio[fullName]) {
      department = raspDirectoryMeta.deptByFullFio[fullName];
    } else if (/ИнЯз/i.test(raw)) {
      department = 'ИнЯз';
    }
  } else {
    const raspByFull = (raspDirectoryMeta.lecturersInRasp || []).find(
      x => String(x.label || '').toLowerCase().replace(/ё/g, 'е') === clean.toLowerCase().replace(/ё/g, 'е')
    );
    if (raspByFull) {
      fullName = raspByFull.label.trim();
      raspId = raspByFull.value || null;
      if (raspDirectoryMeta.deptByFullFio && raspDirectoryMeta.deptByFullFio[fullName]) {
        department = raspDirectoryMeta.deptByFullFio[fullName];
      }
    }
  }

  const isEcon = ['ЭиММ', 'ЭБАиУ', 'ГМКУ', 'ЭМОП', 'ЭП'].includes(department);
  const isPhysMath = ['ВМ', 'ОиЭФ'].includes(department);
  const isHum = ['ИФП'].includes(department);
  const isPed = ['ИнЯз', 'ФВ'].includes(department);
  const branch = isEcon ? 'э' : isPhysMath ? 'ф.-м' : isHum ? 'и' : isPed ? 'пед' : 'т';

  let deg = '';
  if (repMatch) {
    if (repMatch.degree === 'Доктор наук') deg = `д.${branch}.н.`;
    else if (repMatch.degree === 'Кандидат наук') deg = `к.${branch}.н.`;
  } else {
    if (posShort === 'проф.') deg = `д.${branch}.н.`;
    else if (posShort === 'доц.') deg = `к.${branch}.н.`;
  }

  const headPart = deg ? `${deg}, ${posShort}` : posShort;
  const regalia = department ? `${headPart} каф. ${department}` : headPart;

  return {
    fullName,
    fullFio: fullName,
    positionShort: posShort,
    degreeShort: deg,
    regalia,
    metaLine: regalia,
    department,
    raspId
  };
}

function resolveGroupFacultyCode(groupName) {
  const clean = String(groupName || '').trim().toUpperCase().replace(/Ё/g, 'Е');
  if (raspDirectoryMeta.facultyByGroup && raspDirectoryMeta.facultyByGroup[clean]) {
    return raspDirectoryMeta.facultyByGroup[clean];
  }
  const digits = clean.replace(/\D+/g, '');
  if (digits.length >= 2) {
    const facDigit = digits[1] === '0' && digits.length >= 3 ? digits[2] : digits[1];
    if (facDigit === '1') return 'ФРТ';
    if (facDigit === '2') return 'ФЭ';
    if (facDigit === '3') return 'ФАИТУ';
    if (facDigit === '4') return 'ФВТ';
    if (['5', '6', '7', '8'].includes(facDigit)) return 'ИЭФ';
  }
  return 'РГРТУ';
}

function resolveGroupFaculty(groupName) {
  const code = resolveGroupFacultyCode(groupName);
  return FACULTY_FULL_NAMES[code] || code;
}

function resolveGroupRaspId(groupName) {
  const clean = String(groupName || '').trim();
  if (raspDirectoryMeta.groupIdByName && raspDirectoryMeta.groupIdByName[clean]) {
    return raspDirectoryMeta.groupIdByName[clean];
  }
  const upper = clean.toUpperCase().replace(/Ё/g, 'Е');
  if (raspDirectoryMeta.groupIdByName && raspDirectoryMeta.groupIdByName[upper]) {
    return raspDirectoryMeta.groupIdByName[upper];
  }
  return null;
}

function parseLessonText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const m = clean.match(/^(.*?),?\s*гр\.\s*(.+)$/);
  if (!m) {
    return { subject: clean, group: '', groups: [], subgroup: '', lecturer: '' };
  }
  const subject = m[1].replace(/,\s*$/, '').trim();
  const { group, groups, subgroup, lecturer } = splitGroupAndLecturer(m[2], '');
  return { subject, group, groups, subgroup: subgroup || '', lecturer };
}

function normalizeScheduleCache() {
  for (const entry of Object.values(scheduleCache)) {
    if (!entry || !Array.isArray(entry.days)) continue;
    for (const day of entry.days) {
      if (!Array.isArray(day.lessons)) continue;
      for (const l of day.lessons) {
        const fixed = splitGroupAndLecturer(l.group, l.lecturer);
        l.group = fixed.group;
        l.groups = fixed.groups;
        if (fixed.subgroup && !l.subgroup) l.subgroup = fixed.subgroup;
        l.lecturer = fixed.lecturer;
        if (l.time) l.time = normalizeScheduleTimeSlot(l.time);
      }
    }
  }
}

function extractLecturerSurname(lecturerName) {
  const clean = String(lecturerName || '')
    .replace(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*/gi, '')
    .trim();
  const m = clean.match(/^([А-ЯЁа-яё-]+)/);
  return m ? m[1].toLowerCase().replace(/ё/g, 'е') : clean.toLowerCase().replace(/ё/g, 'е');
}

function rebuildScheduleIndex() {
  const lecturers = new Map();
  const groups = new Map();
  const datesMap = new Map();
  const deptRoomCounts = {}; // deptUpper -> Map(roomId -> count)

  for (const [roomId, entry] of Object.entries(scheduleCache)) {
    if (!entry || entry.empty || !Array.isArray(entry.days)) continue;
    const meta = roomsMeta[roomId];
    if (!meta) continue;

    for (const day of entry.days) {
      if (!day.date) continue;
      if (!datesMap.has(day.date)) {
        datesMap.set(day.date, day.dayName || '');
      }
      for (const lesson of (day.lessons || [])) {
        const fixed = splitGroupAndLecturer(lesson.group, lesson.lecturer);
        const lessonRecord = {
          date: day.date,
          dayName: day.dayName,
          time: lesson.time,
          type: lesson.type || '',
          subject: lesson.subject || '',
          subgroup: lesson.subgroup || fixed.subgroup || '',
          group: fixed.group,
          groups: fixed.groups,
          lecturer: fixed.lecturer,
          roomId,
          roomName: meta.name,
          roomShort: getRoomScheduleShortName(meta),
          floor: meta.floor,
          building: meta.building
        };

        // Индексируем преподавателя (включая случай нескольких преподавателей через запятую)
        const rawLecturers = fixed.lecturer
          ? fixed.lecturer.split(',').map(s => s.trim()).filter(Boolean)
          : [];

        for (const lecKey of rawLecturers) {
          if (!lecturers.has(lecKey)) {
            const shortName = lecKey.replace(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*/i, '').trim();
            const metaInfo = resolveLecturerMeta(lecKey);
            lecturers.set(lecKey, {
              name: lecKey,
              shortName,
              fullName: metaInfo.fullName || shortName,
              regalia: metaInfo.regalia || '',
              department: metaInfo.department || '',
              surname: extractLecturerSurname(lecKey),
              rooms: new Set(),
              lessons: []
            });
          }
          const lecObj = lecturers.get(lecKey);
          lecObj.rooms.add(roomId);
          lecObj.lessons.push(lessonRecord);

          if (lecObj.department) {
            const deptKey = lecObj.department.toUpperCase();
            if (!deptRoomCounts[deptKey]) deptRoomCounts[deptKey] = new Map();
            deptRoomCounts[deptKey].set(roomId, (deptRoomCounts[deptKey].get(roomId) || 0) + 1);
          }
        }

        // Индексируем каждую группу
        for (const grp of fixed.groups) {
          if (!groups.has(grp)) {
            groups.set(grp, {
              name: grp,
              facultyCode: resolveGroupFacultyCode(grp),
              faculty: resolveGroupFaculty(grp),
              rooms: new Set(),
              lessons: []
            });
          }
          const grpObj = groups.get(grp);
          grpObj.rooms.add(roomId);
          grpObj.lessons.push(lessonRecord);
        }
      }
    }
  }

  // Также добавляем все группы из rasp-directory-meta.json, чтобы список групп был 100% полным
  for (const gItem of (raspDirectoryMeta.groupsInRasp || [])) {
    const gName = String(gItem.label || '').trim().toUpperCase().replace(/Ё/g, 'Е');
    if (gName && !groups.has(gName)) {
      groups.set(gName, {
        name: gName,
        facultyCode: resolveGroupFacultyCode(gName),
        faculty: resolveGroupFaculty(gName),
        rooms: new Set(),
        lessons: []
      });
    }
  }

  // Индекс помещений кафедр (O(1) поиск по названию кафедры)
  const departmentRoomsIndex = {};
  const allDeptLabels = new Set(
    (raspDirectoryMeta.departments || []).map(d => String(d.label || '').trim()).filter(Boolean)
  );
  for (const r of Object.values(roomsMeta)) {
    const m = String(r?.name || '').match(/кафедр[аы]\s+([А-ЯЁA-Za-z\s.]+?)(?:\s*\(|$)/i);
    if (m && m[1]) allDeptLabels.add(m[1].trim());
  }

  const DEPT_ALIASES = {
    'ИНЯЗ': ['ин. яз', 'иностранного языка', 'ин.яз', 'иняз'],
    'ФВ': ['физвоспитания', 'физвосп', 'физического воспитания'],
    'РУС': ['русского языка'],
    'САПР ВС': ['сапр вс', 'сапр']
  };

  for (const deptLabel of allDeptLabels) {
    const deptUpper = deptLabel.toUpperCase();
    const aliases = [deptLabel.toLowerCase(), ...(DEPT_ALIASES[deptUpper] || [])];
    const ownedRooms = [];

    for (const [roomId, r] of Object.entries(roomsMeta)) {
      if (!r || r.type === 'stairs') continue;
      const nameLow = (r.name || '').toLowerCase();
      const matched = aliases.some(alias => {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?:кафедр[аы]|каф\\.?|лаборатор[ияная]+|преподавательская|мастерская|кладовая|помещение)\\s+(?:кафедры\\s+)?${escaped}(?:[^а-яёa-z]|$)`, 'i');
        return re.test(nameLow);
      });
      if (matched) {
        ownedRooms.push({
          roomId,
          name: r.name,
          shortName: r.shortName || r.name,
          floor: r.floor,
          type: r.type
        });
      }
    }

    const ownedIds = new Set(ownedRooms.map(o => o.roomId));
    const freqMap = deptRoomCounts[deptUpper] || new Map();
    const frequentRooms = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([roomId, count]) => {
        const r = roomsMeta[roomId] || {};
        return {
          roomId,
          name: r.name || roomId,
          shortName: r.shortName || r.name || roomId,
          floor: r.floor,
          lessonsCount: count,
          isOwned: ownedIds.has(roomId)
        };
      });

    departmentRoomsIndex[deptUpper] = {
      deptName: deptLabel,
      ownedRooms,
      frequentRooms
    };
  }

  const orderedDates = [...datesMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, dayName]) => ({ date, dayName }));

  scheduleIndex = { lecturers, groups, orderedDates, departmentRoomsIndex };
  freeNowSnapshotCache.clear();
  console.log(`[index] Проиндексировано преподавателей: ${lecturers.size}, групп: ${groups.size}`);
}

function getMoscowClockNow() {
  const now = new Date();
  const dayNamesByDow = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const monthNamesGenitive = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const computeTomorrowFields = (baseDateUtc) => {
    const tmr = new Date(baseDateUtc);
    tmr.setUTCDate(baseDateUtc.getUTCDate() + 1);
    const tomorrowISO = tmr.toISOString().slice(0, 10);
    const tomorrowDayName = dayNamesByDow[tmr.getUTCDay()] || 'Завтра';
    const tomorrowDateLabel = `${tmr.getUTCDate()} ${monthNamesGenitive[tmr.getUTCMonth()] || ''}`.trim();
    const dow = tmr.getUTCDay();
    const diffToMon = dow === 0 ? -6 : (1 - dow);
    const tmrMon = new Date(tmr);
    tmrMon.setUTCDate(tmr.getUTCDate() + diffToMon);
    const tomorrowMondayISO = tmrMon.toISOString().slice(0, 10);
    return { tomorrowISO, tomorrowDayName, tomorrowDateLabel, tomorrowMondayISO };
  };

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const yyyy = map.year || String(now.getFullYear());
    const mm = map.month || String(now.getMonth() + 1).padStart(2, '0');
    const dd = map.day || String(now.getDate()).padStart(2, '0');
    const hh = Number(map.hour === '24' ? 0 : map.hour);
    const min = Number(map.minute || 0);
    const moscowDate = new Date(`${yyyy}-${mm}-${dd}T12:00:00Z`);
    const todayDayName = dayNamesByDow[moscowDate.getUTCDay()] || dayNamesByDow[now.getDay()];
    return {
      todayISO: `${yyyy}-${mm}-${dd}`,
      todayDayName,
      nowMin: hh * 60 + min,
      ...computeTomorrowFields(moscowDate)
    };
  } catch (e) {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const fallbackDate = new Date(`${yyyy}-${mm}-${dd}T12:00:00Z`);
    return {
      todayISO: `${yyyy}-${mm}-${dd}`,
      todayDayName: dayNamesByDow[now.getDay()],
      nowMin: now.getHours() * 60 + now.getMinutes(),
      ...computeTomorrowFields(fallbackDate)
    };
  }
}

function computeEntityNowStatusFromDays(days) {
  const { todayISO, nowMin } = getMoscowClockNow();

  let nowStatus = { type: 'free', title: 'Сейчас пар нет', details: 'На этой неделе больше нет пар по расписанию' };
  const todayDay = (days || []).find(d => d.date === todayISO);

  if (todayDay && todayDay.lessons && todayDay.lessons.length > 0) {
    const current = todayDay.lessons.find(l => {
      const t = parseLessonTime(l.time);
      return t && nowMin >= t.start && nowMin <= t.end;
    });
    if (current) {
      const endMatch = current.time.match(/[–-](\d{1,2}:\d{2})/);
      const leftMin = parseLessonTime(current.time) ? Math.max(1, parseLessonTime(current.time).end - nowMin) : null;
      const roomPart = current.roomShort ? ` · ауд. ${current.roomShort}` : '';
      nowStatus = {
        type: 'busy',
        title: `Сейчас идёт пара${roomPart}`,
        details: `${current.subject}${endMatch ? ' · до ' + endMatch[1] : ''}${leftMin ? ` (осталось ${leftMin} мин)` : ''}`,
        roomId: current.roomId || null
      };
      return nowStatus;
    }

    const next = todayDay.lessons.find(l => {
      const t = parseLessonTime(l.time);
      return t && t.start > nowMin;
    });
    if (next) {
      const startMatch = next.time.match(/^(\d{1,2}:\d{2})/);
      const waitMin = parseLessonTime(next.time) ? Math.max(1, parseLessonTime(next.time).start - nowMin) : null;
      const roomPart = next.roomShort ? ` · ауд. ${next.roomShort}` : '';
      nowStatus = {
        type: 'free',
        title: 'Сейчас свободно',
        details: `Следующая пара сегодня в ${startMatch ? startMatch[1] : next.time}${waitMin && waitMin <= 180 ? ` (через ${waitMin} мин)` : ''}${roomPart} (${next.subject})`,
        roomId: next.roomId || null
      };
      return nowStatus;
    }
  }

  const upcomingDay = (days || []).find(d => d.date > todayISO && d.lessons && d.lessons.length > 0);
  if (upcomingDay && upcomingDay.lessons.length > 0) {
    const first = upcomingDay.lessons[0];
    const startMatch = first.time.match(/^(\d{1,2}:\d{2})/);
    const roomPart = first.roomShort ? ` · ауд. ${first.roomShort}` : '';
    nowStatus = {
      type: 'free',
      title: 'Сейчас пар нет',
      details: `Ближайшая пара: ${upcomingDay.dayName}${startMatch ? ' в ' + startMatch[1] : ''}${roomPart} (${first.subject})`,
      roomId: first.roomId || null
    };
  }

  return nowStatus;
}

function buildDefaultDaysFromEntityObj(entityObj) {
  const orderedDates = scheduleIndex.orderedDates.length > 0
    ? scheduleIndex.orderedDates
    : [];
  return orderedDates.map(({ date, dayName }) => {
    const dayLessonsRaw = (entityObj.lessons || []).filter(l => l.date === date);
    const dedupMap = new Map();
    for (const l of dayLessonsRaw) {
      const key = `${l.time}|${l.type}|${l.subject}|${l.subgroup || ''}|${l.roomId || l.roomShort}|${l.group}|${l.lecturer}`;
      if (!dedupMap.has(key)) dedupMap.set(key, l);
    }
    const lessons = [...dedupMap.values()].sort((a, b) => a.time.localeCompare(b.time));
    return { date, dayName, lessons };
  });
}

function getAllCachedDaysForGroup(groupName, fallbackDays = [], entityObj = null) {
  const prefix = `group:${groupName}:`;
  const combinedDays = [];
  const indexedKeys = entityCacheKeysByPrefix.get(prefix);

  if (indexedKeys && indexedKeys.size > 0) {
    for (const k of indexedKeys) {
      const v = entityScheduleCache[k];
      if (v && Array.isArray(v.days)) {
        combinedDays.push(...v.days);
      }
    }
  } else {
    for (const [k, v] of Object.entries(entityScheduleCache)) {
      if (k.startsWith(prefix) && v && Array.isArray(v.days)) {
        indexEntityScheduleCacheKey(k);
        combinedDays.push(...v.days);
      }
    }
  }
  if (Array.isArray(fallbackDays) && fallbackDays.length > 0) {
    combinedDays.push(...fallbackDays);
  }
  if (entityObj && Array.isArray(entityObj.lessons) && entityObj.lessons.length > 0) {
    combinedDays.push({ date: 'index', dayName: '', lessons: entityObj.lessons });
  }
  return combinedDays;
}

function selectFourCycleWeekValues(availableWeeks = [], anchorDate = '') {
  const valid = (availableWeeks || []).map(w => w.value).filter(Boolean);
  if (valid.length === 0) return anchorDate ? [anchorDate] : [];
  if (valid.length <= 4) return valid;

  let startIdx = valid.indexOf(anchorDate);
  if (startIdx === -1) {
    const defIdx = (availableWeeks || []).findIndex(w => w.isDefault || w.isCurrent);
    startIdx = defIdx >= 0 ? defIdx : 0;
  }
  if (startIdx + 4 <= valid.length) {
    return valid.slice(startIdx, startIdx + 4);
  }
  return valid.slice(Math.max(0, valid.length - 4), valid.length);
}

function buildEntityScheduleResponse(entityType, entityObj, customDays = null, weekData = {}) {
  if (!entityObj) return null;

  const defaultDays = buildDefaultDaysFromEntityObj(entityObj);
  const days = (Array.isArray(customDays) && customDays.length > 0) ? customDays : defaultDays;

  const statusSourceDays = (Array.isArray(weekData.currentWeekDays) && weekData.currentWeekDays.length > 0)
    ? weekData.currentWeekDays
    : (weekData.isCurrentWeek !== false ? days : defaultDays);

  const nowStatus = computeEntityNowStatusFromDays(statusSourceDays);

  const roomIdsSet = new Set(entityObj.rooms || []);
  for (const d of days) {
    for (const l of (d.lessons || [])) {
      if (l.roomId) roomIdsSet.add(l.roomId);
    }
  }

  const roomsList = [...roomIdsSet]
    .map(id => {
      const m = roomsMeta[id];
      if (!m) return null;
      return { id, name: m.name, shortName: getRoomScheduleShortName(m), floor: m.floor, building: m.building };
    })
    .filter(Boolean);

  const availableWeeks = weekData.availableWeeks && weekData.availableWeeks.length > 0
    ? weekData.availableWeeks
    : getFormattedAvailableWeeks();

  const selectedWeek = weekData.selectedWeek
    || availableWeeks.find(w => w.isDefault)
    || availableWeeks[0]
    || null;

  const skipCheatSheet = Boolean(weekData && weekData.skipCheatSheet);
  const cheatSheetDays = (!skipCheatSheet && entityType === 'group')
    ? (Array.isArray(weekData.cheatSheetDays) && weekData.cheatSheetDays.length > 0
        ? weekData.cheatSheetDays
        : getAllCachedDaysForGroup(entityObj.name, days, entityObj))
    : [];

  const cheatSheet = (!skipCheatSheet && entityType === 'group')
    ? buildGroupCheatSheet(cheatSheetDays, resolveLecturerMeta)
    : undefined;

  return {
    entityType,
    name: entityObj.name,
    shortName: entityObj.shortName || entityObj.name,
    fullName: entityObj.fullName || entityObj.shortName || entityObj.name,
    regalia: entityObj.regalia || '',
    department: entityObj.department || '',
    faculty: entityObj.faculty || '',
    facultyCode: entityObj.facultyCode || '',
    rooms: roomsList,
    lessonsCount: days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
    nowStatus,
    days,
    isCurrentWeek: weekData.isCurrentWeek !== false,
    currentWeekDays: statusSourceDays,
    availableWeeks,
    selectedWeek,
    cheatSheet
  };
}

async function ensureAllSemesterWeeksCache(type, entityObj, availableWeeks) {
  if (!entityObj) return;
  const weeks = (Array.isArray(availableWeeks) && availableWeeks.length > 0)
    ? availableWeeks
    : getFormattedAvailableWeeks();
  const weekValues = weeks.map(w => w.value).filter(Boolean);
  if (weekValues.length === 0) return;

  let raspUrlBuilder = null;
  if (type === 'group') {
    const groupRaspId = resolveGroupRaspId(entityObj.name);
    if (groupRaspId) {
      raspUrlBuilder = (wVal) => `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(groupRaspId)}&date=${encodeURIComponent(wVal)}`;
    }
  } else if (type === 'lecturer') {
    const lMeta = resolveLecturerMeta(entityObj.name);
    if (lMeta && lMeta.raspId) {
      raspUrlBuilder = (wVal) => `https://rasp.rsreu.ru/schedule-frame/lecturer?lecturer=${encodeURIComponent(lMeta.raspId)}&date=${encodeURIComponent(wVal)}`;
    }
  } else if (type === 'classroom') {
    if (entityObj.building && entityObj.classroom) {
      raspUrlBuilder = (wVal) => `https://rasp.rsreu.ru/schedule-frame/classroom?building=${encodeURIComponent(entityObj.building)}&classroom=${encodeURIComponent(entityObj.classroom)}&date=${encodeURIComponent(wVal)}`;
    }
  }

  if (!raspUrlBuilder) return;

  const missingWeeks = weekValues.filter(wVal => {
    const k = `${type}:${entityObj.name}:${wVal}`;
    const entry = entityScheduleCache[k];
    return !(entry && (Date.now() - entry.fetchedAt < ENTITY_CACHE_TTL_MS) && Array.isArray(entry.days) && entry.days.length > 0);
  });
  if (missingWeeks.length === 0) return;

  const BATCH_SIZE = 6;
  let didUpdate = false;
  for (let i = 0; i < missingWeeks.length; i += BATCH_SIZE) {
    const chunk = missingWeeks.slice(i, i + BATCH_SIZE);
    await Promise.all(chunk.map(async (wVal) => {
      try {
        const url = raspUrlBuilder(wVal);
        const resp = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; RSREUMap/1.4)',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'ru-RU,ru;q=0.9'
          },
          signal: AbortSignal.timeout(6000)
        });
        if (!resp.ok) return;
        const html = await resp.text();
        const parsed = parseRaspSchedulePageHtml(html, {
          entityType: type,
          entityName: entityObj.name,
          classroomToRoomMap
        });
        if (!parsed.empty && Array.isArray(parsed.days) && parsed.days.length > 0) {
          setEntityScheduleCacheEntry(`${type}:${entityObj.name}:${wVal}`, {
            days: parsed.days,
            availableWeeks: parsed.availableWeeks,
            selectedWeek: parsed.selectedWeek,
            fetchedAt: Date.now()
          });
          didUpdate = true;
        }
      } catch (e) {
        // Ignore individual network error
      }
    }));
  }

  if (didUpdate) {
    saveEntityCacheToDisk();
  }
}

async function fetchEntitySemesterBundle(type, entityObj) {
  if (!entityObj) return null;
  const availableWeeks = getFormattedAvailableWeeks();
  await ensureAllSemesterWeeksCache(type, entityObj, availableWeeks);

  const defaultWeek = getDefaultWeekValue();
  const weeksMap = {};

  for (const w of availableWeeks) {
    const k = `${type}:${entityObj.name}:${w.value}`;
    const entry = entityScheduleCache[k];
    if (entry && Array.isArray(entry.days) && entry.days.length > 0) {
      weeksMap[w.value] = {
        days: entry.days,
        selectedWeek: entry.selectedWeek || w,
        isCurrentWeek: w.value === defaultWeek
      };
    }
  }

  const baseResponse = buildEntityScheduleResponse(type, entityObj, weeksMap[defaultWeek]?.days || null, {
    availableWeeks,
    selectedWeek: availableWeeks.find(w => w.value === defaultWeek) || availableWeeks[0],
    isCurrentWeek: true
  });

  return {
    ...baseResponse,
    weeks: weeksMap,
    isCompleteSemesterBundle: true
  };
}

function findAnyCachedDaysForEntity(type, entityName, preferredWeekOrDate = '') {
  const prefix = `${type}:${entityName}:`;
  const indexedKeys = entityCacheKeysByPrefix.get(prefix);

  if (preferredWeekOrDate) {
    const direct = entityScheduleCache[`${prefix}${preferredWeekOrDate}`];
    if (direct && Array.isArray(direct.days) && direct.days.length > 0) return direct;
    if (indexedKeys) {
      for (const k of indexedKeys) {
        const v = entityScheduleCache[k];
        if (v && Array.isArray(v.days) && v.days.some(d => d && d.date === preferredWeekOrDate)) {
          return v;
        }
      }
    }
  }
  const { todayISO } = getMoscowClockNow();
  if (indexedKeys) {
    for (const k of indexedKeys) {
      const v = entityScheduleCache[k];
      if (v && Array.isArray(v.days) && v.days.some(d => d && d.date === todayISO)) {
        return v;
      }
    }
  }
  return null;
}

/**
 * Synchronous O(1) cache lookup returning built entity schedule immediately if cached (or locally indexed).
 */
function getCachedEntityScheduleFast(type, entityObj, dateParam = '', options = {}) {
  if (!entityObj) return null;
  const lite = Boolean(options && options.lite);
  const allowStale = Boolean(options && options.allowStale);
  const allowLocalFallback = Boolean(options && options.allowLocalFallback);
  const defaultWeek = getDefaultWeekValue();
  const effectiveDate = String(dateParam || '').trim() || defaultWeek;
  const isCurrentWeek = !effectiveDate || !defaultWeek || effectiveDate === defaultWeek;
  const cacheKey = `${type}:${entityObj.name}:${effectiveDate || 'current'}`;
  const currentWeekCacheKey = `${type}:${entityObj.name}:${defaultWeek || 'current'}`;
  const currentWeekCachedDays = entityScheduleCache[currentWeekCacheKey]?.days || null;

  const cached = entityScheduleCache[cacheKey] || findAnyCachedDaysForEntity(type, entityObj.name, effectiveDate);
  if (cached && Array.isArray(cached.days) && cached.days.length > 0) {
    const isFresh = (Date.now() - (cached.fetchedAt || 0)) < ENTITY_CACHE_TTL_MS;
    if (isFresh || allowStale) {
      return buildEntityScheduleResponse(type, entityObj, cached.days, {
        availableWeeks: cached.availableWeeks,
        selectedWeek: cached.selectedWeek,
        isCurrentWeek,
        currentWeekDays: isCurrentWeek ? cached.days : currentWeekCachedDays,
        skipCheatSheet: lite,
        cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, cached.days, entityObj) : undefined
      });
    }
  }
  if (allowLocalFallback && Array.isArray(entityObj.lessons) && entityObj.lessons.length > 0) {
    return buildEntityScheduleResponse(type, entityObj, null, {
      isCurrentWeek,
      skipCheatSheet: lite
    });
  }
  return null;
}

/**
 * Fetches complete group or lecturer schedule directly from rasp.rsreu.ru (supporting week date parameter)
 * and falls back cleanly to cached entity days or local scheduleIndex when offline.
 */
async function fetchCompleteEntitySchedule(type, entityObj, dateParam = '', options = {}) {
  if (!entityObj) return null;
  const lite = Boolean(options && options.lite);
  const defaultWeek = getDefaultWeekValue();
  const effectiveDate = String(dateParam || '').trim() || defaultWeek;
  const isCurrentWeek = !effectiveDate || !defaultWeek || effectiveDate === defaultWeek;
  const cacheKey = `${type}:${entityObj.name}:${effectiveDate || 'current'}`;
  const currentWeekCacheKey = `${type}:${entityObj.name}:${defaultWeek || 'current'}`;
  const currentWeekCachedDays = entityScheduleCache[currentWeekCacheKey]?.days || null;

  const cached = entityScheduleCache[cacheKey] || findAnyCachedDaysForEntity(type, entityObj.name, effectiveDate);
  if (cached && (Date.now() - (cached.fetchedAt || 0) < ENTITY_CACHE_TTL_MS) && Array.isArray(cached.days) && cached.days.length > 0) {
    if (!lite) {
      ensureAllSemesterWeeksCache(type, entityObj, cached.availableWeeks || getFormattedAvailableWeeks()).catch(() => {});
    }
    return buildEntityScheduleResponse(type, entityObj, cached.days, {
      availableWeeks: cached.availableWeeks,
      selectedWeek: cached.selectedWeek,
      isCurrentWeek,
      currentWeekDays: isCurrentWeek ? cached.days : currentWeekCachedDays,
      skipCheatSheet: lite,
      cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, cached.days, entityObj) : undefined
    });
  }

  const inflightKey = `${cacheKey}:${lite ? 'lite' : 'full'}`;
  if (entityScheduleInflight.has(inflightKey)) {
    return entityScheduleInflight.get(inflightKey);
  }

  const runFetch = (async () => {
    let raspUrl = null;
    if (type === 'group') {
      const groupRaspId = resolveGroupRaspId(entityObj.name);
      if (groupRaspId) {
        const dateQuery = effectiveDate ? `&date=${encodeURIComponent(effectiveDate)}` : '';
        raspUrl = `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(groupRaspId)}${dateQuery}`;
      }
    } else if (type === 'lecturer') {
      const lMeta = resolveLecturerMeta(entityObj.name);
      if (lMeta.raspId) {
        const dateQuery = effectiveDate ? `&date=${encodeURIComponent(effectiveDate)}` : '';
        raspUrl = `https://rasp.rsreu.ru/schedule-frame/lecturer?lecturer=${encodeURIComponent(lMeta.raspId)}${dateQuery}`;
      }
    } else if (type === 'classroom') {
      if (entityObj.building && entityObj.classroom) {
        const dateQuery = effectiveDate ? `&date=${encodeURIComponent(effectiveDate)}` : '';
        raspUrl = `https://rasp.rsreu.ru/schedule-frame/classroom?building=${encodeURIComponent(entityObj.building)}&classroom=${encodeURIComponent(entityObj.classroom)}${dateQuery}`;
      }
    }

    if (raspUrl) {
      try {
        const resp = await fetch(raspUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; RSREUMap/1.4)',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'ru-RU,ru;q=0.9'
          },
          signal: AbortSignal.timeout(7000)
        });
        if (resp.ok) {
          const html = await resp.text();
          const parsed = parseRaspSchedulePageHtml(html, {
            entityType: type,
            entityName: entityObj.name,
            classroomToRoomMap
          });
          if (parsed.availableWeeks && parsed.availableWeeks.length > 0) {
            raspDirectoryMeta.availableWeeks = parsed.availableWeeks.map(w => ({
              value: w.value,
              label: w.rawLabel || w.label,
              isDefault: Boolean(w.isCurrent)
            }));
          }
          if (!parsed.empty && Array.isArray(parsed.days) && parsed.days.length > 0) {
            setEntityScheduleCacheEntry(cacheKey, {
              days: parsed.days,
              availableWeeks: parsed.availableWeeks,
              selectedWeek: parsed.selectedWeek,
              fetchedAt: Date.now()
            });
            saveEntityCacheToDisk();
            if (!lite) {
              ensureAllSemesterWeeksCache(type, entityObj, parsed.availableWeeks || getFormattedAvailableWeeks()).catch(() => {});
            }
            return buildEntityScheduleResponse(type, entityObj, parsed.days, {
              availableWeeks: parsed.availableWeeks,
              selectedWeek: parsed.selectedWeek,
              isCurrentWeek,
              currentWeekDays: isCurrentWeek ? parsed.days : currentWeekCachedDays,
              skipCheatSheet: lite,
              cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, parsed.days, entityObj) : undefined
            });
          }
        }
      } catch (e) {
        // Fall back to stale entityScheduleCache or local scheduleIndex
      }
    }

    const availableWeeks = getFormattedAvailableWeeks();
    const selectedWeek = availableWeeks.find(w => w.value === effectiveDate)
      || availableWeeks.find(w => w.isDefault)
      || availableWeeks[0]
      || null;

    const fallbackCachedDays = (cached && Array.isArray(cached.days) && cached.days.length > 0) ? cached.days : null;

    return buildEntityScheduleResponse(type, entityObj, fallbackCachedDays, {
      availableWeeks: (cached && cached.availableWeeks) || availableWeeks,
      selectedWeek: (cached && cached.selectedWeek) || selectedWeek,
      isCurrentWeek,
      currentWeekDays: fallbackCachedDays || currentWeekCachedDays,
      skipCheatSheet: lite,
      cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, fallbackCachedDays || [], entityObj) : undefined
    });
  })();

  entityScheduleInflight.set(inflightKey, runFetch);
  try {
    return await runFetch;
  } finally {
    entityScheduleInflight.delete(inflightKey);
  }
}

function findMatchingLecturers(query) {
  const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!q) return [];
  const words = q
    .split(/[^a-zа-я0-9-]+/i)
    .filter(w => w.length >= 3 && !['как', 'где', 'какие', 'каких', 'какое', 'расписание', 'пары', 'пара', 'будут', 'будет', 'этой', 'неделе', 'аудиториях', 'аудитории', 'преподавателя', 'преподаватель', 'доцент', 'профессор', 'сегодня', 'завтра', 'понедельник', 'вторник', 'среду', 'среда', 'четверг', 'пятницу', 'пятница', 'субботу', 'суббота'].includes(w));

  const matches = [];
  for (const lec of scheduleIndex.lecturers.values()) {
    const fullLower = `${lec.name} ${lec.fullName || ''}`.toLowerCase().replace(/ё/g, 'е');
    const surname = lec.surname;
    if (!surname || surname.length < 3) continue;

    if (fullLower.includes(q) || q.includes(surname)) {
      matches.push({ lec, score: 100 });
      continue;
    }

    const stem = surname.length >= 5 ? surname.slice(0, -1) : surname;
    for (const w of words) {
      if (w === surname || w.startsWith(surname) || (stem.length >= 4 && w.startsWith(stem) && Math.abs(w.length - surname.length) <= 3)) {
        matches.push({ lec, score: 90 });
        break;
      }
    }
  }
  return matches.sort((a, b) => b.score - a.score || b.lec.lessons.length - a.lec.lessons.length).map(m => m.lec);
}

function findMatchingGroups(query) {
  const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!q) return [];

  const cleaned = q
    .replace(/\d\s*(?:-м|-й|м|й)?\s*этаж[а-я]*/gi, ' ')
    .replace(/(?:ауд|аудитор[а-я]*|кабинет[а-я]*|каб)\.?\s*\d+[а-яa-z]?/gi, ' ')
    .replace(/\d+[а-яa-z]?\s*(?:-й|-я|-м|-ой|-ей)?\s*(?:ауд|аудитор[а-я]*|кабинет[а-я]*|каб)\.?/gi, ' ');

  const tokens = cleaned.match(/\d{2,5}[а-яёa-z]{0,4}/gi) || [];
  const exact = [];
  const prefix = [];
  const hasGroupKeyword = /(?:^|[^а-яa-z])(?:гр\.?|групп[а-я]*)(?:$|[^а-яa-z])/i.test(q);
  const hasRoomContext = /(?:в\s+\d|до\s+\d|из\s+\d|к\s+\d|ауд|кабинет|свобод|освобод|занят)/i.test(q);

  for (const rawTok of tokens) {
    const tokUpper = rawTok.toUpperCase().replace(/Ё/g, 'Е');
    const isAlsoRoom = Object.values(roomsMeta).some(m =>
      String(m.shortName || '').toLowerCase() === rawTok.toLowerCase() ||
      String(m.classroom || '').toLowerCase() === rawTok.toLowerCase()
    );
    if ((isAlsoRoom || hasRoomContext) && !hasGroupKeyword) {
      continue;
    }
    const exactMatch = scheduleIndex.groups.get(tokUpper) || scheduleIndex.groups.get(rawTok);
    if (exactMatch) {
      if (!exact.includes(exactMatch)) exact.push(exactMatch);
    } else {
      for (const [grpName, grpObj] of scheduleIndex.groups.entries()) {
        if (grpName.toLowerCase() === rawTok.toLowerCase() && !exact.includes(grpObj)) {
          exact.push(grpObj);
        }
      }
    }
    if (!exactMatch && hasGroupKeyword && tokUpper.length >= 2) {
      for (const [grpName, grpObj] of scheduleIndex.groups.entries()) {
        if (grpName.toUpperCase() !== tokUpper && grpName.toUpperCase().startsWith(tokUpper) && !exact.includes(grpObj) && !prefix.includes(grpObj)) {
          prefix.push(grpObj);
        }
      }
    }
  }
  return [...exact, ...prefix];
}

function loadCacheFromDisk() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      scheduleCache = data.cache || {};
      cacheStatus.lastUpdate = data.lastUpdate || null;
      cacheStatus.ready = Object.keys(scheduleCache).length > 0;
      normalizeScheduleCache();
      rebuildScheduleIndex();
      console.log(`[cache] Загружено из файла: ${Object.keys(scheduleCache).length} записей`);
      return true;
    }
  } catch (e) {
    console.error('[cache] Ошибка загрузки файла:', e.message);
  }
  return false;
}

function saveCacheToDisk() {
  try {
    const payload = { lastUpdate: cacheStatus.lastUpdate, cache: scheduleCache };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(payload));
  } catch (e) {
    console.error('[cache] Ошибка сохранения файла:', e.message);
  }
}

async function fetchScheduleHtml(building, classroom, date) {
  const url = `https://rasp.rsreu.ru/schedule-frame/classroom?building=${encodeURIComponent(building)}&classroom=${encodeURIComponent(classroom)}&date=${encodeURIComponent(date)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; CampusMap/1.0)',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'ru-RU,ru;q=0.9'
    },
    signal: AbortSignal.timeout(7500)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function buildSyntheticScheduleHtmlFromCachedEntry(entry, requestedDate = '') {
  if (!entry || entry.empty || !Array.isArray(entry.days) || entry.days.length === 0) {
    return `<select name="date"></select>`;
  }
  const MONTH_NAMES = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  const ths = entry.days.map(d => {
    const [, mStr, dStr] = String(d.date || '').split('-');
    const dateSpan = dStr && mStr ? `${parseInt(dStr, 10)} ${MONTH_NAMES[parseInt(mStr, 10) - 1] || ''}` : '';
    return `<th><span>${dateSpan}</span> ${d.dayName || ''}</th>`;
  }).join('');

  const slotSet = new Set(['08:10–09:45', '09:55–11:30', '11:40–13:15', '13:35–15:10', '15:20–16:55', '17:05–18:40']);
  entry.days.forEach(d => (d.lessons || []).forEach(l => { if (l.time) slotSet.add(l.time.replace('-', '–')); }));
  const slots = [...slotSet].sort((a, b) => a.localeCompare(b));

  const trs = slots.map(slot => {
    const [start, end] = slot.split(/[–-]/);
    const tds = entry.days.map(d => {
      const matching = (d.lessons || []).filter(l => (l.time || '').replace('-', '–') === slot);
      const inner = matching.map(l => {
        const badge = l.type ? `<span class="schedule-lesson-type-badge">${l.type}</span>` : '';
        const grpWithSub = [l.group, l.subgroup].filter(Boolean).join(', ');
        const tail = [grpWithSub, l.lecturer].filter(Boolean).join(', ');
        return `<div>${badge} ${l.subject}${tail ? `, гр. ${tail}` : ''}</div>`;
      }).join('');
      return `<td class="schedule-cell">${inner}</td>`;
    }).join('');
    return `<tr><td><div>${start || ''}</div><div>${end || ''}</div></td>${tds}</tr>`;
  }).join('');

  const weeks = getFormattedAvailableWeeks();
  const optionsHtml = weeks.length > 0
    ? weeks.map(w => {
        const isSel = requestedDate ? (w.value === requestedDate) : Boolean(w.isDefault);
        return `<option value="${w.value}"${isSel ? ' selected' : ''}>${w.rawLabel || w.label}</option>`;
      }).join('')
    : `<option value="2026-11-02" selected>02.11.2026, знам.</option>`;

  return `<select name="date">${optionsHtml}</select><table class="table"><tr><th>Время</th>${ths}</tr>${trs}</table>`;
}

function parseScheduleWithCheerio(html, mondayISO) {
  const $ = cheerio.load(html);

  const dateSelect = $('select[name="date"]');
  const dateOptions = dateSelect.find('option').filter((_, el) => $(el).attr('value')).length;
  if (dateOptions === 0) return { empty: true, days: [] };

  const table = $('table.table').first();
  if (!table.length) return { empty: true, days: [] };

  const rows = table.find('tr').toArray();
  if (rows.length < 2) return { empty: false, days: [] };

  const headerCells = $(rows[0]).find('th').toArray().slice(1);
  const monday = new Date(mondayISO);

  const days = headerCells.map((th, i) => {
    const $th = $(th);
    const fullTitle = $th.text().replace(/\s+/g, ' ').trim();
    const dayName = fullTitle.split(' ').pop();
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return { date: `${yyyy}-${mm}-${dd}`, dayName, lessons: [] };
  });

  for (let i = 1; i < rows.length; i++) {
    const cells = $(rows[i]).find('td').toArray();
    if (cells.length < 2) continue;
    const timeDivs = $(cells[0]).find('div').toArray();
    const start = timeDivs[0] ? $(timeDivs[0]).text().trim() : '';
    const end   = timeDivs[1] ? $(timeDivs[1]).text().trim() : '';
    if (!start || !end) continue;
    const time = `${start}–${end}`;
    for (let d = 0; d < days.length; d++) {
      const cell = cells[d + 1];
      if (!cell) continue;
      const $cell = $(cell);
      if (!$cell.hasClass('schedule-cell')) continue;
      $cell.children('div').each((_, el) => {
        const $div = $(el);
        const badge = $div.find('.schedule-lesson-type-badge');
        const type = normalizeLessonType(badge.length ? badge.text().trim() : '');
        const clone = $div.clone();
        clone.find('.schedule-lesson-type-badge').remove();
        const text = clone.text().replace(/\s+/g, ' ').trim();
        const { subject, group, groups, subgroup, lecturer } = parseLessonText(text);
        days[d].lessons.push({ time, type, subject, subgroup, group, groups, lecturer });
      });
    }
  }
  days.forEach(day => day.lessons.sort((a, b) => a.time.localeCompare(b.time)));
  return { empty: false, days };
}

function getCurrentMondayISO() {
  const msk = getCurrentMoscowMondayISO();
  if (msk) return msk;
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const shift = today.getDay() === 0 ? -6 : 1 - today.getDay();
  monday.setDate(today.getDate() + shift);
  const yyyy = monday.getFullYear();
  const mm = String(monday.getMonth() + 1).padStart(2, '0');
  const dd = String(monday.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

let warmUpRunning = false;

async function warmUpCache() {
  if (warmUpRunning) return;
  warmUpRunning = true;

  const entries = Object.entries(roomsMeta).filter(([, meta]) => !!meta.classroom);
  const total = entries.length;
  let done = 0;

  cacheStatus.warming = true;
  cacheStatus.progress = `0/${total}`;
  console.log(`[warm-up] Начинаю прогрев ${total} аудиторий…`);

  const mondayISO = getCurrentMondayISO();
  const BATCH_SIZE = 5;
  const BATCH_DELAY = 200;
  const newCache = {};
  const startedAt = Date.now();

  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = entries.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(async ([id, meta]) => {
      try {
        const html = await fetchScheduleHtml(meta.building, meta.classroom, mondayISO);
        const parsed = parseScheduleWithCheerio(html, mondayISO);
        newCache[id] = { empty: parsed.empty, days: parsed.days, fetchedAt: Date.now() };
      } catch (e) {
        if (scheduleCache[id]) {
          newCache[id] = scheduleCache[id];
        } else {
          newCache[id] = { empty: true, days: [], error: e.message, fetchedAt: Date.now() };
        }
      }
      done++;
    }));
    cacheStatus.progress = `${done}/${total}`;
    if (i + BATCH_SIZE < entries.length) {
      await new Promise(r => setTimeout(r, BATCH_DELAY));
    }
  }

  scheduleCache = newCache;
  normalizeScheduleCache();
  rebuildScheduleIndex();
  cacheStatus.ready = true;
  cacheStatus.warming = false;
  cacheStatus.lastUpdate = Date.now();

  const elapsed = Math.round((Date.now() - startedAt) / 1000);
  console.log(`[warm-up] Готово за ${elapsed} с. Аудиторий: ${Object.keys(newCache).length}`);
  saveCacheToDisk();
  seedEntityCacheFromRoomCache();
  warmUpRunning = false;
  warmUpAllUniversitySchedules().catch(err => console.warn('[warm-up-all]', err.message));
}

function seedEntityCacheFromRoomCache() {
  const defaultWeek = getDefaultWeekValue();
  if (!defaultWeek) return;
  const weeks = getFormattedAvailableWeeks();
  const selWeek = weeks.find(w => w.value === defaultWeek) || weeks[0] || null;
  let added = 0;

  for (const [roomId, entry] of Object.entries(scheduleCache)) {
    if (!entry || !Array.isArray(entry.days)) continue;
    const meta = roomsMeta[roomId];
    if (!meta || !meta.classroom) continue;
    const shortName = getRoomScheduleShortName(meta);
    if (!shortName) continue;
    const k = `classroom:${shortName}:${defaultWeek}`;
    if (!entityScheduleCache[k] && (entry.days.length > 0 || entry.empty)) {
      setEntityScheduleCacheEntry(k, {
        days: entry.days,
        empty: Boolean(entry.empty),
        availableWeeks: weeks,
        selectedWeek: selWeek,
        fetchedAt: entry.fetchedAt || Date.now()
      });
      added++;
    }
  }
  if (added > 0) {
    saveEntityCacheToDisk();
  }
}

function getUniversityWarmTargetWeeks() {
  const weeks = getFormattedAvailableWeeks();
  if (!weeks.length) {
    const mon = getCurrentMoscowMondayISO() || getCurrentMondayISO();
    return mon ? [mon] : [];
  }
  const defIdx = Math.max(0, weeks.findIndex(w => w.isDefault));
  const defWeek = weeks[defIdx];
  const targets = [defWeek.value];
  const isZnam = (w) => String(w?.label || w?.rawLabel || '').toLowerCase().includes('знам');
  const defZnam = isZnam(defWeek);
  const altWeek = weeks[defIdx + 1] && isZnam(weeks[defIdx + 1]) !== defZnam
    ? weeks[defIdx + 1]
    : (weeks[defIdx - 1] && isZnam(weeks[defIdx - 1]) !== defZnam ? weeks[defIdx - 1] : null);
  if (altWeek && altWeek.value) targets.push(altWeek.value);
  return targets.filter(Boolean);
}

async function warmUpAllUniversitySchedules() {
  if (universitySyncStatus.running) return;
  universitySyncStatus.running = true;

  try {
    seedEntityCacheFromRoomCache();
    const targetWeeks = getUniversityWarmTargetWeeks();
    if (!targetWeeks.length) return;

    const tasks = [];
    const seenTask = new Set();
    const enqueue = (type, name, urlForWeek) => {
      if (!name || !urlForWeek) return;
      for (const wVal of targetWeeks) {
        const cacheKey = `${type}:${name}:${wVal}`;
        if (seenTask.has(cacheKey)) continue;
        seenTask.add(cacheKey);
        const existing = entityScheduleCache[cacheKey];
        if (existing && (Date.now() - (existing.fetchedAt || 0) < ENTITY_CACHE_TTL_MS) && Array.isArray(existing.days)) {
          continue;
        }
        tasks.push({ type, name, wVal, cacheKey, url: urlForWeek(wVal) });
      }
    };

    // 1. Аудитории (из roomsMeta и полного справочника raspDirectoryMeta.classroomById)
    const seenCids = new Set();
    for (const meta of Object.values(roomsMeta)) {
      if (!meta || !meta.classroom || !meta.building) continue;
      const cid = String(meta.classroom);
      seenCids.add(cid);
      const shortName = getRoomScheduleShortName(meta);
      enqueue('classroom', shortName, (wVal) =>
        `https://rasp.rsreu.ru/schedule-frame/classroom?building=${encodeURIComponent(meta.building)}&classroom=${encodeURIComponent(cid)}&date=${encodeURIComponent(wVal)}`
      );
    }
    if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
      for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
        if (!cInfo || seenCids.has(String(cid))) continue;
        const bCode = String(cInfo.building || 'C').toUpperCase();
        const shortBase = String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim();
        const displayName = bCode !== 'C' ? `${shortBase} (${bCode})` : shortBase;
        enqueue('classroom', displayName, (wVal) =>
          `https://rasp.rsreu.ru/schedule-frame/classroom?building=${encodeURIComponent(bCode)}&classroom=${encodeURIComponent(cid)}&date=${encodeURIComponent(wVal)}`
        );
      }
    }

    // 2. Группы (все группы вуза)
    const seenGroups = new Set();
    for (const gItem of (raspDirectoryMeta.groupsInRasp || [])) {
      const gName = String(gItem.label || '').trim().toUpperCase().replace(/Ё/g, 'Е');
      if (!gName || !gItem.value || seenGroups.has(gName)) continue;
      seenGroups.add(gName);
      enqueue('group', gName, (wVal) =>
        `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(gItem.value)}&date=${encodeURIComponent(wVal)}`
      );
    }

    // 3. Преподаватели (из scheduleIndex и полного справочника raspDirectoryMeta.lecturersInRasp)
    const seenLecturers = new Set();
    const seenLecturerRaspIds = new Set();
    for (const lec of scheduleIndex.lecturers.values()) {
      const lMeta = resolveLecturerMeta(lec.name);
      if (!lMeta || !lMeta.raspId || seenLecturers.has(lec.name)) continue;
      seenLecturers.add(lec.name);
      seenLecturerRaspIds.add(String(lMeta.raspId));
      enqueue('lecturer', lec.name, (wVal) =>
        `https://rasp.rsreu.ru/schedule-frame/lecturer?lecturer=${encodeURIComponent(lMeta.raspId)}&date=${encodeURIComponent(wVal)}`
      );
    }
    for (const lItem of (raspDirectoryMeta.lecturersInRasp || [])) {
      if (!lItem || !lItem.value || !lItem.label) continue;
      if (seenLecturerRaspIds.has(String(lItem.value))) continue;
      const entityName = lItem.label.trim();
      if (seenLecturers.has(entityName)) continue;
      seenLecturers.add(entityName);
      seenLecturerRaspIds.add(String(lItem.value));
      enqueue('lecturer', entityName, (wVal) =>
        `https://rasp.rsreu.ru/schedule-frame/lecturer?lecturer=${encodeURIComponent(lItem.value)}&date=${encodeURIComponent(wVal)}`
      );
    }

    universitySyncStatus.total = tasks.length;
    universitySyncStatus.done = 0;
    if (tasks.length === 0) {
      universitySyncStatus.lastCompletedAt = Date.now();
      return;
    }

    const BATCH_SIZE = 8;
    let updatesSinceSave = 0;

    for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
      const chunk = tasks.slice(i, i + BATCH_SIZE);
      await Promise.all(chunk.map(async (task) => {
        try {
          const resp = await fetch(task.url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; RSREUMap/1.4)',
              'Accept': 'text/html,application/xhtml+xml',
              'Accept-Language': 'ru-RU,ru;q=0.9'
            },
            signal: AbortSignal.timeout(7000)
          });
          if (resp.ok) {
            const html = await resp.text();
            const parsed = parseRaspSchedulePageHtml(html, {
              entityType: task.type,
              entityName: task.name,
              classroomToRoomMap
            });
            setEntityScheduleCacheEntry(task.cacheKey, {
              days: Array.isArray(parsed.days) ? parsed.days : [],
              empty: Boolean(parsed.empty),
              availableWeeks: parsed.availableWeeks,
              selectedWeek: parsed.selectedWeek,
              fetchedAt: Date.now()
            });
            updatesSinceSave++;
          }
        } catch (e) {
          // ignore transient timeout/network error for single item
        } finally {
          universitySyncStatus.done++;
        }
      }));

      if (updatesSinceSave >= 250) {
        updatesSinceSave = 0;
        saveEntityCacheToDisk();
      }
      if (i + BATCH_SIZE < tasks.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }

    if (updatesSinceSave > 0) {
      saveEntityCacheToDisk();
    }
    universitySyncStatus.lastCompletedAt = Date.now();
  } finally {
    universitySyncStatus.running = false;
  }
}

function resolveNotificationEntityForUser(u) {
  const entityType = u && u.role === 'lecturer' ? 'lecturer' : 'group';
  const targetName = String((u && u.targetName) || '').trim();
  if (!targetName) return null;

  let entityObj = null;
  if (entityType === 'lecturer') {
    entityObj = scheduleIndex.lecturers.get(targetName) || (findMatchingLecturers(targetName)[0] || null);
    if (!entityObj) {
      const metaInfo = resolveLecturerMeta(targetName);
      if (metaInfo && metaInfo.raspId) {
        entityObj = {
          name: targetName,
          shortName: targetName,
          fullName: metaInfo.fullName || targetName,
          regalia: metaInfo.regalia || '',
          department: metaInfo.department || '',
          rooms: new Set(),
          lessons: []
        };
      }
    }
  } else {
    entityObj = scheduleIndex.groups.get(targetName.toUpperCase()) || scheduleIndex.groups.get(targetName) || null;
    if (!entityObj) {
      for (const [k, v] of scheduleIndex.groups.entries()) {
        if (k.toLowerCase() === targetName.toLowerCase()) { entityObj = v; break; }
      }
    }
    if (!entityObj && resolveGroupRaspId(targetName)) {
      const norm = targetName.toUpperCase().replace(/Ё/g, 'Е');
      entityObj = {
        name: norm,
        facultyCode: resolveGroupFacultyCode(norm),
        faculty: resolveGroupFaculty(norm),
        rooms: new Set(),
        lessons: []
      };
    }
  }
  return entityObj ? { entityType, entityObj } : null;
}

async function warmUpSubscribedUsersSchedules() {
  try {
    await userStore.init().catch(() => {});
    const candidates = userStore.getUsersForNotifications();
    if (!Array.isArray(candidates) || candidates.length === 0) return;

    const { tomorrowMondayISO } = getMoscowClockNow();
    const defaultWeek = getDefaultWeekValue();
    const seen = new Set();
    const jobs = [];

    for (const u of candidates) {
      const resolved = resolveNotificationEntityForUser(u);
      if (!resolved) continue;
      for (const w of [defaultWeek, tomorrowMondayISO].filter(Boolean)) {
        const k = `${resolved.entityType}:${resolved.entityObj.name}:${w}`;
        if (seen.has(k)) continue;
        seen.add(k);
        jobs.push({ ...resolved, weekVal: w });
      }
    }

    for (let i = 0; i < jobs.length; i += 4) {
      await Promise.all(jobs.slice(i, i + 4).map(j =>
        fetchCompleteEntitySchedule(j.entityType, j.entityObj, j.weekVal).catch(() => null)
      ));
    }
  } catch (e) {}
}

function parseLessonTime(time) {
  const m = String(time || '').match(/(\d{1,2}):(\d{2})[–-](\d{1,2}):(\d{2})/);
  if (!m) return null;
  return { start: +m[1] * 60 + +m[2], end: +m[3] * 60 + +m[4] };
}

function computeFreeStatus(roomId, customDayName = null, customMin = null) {
  const entry = scheduleCache[roomId];
  if (!entry) return { status: 'free', untilText: 'нет пар', noSchedule: true };

  const hasAnyLesson = !entry.empty &&
                       Array.isArray(entry.days) &&
                       entry.days.some(d => d.lessons.length > 0);

  if (!hasAnyLesson) return { status: 'free', untilText: 'нет пар', noSchedule: true };

  const msk = getMoscowClockNow();
  const todayISO = msk.todayISO;
  const nowMin = customMin !== null ? customMin : msk.nowMin;

  const today = customDayName
    ? entry.days.find(d => String(d.dayName || '').toLowerCase() === customDayName.toLowerCase())
    : (entry.days.find(d => d.date === todayISO) ||
       entry.days.find(d => String(d.dayName || '').toLowerCase() === String(msk.todayDayName || '').toLowerCase()));

  if (!today || today.lessons.length === 0) {
    const upcoming = entry.days
      .filter(d => d.date > todayISO && d.lessons.length > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (upcoming.length) {
      const name = upcoming[0].dayName.toLowerCase();
      const genitive = DAY_NAMES_GENITIVE[name] || name;
      return { status: 'free', untilText: `до ${genitive}` };
    }
    return { status: 'free', untilText: 'до конца недели' };
  }

  const lessons = today.lessons.map(l => {
    const normTime = normalizeScheduleTimeSlot(l.time);
    const t = parseLessonTime(normTime);
    if (!t) return null;
    return { ...t, raw: { ...l, time: normTime } };
  }).filter(Boolean).sort((a, b) => a.start - b.start);

  const current = lessons.find(l => nowMin >= l.start && nowMin <= l.end);
  if (current) return null;

  const next = lessons.find(l => l.start > nowMin);
  if (next) {
    const startTime = next.raw.time.match(/^(\d{1,2}:\d{2})/)[1];
    return { status: 'free', untilText: `до ${startTime}` };
  }
  return { status: 'free', untilText: 'до конца дня' };
}

function computeBusyStatus(roomId) {
  const entry = scheduleCache[roomId];
  if (!entry || entry.empty || !Array.isArray(entry.days)) return null;

  const msk = getMoscowClockNow();
  const todayISO = msk.todayISO;
  const nowMin = msk.nowMin;

  const today = entry.days.find(d => d.date === todayISO) ||
    entry.days.find(d => String(d.dayName || '').toLowerCase() === String(msk.todayDayName || '').toLowerCase());
  if (!today || !Array.isArray(today.lessons)) return null;

  const current = today.lessons.find(l => {
    const normTime = normalizeScheduleTimeSlot(l.time);
    const t = parseLessonTime(normTime);
    if (!t) return false;
    return nowMin >= t.start && nowMin <= t.end;
  });
  if (!current) return null;

  const normCurrTime = normalizeScheduleTimeSlot(current.time);
  const endMatch = normCurrTime.match(/[–-](\d{1,2}:\d{2})/);
  return { subject: current.subject, untilText: endMatch ? endMatch[1] : '' };
}

// ============ ИИ-НАВИГАТОР РГРТУ (v1.5 Умная ИИ'шка) ============

const RGRTU_BELL_SLOTS = [
  { num: 1, start: '08:10', end: '09:45', startMin: 8 * 60 + 10, endMin: 9 * 60 + 45 },
  { num: 2, start: '09:55', end: '11:30', startMin: 9 * 60 + 55, endMin: 11 * 60 + 30 },
  { num: 3, start: '11:40', end: '13:15', startMin: 11 * 60 + 40, endMin: 13 * 60 + 15, note: 'после 3-й пары — перерыв 20 мин' },
  { num: 4, start: '13:35', end: '15:10', startMin: 13 * 60 + 35, endMin: 15 * 60 + 10 },
  { num: 5, start: '15:20', end: '16:55', startMin: 15 * 60 + 20, endMin: 16 * 60 + 55 },
  { num: 6, start: '17:05', end: '18:40', startMin: 17 * 60 + 5, endMin: 18 * 60 + 40 },
  { num: 7, start: '18:45', end: '20:10', startMin: 18 * 60 + 45, endMin: 20 * 60 + 10 },
  { num: 8, start: '20:25', end: '21:50', startMin: 20 * 60 + 25, endMin: 21 * 60 + 50 }
];

function getAcademicWeekParity(now = new Date()) {
  const mskIso = getMoscowClockNow().todayISO;
  const refDate = mskIso ? new Date(`${mskIso}T12:00:00`) : now;
  const year = refDate.getMonth() >= 8 ? refDate.getFullYear() : refDate.getFullYear() - 1;
  const sep1 = new Date(year, 8, 1);
  const sep1Day = sep1.getDay() || 7;
  const firstMonday = new Date(year, 8, 1 - (sep1Day - 1));
  const diffDays = Math.floor((refDate - firstMonday) / (1000 * 60 * 60 * 24));
  const weekNumber = Math.max(1, Math.floor(diffDays / 7) + 1);
  const isNumerator = weekNumber % 2 === 1;
  return {
    weekNumber,
    type: isNumerator ? 'Числитель' : 'Знаменатель'
  };
}

const aiOrchestrator = createAiOrchestrator({
  rootDir: ROOT,
  getRoomsMeta: () => roomsMeta,
  getCampusGraph: () => campusGraph,
  getScheduleCache: () => scheduleCache,
  getCacheStatus: () => cacheStatus,
  getScheduleIndex: () => scheduleIndex,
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
  RGRTU_BELL_SLOTS
});

async function processAiAssistantQuery(payload) {
  return aiOrchestrator.processAiQuery(payload);
}

// ============ HTTP-СЕРВЕР ============

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 10_000_000) reject(new Error('too big')); });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function sendJsonCompressed(req, res, statusCode, payloadObj, cacheControl = 'no-cache') {
  const raw = JSON.stringify(payloadObj);
  const acceptEncoding = req.headers['accept-encoding'] || '';
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With'
  };
  if (raw.length > 1024 && acceptEncoding.includes('gzip')) {
    zlib.gzip(Buffer.from(raw, 'utf8'), (err, compressed) => {
      if (err) {
        res.writeHead(statusCode, headers);
        res.end(raw);
        return;
      }
      headers['Content-Encoding'] = 'gzip';
      res.writeHead(statusCode, headers);
      res.end(compressed);
    });
  } else {
    res.writeHead(statusCode, headers);
    res.end(raw);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // --- API: авторизация в редакторе графа ---
  if (url.pathname === '/api/editor/auth' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const { password = '' } = JSON.parse(body || '{}');
      const expected = getEditorPassword();
      const given = String(password || '').trim();
      const isMatch = given.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
      if (!isMatch) {
        sendJsonCompressed(req, res, 401, { ok: false, error: 'Неверный пароль администратора' });
        return;
      }
      sendJsonCompressed(req, res, 200, { ok: true, token: getValidEditorToken() });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname === '/api/editor/check' && req.method === 'GET') {
    const authorized = isEditorAuthorized(req);
    sendJsonCompressed(req, res, authorized ? 200 : 401, { ok: authorized });
    return;
  }

  // --- API: Админ-панель управления базой данных, пользователями, ботом, аудиториями и кэшем ---
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isEditorAuthorized(req)) {
      sendJsonCompressed(req, res, 401, { ok: false, error: 'Требуется авторизация администратора' });
      return;
    }

    await userStore.init().catch(() => {});

    if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
      userStore.cleanupExpired();
      const usersList = Object.values(userStore.data.users || {})
        .filter(Boolean)
        .map(u => ({
          id: u.id,
          telegramId: u.telegramId || null,
          firstName: u.firstName || '',
          username: u.username || '',
          role: u.role || 'student',
          targetName: u.targetName || '',
          notificationsEnabled: u.notificationsEnabled !== false,
          theme: u.theme || 'system',
          favorites: Array.isArray(u.favorites) ? u.favorites : [],
          recentViews: u.recentViews && typeof u.recentViews === 'object' ? u.recentViews : {},
          lastNotifiedSlot: u.lastNotifiedSlot || null,
          notifiedSlots: Array.isArray(u.notifiedSlots) ? u.notifiedSlots : [],
          lessonNotes: (u.lessonNotes && typeof u.lessonNotes === 'object') ? u.lessonNotes : {},
          localMarkers: Array.isArray(u.localMarkers) ? u.localMarkers : [],
          createdAt: u.createdAt || null,
          updatedAt: u.updatedAt || null,
          isTelegramLinked: Boolean(u.telegramId || u.username)
        }))
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

      const authSessionsList = Object.entries(userStore.data.authSessions || {}).map(([token, info]) => ({
        token,
        status: info.status || 'pending',
        userId: info.userId || null,
        expiresAt: info.expiresAt || 0
      }));

      const { getBotUsername } = (() => {
        try { return require('./bot.js'); } catch (e) { return {}; }
      })();

      const modData = userStore.getModerationData();
      sendJsonCompressed(req, res, 200, {
        ok: true,
        users: usersList,
        authSessions: authSessionsList,
        botTemplates: userStore.getBotTemplatesCatalog(),
        botConfig: userStore.getBotConfig(),
        moderation: modData,
        mapMarkers: modData.markers,
        roomReviews: modData.reviews,
        descriptionSuggestions: modData.descriptions,
        gpsConfig: userStore.getGpsConfig(),
        knowledgeBase: userStore.getKnowledgeBase(),
        cloud: userStore.getCloudStatus(),
        bot: {
          configured: Boolean((process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim()),
          username: typeof getBotUsername === 'function' ? getBotUsername() : ''
        },
        cache: {
          ready: cacheStatus.ready,
          warming: cacheStatus.warming,
          progress: cacheStatus.progress,
          lastUpdate: cacheStatus.lastUpdate,
          roomsCachedCount: Object.keys(scheduleCache || {}).length,
          entityCachedCount: Object.keys(entityScheduleCache || {}).length,
          groupsCount: scheduleIndex.groups.size,
          lecturersCount: scheduleIndex.lecturers.size,
          departmentsCount: Object.keys(scheduleIndex.departmentRoomsIndex || {}).length,
          availableWeeks: getFormattedAvailableWeeks(),
          defaultWeek: getDefaultWeekValue(),
          moscowClock: getMoscowClockNow()
        },
        roomsCount: Object.keys(roomsMeta || {}).length
      });
      return;
    }

    if (url.pathname === '/api/admin/bot/templates' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const mode = String(body.mode || 'save').trim();
        const templateId = String(body.templateId || '').trim();

        if (mode === 'save-config') {
          const botConfig = userStore.saveBotConfig(body.botConfig || {});
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            botConfig,
            botTemplates: userStore.getBotTemplatesCatalog()
          });
          return;
        }

        if (mode === 'save') {
          const updatedTpl = userStore.saveBotTemplate(templateId, body.text, {
            enabled: body.enabled,
            buttons: body.buttons,
            buttonMode: body.buttonMode,
            buttonsPerRow: body.buttonsPerRow,
            customVars: body.customVars
          });
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            template: updatedTpl,
            botTemplates: userStore.getBotTemplatesCatalog()
          });
          return;
        }

        if (mode === 'toggle-enabled') {
          const updatedTpl = userStore.saveBotTemplate(templateId, null, {
            enabled: Boolean(body.enabled)
          });
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            template: updatedTpl,
            botTemplates: userStore.getBotTemplatesCatalog()
          });
          return;
        }

        if (mode === 'reset') {
          const updatedTpl = userStore.resetBotTemplate(templateId);
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            template: updatedTpl,
            botTemplates: userStore.getBotTemplatesCatalog()
          });
          return;
        }

        if (mode === 'reset-all') {
          const catalog = userStore.resetAllBotTemplates();
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            botTemplates: catalog
          });
          return;
        }

        if (mode === 'test-send') {
          const { sendAdminTelegramMessage } = require('./bot.js');
          const catalog = userStore.getBotTemplatesCatalog();
          const tplMeta = catalog.find(t => t.id === templateId);
          if (!tplMeta) throw new Error('Шаблон не найден');

          const botCfg = userStore.getBotConfig();
          const defaultRomanTgId = Number(botCfg && botCfg.testRecipientTgId) || 1252333122;
          const requestedUserId = String(body.userId || '').trim();
          const requestedTgId = Number(body.telegramId) || (requestedUserId === 'roman' || requestedUserId === 'tg_1252333122' || !requestedUserId ? defaultRomanTgId : 0);

          const u = (requestedUserId && requestedUserId !== 'roman' && userStore.getUser(requestedUserId))
            || (requestedTgId && userStore.getUserByTelegramId(requestedTgId))
            || userStore.getUser('tg_1252333122')
            || Object.values(userStore.data.users || {}).find(x => x && x.telegramId)
            || null;
          const tgId = Number(body.telegramId) || (u && Number(u.telegramId)) || defaultRomanTgId;
          if (!tgId) {
            throw new Error('Выберите получателя с Telegram ID во вкладке «Telegram-бот»');
          }

          const baseWebApp = String((botCfg && botCfg.webappUrl) || 'https://radikmap.ai.studio/').replace(/\/?$/, '/');
          const sampleVars = {
            webappUrl: baseWebApp,
            scheduleUrl: `${baseWebApp}?view=schedule`,
            roomUrl: `${baseWebApp}?room=322`,
            name: (u && u.firstName) || (tgId === 1252333122 ? 'Роман' : 'Студент'),
            username: (u && u.username) || (tgId === 1252333122 ? 'r0mchik22' : ''),
            role: u && u.role === 'lecturer' ? 'Преподаватель' : 'Студент',
            target: (u && u.targetName) || '546М',
            notifStatus: u && u.notificationsEnabled === false ? 'Выключены 🔕' : 'Включены ✅'
          };
          for (const v of (tplMeta.variables || [])) {
            if (v && v.key && v.sample !== undefined) {
              sampleVars[v.key] = v.sample;
            }
          }
          if (u) {
            if (u.firstName) sampleVars.name = u.firstName;
            if (u.username) sampleVars.username = u.username;
            sampleVars.role = u.role === 'lecturer' ? 'Преподаватель' : 'Студент';
            if (u.targetName) sampleVars.target = u.targetName;
            sampleVars.notifStatus = u.notificationsEnabled !== false ? 'Включены ✅' : 'Выключены 🔕';
          }
          const customOverrides = (body.customVars && typeof body.customVars === 'object')
            ? body.customVars
            : (tplMeta.customVars && typeof tplMeta.customVars === 'object' ? tplMeta.customVars : {});
          for (const [k, val] of Object.entries(customOverrides)) {
            if (val !== undefined && val !== null && String(val).trim() !== '') {
              sampleVars[k] = String(val);
            }
          }

          const rawToTest = typeof body.text === 'string' && body.text.trim() ? body.text : tplMeta.text;
          const buttonsToTest = Array.isArray(body.buttons) ? body.buttons : tplMeta.buttons;
          const sendOptions = {
            buttonMode: body.buttonMode || tplMeta.buttonMode || 'inline',
            buttonsPerRow: Number(body.buttonsPerRow || tplMeta.buttonsPerRow) === 2 ? 2 : 1
          };
          const result = await sendAdminTelegramMessage(tgId, rawToTest, sampleVars, buttonsToTest, sendOptions);
          sendJsonCompressed(req, res, result.ok ? 200 : 400, {
            ...result,
            telegramId: tgId,
            recipientName: (u && u.firstName) || (tgId === 1252333122 ? 'Роман' : `ID ${tgId}`)
          });
          return;
        }

        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с шаблонами' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/user/save' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        let userId = String(body.userId || body.id || '').trim();
        const tgIdNum = body.telegramId ? Number(body.telegramId) : null;
        if (!userId && tgIdNum) {
          userId = `tg_${tgIdNum}`;
        }
        if (!userId) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Укажите ID пользователя или Telegram ID' });
          return;
        }
        const patch = {
          telegramId: tgIdNum,
          firstName: body.firstName !== undefined ? String(body.firstName).trim() : undefined,
          username: body.username !== undefined ? String(body.username).replace(/^@/, '').trim() : undefined,
          role: body.role === 'lecturer' ? 'lecturer' : 'student',
          targetName: body.targetName !== undefined ? String(body.targetName).trim() : undefined,
          explicitClear: body.targetName === '',
          notificationsEnabled: body.notificationsEnabled !== false,
          theme: (body.theme === 'dark' || body.theme === 'light' || body.theme === 'system') ? body.theme : 'system',
          favorites: Array.isArray(body.favorites) ? body.favorites : undefined,
          recentViews: (body.recentViews && typeof body.recentViews === 'object' && !Array.isArray(body.recentViews)) ? body.recentViews : undefined,
          resetNotifiedSlots: Boolean(body.resetNotifiedSlots)
        };
        if (body.firstName === '' && userStore.data.users[userId]) {
          userStore.data.users[userId].firstName = '';
        }
        if (body.username === '' && userStore.data.users[userId]) {
          userStore.data.users[userId].username = '';
        }
        userStore.upsertUser(userId, patch);
        await userStore.pushToCloud([userId]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, user: userStore.data.users[userId] });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/user/delete' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const userId = String(body.userId || body.id || '').trim();
        if (!userId) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Не указан userId' });
          return;
        }
        await userStore.deleteUser(userId);
        sendJsonCompressed(req, res, 200, { ok: true, deletedId: userId });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/auth/action' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const action = String(body.action || '').trim();
        if (action === 'delete-session') {
          userStore.deleteAuthSession(body.token);
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true });
          return;
        }
        if (action === 'clear-sessions') {
          userStore.clearAuthSessions();
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true });
          return;
        }
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/cloud/sync' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const mode = String(body.mode || 'push').trim();
        if (mode === 'push') {
          const ok = await userStore.pushToCloud(Object.keys(userStore.data.users || {}));
          sendJsonCompressed(req, res, 200, {
            ok,
            cloud: userStore.getCloudStatus(),
            usersCount: Object.keys(userStore.data.users || {}).length
          });
          return;
        }
        if (mode === 'pull') {
          const ok = await userStore.pullFromCloud(false);
          sendJsonCompressed(req, res, 200, {
            ok,
            cloud: userStore.getCloudStatus(),
            usersCount: Object.keys(userStore.data.users || {}).length
          });
          return;
        }
        if (mode === 'import') {
          const importedCount = await userStore.importBackupData(body.backupData || {}, Boolean(body.replaceAll));
          sendJsonCompressed(req, res, 200, {
            ok: true,
            importedCount,
            cloud: userStore.getCloudStatus(),
            usersCount: Object.keys(userStore.data.users || {}).length
          });
          return;
        }
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестный режим синхронизации' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/bot/send' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const mode = String(body.mode || 'direct').trim();
        const {
          sendAdminTelegramMessage,
          checkUpcomingLessonNotifications,
          buildLessonReminderVariables
        } = require('./bot.js');

        if (mode === 'run-check-now') {
          await checkUpcomingLessonNotifications();
          sendJsonCompressed(req, res, 200, {
            ok: true,
            candidatesCount: userStore.getUsersForNotifications().length
          });
          return;
        }

        if (mode === 'test-lesson') {
          const userId = String(body.userId || '').trim();
          const u = userStore.getUser(userId) || (body.telegramId ? userStore.getUserByTelegramId(body.telegramId) : null);
          const tgId = (u && u.telegramId) || Number(body.telegramId) || null;
          if (!tgId) {
            sendJsonCompressed(req, res, 400, { ok: false, error: 'У пользователя не привязан числовой Telegram ID' });
            return;
          }

          const role = (u && u.role) || 'student';
          const targetName = String((u && u.targetName) || body.targetName || '546М').trim();
          let sampleLesson = null;
          let sampleDayName = '';

          if (targetName) {
            const entityType = role === 'lecturer' ? 'lecturer' : 'group';
            let entityObj = entityType === 'lecturer'
              ? (scheduleIndex.lecturers.get(targetName) || findMatchingLecturers(targetName)[0] || null)
              : (scheduleIndex.groups.get(targetName.toUpperCase()) || scheduleIndex.groups.get(targetName) || null);
            if (entityObj) {
              const sched = await fetchCompleteEntitySchedule(entityType, entityObj).catch(() => null);
              if (sched && Array.isArray(sched.days)) {
                const { todayISO } = getMoscowClockNow();
                const dayWithLessons = sched.days.find(d => d.date >= todayISO && d.lessons && d.lessons.length > 0)
                  || sched.days.find(d => d.lessons && d.lessons.length > 0);
                if (dayWithLessons && dayWithLessons.lessons.length > 0) {
                  sampleLesson = dayWithLessons.lessons[0];
                  sampleDayName = dayWithLessons.dayName || '';
                }
              }
            }
          }

          if (!sampleLesson) {
            sampleLesson = {
              time: '09:55–11:30',
              type: 'Лек.',
              subject: 'Интеллектуальные информационные системы',
              subgroup: '',
              roomShort: '337',
              floor: 3,
              group: role === 'lecturer' ? '546М' : targetName,
              lecturer: role === 'lecturer' ? targetName : 'проф. Скворцов С.В.'
            };
          }

          const dayNote = sampleDayName ? ` (${sampleDayName})` : '';
          const vars = buildLessonReminderVariables({
            minutesLeft: 15,
            dayNote,
            role,
            firstName: (u && u.firstName) || 'друг',
            targetName,
            lesson: sampleLesson
          });

          const rawTemplate = userStore.getBotTemplateRaw('lesson_reminder');
          const result = await sendAdminTelegramMessage(tgId, rawTemplate, vars);
          sendJsonCompressed(req, res, result.ok ? 200 : 400, {
            ...result,
            previewText: result.renderedText || rawTemplate
          });
          return;
        }

        if (mode === 'direct') {
          const tgId = Number(body.telegramId);
          const text = String(body.text || '').trim();
          const u = userStore.getUserByTelegramId(tgId);
          const userVars = {
            name: (u && u.firstName) || 'друг',
            username: (u && u.username) || '',
            role: u && u.role === 'lecturer' ? 'Преподаватель' : 'Студент',
            target: (u && u.targetName) || 'не выбрано',
            notifStatus: u && u.notificationsEnabled !== false ? 'Включены ✅' : 'Выключены 🔕'
          };
          const result = await sendAdminTelegramMessage(tgId, text, userVars);
          sendJsonCompressed(req, res, result.ok ? 200 : 400, result);
          return;
        }

        if (mode === 'broadcast') {
          const text = String(body.text || '').trim();
          const audience = String(body.audience || 'all').trim(); // 'all' | 'student' | 'lecturer' | 'group'
          const groupFilter = String(body.groupName || '').trim().toUpperCase();
          if (!text) {
            sendJsonCompressed(req, res, 400, { ok: false, error: 'Введите текст рассылки' });
            return;
          }

          const allLinked = Object.values(userStore.data.users || {}).filter(u => u && u.telegramId);
          const recipients = allLinked.filter(u => {
            if (audience === 'student') return (u.role || 'student') === 'student';
            if (audience === 'lecturer') return u.role === 'lecturer';
            if (audience === 'group') return String(u.targetName || '').trim().toUpperCase() === groupFilter;
            return true;
          });

          let sentCount = 0;
          let failedCount = 0;
          const errors = [];

          for (const rec of recipients) {
            const userVars = {
              name: rec.firstName || 'друг',
              username: rec.username || '',
              role: rec.role === 'lecturer' ? 'Преподаватель' : 'Студент',
              target: rec.targetName || 'не выбрано',
              notifStatus: rec.notificationsEnabled !== false ? 'Включены ✅' : 'Выключены 🔕'
            };
            const r = await sendAdminTelegramMessage(rec.telegramId, text, userVars);
            if (r.ok) sentCount++;
            else {
              failedCount++;
              errors.push({ telegramId: rec.telegramId, error: r.error });
            }
          }

          sendJsonCompressed(req, res, 200, {
            ok: true,
            totalRecipients: recipients.length,
            sentCount,
            failedCount,
            errors: errors.slice(0, 10)
          });
          return;
        }

        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестный режим отправки' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/rooms' && req.method === 'GET') {
      const svgRoomUsage = {};
      for (let fl = 0; fl <= 4; fl++) {
        const svgPath = path.join(ROOT, 'data', `floor${fl}.svg`);
        if (!fs.existsSync(svgPath)) continue;
        try {
          const svgText = fs.readFileSync(svgPath, 'utf8');
          const idMatches = svgText.matchAll(/\bid=["']([^"']+)["']/g);
          for (const m of idMatches) {
            const rid = m[1];
            if (!rid || !/^(C|L|B|F)_/.test(rid)) continue;
            if (!svgRoomUsage[rid]) svgRoomUsage[rid] = [];
            if (!svgRoomUsage[rid].includes(fl)) svgRoomUsage[rid].push(fl);
          }
        } catch (e) {}
      }
      sendJsonCompressed(req, res, 200, { ok: true, rooms: roomsMeta, svgRoomUsage });
      return;
    }

    if (url.pathname === '/api/admin/rooms/save' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const mode = String(body.mode || 'upsert').trim();
        const roomsPath = path.join(ROOT, 'data', 'rooms.json');
        const roomsBackupPath = path.join(ROOT, 'data', 'rooms.backup.json');

        if (fs.existsSync(roomsPath)) {
          try { fs.copyFileSync(roomsPath, roomsBackupPath); } catch (e) {}
        }

        if (mode === 'upsert') {
          const roomId = String(body.roomId || '').trim();
          const previousRoomId = String(body.previousRoomId || '').trim();
          const roomData = body.room || {};
          if (!roomId || !roomData.name) {
            throw new Error('Укажите ID и название помещения');
          }
          const isRename = Boolean(previousRoomId && previousRoomId !== roomId);
          if (isRename && roomsMeta[roomId]) {
            throw new Error(`Помещение с ID "${roomId}" уже существует в справочнике`);
          }
          const existing = (isRename ? roomsMeta[previousRoomId] : roomsMeta[roomId]) || {};
          const rawShort = roomData.shortName !== undefined ? roomData.shortName : existing.shortName;
          const shortTrimmed = rawShort != null ? String(rawShort).trim() : '';
          const updatedRoom = {
            ...existing,
            name: String(roomData.name || '').trim(),
            shortName: shortTrimmed ? shortTrimmed : null,
            building: String(roomData.building || existing.building || 'C').trim(),
            floor: Number(roomData.floor !== undefined ? roomData.floor : (existing.floor ?? 1)),
            type: String(roomData.type || existing.type || 'classroom').trim(),
            description: String(roomData.description !== undefined ? roomData.description : (existing.description || '')).trim()
          };
          if (!updatedRoom.description) {
            delete updatedRoom.description;
          }
          const clsVal = String(roomData.classroom !== undefined ? roomData.classroom : (existing.classroom || '')).trim();
          if (clsVal) {
            updatedRoom.classroom = clsVal;
          } else {
            delete updatedRoom.classroom;
          }

          if (isRename && roomsMeta[previousRoomId]) {
            const nextRoomsMeta = {};
            for (const [k, v] of Object.entries(roomsMeta)) {
              if (k === previousRoomId) {
                nextRoomsMeta[roomId] = updatedRoom;
              } else {
                nextRoomsMeta[k] = v;
              }
            }
            roomsMeta = nextRoomsMeta;

            // Синхронизируем переименованный ID в graph.json, если он там использовался
            if (fs.existsSync(GRAPH_FILE)) {
              try {
                const graphRaw = JSON.parse(fs.readFileSync(GRAPH_FILE, 'utf8'));
                let graphChanged = false;
                if (graphRaw && graphRaw.nodes && typeof graphRaw.nodes === 'object') {
                  if (graphRaw.nodes[previousRoomId] && !graphRaw.nodes[roomId]) {
                    graphRaw.nodes[roomId] = graphRaw.nodes[previousRoomId];
                    delete graphRaw.nodes[previousRoomId];
                    graphChanged = true;
                  }
                  for (const n of Object.values(graphRaw.nodes)) {
                    if (n && n.roomId === previousRoomId) {
                      n.roomId = roomId;
                      graphChanged = true;
                    }
                  }
                }
                if (graphRaw && Array.isArray(graphRaw.edges)) {
                  for (const edge of graphRaw.edges) {
                    if (edge.from === previousRoomId) { edge.from = roomId; graphChanged = true; }
                    if (edge.to === previousRoomId) { edge.to = roomId; graphChanged = true; }
                  }
                }
                if (graphChanged) {
                  fs.writeFileSync(GRAPH_FILE, JSON.stringify(graphRaw, null, 2), 'utf8');
                }
              } catch (graphSyncErr) {
                console.warn('[rooms/rename graph sync]', graphSyncErr.message);
              }
            }

            // Синхронизируем id="..." в SVG-планах этажей, если полигон уже был размечен
            for (let fl = 0; fl <= 4; fl++) {
              const svgPath = path.join(ROOT, 'data', `floor${fl}.svg`);
              if (fs.existsSync(svgPath)) {
                try {
                  const svgContent = fs.readFileSync(svgPath, 'utf8');
                  const targetAttr = `id="${previousRoomId}"`;
                  if (svgContent.includes(targetAttr)) {
                    const updatedSvg = svgContent.split(targetAttr).join(`id="${roomId}"`);
                    fs.writeFileSync(svgPath, updatedSvg, 'utf8');
                  }
                } catch (svgSyncErr) {
                  console.warn('[rooms/rename svg sync]', svgSyncErr.message);
                }
              }
            }
          } else {
            roomsMeta[roomId] = updatedRoom;
          }
        } else if (mode === 'delete') {
          const roomId = String(body.roomId || '').trim();
          if (!roomId || !roomsMeta[roomId]) {
            throw new Error('Помещение не найдено');
          }
          delete roomsMeta[roomId];
        } else if (mode === 'bulk') {
          if (!body.rooms || typeof body.rooms !== 'object' || Object.keys(body.rooms).length < 10) {
            throw new Error('Некорректный объект rooms.json');
          }
          roomsMeta = body.rooms;
        } else {
          throw new Error('Неизвестный режим сохранения rooms.json');
        }

        fs.writeFileSync(roomsPath, JSON.stringify(roomsMeta, null, 2), 'utf8');
        rebuildClassroomMap();
        rebuildScheduleIndex();
        loadCampusGraphFromDisk();
        aiOrchestrator.invalidateGraphCaches();

        sendJsonCompressed(req, res, 200, {
          ok: true,
          roomsCount: Object.keys(roomsMeta).length
        });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/cache/action' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const action = String(body.action || '').trim();
        if (action === 'warmup-rooms') {
          warmUpCache();
          sendJsonCompressed(req, res, 200, { ok: true, status: cacheStatus });
          return;
        }
        if (action === 'clear-entities') {
          entityScheduleCache = {};
          try {
            if (fs.existsSync(ENTITY_CACHE_FILE)) fs.unlinkSync(ENTITY_CACHE_FILE);
          } catch (e) {}
          sendJsonCompressed(req, res, 200, { ok: true, entityCachedCount: 0 });
          return;
        }
        if (action === 'rebuild-index') {
          normalizeScheduleCache();
          rebuildScheduleIndex();
          sendJsonCompressed(req, res, 200, {
            ok: true,
            groupsCount: scheduleIndex.groups.size,
            lecturersCount: scheduleIndex.lecturers.size
          });
          return;
        }
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с кэшем' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/moderation/action' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const category = String(body.category || body.itemType || '').trim(); // 'marker' | 'review' | 'description'
        const action = String(body.action || '').trim(); // 'approve' | 'reject' | 'delete' | 'create'
        const id = String(body.id || '').trim();

        if (category === 'marker') {
          if (action === 'create') {
            const marker = userStore.addCommunityMarker({
              ...body.marker,
              status: 'approved',
              authorName: 'Администратор'
            });
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, marker, moderation: userStore.getModerationData() });
            return;
          }
          if (action === 'delete') {
            userStore.deleteCommunityMarker(id);
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
            return;
          }
          const status = action === 'approve' ? 'approved' : 'rejected';
          const updated = userStore.moderateCommunityMarker(id, status, body.patch || {});
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, item: updated, moderation: userStore.getModerationData() });
          return;
        }

        if (category === 'review') {
          if (action === 'delete') {
            userStore.deleteRoomReview(id);
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
            return;
          }
          const status = action === 'approve' ? 'approved' : 'rejected';
          const updated = userStore.moderateRoomReview(id, status, body.patch || {});
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, item: updated, moderation: userStore.getModerationData() });
          return;
        }

        if (category === 'description') {
          if (action === 'delete') {
            userStore.deleteDescriptionSuggestion(id);
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
            return;
          }
          const status = action === 'approve' ? 'approved' : 'rejected';
          const updated = userStore.moderateDescriptionSuggestion(id, status, body.patch || {});
          if (status === 'approved' && updated && updated.roomId && roomsMeta[updated.roomId]) {
            roomsMeta[updated.roomId].description = String(updated.suggestedDescription || '').trim();
            const roomsPath = path.join(ROOT, 'data', 'rooms.json');
            try {
              fs.writeFileSync(roomsPath, JSON.stringify(roomsMeta, null, 2), 'utf8');
            } catch (e) {}
          }
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, {
            ok: true,
            item: updated,
            moderation: userStore.getModerationData(),
            roomUpdated: Boolean(status === 'approved' && updated && roomsMeta[updated.roomId])
          });
          return;
        }

        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестная категория модерации' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/gps/save' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const gpsConfig = userStore.saveGpsConfig(body.gpsConfig || body || {});
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, gpsConfig });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (url.pathname === '/api/admin/knowledge-base' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const mode = String(body.mode || 'save').trim();
        let kb;
        if (mode === 'reset-guide') {
          kb = userStore.resetSiteGuide();
        } else if (mode === 'save') {
          kb = userStore.saveKnowledgeBase({
            siteGuide: body.siteGuide,
            customFacts: body.customFacts
          });
        } else {
          throw new Error('Неизвестное действие с базой знаний');
        }
        aiOrchestrator.invalidateGraphCaches();
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, knowledgeBase: kb });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return;
    }

    sendJsonCompressed(req, res, 404, { ok: false, error: 'Admin endpoint not found' });
    return;
  }

  // --- API: сохранение graph.json (защищено токеном администратора) ---
  if ((url.pathname === '/api/graph/save' || url.pathname === '/api/save-graph') && req.method === 'POST') {
    if (url.pathname === '/api/graph/save' && !isEditorAuthorized(req)) {
      sendJsonCompressed(req, res, 401, { ok: false, error: 'Требуется авторизация администратора' });
      return;
    }
    try {
      const body = await readBody(req);
      const parsed = JSON.parse(body);
      if (!parsed || typeof parsed.nodes !== 'object' || !Array.isArray(parsed.edges)) {
        throw new Error('Некорректная структура графа');
      }
      const nodeCount = Object.keys(parsed.nodes).length;
      if (nodeCount < 5) {
        throw new Error('Защита от случайного стирания: граф содержит слишком мало узлов');
      }
      if (fs.existsSync(GRAPH_FILE)) {
        try {
          fs.copyFileSync(GRAPH_FILE, GRAPH_BACKUP_FILE);
        } catch (backupErr) {
          console.warn('[graph/backup]', backupErr.message);
        }
      }
      fs.writeFileSync(GRAPH_FILE, JSON.stringify(parsed, null, 2));
      loadCampusGraphFromDisk();
      aiOrchestrator.invalidateGraphCaches();
      console.log(`[graph] сохранён: ${nodeCount} узлов, ${parsed.edges.length} рёбер`);
      sendJsonCompressed(req, res, 200, { ok: true, nodes: nodeCount, edges: parsed.edges.length });
    } catch (e) {
      console.error('[graph/save]', e.message);
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: справочник групп и преподавателей ---
  if (url.pathname === '/api/schedule-directory') {
    const q = (url.searchParams.get('q') || '').toLowerCase().replace(/ё/g, 'е').trim();
    const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

    const lecturers = [...scheduleIndex.lecturers.values()]
      .filter(l => {
        if (!q) return true;
        const hay = `${l.name} ${l.shortName} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q) || l.surname.includes(q);
      })
      .map(l => ({
        name: l.name,
        shortName: l.shortName,
        fullName: l.fullName || l.shortName,
        regalia: l.regalia || '',
        department: l.department || '',
        roomsCount: l.rooms.size,
        lessonsCount: l.lessons.length
      }))
      .sort((a, b) => collator.compare(a.fullName, b.fullName));

    const groups = [...scheduleIndex.groups.values()]
      .filter(g => {
        if (!q) return true;
        const hay = `${g.name} ${g.faculty || ''} ${g.facultyCode || ''}`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q);
      })
      .map(g => ({
        name: g.name,
        faculty: g.faculty || '',
        facultyCode: g.facultyCode || '',
        roomsCount: g.rooms.size,
        lessonsCount: g.lessons.length
      }))
      .sort((a, b) => collator.compare(a.name, b.name));

    const seenClassroomIds = new Set();
    const classroomsRaw = [];

    for (const [roomId, meta] of Object.entries(roomsMeta)) {
      if (!meta || !meta.classroom) continue;
      const cid = String(meta.classroom);
      seenClassroomIds.add(cid);
      const shortName = getRoomScheduleShortName(meta);
      const cachedEntry = scheduleCache[roomId];
      const lessonsCount = cachedEntry && Array.isArray(cachedEntry.days)
        ? cachedEntry.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0)
        : 0;
      const bCode = String(meta.building || 'C').toUpperCase();
      classroomsRaw.push({
        roomId,
        name: shortName || meta.name,
        shortName,
        fullName: meta.name || `Аудитория ${shortName}`,
        floor: meta.floor,
        building: bCode,
        buildingName: BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус',
        classroom: cid,
        lessonsCount
      });
    }

    if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
      for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
        if (!cInfo || seenClassroomIds.has(String(cid))) continue;
        const bCode = String(cInfo.building || 'C').toUpperCase();
        const shortBase = String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim();
        const displayName = bCode !== 'C' ? `${shortBase} (${bCode})` : shortBase;
        classroomsRaw.push({
          roomId: null,
          name: displayName,
          shortName: shortBase,
          fullName: `Аудитория ${shortBase} · ${cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || bCode}`,
          floor: cInfo.floor !== undefined ? cInfo.floor : null,
          building: bCode,
          buildingName: cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус',
          classroom: String(cid),
          lessonsCount: 0
        });
      }
    }

    const classrooms = classroomsRaw
      .filter(c => {
        if (!q) return true;
        const hay = `${c.name} ${c.shortName} ${c.fullName} ${c.building} ${c.buildingName || ''} ауд аудитория ${c.floor || ''} этаж`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q);
      })
      .sort((a, b) => collator.compare(a.name, b.name));

    sendJsonCompressed(req, res, 200, {
      ready: cacheStatus.ready,
      lecturers,
      groups,
      classrooms,
      availableWeeks: getFormattedAvailableWeeks(),
      defaultWeek: getDefaultWeekValue()
    }, 'public, max-age=30');
    return;
  }

  // --- API: единый сжатый пакет расписаний всего вуза для полного офлайн-доступа ---
  if (url.pathname === '/api/offline-university-bundle') {
    seedEntityCacheFromRoomCache();
    const defaultWeek = getDefaultWeekValue();
    const availableWeeks = getFormattedAvailableWeeks();
    const rooms = {};
    for (const [roomId, entry] of Object.entries(scheduleCache)) {
      if (!entry || !Array.isArray(entry.days)) continue;
      rooms[roomId] = {
        isoDate: defaultWeek || getCurrentMondayISO(),
        empty: Boolean(entry.empty),
        days: entry.days
      };
    }

    const entities = {};
    const ensureEntityBucket = (type, name) => {
      const eKey = `${type}:${name}`;
      if (!entities[eKey]) {
        let meta = { entityType: type, name, shortName: name, fullName: name };
        if (type === 'group') {
          const gObj = scheduleIndex.groups.get(name);
          meta = {
            entityType: 'group',
            name,
            shortName: name,
            fullName: name,
            faculty: (gObj && gObj.faculty) || resolveGroupFaculty(name),
            facultyCode: (gObj && gObj.facultyCode) || resolveGroupFacultyCode(name)
          };
        } else if (type === 'lecturer') {
          const lObj = scheduleIndex.lecturers.get(name);
          const lMeta = resolveLecturerMeta(name);
          meta = {
            entityType: 'lecturer',
            name,
            shortName: (lObj && lObj.shortName) || name,
            fullName: (lObj && lObj.fullName) || lMeta.fullName || name,
            regalia: (lObj && lObj.regalia) || lMeta.regalia || '',
            department: (lObj && lObj.department) || lMeta.department || ''
          };
        } else if (type === 'classroom') {
          meta = {
            entityType: 'classroom',
            name,
            shortName: name,
            fullName: `Аудитория ${name}`
          };
        }
        entities[eKey] = { meta, weeks: {} };
      }
      return entities[eKey];
    };

    for (const [cacheKey, entry] of Object.entries(entityScheduleCache)) {
      if (!entry || !Array.isArray(entry.days)) continue;
      const firstColon = cacheKey.indexOf(':');
      const lastColon = cacheKey.lastIndexOf(':');
      if (firstColon <= 0 || lastColon <= firstColon) continue;
      const type = cacheKey.slice(0, firstColon);
      const name = cacheKey.slice(firstColon + 1, lastColon);
      const wVal = cacheKey.slice(lastColon + 1);
      if (!type || !name || !wVal) continue;
      const bucket = ensureEntityBucket(type, name);
      bucket.weeks[wVal] = {
        days: entry.days,
        empty: Boolean(entry.empty),
        isCurrentWeek: wVal === defaultWeek
      };
    }

    if (defaultWeek) {
      for (const [gName, gObj] of scheduleIndex.groups.entries()) {
        if (!gObj || !Array.isArray(gObj.lessons) || gObj.lessons.length === 0) continue;
        const bucket = ensureEntityBucket('group', gName);
        if (!bucket.weeks[defaultWeek]) {
          bucket.weeks[defaultWeek] = {
            days: buildDefaultDaysFromEntityObj(gObj),
            empty: false,
            isCurrentWeek: true
          };
        }
      }
      for (const [lName, lObj] of scheduleIndex.lecturers.entries()) {
        if (!lObj || !Array.isArray(lObj.lessons) || lObj.lessons.length === 0) continue;
        const bucket = ensureEntityBucket('lecturer', lName);
        if (!bucket.weeks[defaultWeek]) {
          bucket.weeks[defaultWeek] = {
            days: buildDefaultDaysFromEntityObj(lObj),
            empty: false,
            isCurrentWeek: true
          };
        }
      }
    }

    for (const [eKey, bucket] of Object.entries(entities)) {
      if (!bucket || !bucket.weeks || Object.keys(bucket.weeks).length === 0) {
        delete entities[eKey];
      }
    }

    sendJsonCompressed(req, res, 200, {
      generatedAt: Date.now(),
      defaultWeek,
      availableWeeks,
      serverSync: {
        running: Boolean(universitySyncStatus.running),
        done: Number(universitySyncStatus.done || 0),
        total: Number(universitySyncStatus.total || 0),
        complete: !universitySyncStatus.running && universitySyncStatus.lastCompletedAt !== null
      },
      rooms,
      entities
    }, 'no-cache');
    return;
  }

  function resolveEntityForApi(type, name) {
    if (!type || !name) return null;
    if (type === 'lecturer') {
      let entityObj = scheduleIndex.lecturers.get(name);
      if (!entityObj) {
        const found = findMatchingLecturers(name);
        if (found.length) entityObj = found[0];
      }
      if (!entityObj) {
        const metaInfo = resolveLecturerMeta(name);
        if (metaInfo && metaInfo.raspId) {
          entityObj = {
            name,
            shortName: name,
            fullName: metaInfo.fullName || name,
            regalia: metaInfo.regalia || '',
            department: metaInfo.department || '',
            rooms: new Set(),
            lessons: []
          };
        }
      }
      return entityObj;
    }
    if (type === 'group') {
      let entityObj = scheduleIndex.groups.get(name);
      if (!entityObj) {
        for (const [k, v] of scheduleIndex.groups.entries()) {
          if (k.toLowerCase() === name.toLowerCase()) { entityObj = v; break; }
        }
      }
      if (!entityObj && resolveGroupRaspId(name)) {
        const norm = name.toUpperCase().replace(/Ё/g, 'Е');
        entityObj = {
          name: norm,
          facultyCode: resolveGroupFacultyCode(norm),
          faculty: resolveGroupFaculty(norm),
          rooms: new Set(),
          lessons: []
        };
      }
      return entityObj;
    }
    if (type === 'classroom') {
      const cleanTarget = name.replace(/^(?:ауд\.?|аудитория)\s*/i, '').trim().toLowerCase();
      const targetWithoutBld = cleanTarget.replace(/\s*\([cbflсвфл]\)\s*$/i, '').replace(/\s+[cbflсвфл]$/i, '').trim();
      const bldHintMatch = cleanTarget.match(/(?:\(([cbflсвфл])\)|\s+([cbflсвфл]))$/i);
      const bldHintRaw = bldHintMatch ? (bldHintMatch[1] || bldHintMatch[2]).toUpperCase() : '';
      const bldHint = (bldHintRaw === 'L' || bldHintRaw === 'Л') ? 'L'
        : (bldHintRaw === 'B' || bldHintRaw === 'В') ? 'B'
        : (bldHintRaw === 'F' || bldHintRaw === 'Ф') ? 'F'
        : (bldHintRaw ? 'C' : '');

      let matchedRoomId = null;
      let matchedMeta = null;
      if (roomsMeta[name]) {
        matchedRoomId = name;
        matchedMeta = roomsMeta[name];
      } else if (!bldHint || bldHint === 'C') {
        for (const [rId, m] of Object.entries(roomsMeta)) {
          if (!m || !m.classroom) continue;
          const sName = getRoomScheduleShortName(m).toLowerCase();
          const fName = String(m.name || '').toLowerCase();
          if (sName === cleanTarget || sName === targetWithoutBld || fName === cleanTarget || String(m.classroom) === cleanTarget) {
            matchedRoomId = rId;
            matchedMeta = m;
            break;
          }
        }
      }
      if (matchedRoomId && matchedMeta) {
        const shortName = getRoomScheduleShortName(matchedMeta);
        const bCode = String(matchedMeta.building || 'C').toUpperCase();
        const bName = BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус';
        const cachedRoom = scheduleCache[matchedRoomId];
        const fallbackLessons = [];
        if (cachedRoom && Array.isArray(cachedRoom.days)) {
          for (const d of cachedRoom.days) {
            for (const l of (d.lessons || [])) {
              fallbackLessons.push({
                ...l,
                date: d.date,
                dayName: d.dayName,
                roomId: matchedRoomId,
                roomShort: shortName,
                floor: matchedMeta.floor,
                building: bCode,
                buildingName: bName
              });
            }
          }
        }
        return {
          roomId: matchedRoomId,
          name: shortName,
          shortName,
          fullName: matchedMeta.name || `Аудитория ${shortName}`,
          regalia: `${matchedMeta.floor} этаж · ${bName}`,
          building: bCode,
          classroom: matchedMeta.classroom,
          floor: matchedMeta.floor,
          rooms: new Set([matchedRoomId]),
          lessons: fallbackLessons
        };
      }
      if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
        for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
          if (!cInfo) continue;
          const bCode = String(cInfo.building || 'C').toUpperCase();
          if (bldHint && bCode !== bldHint) continue;
          const shortBase = String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim();
          const shortLower = shortBase.toLowerCase();
          if (String(cid) === cleanTarget || shortLower === cleanTarget || shortLower === targetWithoutBld) {
            const bName = cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || 'Корпус ' + bCode;
            const displayName = bCode !== 'C' ? `${shortBase} (${bCode})` : shortBase;
            return {
              roomId: null,
              name: displayName,
              shortName: shortBase,
              fullName: `Аудитория ${shortBase} (${bName})`,
              regalia: `${cInfo.floor ? cInfo.floor + ' этаж · ' : ''}${bName}`,
              building: bCode,
              classroom: String(cid),
              floor: cInfo.floor !== undefined ? cInfo.floor : null,
              rooms: new Set(),
              lessons: []
            };
          }
        }
      }
    }
    return null;
  }

  // --- API: полное расписание группы, преподавателя или аудитории (с поддержкой выбора недели date) ---
  if (url.pathname === '/api/entity-schedule') {
    const type = url.searchParams.get('type'); // 'lecturer' | 'group' | 'classroom'
    const name = (url.searchParams.get('name') || '').trim();
    const dateParam = (url.searchParams.get('date') || '').trim();
    const isBundle = url.searchParams.get('bundle') === '1' || url.searchParams.get('all') === '1';
    const lite = url.searchParams.get('lite') === '1';
    if (!type || !name) {
      sendJsonCompressed(req, res, 400, { error: 'Missing type or name' });
      return;
    }

    const entityObj = resolveEntityForApi(type, name);
    if (!entityObj) {
      sendJsonCompressed(req, res, 404, { error: 'Расписание не найдено' });
      return;
    }

    if (isBundle) {
      const payload = await fetchEntitySemesterBundle(type, entityObj);
      sendJsonCompressed(req, res, 200, payload);
      return;
    }

    const payload = await fetchCompleteEntitySchedule(type, entityObj, dateParam, { lite });
    sendJsonCompressed(req, res, 200, payload);
    return;
  }

  if (url.pathname === '/api/schedule') {
    const building = url.searchParams.get('building');
    const classroom = url.searchParams.get('classroom');
    const date = url.searchParams.get('date');
    if (!building || !classroom || !date) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Missing params');
      return;
    }
    try {
      const html = await fetchScheduleHtml(building, classroom, date);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(html);
    } catch (e) {
      // Fallback to cached room schedule if rasp.rsreu.ru is slow/offline
      const mapped = classroomToRoomMap[String(classroom)];
      if (mapped && scheduleCache[mapped.roomId]) {
        const fallbackHtml = buildSyntheticScheduleHtmlFromCachedEntry(scheduleCache[mapped.roomId], date);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(fallbackHtml);
        return;
      }
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Proxy error: ' + e.message);
    }
    return;
  }

  if (url.pathname === '/api/cache-status') {
    sendJsonCompressed(req, res, 200, cacheStatus);
    return;
  }

  if (url.pathname === '/api/free-now') {
    const buildingFilter = url.searchParams.get('building');
    const snap = computeFreeNowPayload(buildingFilter);
    if (snap.status !== 200) {
      sendJsonCompressed(req, res, 503, snap.data);
      return;
    }
    sendJsonCompressed(req, res, 200, snap.data);
    return;
  }

  if (url.pathname === '/api/warm-up') {
    warmUpCache();
    res.writeHead(202, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Warm-up triggered');
    return;
  }

  if (url.pathname === '/api/knowledge-base' && req.method === 'GET') {
    await userStore.init().catch(() => {});
    const kb = userStore.getKnowledgeBase();
    sendJsonCompressed(req, res, 200, {
      ok: true,
      siteGuide: kb.siteGuide,
      customFacts: kb.customFacts,
      updatedAt: kb.updatedAt
    }, 'public, max-age=30');
    return;
  }

  if (url.pathname === '/api/ai-assistant' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const rawBody = await readBody(req);
      const parsedBody = JSON.parse(rawBody || '{}');
      const result = await processAiAssistantQuery({
        query: String(parsedBody.query || parsedBody.message || '').trim(),
        currentBuilding: String(parsedBody.currentBuilding || 'C').trim() || 'C',
        currentFloor: Number.isFinite(Number(parsedBody.currentFloor)) ? Number(parsedBody.currentFloor) : 1,
        userId: String(parsedBody.userId || '').trim(),
        clientProfile: (parsedBody.clientProfile && typeof parsedBody.clientProfile === 'object') ? parsedBody.clientProfile : {},
        gps: (parsedBody.gps && typeof parsedBody.gps === 'object') ? parsedBody.gps : {},
        history: Array.isArray(parsedBody.history) ? parsedBody.history : []
      });
      sendJsonCompressed(req, res, 200, result);
    } catch (e) {
      console.error('[ai-assistant]', e.message);
      sendJsonCompressed(req, res, 500, { error: e.message });
    }
    return;
  }

  // --- API: Профиль пользователя ---
  if (url.pathname === '/api/user/profile' && req.method === 'GET') {
    await userStore.init().catch(() => {});
    const userId = (url.searchParams.get('userId') || '').trim();
    const rawUser = userId ? userStore.getUser(userId) : null;
    const { getBotUsername } = (() => {
      try { return require('./bot.js'); } catch (e) { return {}; }
    })();
    sendJsonCompressed(req, res, 200, {
      ok: true,
      user: userStore.toPublicUser(rawUser),
      botUsername: typeof getBotUsername === 'function' ? getBotUsername() : ''
    });
    return;
  }

  if (url.pathname === '/api/user/profile' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const rawBody = await readBody(req);
      const body = JSON.parse(rawBody || '{}');
      const userId = String(body.userId || '').trim();
      if (!userId) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Missing userId' });
        return;
      }
      const patch = {};
      if (body.role !== undefined) patch.role = body.role;
      if (body.targetName !== undefined) {
        patch.targetName = body.targetName;
        patch.explicitClear = body.targetName === '';
      }
      if (body.theme !== undefined) patch.theme = body.theme;
      if (body.notificationsEnabled !== undefined) patch.notificationsEnabled = body.notificationsEnabled;
      if (body.firstName !== undefined) patch.firstName = body.firstName;
      if (body.username !== undefined) patch.username = body.username;
      if (body.favorites !== undefined) patch.favorites = body.favorites;
      if (body.recentViews !== undefined) patch.recentViews = body.recentViews;

      const user = userStore.upsertUser(userId, patch);
      await userStore.pushToCloud([userId]).catch(() => {});
      if (patch.notificationsEnabled === true || patch.targetName) {
        try {
          const { checkUpcomingLessonNotifications } = require('./bot.js');
          if (typeof checkUpcomingLessonNotifications === 'function') {
            setTimeout(checkUpcomingLessonNotifications, 300);
          }
        } catch (e) {}
      }
      sendJsonCompressed(req, res, 200, { ok: true, user });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Авторизация и привязка через Telegram ---
  if (url.pathname === '/api/user/auth-telegram' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const rawBody = await readBody(req);
      const body = JSON.parse(rawBody || '{}');
      const mode = String(body.mode || 'code').trim();
      const mergePrefs = {
        role: body.role,
        targetName: body.targetName,
        theme: body.theme,
        targetUpdatedAt: Number(body.targetUpdatedAt) || 0
      };

      if (mode === 'webapp') {
        const botToken = (process.env.BOT_TOKEN || '').trim();
        let tgUser = verifyTelegramWebAppInitData(body.initData, botToken);
        if (!tgUser && body.unsafeUser && body.unsafeUser.id) {
          tgUser = body.unsafeUser;
        }
        if (!tgUser || !tgUser.id) {
          sendJsonCompressed(req, res, 401, { ok: false, error: 'Не удалось подтвердить данные Telegram WebApp' });
          return;
        }
        const userId = `tg_${tgUser.id}`;
        const existing = userStore.getUser(userId);
        const patch = {
          telegramId: tgUser.id,
          firstName: tgUser.first_name || tgUser.firstName || '',
          username: tgUser.username || ''
        };
        const isClientTargetNewer = mergePrefs.targetUpdatedAt > (Number(existing && existing.updatedAt) || 0);
        if (((!existing || !existing.targetName) || isClientTargetNewer) && mergePrefs.targetName !== undefined) {
          if (mergePrefs.targetName || isClientTargetNewer) {
            patch.role = mergePrefs.role;
            patch.targetName = mergePrefs.targetName;
            patch.explicitClear = mergePrefs.targetName === '';
          }
        }
        const user = userStore.upsertUser(userId, patch);
        if (isClientTargetNewer) {
          await userStore.pushToCloud([userId]).catch(() => {});
        }
        sendJsonCompressed(req, res, 200, { ok: true, user });
        return;
      }

      if (mode === 'session-start') {
        const sessionToken = userStore.createBrowserAuthSession();
        const { getBotUsername } = (() => {
          try { return require('./bot.js'); } catch (e) { return {}; }
        })();
        const botUsername = (typeof getBotUsername === 'function' && getBotUsername()) || 'rgrtu_map_bot';
        sendJsonCompressed(req, res, 200, {
          ok: true,
          sessionToken,
          botUsername,
          botLink: `https://t.me/${botUsername}?start=login_${sessionToken}`
        });
        return;
      }

      if (mode === 'session-check') {
        const result = userStore.checkBrowserAuthSession(body.sessionToken);
        if (result.status === 'verified' && result.user) {
          if (!result.user.targetName && mergePrefs.targetName) {
            result.user = userStore.upsertUser(result.user.id, {
              role: mergePrefs.role,
              targetName: mergePrefs.targetName
            });
          }
        }
        sendJsonCompressed(req, res, 200, { ok: true, ...result });
        return;
      }

      if (mode === 'quick') {
        const ident = String(body.identifier || '').replace(/^@/, '').trim();
        if (!ident) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Укажите ваш Telegram @username или ID' });
          return;
        }
        let user = null;
        if (/^\d{5,15}$/.test(ident)) {
          const existing = userStore.getUserByTelegramId(ident);
          user = userStore.upsertUser(`tg_${ident}`, {
            telegramId: Number(ident),
            firstName: body.firstName || (existing && existing.firstName) || `ID ${ident}`,
            role: (existing && existing.role) || mergePrefs.role || 'student',
            targetName: (existing && existing.targetName) || mergePrefs.targetName || ''
          });
        } else {
          const byUsername = userStore.findUserByUsername(ident);
          if (byUsername) {
            user = userStore.upsertUser(byUsername.id, {
              role: byUsername.role || mergePrefs.role || 'student',
              targetName: byUsername.targetName || mergePrefs.targetName || ''
            });
          } else {
            const safeKey = `tg_u_${ident.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;
            const existing = userStore.getUser(safeKey);
            user = userStore.upsertUser(safeKey, {
              username: ident,
              firstName: body.firstName || (existing && existing.firstName) || `@${ident}`,
              role: (existing && existing.role) || mergePrefs.role || 'student',
              targetName: (existing && existing.targetName) || mergePrefs.targetName || ''
            });
          }
        }
        sendJsonCompressed(req, res, 200, { ok: true, user });
        return;
      }

      sendJsonCompressed(req, res, 400, { ok: false, error: 'Unsupported auth mode' });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Личные заметки к парам (только для авторизованных через Telegram пользователей) ---
  if (url.pathname === '/api/user/notes' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const userId = String(body.userId || '').trim();
      const lessonKey = String(body.lessonKey || body.noteKey || '').trim();
      const noteText = String(body.noteText !== undefined ? body.noteText : (body.text || ''));
      if (!userId || !lessonKey) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Укажите userId и lessonKey' });
        return;
      }
      const existing = userStore.getUser(userId);
      if (!existing || (!existing.telegramId && !existing.username)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Личные заметки доступны только после входа через Telegram' });
        return;
      }
      const lessonNotes = userStore.saveUserLessonNote(userId, lessonKey, noteText);
      sendJsonCompressed(req, res, 200, { ok: true, lessonNotes });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Личные локальные метки пользователя (до 10 штук, только для авторизованных через Telegram) ---
  if (url.pathname === '/api/user/local-markers' && req.method === 'GET') {
    await userStore.init().catch(() => {});
    const userId = String(url.searchParams.get('userId') || '').trim();
    const u = userId ? userStore.getUser(userId) : null;
    if (!u || (!u.telegramId && !u.username)) {
      sendJsonCompressed(req, res, 403, { ok: false, error: 'Доступно только после входа через Telegram', localMarkers: [], max: 10 });
      return;
    }
    sendJsonCompressed(req, res, 200, {
      ok: true,
      localMarkers: userStore.getUserLocalMarkers(userId),
      max: 10
    });
    return;
  }

  if (url.pathname === '/api/user/local-markers' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const userId = String(body.userId || '').trim();
      const action = String(body.action || 'create').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!u || (!u.telegramId && !u.username)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Личные метки доступны только после входа через Telegram' });
        return;
      }

      if (action === 'create') {
        const result = userStore.addUserLocalMarker(userId, {
          building: body.building || 'C',
          floor: Number(body.floor ?? 1),
          x: Number(body.x || 0),
          y: Number(body.y || 0),
          category: body.category || 'info',
          icon: body.icon || '',
          title: body.title || '',
          description: body.description || ''
        });
        await userStore.pushToCloud([userId]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
        return;
      }

      if (action === 'delete') {
        const markerId = String(body.markerId || body.id || '').trim();
        if (!markerId) throw new Error('Не указан ID метки');
        const result = userStore.deleteUserLocalMarker(userId, markerId);
        await userStore.pushToCloud([userId]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
        return;
      }

      if (action === 'submit-moderation') {
        const markerId = String(body.markerId || body.id || '').trim();
        if (!markerId) throw new Error('Не указан ID метки');
        const result = userStore.submitLocalMarkerForModeration(userId, markerId);
        await userStore.pushToCloud([userId]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
        return;
      }

      sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с личной меткой' });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Пользовательские метки на карте, отзывы о буфетах/столовых, предложка описаний и настройки GPS ---
  if (url.pathname === '/api/community/state' && req.method === 'GET') {
    await userStore.init().catch(() => {});
    const reqUserId = String(url.searchParams.get('userId') || '').trim();
    let userReviews = [];
    if (reqUserId) {
      userReviews = userStore.getRoomReviews({ includeAll: true }).filter(r => r && r.authorId === reqUserId);
    }
    sendJsonCompressed(req, res, 200, {
      ok: true,
      markers: userStore.getApprovedMapMarkers(),
      reviews: userStore.getApprovedRoomReviews(),
      userReviews,
      gpsConfig: userStore.getGpsConfig()
    });
    return;
  }

  if (url.pathname === '/api/community/gps-calibrate' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const isAdmin = isEditorAuthorized(req);
      const userId = String(body.userId || '').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!isAdmin && (!u || (!u.telegramId && !u.username))) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Для сохранения глобального репера войдите через Telegram или админ-панель' });
        return;
      }
      const lat = Number(body.lat);
      const lon = Number(body.lon ?? body.lng);
      const x = Number(body.x ?? body.svgX);
      const y = Number(body.y ?? body.svgY);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(x) || !Number.isFinite(y)) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Некорректные координаты для калибровки' });
        return;
      }
      if (lon < 39.7210 || lon > 39.7300 || lat < 54.6100 || lat > 54.6180) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Координаты находятся слишком далеко от кампуса РГРТУ' });
        return;
      }
      const roomId = String(body.roomId || '').trim();
      const anchorId = String(body.id || (roomId ? `cal_${roomId}` : `cal_${Date.now()}`));
      const label = String(body.label || roomId || `Точка (${Math.round(x)}, ${Math.round(y)})`);
      const floor = Number.isFinite(Number(body.floor)) ? Number(body.floor) : 1;
      const gpsConfig = userStore.saveGpsConfig({
        upsertAnchor: {
          id: anchorId,
          label,
          roomId,
          building: String(body.building || 'C'),
          floor,
          lat,
          lon,
          x,
          y
        }
      });
      await userStore.pushToCloud([]).catch(() => {});
      sendJsonCompressed(req, res, 200, { ok: true, gpsConfig });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname === '/api/community/marker' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const isAdmin = isEditorAuthorized(req);
      const userId = String(body.userId || '').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!isAdmin && (!u || (!u.telegramId && !u.username))) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Предлагать метки могут только авторизованные через Telegram пользователи' });
        return;
      }
      const marker = userStore.addCommunityMarker({
        building: body.building || 'C',
        floor: Number(body.floor ?? 1),
        x: Number(body.x || 0),
        y: Number(body.y || 0),
        category: body.category || 'socket',
        title: body.title || '',
        description: body.description || '',
        status: isAdmin ? 'approved' : 'pending',
        authorId: isAdmin ? 'admin' : u.id,
        authorName: isAdmin ? 'Администратор' : (u.firstName || (u.username ? `@${u.username}` : 'Студент'))
      });
      await userStore.pushToCloud([]).catch(() => {});
      sendJsonCompressed(req, res, 200, {
        ok: true,
        marker,
        approved: marker.status === 'approved'
      });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname === '/api/community/review' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const userId = String(body.userId || '').trim();
      const roomId = String(body.roomId || '').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!u || (!u.telegramId && !u.username)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Оставлять оценки и отзывы могут только авторизованные через Telegram пользователи' });
        return;
      }
      const meta = roomsMeta[roomId];
      if (!meta || meta.type !== 'buffet') {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Оценки и отзывы доступны только для столовых и буфетов' });
        return;
      }
      const review = userStore.addRoomReview({
        roomId,
        roomName: meta.name || roomId,
        rating: Number(body.rating || 5),
        text: body.text || '',
        status: 'pending',
        authorId: u.id,
        authorName: u.firstName || (u.username ? `@${u.username}` : 'Студент')
      });
      await userStore.pushToCloud([]).catch(() => {});
      sendJsonCompressed(req, res, 200, { ok: true, review });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname === '/api/community/description' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const userId = String(body.userId || '').trim();
      const roomId = String(body.roomId || '').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!u || (!u.telegramId && !u.username)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Предлагать описание кабинета могут только авторизованные через Telegram пользователи' });
        return;
      }
      const meta = roomsMeta[roomId];
      if (!meta) {
        sendJsonCompressed(req, res, 404, { ok: false, error: 'Кабинет не найден' });
        return;
      }
      const suggestion = userStore.addDescriptionSuggestion({
        roomId,
        roomName: meta.name || roomId,
        suggestedDescription: body.description || '',
        status: 'pending',
        authorId: u.id,
        authorName: u.firstName || (u.username ? `@${u.username}` : 'Студент')
      });
      await userStore.pushToCloud([]).catch(() => {});
      sendJsonCompressed(req, res, 200, { ok: true, suggestion });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Глобальный чат кампуса и радар настроения/движа на карте ---
  if (url.pathname === '/api/chat/messages' && !CAMPUS_CHAT_ENABLED) {
    sendJsonCompressed(req, res, 404, { ok: false, error: 'Глобальный чат временно отключён' });
    return;
  }

  if (url.pathname === '/api/chat/messages' && req.method === 'GET') {
    await userStore.init().catch(() => {});
    const messages = userStore.getChatMessages();
    sendJsonCompressed(req, res, 200, { ok: true, messages, serverNow: Date.now() });
    return;
  }

  if (url.pathname === '/api/chat/messages' && req.method === 'POST') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const userId = String(body.userId || '').trim();
      const isAnonymous = body.isAnonymous !== false;
      const text = String(body.text || '').trim();
      if (!text) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Введите текст сообщения' });
        return;
      }
      const message = userStore.addChatMessage({
        userId,
        isAnonymous,
        authorName: body.authorName || '',
        text,
        pin: body.pin || null
      });
      userStore.pushToCloud([]).catch(() => {});
      broadcastChatEvent({ type: 'chat:message', message, serverNow: Date.now() });
      sendJsonCompressed(req, res, 200, { ok: true, message, serverNow: Date.now() });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname === '/api/chat/messages' && req.method === 'DELETE') {
    try {
      await userStore.init().catch(() => {});
      const body = JSON.parse((await readBody(req)) || '{}');
      const id = String(body.id || url.searchParams.get('id') || '').trim();
      const userId = String(body.userId || '').trim();
      const isAdmin = isEditorAuthorized(req);
      const removed = userStore.deleteChatMessage(id, { userId, isAdmin });
      if (!removed) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Сообщение не найдено или нет прав на удаление' });
        return;
      }
      userStore.pushToCloud([]).catch(() => {});
      broadcastChatEvent({ type: 'chat:delete', id, serverNow: Date.now() });
      sendJsonCompressed(req, res, 200, { ok: true, id });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // --- API: Экспорт PNG (мгновенное сохранение без блокировки и без лишней подписи в Telegram) ---
  if (url.pathname === '/api/export-png' && req.method === 'POST') {
    try {
      const rawBody = await readBody(req);
      const body = JSON.parse(rawBody || '{}');
      const dataUrl = String(body.dataUrl || '');
      const filename = String(body.filename || 'schedule.png').replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]/g, '_');
      const m = dataUrl.match(/^data:image\/png;base64,(.+)$/);
      if (!m) {
        sendJsonCompressed(req, res, 400, { ok: false, error: 'Invalid PNG dataUrl' });
        return;
      }
      const buf = Buffer.from(m[1], 'base64');
      if (!global.__exportedPngStore) global.__exportedPngStore = new Map();
      const now = Date.now();
      for (const [k, v] of global.__exportedPngStore.entries()) {
        if (now - v.createdAt > 10 * 60 * 1000) global.__exportedPngStore.delete(k);
      }
      const id = Math.random().toString(36).slice(2, 12) + now.toString(36);
      global.__exportedPngStore.set(id, { buf, filename, createdAt: now });

      const queuedToTelegram = Boolean(body.sendToTelegram && body.telegramId);
      if (queuedToTelegram) {
        setImmediate(async () => {
          try {
            const { sendPngToTelegramUser } = require('./bot.js');
            if (typeof sendPngToTelegramUser === 'function') {
              await sendPngToTelegramUser(body.telegramId, buf, filename);
            }
          } catch (e) {}
        });
      }

      sendJsonCompressed(req, res, 200, {
        ok: true,
        id,
        url: `/api/export-png/${id}/${encodeURIComponent(filename)}`,
        sentToTelegram: queuedToTelegram
      });
    } catch (e) {
      sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
    }
    return;
  }

  if (url.pathname.startsWith('/api/export-png/') && req.method === 'GET') {
    const parts = url.pathname.split('/').filter(Boolean); // ['api', 'export-png', id, filename?]
    const id = parts[2] || '';
    const entry = global.__exportedPngStore && global.__exportedPngStore.get(id);
    if (!entry) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Expired or not found');
      return;
    }
    const safeAscii = entry.filename.replace(/[^\x20-\x7E]/g, '_') || 'schedule.png';
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': entry.buf.length,
      'Content-Disposition': `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(entry.filename)}`,
      'Cache-Control': 'no-store'
    });
    res.end(entry.buf);
    return;
  }

  // --- API: Проверка приближающихся пар и вечерней сводки на завтра для рассылки уведомлений в Telegram ---
  if (url.pathname === '/api/internal/upcoming-notifications' && req.method === 'GET') {
    const markSentImmediately = url.searchParams.get('markSent') !== '0';
    const forceNextDay = url.searchParams.get('includeNextDay') === '1';
    const result = await computeUpcomingNotificationsPayload({ markSentImmediately, forceNextDay });
    sendJsonCompressed(req, res, 200, result);
    return;
  }

  let urlPath = decodeURIComponent(url.pathname);
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath === '/css/admin-v2.css') urlPath = '/css/admin.css';
  if (urlPath === '/js/admin-v2.js') urlPath = '/js/admin.js';
  if (urlPath === '/css/style-v2.css') urlPath = '/css/style.css';
  if (urlPath === '/css/editor-v2.css') urlPath = '/css/editor.css';
  const filePath = path.join(ROOT, urlPath);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }

  fs.stat(filePath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found: ' + urlPath);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const cacheControl = (ext === '.woff' || ext === '.woff2' || ext === '.ttf')
      ? 'public, max-age=3600'
      : 'no-cache, no-store, must-revalidate';

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
      res.end();
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found: ' + urlPath);
        return;
      }

      const headers = {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
        'Access-Control-Allow-Origin': '*',
        ETag: etag
      };

      const acceptEncoding = req.headers['accept-encoding'] || '';
      if (COMPRESSIBLE_EXTS.has(ext) && data.length > 1024 && acceptEncoding.includes('gzip')) {
        zlib.gzip(data, (gzErr, compressed) => {
          if (gzErr) {
            res.writeHead(200, headers);
            res.end(data);
            return;
          }
          headers['Content-Encoding'] = 'gzip';
          res.writeHead(200, headers);
          res.end(compressed);
        });
      } else {
        res.writeHead(200, headers);
        res.end(data);
      }
    });
  });
});

let chatWss = null;

function broadcastChatEvent(payload) {
  if (!CAMPUS_CHAT_ENABLED || !chatWss) return;
  const serialized = JSON.stringify(payload);
  chatWss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(serialized);
      } catch (e) {}
    }
  });
}

if (CAMPUS_CHAT_ENABLED) {
  chatWss = new WebSocketServer({ server, path: '/ws/chat' });
  chatWss.on('connection', async (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    try {
      await userStore.init().catch(() => {});
      const messages = userStore.getChatMessages();
      ws.send(JSON.stringify({ type: 'chat:init', messages, serverNow: Date.now() }));
    } catch (e) {}

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw || '{}'));
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'chat:ping') {
          ws.send(JSON.stringify({ type: 'chat:pong', serverNow: Date.now() }));
          return;
        }
        if (msg.type === 'chat:send') {
          await userStore.init().catch(() => {});
          const created = userStore.addChatMessage({
            userId: msg.userId || '',
            isAnonymous: msg.isAnonymous !== false,
            authorName: msg.authorName || '',
            text: msg.text || '',
            pin: msg.pin || null
          });
          userStore.pushToCloud([]).catch(() => {});
          broadcastChatEvent({ type: 'chat:message', message: created, serverNow: Date.now() });
        }
      } catch (e) {
        try {
          ws.send(JSON.stringify({ type: 'chat:error', error: e.message || 'Ошибка отправки' }));
        } catch (err) {}
      }
    });
  });

  const chatHeartbeat = setInterval(() => {
    if (!chatWss) return;
    chatWss.clients.forEach((ws) => {
      if (ws.isAlive === false) {
        try { ws.terminate(); } catch (e) {}
        return;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch (e) {}
    });
  }, 30000);
  if (chatHeartbeat && typeof chatHeartbeat.unref === 'function') chatHeartbeat.unref();
}

function resolveEntityByTypeAndName(type, name) {
  if (!type || !name) return null;
  if (type === 'lecturer') {
    let entityObj = scheduleIndex.lecturers.get(name);
    if (!entityObj) {
      const found = findMatchingLecturers(name);
      if (found.length) entityObj = found[0];
    }
    if (!entityObj) {
      const metaInfo = resolveLecturerMeta(name);
      if (metaInfo && metaInfo.raspId) {
        entityObj = {
          name,
          shortName: name,
          fullName: metaInfo.fullName || name,
          regalia: metaInfo.regalia || '',
          department: metaInfo.department || '',
          rooms: new Set(),
          lessons: []
        };
      }
    }
    return entityObj;
  }
  if (type === 'group') {
    let entityObj = scheduleIndex.groups.get(name);
    if (!entityObj) {
      for (const [k, v] of scheduleIndex.groups.entries()) {
        if (k.toLowerCase() === name.toLowerCase()) { entityObj = v; break; }
      }
    }
    if (!entityObj && resolveGroupRaspId(name)) {
      const norm = name.toUpperCase().replace(/Ё/g, 'Е');
      entityObj = {
        name: norm,
        facultyCode: resolveGroupFacultyCode(norm),
        faculty: resolveGroupFaculty(norm),
        rooms: new Set(),
        lessons: []
      };
    }
    return entityObj;
  }
  return null;
}

function computeFreeNowPayload(buildingFilter = null) {
  if (!cacheStatus.ready) {
    return { status: 503, data: { status: 'warming', progress: cacheStatus.progress } };
  }
  const bKey = String(buildingFilter || '__all__');
  const now = Date.now();
  const cached = freeNowSnapshotCache.get(bKey);
  if (cached && now < cached.expiresAt) {
    return { status: 200, data: cached.data };
  }
  const free = [];
  const busy = [];
  for (const [id, meta] of Object.entries(roomsMeta)) {
    if (buildingFilter && meta.building !== buildingFilter) continue;
    if (!meta.classroom) continue;
    const st = computeFreeStatus(id);
    if (st) {
      free.push({
        id, name: meta.name, building: meta.building, floor: meta.floor,
        untilText: st.untilText,
        noSchedule: !!st.noSchedule
      });
    } else {
      const bs = computeBusyStatus(id);
      if (bs) {
        busy.push({
          id, name: meta.name, building: meta.building, floor: meta.floor,
          subject: bs.subject,
          untilText: bs.untilText
        });
      }
    }
  }
  const data = {
    status: 'ok',
    updatedAt: cacheStatus.lastUpdate,
    total: free.length,
    busyTotal: busy.length,
    free,
    busy
  };
  freeNowSnapshotCache.set(bKey, { data, expiresAt: now + 10000 });
  return { status: 200, data };
}

async function computeUpcomingNotificationsPayload({ markSentImmediately = true, forceNextDay = false } = {}) {
  await userStore.init().catch(() => {});
  const {
    todayISO,
    todayDayName,
    nowMin,
    tomorrowISO,
    tomorrowDayName,
    tomorrowDateLabel,
    tomorrowMondayISO
  } = getMoscowClockNow();
  const isEveningWindow = forceNextDay || (nowMin >= 18 * 60 && nowMin <= 23 * 60 + 30);

  const lessonReminderEnabled = userStore.isBotTemplateEnabled('lesson_reminder');
  const nextDayReminderEnabled = userStore.isBotTemplateEnabled('next_day_reminder');

  const candidates = userStore.getUsersForNotifications();
  const notifications = [];
  const nextDayNotifications = [];

  for (const u of candidates) {
    const resolved = resolveNotificationEntityForUser(u);
    if (!resolved) continue;
    const { entityType, entityObj } = resolved;

    const cachedToday = findAnyCachedDaysForEntity(entityType, entityObj.name, todayISO);
    let daysForToday = (cachedToday && Array.isArray(cachedToday.days) && cachedToday.days.length > 0)
      ? cachedToday.days
      : null;

    if (daysForToday) {
      if (Date.now() - (cachedToday.fetchedAt || 0) >= ENTITY_CACHE_TTL_MS) {
        fetchCompleteEntitySchedule(entityType, entityObj, todayISO, { lite: true }).catch(() => {});
      }
    } else {
      const sched = await fetchCompleteEntitySchedule(entityType, entityObj, '', { lite: true }).catch(() => null);
      if (sched && Array.isArray(sched.days)) {
        daysForToday = sched.days;
      }
    }

    if (!Array.isArray(daysForToday) || daysForToday.length === 0) continue;

    if (lessonReminderEnabled) {
      const upcomingItems = findUpcomingLessonRemindersForUser({
        user: u,
        days: daysForToday,
        todayISO,
        todayDayName,
        nowMin
      });

      for (const item of upcomingItems) {
        if (markSentImmediately) {
          userStore.upsertUser(u.id, { lastNotifiedSlot: item.slotKey });
        }
        notifications.push({
          userId: u.id,
          telegramId: u.telegramId,
          role: u.role,
          targetName: u.targetName,
          slotKey: item.slotKey,
          minutesLeft: item.minutesLeft,
          lesson: item.lesson
        });
      }
    }

    if (nextDayReminderEnabled && isEveningWindow && tomorrowISO && tomorrowDayName !== 'Воскресенье') {
      const cachedTomorrow = findAnyCachedDaysForEntity(entityType, entityObj.name, tomorrowISO);
      let tomorrowDaysSource = (cachedTomorrow && Array.isArray(cachedTomorrow.days) && cachedTomorrow.days.length > 0)
        ? cachedTomorrow.days
        : daysForToday;

      if (!tomorrowDaysSource.some(d => d && d.date === tomorrowISO) && tomorrowMondayISO) {
        const nextWeekSched = await fetchCompleteEntitySchedule(entityType, entityObj, tomorrowMondayISO, { lite: true }).catch(() => null);
        if (nextWeekSched && Array.isArray(nextWeekSched.days) && nextWeekSched.days.length > 0) {
          tomorrowDaysSource = nextWeekSched.days;
        }
      }

      const nextDayItem = findNextDayScheduleReminderForUser({
        user: u,
        days: tomorrowDaysSource,
        tomorrowISO,
        tomorrowDayName
      });

      if (nextDayItem) {
        if (markSentImmediately) {
          userStore.upsertUser(u.id, { lastNotifiedSlot: nextDayItem.slotKey });
        }
        nextDayNotifications.push({
          userId: u.id,
          telegramId: u.telegramId,
          role: u.role,
          targetName: u.targetName,
          slotKey: nextDayItem.slotKey,
          date: nextDayItem.date,
          dateLabel: nextDayItem.dateLabel || tomorrowDateLabel || nextDayItem.date,
          dayName: nextDayItem.dayName || tomorrowDayName,
          lessons: nextDayItem.lessons
        });
      }
    }
  }

  return { notifications, nextDayNotifications };
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] RadikMap запущен на порту ${PORT}`);

  // Быстрая загрузка кэшей и немедленный запуск Telegram-бота через прямой in-process мост
  setImmediate(() => {
    loadEntityCacheFromDisk();
    loadCacheFromDisk();

    userStore.init().catch(e => {
      console.warn('[users/db] Ошибка инициализации облачной базы:', e.message);
    });

    try {
      const botMod = require('./bot.js');
      if (typeof botMod.setBotInternalApi === 'function') {
        botMod.setBotInternalApi({
          getFreeRoomsSnapshot: () => computeFreeNowPayload(null),
          getEntitySchedule: async (type, name) => {
            const entityObj = resolveEntityByTypeAndName(type, name);
            if (!entityObj) return null;
            return fetchCompleteEntitySchedule(type, entityObj, '', { lite: true });
          },
          queryAiAssistant: async (payload) => processAiAssistantQuery(payload),
          getUpcomingNotifications: async ({ markSent = false } = {}) =>
            computeUpcomingNotificationsPayload({ markSentImmediately: markSent, forceNextDay: false })
        });
      }
      botMod.startBot();
    } catch (e) {
      console.error('[bot] Ошибка инициализации:', e.message);
    }

    if (cacheStatus.ready && cacheStatus.lastUpdate && Date.now() - cacheStatus.lastUpdate < REFRESH_INTERVAL_MS) {
      seedEntityCacheFromRoomCache();
      setTimeout(() => warmUpSubscribedUsersSchedules().catch(() => {}), 6000);
      setTimeout(() => warmUpAllUniversitySchedules().catch(() => {}), 20000);
    } else {
      setTimeout(() => warmUpSubscribedUsersSchedules().catch(() => {}), 6000);
      setTimeout(() => warmUpCache(), 12000);
    }
    const centroidsTimer = setTimeout(() => {
      try { aiOrchestrator.ensureSvgCentroids(); } catch (e) {}
    }, 2500);
    if (centroidsTimer && typeof centroidsTimer.unref === 'function') centroidsTimer.unref();
    setInterval(() => { warmUpCache(); }, REFRESH_INTERVAL_MS);
    setInterval(() => { warmUpSubscribedUsersSchedules().catch(() => {}); }, 20 * 60 * 1000);
  });
});