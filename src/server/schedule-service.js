const fs = require('fs');
const cheerio = require('cheerio');
const {
  CACHE_FILE,
  ENTITY_CACHE_FILE,
  ENTITY_CACHE_TTL_MS,
  NOTIF_SCHEDULE_FRESH_MS,
  DAY_NAMES_GENITIVE,
  BUILDING_NAMES_BY_CODE
} = require('./config.js');
const {
  formatWeekTriggerLabel,
  normalizeLessonType,
  normalizeScheduleTimeSlot,
  normalizeSubjectNameForCheatSheet,
  parseRaspSchedulePageHtml,
  buildGroupCheatSheet
} = require('../../js/graph-utils.js');
const { splitGroupAndLecturer } = require('../../js/user-store.js');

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

function createScheduleService({ campusData, userStore }) {
  let scheduleCache = {};
  let entityScheduleCache = {};
  let entityCacheKeysByPrefix = new Map();
  const entityScheduleInflight = new Map();
  const freeNowSnapshotCache = new Map();
  const cacheStatus = { ready: false, warming: false, progress: '0/0', lastUpdate: null };
  const universitySyncStatus = { running: false, done: 0, total: 0, lastCompletedAt: null };
  let scheduleIndex = {
    lecturers: new Map(),
    groups: new Map(),
    orderedDates: [],
    departmentRoomsIndex: {}
  };

  let _entityCacheTimer = null;
  let _entityCacheWriting = false;
  let _entityCacheDirty = false;
  let warmUpRunning = false;
  let lastSubscribedWarmupAt = 0;

  function getMondayISOFromDateStr(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate).trim())) return '';
    try {
      const d = new Date(`${String(isoDate).trim()}T12:00:00Z`);
      if (Number.isNaN(d.getTime())) return '';
      const dow = d.getUTCDay();
      const shift = dow === 0 ? -6 : 1 - dow;
      const mon = new Date(d);
      mon.setUTCDate(d.getUTCDate() + shift);
      return mon.toISOString().slice(0, 10);
    } catch (e) {
      return '';
    }
  }

  function sanitizeEntityCacheRoomShorts(cacheObj) {
    if (!cacheObj || typeof cacheObj !== 'object') {
      return { fixedYearDates: 0, fixedWeekKeys: 0, mergedWeeksCount: 0 };
    }
    const roomsMeta = campusData.getRoomsMeta();
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const nonMainByShort = new Map();
    if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
      for (const cInfo of Object.values(raspDirectoryMeta.classroomById)) {
        if (cInfo && cInfo.building && cInfo.building !== 'C' && cInfo.shortName) {
          nonMainByShort.set(String(cInfo.shortName).toLowerCase(), cInfo);
        }
      }
    }

    let fixedYearDates = 0;
    let fixedWeekKeys = 0;
    const collectedWeeks = [];

    for (const [k, entry] of Object.entries(cacheObj)) {
      if (!entry || typeof entry !== 'object') continue;
      if (Array.isArray(entry.availableWeeks)) {
        collectedWeeks.push(...entry.availableWeeks);
      }
      if (!Array.isArray(entry.days)) continue;

      const lastColon = k.lastIndexOf(':');
      const prefix = lastColon > 0 ? k.slice(0, lastColon + 1) : '';
      const wkKey = lastColon > 0 ? k.slice(lastColon + 1) : '';
      const wkIsDec = /^\d{4}-12-\d{2}$/.test(wkKey);
      const wkYear = wkIsDec ? Number(wkKey.slice(0, 4)) : 0;

      for (const day of entry.days) {
        if (wkIsDec && day && typeof day.date === 'string' && day.date.startsWith(`${wkYear}-01-`)) {
          day.date = `${wkYear + 1}${day.date.slice(4)}`;
          fixedYearDates++;
        }
        for (const lesson of (day.lessons || [])) {
          if (lesson.subject) {
            lesson.subject = normalizeSubjectNameForCheatSheet(lesson.subject);
          }
          if (lesson.roomShort === '🏀' || lesson.roomId === 'C_gym_main') {
            lesson.roomShort = 'Спортзал';
          } else if (lesson.roomId === 'C_auditori_50c' && /оптимизац/i.test(lesson.subject || '')) {
            lesson.roomShort = '50а';
          } else if (!lesson.roomShort && lesson.roomId && roomsMeta[lesson.roomId]) {
            lesson.roomShort = campusData.getRoomScheduleShortName(roomsMeta[lesson.roomId]);
          }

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

      if (prefix && /^\d{4}-\d{2}-\d{2}$/.test(wkKey) && entry.days.length > 0 && entry.days[0]?.date) {
        const tKey = Date.parse(`${wkKey}T12:00:00Z`);
        const tFirst = Date.parse(`${entry.days[0].date}T12:00:00Z`);
        if (Number.isFinite(tKey) && Number.isFinite(tFirst)) {
          const diffDays = Math.round((tFirst - tKey) / 86400000);
          if (diffDays < 0 || diffDays > 6) {
            const realMon = getMondayISOFromDateStr(entry.days[0].date);
            if (realMon && realMon !== wkKey) {
              const targetKey = `${prefix}${realMon}`;
              if (!cacheObj[targetKey]) {
                cacheObj[targetKey] = entry;
              }
              delete cacheObj[k];
              fixedWeekKeys++;
            }
          }
        }
      }
    }

    let mergedWeeksCount = 0;
    if (collectedWeeks.length > 0 && typeof mergeWeeksIntoDirectoryMeta === 'function') {
      const merged = mergeWeeksIntoDirectoryMeta(collectedWeeks, { persist: false });
      mergedWeeksCount = Array.isArray(merged) ? merged.length : 0;
    }
    return { fixedYearDates, fixedWeekKeys, mergedWeeksCount };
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

  function clearEntityScheduleCache() {
    entityScheduleCache = {};
    entityCacheKeysByPrefix = new Map();
    try {
      if (fs.existsSync(ENTITY_CACHE_FILE)) fs.unlinkSync(ENTITY_CACHE_FILE);
    } catch (e) {}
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

  function getMoscowClockNow() {
    const now = new Date();
    const dayNamesByDow = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    const monthNamesGenitive = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const computeTomorrowFields = (baseDateUtc) => {
      const todayDow = baseDateUtc.getUTCDay();
      const diffTodayMon = todayDow === 0 ? -6 : (1 - todayDow);
      const todayMon = new Date(baseDateUtc);
      todayMon.setUTCDate(baseDateUtc.getUTCDate() + diffTodayMon);
      const todayMondayISO = todayMon.toISOString().slice(0, 10);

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
      return { todayMondayISO, tomorrowISO, tomorrowDayName, tomorrowDateLabel, tomorrowMondayISO };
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
        timeStr: `${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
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
        timeStr: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        ...computeTomorrowFields(fallbackDate)
      };
    }
  }

  function getCurrentMoscowMondayISO() {
    try {
      const { todayISO } = getMoscowClockNow();
      if (!todayISO) return '';
      const d = new Date(`${todayISO}T12:00:00Z`);
      if (Number.isNaN(d.getTime())) return '';
      const dow = d.getUTCDay();
      const diffToMonday = dow === 0 ? -6 : (1 - dow);
      const mon = new Date(d);
      mon.setUTCDate(d.getUTCDate() + diffToMonday);
      return mon.toISOString().slice(0, 10);
    } catch (e) {
      return '';
    }
  }

  function normalizeAvailableWeeksList(rawWeeks = []) {
    const list = Array.isArray(rawWeeks) ? rawWeeks.filter(Boolean) : [];
    const currentMondayISO = getCurrentMoscowMondayISO();
    const hasExactMondayMatch = Boolean(currentMondayISO && list.some(w => w && w.value === currentMondayISO));
    let assignedFallback = false;

    return list.map(w => {
      const rawInput = String(w.rawLabel || w.label || '').trim();
      const cleanRawLabel = rawInput
        .replace(/\s*\([^)]*текущ[^)]*\)/gi, '')
        .replace(/\s*\bтекущ(?:ая|ий|ее|ей)\b/gi, '')
        .trim();
      let isCurr = false;
      if (hasExactMondayMatch) {
        isCurr = w.value === currentMondayISO;
      } else if (!assignedFallback && Boolean(w.isDefault || w.isCurrent || /текущ/i.test(rawInput))) {
        isCurr = true;
        assignedFallback = true;
      }
      return {
        value: w.value,
        rawLabel: cleanRawLabel || rawInput,
        label: formatWeekTriggerLabel(w.value, cleanRawLabel || rawInput),
        isDefault: isCurr,
        isCurrent: isCurr
      };
    });
  }

  function mergeAvailableWeeksLists(...lists) {
    const byVal = new Map();
    const scoreWeekLabel = (raw) => {
      const s = String(raw || '').toLowerCase();
      let score = 0;
      if (s.includes('числ') || s.includes('знам')) score += 4;
      if (/\d{2}\.\d{2}\.\d{4}/.test(s)) score += 2;
      if (s.trim()) score += 1;
      return score;
    };

    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const w of list) {
        if (!w || !w.value) continue;
        const val = String(w.value).trim();
        if (!val) continue;
        const rawInput = String(w.rawLabel || w.label || '')
          .replace(/\s*\([^)]*текущ[^)]*\)/gi, '')
          .replace(/\s*\bтекущ(?:ая|ий|ее|ей)\b/gi, '')
          .trim();
        const prev = byVal.get(val);
        if (!prev) {
          byVal.set(val, {
            value: val,
            rawLabel: rawInput,
            label: w.label || rawInput,
            isDefault: Boolean(w.isDefault),
            isCurrent: Boolean(w.isCurrent)
          });
        } else {
          const prevScore = scoreWeekLabel(prev.rawLabel || prev.label);
          const nextScore = scoreWeekLabel(rawInput || w.label);
          if (nextScore > prevScore) {
            prev.rawLabel = rawInput || prev.rawLabel;
            prev.label = w.label || rawInput || prev.label;
          }
          if (w.isDefault) prev.isDefault = true;
          if (w.isCurrent) prev.isCurrent = true;
        }
      }
    }

    const sorted = [...byVal.values()].sort((a, b) => a.value.localeCompare(b.value));
    return normalizeAvailableWeeksList(sorted);
  }

  function mergeWeeksIntoDirectoryMeta(incomingWeeks = [], { persist = false } = {}) {
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const existingRaw = Array.isArray(raspDirectoryMeta.availableWeeks) ? raspDirectoryMeta.availableWeeks : [];
    const incomingList = Array.isArray(incomingWeeks) ? incomingWeeks : [];
    if (incomingList.length === 0) {
      return normalizeAvailableWeeksList(existingRaw);
    }

    const prevSig = existingRaw.map(w => `${w.value}:${w.rawLabel || w.label || ''}`).join('|');
    const mergedNormalized = mergeAvailableWeeksLists(existingRaw, incomingList);
    if (mergedNormalized.length === 0) return [];

    const nextStored = mergedNormalized.map(w => ({
      value: w.value,
      label: w.rawLabel || w.label,
      isDefault: Boolean(w.isDefault)
    }));
    const nextSig = nextStored.map(w => `${w.value}:${w.label || ''}`).join('|');

    if (nextSig !== prevSig) {
      raspDirectoryMeta.availableWeeks = nextStored;
      if (persist && typeof campusData.saveRaspDirectoryMeta === 'function') {
        campusData.saveRaspDirectoryMeta();
      }
    }
    return mergedNormalized;
  }

  function getFormattedAvailableWeeks() {
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const rawWeeks = Array.isArray(raspDirectoryMeta.availableWeeks) ? raspDirectoryMeta.availableWeeks : [];
    return normalizeAvailableWeeksList(rawWeeks);
  }

  function getDefaultWeekValue() {
    const weeks = getFormattedAvailableWeeks();
    const def = weeks.find(w => w.isDefault) || weeks[0];
    return def ? def.value : '';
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
    const roomsMeta = campusData.getRoomsMeta();
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const lecturers = new Map();
    const groups = new Map();
    const datesMap = new Map();
    const deptRoomCounts = {};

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
            roomShort: campusData.getRoomScheduleShortName(meta),
            floor: meta.floor,
            building: meta.building
          };

          const rawLecturers = fixed.lecturer
            ? fixed.lecturer.split(',').map(s => s.trim()).filter(Boolean)
            : [];

          for (const lecKey of rawLecturers) {
            if (!lecturers.has(lecKey)) {
              const shortName = lecKey.replace(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*/i, '').trim();
              const metaInfo = campusData.resolveLecturerMeta(lecKey);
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

          for (const grp of fixed.groups) {
            if (!groups.has(grp)) {
              groups.set(grp, {
                name: grp,
                facultyCode: campusData.resolveGroupFacultyCode(grp),
                faculty: campusData.resolveGroupFaculty(grp),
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

    for (const gItem of (raspDirectoryMeta.groupsInRasp || [])) {
      const gName = String(gItem.label || '').trim().toUpperCase().replace(/Ё/g, 'Е');
      if (gName && !groups.has(gName)) {
        groups.set(gName, {
          name: gName,
          facultyCode: campusData.resolveGroupFacultyCode(gName),
          faculty: campusData.resolveGroupFaculty(gName),
          rooms: new Set(),
          lessons: []
        });
      }
    }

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

  function parseLessonTime(time) {
    const m = String(time || '').match(/(\d{1,2}):(\d{2})[–-](\d{1,2}):(\d{2})/);
    if (!m) return null;
    return { start: +m[1] * 60 + +m[2], end: +m[3] * 60 + +m[4] };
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
    const roomsMeta = campusData.getRoomsMeta();

    const defaultDays = buildDefaultDaysFromEntityObj(entityObj);
    const days = weekData.explicitEmpty
      ? []
      : ((Array.isArray(customDays) && customDays.length > 0) ? customDays : defaultDays);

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
        return { id, name: m.name, shortName: campusData.getRoomScheduleShortName(m), floor: m.floor, building: m.building };
      })
      .filter(Boolean);

    const availableWeeks = mergeAvailableWeeksLists(
      getFormattedAvailableWeeks(),
      Array.isArray(weekData.availableWeeks) ? weekData.availableWeeks : []
    );

    const selectedWeek = (weekData.selectedWeek && availableWeeks.find(w => w.value === weekData.selectedWeek.value))
      || weekData.selectedWeek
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
      ? buildGroupCheatSheet(cheatSheetDays, campusData.resolveLecturerMeta)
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
    const classroomToRoomMap = campusData.getClassroomMap();
    const weeks = (Array.isArray(availableWeeks) && availableWeeks.length > 0)
      ? availableWeeks
      : getFormattedAvailableWeeks();
    const weekValues = weeks.map(w => w.value).filter(Boolean);
    if (weekValues.length === 0) return;

    let raspUrlBuilder = null;
    if (type === 'group') {
      const groupRaspId = campusData.resolveGroupRaspId(entityObj.name);
      if (groupRaspId) {
        raspUrlBuilder = (wVal) => `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(groupRaspId)}&date=${encodeURIComponent(wVal)}`;
      }
    } else if (type === 'lecturer') {
      const lMeta = campusData.resolveLecturerMeta(entityObj.name);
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
          if (parsed.availableWeeks && parsed.availableWeeks.length > 0) {
            mergeWeeksIntoDirectoryMeta(parsed.availableWeeks, { persist: true });
          }
          if (!parsed.empty && Array.isArray(parsed.days) && parsed.days.length > 0) {
            setEntityScheduleCacheEntry(`${type}:${entityObj.name}:${wVal}`, {
              days: parsed.days,
              availableWeeks: mergeAvailableWeeksLists(getFormattedAvailableWeeks(), parsed.availableWeeks),
              selectedWeek: parsed.selectedWeek,
              fetchedAt: Date.now()
            });
            didUpdate = true;
          } else if (parsed.empty) {
            setEntityScheduleCacheEntry(`${type}:${entityObj.name}:${wVal}`, {
              days: [],
              empty: true,
              availableWeeks: mergeAvailableWeeksLists(getFormattedAvailableWeeks(), parsed.availableWeeks),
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
      // Explicit week/date requested: never silently substitute current week on cache miss
      return null;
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

  function findCachedWeekContainingDate(type, entityName, targetISO) {
    if (!targetISO) return null;
    const prefix = `${type}:${entityName}:`;
    const indexedKeys = entityCacheKeysByPrefix.get(prefix);
    if (!indexedKeys) return null;
    let best = null;
    for (const k of indexedKeys) {
      const v = entityScheduleCache[k];
      if (v && Array.isArray(v.days) && v.days.some(d => d && d.date === targetISO)) {
        if (!best || (Number(v.fetchedAt) || 0) > (Number(best.fetchedAt) || 0)) {
          best = v;
        }
      }
    }
    return best;
  }

  async function resolveFreshDaysForExactDate(entityType, entityObj, targetISO, targetMondayISO, options = {}) {
    if (!entityObj || !targetISO) return null;
    const cached = findCachedWeekContainingDate(entityType, entityObj.name, targetISO);
    if (cached && (Date.now() - (cached.fetchedAt || 0)) < NOTIF_SCHEDULE_FRESH_MS) {
      return cached.days;
    }
    const weekCandidates = Array.from(new Set([targetMondayISO, ''].filter(v => v !== undefined && v !== null)));
    const fetchFresh = (async () => {
      for (const weekParam of weekCandidates) {
        const sched = await fetchCompleteEntitySchedule(entityType, entityObj, weekParam, { lite: true }).catch(() => null);
        if (sched && Array.isArray(sched.days) && sched.days.some(d => d && d.date === targetISO)) {
          return sched.days;
        }
      }
      return null;
    })();
    if (cached && Array.isArray(cached.days) && cached.days.length > 0) {
      const liveTimeoutMs = Number.isFinite(Number(options?.liveTimeoutMs)) ? Number(options.liveTimeoutMs) : 4000;
      let timer = null;
      try {
        const freshDays = await Promise.race([
          fetchFresh,
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(null), liveTimeoutMs);
            if (timer && typeof timer.unref === 'function') timer.unref();
          })
        ]);
        if (Array.isArray(freshDays) && freshDays.length > 0) return freshDays;
      } finally {
        if (timer) clearTimeout(timer);
      }
      return cached.days;
    }
    return await fetchFresh;
  }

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

  async function fetchCompleteEntitySchedule(type, entityObj, dateParam = '', options = {}) {
    if (!entityObj) return null;
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const classroomToRoomMap = campusData.getClassroomMap();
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
        const groupRaspId = campusData.resolveGroupRaspId(entityObj.name);
        if (groupRaspId) {
          const dateQuery = effectiveDate ? `&date=${encodeURIComponent(effectiveDate)}` : '';
          raspUrl = `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(groupRaspId)}${dateQuery}`;
        }
      } else if (type === 'lecturer') {
        const lMeta = campusData.resolveLecturerMeta(entityObj.name);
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
              mergeWeeksIntoDirectoryMeta(parsed.availableWeeks, { persist: true });
            }
            const mergedWeeks = mergeAvailableWeeksLists(getFormattedAvailableWeeks(), parsed.availableWeeks);
            if (!parsed.empty && Array.isArray(parsed.days) && parsed.days.length > 0) {
              setEntityScheduleCacheEntry(cacheKey, {
                days: parsed.days,
                availableWeeks: mergedWeeks,
                selectedWeek: parsed.selectedWeek,
                fetchedAt: Date.now()
              });
              saveEntityCacheToDisk();
              if (!lite) {
                ensureAllSemesterWeeksCache(type, entityObj, mergedWeeks).catch(() => {});
              }
              return buildEntityScheduleResponse(type, entityObj, parsed.days, {
                availableWeeks: mergedWeeks,
                selectedWeek: parsed.selectedWeek,
                isCurrentWeek,
                currentWeekDays: isCurrentWeek ? parsed.days : currentWeekCachedDays,
                skipCheatSheet: lite,
                cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, parsed.days, entityObj) : undefined
              });
            }
            if (parsed.empty) {
              setEntityScheduleCacheEntry(cacheKey, {
                days: [],
                empty: true,
                availableWeeks: mergedWeeks,
                selectedWeek: parsed.selectedWeek,
                fetchedAt: Date.now()
              });
              saveEntityCacheToDisk();
              if (!lite) {
                ensureAllSemesterWeeksCache(type, entityObj, mergedWeeks).catch(() => {});
              }
              return buildEntityScheduleResponse(type, entityObj, [], {
                availableWeeks: mergedWeeks,
                selectedWeek: parsed.selectedWeek,
                isCurrentWeek,
                currentWeekDays: currentWeekCachedDays,
                explicitEmpty: true,
                skipCheatSheet: lite,
                cheatSheetDays: (!lite && type === 'group') ? getAllCachedDaysForGroup(entityObj.name, [], entityObj) : undefined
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
    if (!q || q.length < 2) return [];
    const words = q
      .split(/[^a-zа-я0-9-]+/i)
      .filter(w => w.length >= 3 && !['как', 'где', 'какие', 'каких', 'какое', 'расписание', 'пары', 'пара', 'будут', 'будет', 'этой', 'неделе', 'аудиториях', 'аудитории', 'преподавателя', 'преподаватель', 'доцент', 'профессор', 'сегодня', 'завтра', 'понедельник', 'вторник', 'среду', 'среда', 'четверг', 'пятницу', 'пятница', 'субботу', 'суббота'].includes(w));

    const qTrimTokens = q.split(/[^a-zа-я0-9-]+/i).filter(Boolean);
    const hasLongQueryToken = qTrimTokens.some(t => t.length >= 3);
    if (!hasLongQueryToken) return [];

    const matches = [];
    for (const lec of scheduleIndex.lecturers.values()) {
      const fullLower = `${lec.name} ${lec.fullName || ''}`.toLowerCase().replace(/ё/g, 'е');
      const surname = lec.surname;
      if (!surname || surname.length < 3) continue;

      const surnameRx = new RegExp(`(?:^|[^a-zа-я])${surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^a-zа-я])`, 'i');
      const fullTokens = fullLower.split(/[^a-zа-я0-9]+/i).filter(Boolean);
      const exactFullTokenMatch = q.length >= 3 && fullTokens.some(ft => ft === q || (ft.length >= 4 && ft.startsWith(q)));

      if (exactFullTokenMatch || surnameRx.test(q)) {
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
    const roomsMeta = campusData.getRoomsMeta();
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

  function resolveEntityByTypeAndName(type, name) {
    if (!type || !name) return null;
    if (type === 'lecturer') {
      let entityObj = scheduleIndex.lecturers.get(name);
      if (!entityObj) {
        const found = findMatchingLecturers(name);
        if (found.length) entityObj = found[0];
      }
      if (!entityObj) {
        const metaInfo = campusData.resolveLecturerMeta(name);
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
    if (type === 'classroom') {
      const roomsMeta = campusData.getRoomsMeta();
      const targetLow = String(name).trim().toLowerCase();
      for (const [rid, meta] of Object.entries(roomsMeta)) {
        if (!meta || !meta.classroom) continue;
        const shortName = campusData.getRoomScheduleShortName(meta);
        if (rid === name || shortName.toLowerCase() === targetLow || String(meta.classroom) === String(name).trim()) {
          return {
            id: rid,
            name: shortName,
            shortName,
            fullName: meta.name || `Аудитория ${shortName}`,
            building: meta.building,
            classroom: meta.classroom,
            floor: meta.floor,
            rooms: new Set([rid]),
            lessons: []
          };
        }
      }
      return null;
    }
    if (type === 'group') {
      let entityObj = scheduleIndex.groups.get(name);
      if (!entityObj) {
        const clean = name.toLowerCase();
        for (const [k, v] of scheduleIndex.groups.entries()) {
          if (k.toLowerCase() === clean) { entityObj = v; break; }
        }
      }
      if (!entityObj && campusData.resolveGroupRaspId(name)) {
        const norm = name.toUpperCase().replace(/Ё/g, 'Е');
        entityObj = {
          name: norm,
          facultyCode: campusData.resolveGroupFacultyCode(norm),
          faculty: campusData.resolveGroupFaculty(norm),
          rooms: new Set(),
          lessons: []
        };
      }
      return entityObj;
    }
    return null;
  }

  function resolveEntityForApi(type, name) {
    if (!type || !name) return null;
    if (type === 'lecturer' || type === 'group') {
      return resolveEntityByTypeAndName(type, name);
    }
    if (type === 'classroom') {
      const roomsMeta = campusData.getRoomsMeta();
      const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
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
          const sName = campusData.getRoomScheduleShortName(m).toLowerCase();
          const fName = String(m.name || '').toLowerCase();
          if (sName === cleanTarget || sName === targetWithoutBld || fName === cleanTarget || String(m.classroom) === cleanTarget) {
            matchedRoomId = rId;
            matchedMeta = m;
            break;
          }
        }
      }
      if (matchedRoomId && matchedMeta) {
        const shortName = campusData.getRoomScheduleShortName(matchedMeta);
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
    const MONTH_NAMES = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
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
    const monday = /^\d{4}-\d{2}-\d{2}$/.test(String(mondayISO || ''))
      ? new Date(`${mondayISO}T12:00:00Z`)
      : new Date(mondayISO);

    const days = headerCells.map((th, i) => {
      const $th = $(th);
      const fullTitle = $th.text().replace(/\s+/g, ' ').trim();
      const dayName = fullTitle.split(' ').pop();
      const d = new Date(monday.getTime());
      d.setUTCDate(monday.getUTCDate() + i);
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      return { date: `${yyyy}-${mm}-${dd}`, dayName, lessons: [] };
    });

    for (let i = 1; i < rows.length; i++) {
      const cells = $(rows[i]).find('td').toArray();
      if (cells.length < 2) continue;
      const timeDivs = $(cells[0]).find('div').toArray();
      const start = timeDivs[0] ? $(timeDivs[0]).text().trim() : '';
      const end = timeDivs[1] ? $(timeDivs[1]).text().trim() : '';
      if (!start || !end) continue;
      const time = normalizeScheduleTimeSlot(`${start}–${end}`);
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
    days.forEach(day => day.lessons.sort((a, b) => normalizeScheduleTimeSlot(a.time).localeCompare(normalizeScheduleTimeSlot(b.time))));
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

  function seedEntityCacheFromRoomCache() {
    const roomsMeta = campusData.getRoomsMeta();
    const defaultWeek = getDefaultWeekValue();
    const weeks = getFormattedAvailableWeeks();
    let added = 0;

    for (const [roomId, entry] of Object.entries(scheduleCache)) {
      if (!entry || !Array.isArray(entry.days)) continue;
      const meta = roomsMeta[roomId];
      if (!meta || !meta.classroom) continue;
      const shortName = campusData.getRoomScheduleShortName(meta);
      if (!shortName) continue;
      const inferredWeek = (entry.days[0] && getMondayISOFromDateStr(entry.days[0].date)) || defaultWeek;
      if (!inferredWeek) continue;
      const selWeek = weeks.find(w => w.value === inferredWeek) || weeks[0] || null;
      const k = `classroom:${shortName}:${inferredWeek}`;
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
      const roomsMeta = campusData.getRoomsMeta();
      const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
      const classroomToRoomMap = campusData.getClassroomMap();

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

      const seenCids = new Set();
      for (const meta of Object.values(roomsMeta)) {
        if (!meta || !meta.classroom || !meta.building) continue;
        const cid = String(meta.classroom);
        seenCids.add(cid);
        const shortName = campusData.getRoomScheduleShortName(meta);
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

      const seenGroups = new Set();
      for (const gItem of (raspDirectoryMeta.groupsInRasp || [])) {
        const gName = String(gItem.label || '').trim().toUpperCase().replace(/Ё/g, 'Е');
        if (!gName || !gItem.value || seenGroups.has(gName)) continue;
        seenGroups.add(gName);
        enqueue('group', gName, (wVal) =>
          `https://rasp.rsreu.ru/schedule-frame/group?group=${encodeURIComponent(gItem.value)}&date=${encodeURIComponent(wVal)}`
        );
      }

      const seenLecturers = new Set();
      const seenLecturerRaspIds = new Set();
      for (const lec of scheduleIndex.lecturers.values()) {
        const lMeta = campusData.resolveLecturerMeta(lec.name);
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
              if (parsed.availableWeeks && parsed.availableWeeks.length > 0) {
                mergeWeeksIntoDirectoryMeta(parsed.availableWeeks, { persist: true });
              }
              setEntityScheduleCacheEntry(task.cacheKey, {
                days: Array.isArray(parsed.days) ? parsed.days : [],
                empty: Boolean(parsed.empty),
                availableWeeks: mergeAvailableWeeksLists(getFormattedAvailableWeeks(), parsed.availableWeeks),
                selectedWeek: parsed.selectedWeek,
                fetchedAt: Date.now()
              });
              updatesSinceSave++;
            }
          } catch (e) {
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

  async function warmUpCache() {
    if (warmUpRunning) return;
    warmUpRunning = true;

    const roomsMeta = campusData.getRoomsMeta();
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
    let discoveredWeeksFromWarmup = false;

    try {
      for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const batch = entries.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async ([id, meta]) => {
          try {
            const html = await fetchScheduleHtml(meta.building, meta.classroom, mondayISO);
            if (!discoveredWeeksFromWarmup && html && html.includes('name="date"')) {
              const pMeta = parseRaspSchedulePageHtml(html, { entityType: 'classroom', entityName: meta.classroom });
              if (pMeta.availableWeeks && pMeta.availableWeeks.length > 0) {
                mergeWeeksIntoDirectoryMeta(pMeta.availableWeeks, { persist: true });
                discoveredWeeksFromWarmup = true;
              }
            }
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
      cacheStatus.lastUpdate = Date.now();

      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      console.log(`[warm-up] Готово за ${elapsed} с. Аудиторий: ${Object.keys(newCache).length}`);
      saveCacheToDisk();
      seedEntityCacheFromRoomCache();
      warmUpAllUniversitySchedules().catch(err => console.warn('[warm-up-all]', err.message));
    } finally {
      cacheStatus.warming = false;
      warmUpRunning = false;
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
        const metaInfo = campusData.resolveLecturerMeta(targetName);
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
      if (!entityObj && campusData.resolveGroupRaspId(targetName)) {
        const norm = targetName.toUpperCase().replace(/Ё/g, 'Е');
        entityObj = {
          name: norm,
          facultyCode: campusData.resolveGroupFacultyCode(norm),
          faculty: campusData.resolveGroupFaculty(norm),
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
      if (!Array.isArray(candidates) || candidates.length === 0) {
        lastSubscribedWarmupAt = Date.now();
        return;
      }

      const { todayMondayISO, tomorrowMondayISO } = getMoscowClockNow();
      const defaultWeek = getDefaultWeekValue();
      const seen = new Set();
      const jobs = [];

      for (const u of candidates) {
        const resolved = resolveNotificationEntityForUser(u);
        if (!resolved) continue;
        for (const w of [todayMondayISO, defaultWeek, tomorrowMondayISO].filter(Boolean)) {
          const k = `${resolved.entityType}:${resolved.entityObj.name}:${w}`;
          if (seen.has(k)) continue;
          seen.add(k);
          jobs.push({ ...resolved, weekVal: w });
        }
      }

      for (let i = 0; i < jobs.length; i += 4) {
        await Promise.all(jobs.slice(i, i + 4).map(j =>
          fetchCompleteEntitySchedule(j.entityType, j.entityObj, j.weekVal, { lite: true }).catch(() => null)
        ));
      }
      lastSubscribedWarmupAt = Date.now();
    } catch (e) {}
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

    const validWeekdays = new Set(['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье']);
    const normalizedCustomDay = customDayName && validWeekdays.has(String(customDayName).toLowerCase().trim())
      ? String(customDayName).toLowerCase().trim()
      : null;

    const today = normalizedCustomDay
      ? entry.days.find(d => String(d.dayName || '').toLowerCase() === normalizedCustomDay)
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

  function computeFreeNowPayload(buildingFilter = null) {
    if (!cacheStatus.ready) {
      return { status: 503, data: { status: 'warming', progress: cacheStatus.progress } };
    }
    const roomsMeta = campusData.getRoomsMeta();
    const bKey = String(buildingFilter || '__all__');
    const now = Date.now();
    const cached = freeNowSnapshotCache.get(bKey);
    if (cached && now < cached.expiresAt) {
      return { status: 200, data: cached.data };
    }
    const free = [];
    const busy = [];
    for (const [id, meta] of Object.entries(roomsMeta)) {
      if (!meta || meta.hidden) continue;
      if (buildingFilter && meta.building !== buildingFilter) continue;
      if (!meta.classroom) continue;
      const st = computeFreeStatus(id);
      if (st) {
        free.push({
          id,
          name: meta.name,
          building: meta.building,
          floor: meta.floor,
          untilText: st.untilText,
          noSchedule: !!st.noSchedule
        });
      } else {
        const bs = computeBusyStatus(id);
        if (bs) {
          busy.push({
            id,
            name: meta.name,
            building: meta.building,
            floor: meta.floor,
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

  return {
    getScheduleCache: () => scheduleCache,
    getEntityScheduleCache: () => entityScheduleCache,
    getCacheStatus: () => cacheStatus,
    getUniversitySyncStatus: () => universitySyncStatus,
    getScheduleIndex: () => scheduleIndex,
    getLastSubscribedWarmupAt: () => lastSubscribedWarmupAt,
    clearFreeNowSnapshotCache: () => freeNowSnapshotCache.clear(),
    clearEntityScheduleCache,
    loadEntityCacheFromDisk,
    saveEntityCacheToDisk,
    loadCacheFromDisk,
    rebuildScheduleIndex,
    getMoscowClockNow,
    getCurrentMondayISO,
    normalizeAvailableWeeksList,
    mergeAvailableWeeksLists,
    mergeWeeksIntoDirectoryMeta,
    sanitizeEntityCacheRoomShorts,
    getFormattedAvailableWeeks,
    getDefaultWeekValue,
    getAcademicWeekParity,
    selectFourCycleWeekValues,
    buildEntityScheduleResponse,
    fetchEntitySemesterBundle,
    resolveFreshDaysForExactDate,
    getCachedEntityScheduleFast,
    fetchCompleteEntitySchedule,
    findMatchingLecturers,
    findMatchingGroups,
    resolveEntityByTypeAndName,
    resolveEntityForApi,
    fetchScheduleHtml,
    buildSyntheticScheduleHtmlFromCachedEntry,
    parseScheduleWithCheerio,
    warmUpCache,
    seedEntityCacheFromRoomCache,
    warmUpAllUniversitySchedules,
    warmUpSubscribedUsersSchedules,
    resolveNotificationEntityForUser,
    computeFreeStatus,
    computeBusyStatus,
    computeFreeNowPayload
  };
}

module.exports = {
  RGRTU_BELL_SLOTS,
  createScheduleService
};
