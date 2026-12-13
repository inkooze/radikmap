import { APP_CACHE_NAME, BUILDINGS } from './config.js';
import { haptic } from './telegram.js';
import { showToast } from './utils.js';
import { appState } from './state.js';
import { isManualOfflineMode, isOfflineModeActive } from './profile.js';
import { onRoomClick } from './room-panel.js';
import { isRoomScheduleCachedOffline, parseSchedule, renderSchedule } from './schedule-parser.js';
import { renderScheduleWorkspace } from './schedule-view.js';

let campusScheduleCache = null;

const DAY_NAME_TO_INDEX = {
  'понедельник': 0,
  'вторник': 1,
  'среда': 2,
  'четверг': 3,
  'пятница': 4,
  'суббота': 5,
  'воскресенье': 6
};

const RU_MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

function adaptScheduleDaysToTargetMonday(days, targetMondayISO) {
  if (!Array.isArray(days) || days.length === 0 || !targetMondayISO) return days;
  const parts = String(targetMondayISO).split('-').map(Number);
  if (parts.length !== 3 || isNaN(parts[0])) return days;
  const mondayDate = new Date(parts[0], parts[1] - 1, parts[2]);

  return days.map(d => {
    const dayNorm = String(d.dayName || '').toLowerCase().trim();
    const offset = DAY_NAME_TO_INDEX[dayNorm] !== undefined ? DAY_NAME_TO_INDEX[dayNorm] : 0;
    const curDate = new Date(mondayDate);
    curDate.setDate(mondayDate.getDate() + offset);

    const y = curDate.getFullYear();
    const m = String(curDate.getMonth() + 1).padStart(2, '0');
    const dayNum = String(curDate.getDate()).padStart(2, '0');
    const newIso = `${y}-${m}-${dayNum}`;
    const newDateLabel = `${curDate.getDate()} ${RU_MONTHS_GENITIVE[curDate.getMonth()]}`;

    return {
      ...d,
      date: newIso,
      dateLabel: newDateLabel,
      lessons: (d.lessons || []).map(l => ({ ...l, date: newIso }))
    };
  });
}

function resolveWeekParity(weekDate, availableWeeksList = appState.availableScheduleWeeks) {
  if (!weekDate) return 'chisl';
  const item = Array.isArray(availableWeeksList) ? availableWeeksList.find(w => w.value === weekDate) : null;
  if (item) {
    const str = `${item.label || ''} ${item.rawLabel || ''}`.toLowerCase();
    if (str.includes('знам')) return 'znam';
    if (str.includes('числ')) return 'chisl';
  }
  const semStart = new Date(2026, 7, 31); // 31 августа 2026 = числитель
  const parts = String(weekDate).split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0])) {
    const cur = new Date(parts[0], parts[1] - 1, parts[2]);
    const diffWeeks = Math.floor((cur - semStart) / (7 * 24 * 3600 * 1000));
    return (diffWeeks % 2 === 0) ? 'chisl' : 'znam';
  }
  return 'chisl';
}

export async function loadCampusFullScheduleCache() {
  if (campusScheduleCache) return campusScheduleCache;
  try {
    const res = await fetch('data/cache.json');
    if (!res.ok) return null;
    const json = await res.json();
    campusScheduleCache = json.cache || {};
    return campusScheduleCache;
  } catch (e) {
    return null;
  }
}

export function getRoomScheduleShortName(meta) {
  if (!meta) return '';
  const type = String(meta.type || '').toLowerCase();
  const rawName = String(meta.name || meta.shortName || '').trim();
  if (type === 'gym' || /спортзал|спортивный зал|бассейн|стадион/i.test(rawName)) {
    return 'Спортзал';
  }
  const numMatch = rawName.match(/(?:^|\b)(?:ауд\.?|аудитория|каб\.?)?\s*(\d{2,4}[а-яa-z0-9/-]*)/i);
  if (numMatch && numMatch[1]) {
    return numMatch[1].replace(/\s+/g, '');
  }
  return rawName.replace(/^(аудитория|ауд\.?)\s*/i, '').trim() || String(meta.classroom || '');
}

export function buildEntityScheduleFromCampusCache(type, name, weekDate = appState.selectedScheduleWeekDate) {
  if (!campusScheduleCache) return null;
  try {
    const targetNorm = String(name || '').toLowerCase().replace(/ё/g, 'е').trim();
    const daysMap = new Map();

    for (const [roomId, roomEntry] of Object.entries(campusScheduleCache)) {
      if (!roomEntry || !Array.isArray(roomEntry.days)) continue;
      const meta = (typeof appState.roomsMeta === 'object' && appState.roomsMeta && appState.roomsMeta[roomId]) || {};
      const shortName = getRoomScheduleShortName(meta) || meta.classroom || roomId;
      const bldCode = String(meta.building || 'C').toUpperCase().replace(/С/g, 'C');

      for (const d of roomEntry.days) {
        if (!daysMap.has(d.date)) {
          daysMap.set(d.date, { date: d.date, dayName: d.dayName, lessons: [] });
        }
        const dayObj = daysMap.get(d.date);

        for (const l of (d.lessons || [])) {
          let matches = false;
          if (type === 'group') {
            if (Array.isArray(l.groups) && l.groups.some(g => String(g).toLowerCase().trim() === targetNorm)) {
              matches = true;
            } else if (String(l.group || '').toLowerCase().includes(targetNorm)) {
              matches = true;
            }
          } else if (type === 'lecturer') {
            const lecStr = String(l.lecturer || '').toLowerCase().replace(/ё/g, 'е');
            if (lecStr.includes(targetNorm)) {
              matches = true;
            }
          } else if (type === 'classroom') {
            if (roomId === name || String(meta.classroom) === targetNorm || String(shortName).toLowerCase() === targetNorm) {
              matches = true;
            }
          }

          if (matches) {
            dayObj.lessons.push({
              ...l,
              roomId,
              roomShort: shortName,
              floor: meta.floor,
              building: l.building || bldCode,
              buildingName: l.buildingName || BUILDINGS[bldCode]?.name || 'Главный корпус'
            });
          }
        }
      }
    }

    let days = [...daysMap.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(d => {
        d.lessons.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
        return d;
      });

    const hasAnyLessons = days.some(d => d.lessons.length > 0);
    if (!hasAnyLessons) return null;

    if (weekDate) {
      days = adaptScheduleDaysToTargetMonday(days, weekDate);
    }

    return {
      entityType: type,
      name,
      fullName: type === 'group' ? `Группа ${name}` : name,
      days,
      availableWeeks: appState.availableScheduleWeeks.length > 0 ? appState.availableScheduleWeeks : undefined,
      selectedWeekDate: weekDate,
      isOfflineCopy: true
    };
  } catch (err) {
    return null;
  }
}

const OFFLINE_SCHEDULE_CACHE_PREFIX = 'radikmap_offline_schedule_v2_';
const OFFLINE_IDB_NAME = 'radikmap_offline_v1';
const OFFLINE_IDB_VERSION = 1;

let offlineIdbPromise = null;
const offlineEntityKeysSet = new Set();
export const offlineRoomKeysSet = new Set();
const offlineEntityMemMap = new Map();
const offlineRoomMemMap = new Map();

function openOfflineScheduleIDB() {
  if (offlineIdbPromise) return offlineIdbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  offlineIdbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_IDB_NAME, OFFLINE_IDB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('entities')) {
          db.createObjectStore('entities');
        }
        if (!db.objectStoreNames.contains('rooms')) {
          db.createObjectStore('rooms');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return offlineIdbPromise;
}

export async function initOfflineScheduleDB() {
  const db = await openOfflineScheduleIDB();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(['entities', 'rooms'], 'readonly');
      const entReq = tx.objectStore('entities').getAllKeys();
      const roomReq = tx.objectStore('rooms').getAllKeys();
      entReq.onsuccess = () => {
        for (const k of (entReq.result || [])) offlineEntityKeysSet.add(String(k));
      };
      roomReq.onsuccess = () => {
        for (const k of (roomReq.result || [])) offlineRoomKeysSet.add(String(k));
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (e) {}
}

function idbPutBatch(storeName, entries) {
  if (!entries || entries.length === 0) return Promise.resolve();
  return openOfflineScheduleIDB().then(db => {
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const [k, v] of entries) {
          store.put(v, k);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    });
  });
}

function idbGetOne(storeName, key) {
  return openOfflineScheduleIDB().then(db => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  });
}

function buildRoomScheduleDataFromDaysEntry(entry, isoDate = '') {
  if (!entry) return null;
  const parity = resolveWeekParity(isoDate);
  const weekType = parity === 'znam' ? 'Знаменатель' : 'числитель';
  const adaptedDays = (isoDate && Array.isArray(entry.days) && entry.days.length > 0 && entry.days[0]?.date !== isoDate)
    ? adaptScheduleDaysToTargetMonday(entry.days, isoDate)
    : (entry.days || []);
  const curMon = getDefaultWeekMondayISO();
  const hasExactCur = appState.availableScheduleWeeks.some(w => w && w.value === curMon);
  const formattedWeeks = appState.availableScheduleWeeks.map(w => {
    const isCurr = hasExactCur ? w.value === curMon : Boolean(w.isDefault || w.isCurrent);
    return {
      ...w,
      isCurrent: isCurr,
      isDefault: isCurr,
      selected: isoDate ? w.value === isoDate : isCurr
    };
  });
  return {
    empty: Boolean(entry.empty),
    days: adaptedDays,
    weekType: weekType.charAt(0).toUpperCase() + weekType.slice(1),
    availableWeeks: formattedWeeks
  };
}

export function saveRoomScheduleToOfflineStorage(roomId, isoDate, html = '', parsedData = null) {
  if (!roomId) return;
  const now = Date.now();
  const specificKey = `${roomId}:${isoDate || 'default'}`;
  const latestKey = `${roomId}:latest`;
  const payload = { html: html || '', data: parsedData || null, isoDate, savedAt: now };

  offlineRoomKeysSet.add(specificKey);
  offlineRoomKeysSet.add(latestKey);
  offlineRoomMemMap.set(specificKey, payload);
  offlineRoomMemMap.set(latestKey, payload);

  idbPutBatch('rooms', [
    [specificKey, payload],
    [latestKey, payload]
  ]);

  if (html) {
    try {
      if (isoDate) localStorage.setItem(`radikmap_room_html_${roomId}_${isoDate}`, html);
      localStorage.setItem(`radikmap_room_html_${roomId}_latest`, html);
    } catch (e) {}
  }
}

export async function getRoomScheduleFromOfflineStorageAsync(roomId, isoDate = '', meta = null) {
  if (!roomId) return null;
  const keysToTry = [];
  if (isoDate) keysToTry.push(`${roomId}:${isoDate}`);
  keysToTry.push(`${roomId}:latest`);

  for (const k of keysToTry) {
    let payload = offlineRoomMemMap.get(k);
    if (!payload) {
      payload = await idbGetOne('rooms', k);
      if (payload) offlineRoomMemMap.set(k, payload);
    }
    if (payload) {
      if (payload.html) return parseSchedule(payload.html);
      if (payload.data) return payload.data;
      if (Array.isArray(payload.days)) return buildRoomScheduleDataFromDaysEntry(payload, isoDate);
    }
  }

  if (meta) {
    const shortName = getRoomScheduleShortName(meta) || meta.classroom || '';
    if (shortName) {
      const entityData = await getEntityScheduleFromOfflineStorageAsync('classroom', shortName, appState.selectedRoomWeekDate || isoDate);
      if (entityData && Array.isArray(entityData.days)) {
        return buildRoomScheduleDataFromDaysEntry(entityData, isoDate);
      }
    }
  }

  if (campusScheduleCache && campusScheduleCache[roomId]) {
    return buildRoomScheduleDataFromDaysEntry(campusScheduleCache[roomId], isoDate);
  }
  return null;
}

export function saveEntityScheduleToOfflineStorage(type, name, weekDate, data) {
  if (!type || !name || !data) return;
  const key = `${type}:${name}`;
  const specificKey = `${key}:${weekDate || 'default'}`;
  const latestKey = `${key}:latest`;
  const curWeekVal = weekDate || data.selectedWeekDate || (data.selectedWeek && data.selectedWeek.value) || '';
  const parity = resolveWeekParity(curWeekVal, data.availableWeeks);
  const parityKey = `${key}:parity:${parity}`;
  const record = { data, savedAt: Date.now() };

  offlineEntityKeysSet.add(specificKey);
  offlineEntityKeysSet.add(latestKey);
  offlineEntityKeysSet.add(parityKey);
  offlineEntityMemMap.set(specificKey, record);
  offlineEntityMemMap.set(latestKey, record);
  offlineEntityMemMap.set(parityKey, record);

  idbPutBatch('entities', [
    [specificKey, record],
    [latestKey, record],
    [parityKey, record]
  ]);

  try {
    const serialized = JSON.stringify(record);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`, serialized);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`, serialized);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`, serialized);
  } catch (e) {
    // Превышение квоты localStorage безопасно игнорируется — полные данные сохранены в IndexedDB
  }
}

export function processAndStoreSemesterBundle(type, name, bundleData) {
  if (!bundleData) return;
  const weeksMap = bundleData.weeks;
  const idbBatch = [];
  const key = `${type}:${name}`;
  const now = Date.now();

  if (weeksMap && typeof weeksMap === 'object') {
    for (const [wVal, wData] of Object.entries(weeksMap)) {
      if (!wData || !Array.isArray(wData.days)) continue;
      const singleWeekPayload = {
        entityType: bundleData.entityType || type,
        name: bundleData.name || name,
        shortName: bundleData.shortName || name,
        fullName: bundleData.fullName || name,
        regalia: bundleData.regalia || '',
        department: bundleData.department || '',
        faculty: bundleData.faculty || '',
        facultyCode: bundleData.facultyCode || '',
        rooms: bundleData.rooms || [],
        lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
        nowStatus: bundleData.nowStatus,
        days: wData.days,
        empty: Boolean(wData.empty),
        isCurrentWeek: Boolean(wData.isCurrentWeek),
        availableWeeks: bundleData.availableWeeks,
        selectedWeek: wData.selectedWeek,
        selectedWeekDate: wVal,
        isGenuineRealWeek: true,
        isOfflineCopy: true,
        cheatSheet: bundleData.cheatSheet
      };
      const record = { data: singleWeekPayload, savedAt: now };
      const specificKey = `${key}:${wVal || 'default'}`;
      const parity = resolveWeekParity(wVal, bundleData.availableWeeks);
      const parityKey = `${key}:parity:${parity}`;

      offlineEntityKeysSet.add(specificKey);
      offlineEntityKeysSet.add(parityKey);
      offlineEntityKeysSet.add(`${key}:latest`);
      offlineEntityMemMap.set(specificKey, record);
      offlineEntityMemMap.set(parityKey, record);
      offlineEntityMemMap.set(`${key}:latest`, record);

      idbBatch.push([specificKey, record], [parityKey, record]);
      if (wData.isCurrentWeek) {
        idbBatch.push([`${key}:latest`, record]);
      }
    }

    if (idbBatch.length > 0) {
      idbPutBatch('entities', idbBatch);
    }

    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.open(APP_CACHE_NAME).then(cache => {
        for (const [wVal, wData] of Object.entries(weeksMap)) {
          if (!wData || !Array.isArray(wData.days)) continue;
          const targetUrl = `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(wVal)}`;
          const singleWeekPayload = {
            entityType: bundleData.entityType || type,
            name: bundleData.name || name,
            shortName: bundleData.shortName || name,
            fullName: bundleData.fullName || name,
            regalia: bundleData.regalia || '',
            department: bundleData.department || '',
            faculty: bundleData.faculty || '',
            facultyCode: bundleData.facultyCode || '',
            rooms: bundleData.rooms || [],
            lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
            nowStatus: bundleData.nowStatus,
            days: wData.days,
            isCurrentWeek: Boolean(wData.isCurrentWeek),
            availableWeeks: bundleData.availableWeeks,
            selectedWeek: wData.selectedWeek,
            selectedWeekDate: wVal,
            isGenuineRealWeek: true,
            cheatSheet: bundleData.cheatSheet
          };
          const fakeResp = new Response(JSON.stringify(singleWeekPayload), {
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
          cache.put(targetUrl, fakeResp).catch(() => {});
        }
      }).catch(() => {});
    }
  }

  saveEntityScheduleToOfflineStorage(type, name, '', bundleData);
}

function hydrateOfflinePayloadForWeek(parsed, weekDate, isExact) {
  if (!parsed || !parsed.data) return null;
  if (isExact) {
    return {
      ...parsed.data,
      isOfflineCopy: !navigator.onLine,
      isGenuineRealWeek: true
    };
  }
  const adaptedDays = adaptScheduleDaysToTargetMonday(parsed.data.days, weekDate);
  return {
    ...parsed.data,
    days: adaptedDays,
    selectedWeekDate: weekDate,
    isOfflineCopy: true,
    isParityAdapted: true
  };
}

export function getEntityScheduleFromOfflineStorage(type, name, weekDate) {
  try {
    const key = `${type}:${name}`;
    const specificKey = `${key}:${weekDate || 'default'}`;
    const targetParity = resolveWeekParity(weekDate);
    const parityKey = `${key}:parity:${targetParity}`;
    const latestKey = `${key}:latest`;

    const memExact = offlineEntityMemMap.get(specificKey);
    if (memExact) return hydrateOfflinePayloadForWeek(memExact, weekDate, true);
    const exactRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`);
    if (exactRaw) {
      const parsed = JSON.parse(exactRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, true);
    }

    const memParity = offlineEntityMemMap.get(parityKey);
    if (memParity) return hydrateOfflinePayloadForWeek(memParity, weekDate, false);
    const parityRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`);
    if (parityRaw) {
      const parsed = JSON.parse(parityRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, false);
    }

    const memLatest = offlineEntityMemMap.get(latestKey);
    if (memLatest) return hydrateOfflinePayloadForWeek(memLatest, weekDate, false);
    const latestRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`);
    if (latestRaw) {
      const parsed = JSON.parse(latestRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, false);
    }
    return null;
  } catch (e) {
    return null;
  }
}

export async function getEntityScheduleFromOfflineStorageAsync(type, name, weekDate) {
  const syncRes = getEntityScheduleFromOfflineStorage(type, name, weekDate);
  if (syncRes) return syncRes;

  const key = `${type}:${name}`;
  const specificKey = `${key}:${weekDate || 'default'}`;
  const targetParity = resolveWeekParity(weekDate);
  const parityKey = `${key}:parity:${targetParity}`;
  const latestKey = `${key}:latest`;

  const exact = await idbGetOne('entities', specificKey);
  if (exact && exact.data) {
    offlineEntityMemMap.set(specificKey, exact);
    return hydrateOfflinePayloadForWeek(exact, weekDate, true);
  }
  const parity = await idbGetOne('entities', parityKey);
  if (parity && parity.data) {
    offlineEntityMemMap.set(parityKey, parity);
    return hydrateOfflinePayloadForWeek(parity, weekDate, false);
  }
  const latest = await idbGetOne('entities', latestKey);
  if (latest && latest.data) {
    offlineEntityMemMap.set(latestKey, latest);
    return hydrateOfflinePayloadForWeek(latest, weekDate, false);
  }
  return null;
}

export function isEntityScheduleDownloadedOffline(type, name, weekDate) {
  try {
    if (!type || !name) return false;
    const key = `${type}:${name}`;
    const specificKey = `${key}:${weekDate || 'default'}`;
    const targetParity = resolveWeekParity(weekDate);
    const parityKey = `${key}:parity:${targetParity}`;
    const latestKey = `${key}:latest`;
    if (
      offlineEntityKeysSet.has(specificKey) ||
      offlineEntityKeysSet.has(parityKey) ||
      offlineEntityKeysSet.has(latestKey)
    ) {
      return true;
    }
    return Boolean(
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`) ||
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`) ||
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`)
    );
  } catch (e) {
    return false;
  }
}

export function refreshOfflineBadgesInPlace() {
  const showChip = isOfflineModeActive();

  const schedToolbarActions = document.querySelector('#schedule-view .schedule-table-toolbar .schedule-toolbar-actions');
  let schedChip = document.getElementById('schedule-offline-chip');
  if (!showChip) {
    if (schedChip) schedChip.remove();
  } else if (schedToolbarActions && appState.currentEntityData) {
    const t = appState.currentEntityData.entityType || appState.currentEntitySchedule?.type || '';
    const n = appState.currentEntityData.name || appState.currentEntitySchedule?.name || '';
    const saved = isEntityScheduleDownloadedOffline(t, n, appState.selectedScheduleWeekDate);
    if (!schedChip) {
      schedChip = document.createElement('button');
      schedChip.type = 'button';
      schedChip.id = 'schedule-offline-chip';
      schedChip.className = `schedule-offline-chip ${saved ? 'synced' : 'not-saved'}`;
      schedChip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (schedChip.classList.contains('not-saved') && !schedChip.classList.contains('syncing')) {
          const curT = appState.currentEntityData?.entityType || appState.currentEntitySchedule?.type || '';
          const curN = appState.currentEntityData?.name || appState.currentEntitySchedule?.name || '';
          handleOfflineChipClickForEntity(schedChip, curT, curN, appState.selectedScheduleWeekDate);
        }
      });
      schedToolbarActions.insertBefore(schedChip, schedToolbarActions.firstChild);
    }
    if (!schedChip.classList.contains('syncing')) {
      schedChip.classList.toggle('synced', saved);
      schedChip.classList.toggle('not-saved', !saved);
      schedChip.title = saved ? 'Расписание сохранено офлайн' : 'Не сохранено офлайн — нажмите, чтобы скачать';
      schedChip.setAttribute('aria-label', schedChip.title);
      schedChip.innerHTML = `<i class="mdi ${saved ? 'mdi-cloud-outline' : 'mdi-cloud-off-outline'}"></i>`;
    }
  }

  const roomToolbarActions = document.querySelector('#panel .room-schedule-toolbar .schedule-toolbar-actions');
  let roomChip = document.getElementById('room-offline-chip');
  if (!showChip) {
    if (roomChip) roomChip.remove();
  } else if (roomToolbarActions && appState.currentRoomPanelId && appState.panelMode === 'room') {
    const saved = isRoomScheduleCachedOffline(appState.currentRoomPanelId, appState.selectedRoomWeekDate);
    if (!roomChip) {
      roomChip = document.createElement('button');
      roomChip.type = 'button';
      roomChip.id = 'room-offline-chip';
      roomChip.className = `schedule-offline-chip ${saved ? 'synced' : 'not-saved'}`;
      roomChip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (roomChip.classList.contains('not-saved') && !roomChip.classList.contains('syncing') && appState.currentRoomPanelId) {
          onRoomClick(appState.currentRoomPanelId, { pushHistory: false, forceReload: true });
        }
      });
      roomToolbarActions.insertBefore(roomChip, roomToolbarActions.firstChild);
    }
    if (!roomChip.classList.contains('syncing')) {
      roomChip.classList.toggle('synced', saved);
      roomChip.classList.toggle('not-saved', !saved);
      roomChip.title = saved ? 'Расписание сохранено офлайн' : 'Не сохранено офлайн — нажмите, чтобы скачать';
      roomChip.setAttribute('aria-label', roomChip.title);
      roomChip.innerHTML = `<i class="mdi ${saved ? 'mdi-cloud-outline' : 'mdi-cloud-off-outline'}"></i>`;
    }
  }
}

export function buildMissingEntitySchedulePlaceholder(type, name, weekDate = '') {
  let meta = {
    entityType: type,
    name,
    shortName: name,
    fullName: type === 'group' ? `Группа ${name}` : (type === 'classroom' ? `Аудитория ${name}` : name),
    regalia: '',
    department: '',
    faculty: '',
    facultyCode: ''
  };
  if (type === 'group') {
    const g = (appState.scheduleDirectory.groups || []).find(x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase());
    if (g) {
      meta.name = g.name;
      meta.faculty = g.faculty || '';
      meta.facultyCode = g.facultyCode || '';
    }
  } else if (type === 'lecturer') {
    const l = (appState.scheduleDirectory.lecturers || []).find(
      x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase() ||
           String(x.fullName || '').toLowerCase() === String(name || '').toLowerCase()
    );
    if (l) {
      meta.name = l.name;
      meta.shortName = l.shortName || l.name;
      meta.fullName = l.fullName || l.name;
      meta.regalia = l.regalia || '';
      meta.department = l.department || '';
    }
  } else if (type === 'classroom') {
    const c = (appState.scheduleDirectory.classrooms || []).find(
      x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase() ||
           String(x.shortName || '').toLowerCase() === String(name || '').toLowerCase()
    );
    if (c) {
      meta.name = c.name;
      meta.shortName = c.shortName || c.name;
      meta.fullName = c.fullName || `Аудитория ${c.name}`;
      meta.regalia = `${c.floor != null ? c.floor + ' этаж · ' : ''}${c.buildingName || 'Главный корпус'}`;
    }
  }
  return {
    ...meta,
    rooms: [],
    lessonsCount: 0,
    days: [],
    empty: true,
    missingOffline: isOfflineModeActive(),
    availableWeeks: appState.availableScheduleWeeks.length > 0 ? appState.availableScheduleWeeks : undefined,
    selectedWeekDate: weekDate,
    isOfflineCopy: true
  };
}

export async function handleOfflineChipClickForEntity(btn, type, name, weekDate) {
  if (!btn || !type || !name) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Нет подключения к сети для скачивания расписания');
    return;
  }
  btn.classList.add('syncing');
  btn.innerHTML = '<i class="mdi mdi-loading mdi-spin"></i>';
  try {
    const bundleUrl = `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&bundle=1`;
    const res = await fetch(bundleUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data.weeks && typeof data.weeks === 'object') {
      processAndStoreSemesterBundle(type, name, data);
    } else {
      saveEntityScheduleToOfflineStorage(type, name, weekDate, data);
    }

    if (weekDate) {
      try {
        const wRes = await fetch(`/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(weekDate)}`);
        if (wRes.ok) {
          const wData = await wRes.json();
          saveEntityScheduleToOfflineStorage(type, name, weekDate, wData);
          if (appState.currentEntitySchedule && appState.currentEntitySchedule.type === type && appState.currentEntitySchedule.name === name) {
            appState.currentEntityData = wData;
          }
        }
      } catch (err) {}
    } else if (appState.currentEntitySchedule && appState.currentEntitySchedule.type === type && appState.currentEntitySchedule.name === name) {
      appState.currentEntityData = data;
    }

    renderScheduleWorkspace();
    showToast('Расписание сохранено для офлайн-доступа');
    haptic('success');
  } catch (e) {
    btn.classList.remove('syncing');
    btn.innerHTML = '<i class="mdi mdi-cloud-off-outline"></i>';
    showToast('Не удалось скачать расписание — проверьте подключение');
    haptic('error');
  }
}

export async function handleOfflineChipClickForRoom(btn, roomId, isoDate, title, header, descriptionBlock) {
  const meta = appState.roomsMeta[roomId];
  if (!btn || !meta || !meta.building || !meta.classroom) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Нет подключения к сети для скачивания расписания');
    return;
  }
  btn.classList.add('syncing');
  btn.innerHTML = '<i class="mdi mdi-loading mdi-spin"></i>';
  try {
    const targetIso = isoDate || getDefaultWeekMondayISO();
    const url = `/api/schedule?building=${encodeURIComponent(meta.building)}&classroom=${encodeURIComponent(meta.classroom)}&date=${encodeURIComponent(targetIso)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const data = parseSchedule(html);
    saveRoomScheduleToOfflineStorage(roomId, targetIso, html, data);

    const shortName = getRoomScheduleShortName(meta) || meta.classroom;
    if (shortName) {
      try {
        const bRes = await fetch(`/api/entity-schedule?type=classroom&name=${encodeURIComponent(shortName)}&bundle=1`);
        if (bRes.ok) {
          const bData = await bRes.json();
          processAndStoreSemesterBundle('classroom', shortName, bData);
        }
      } catch (err) {}
    }

    const panel = document.getElementById('panel');
    if (panel && appState.currentRoomPanelId === roomId && appState.panelMode === 'room') {
      renderSchedule(panel, title, data, header, descriptionBlock, roomId, targetIso);
    } else {
      refreshOfflineBadgesInPlace();
    }
    showToast('Расписание аудитории сохранено офлайн');
    haptic('success');
  } catch (e) {
    btn.classList.remove('syncing');
    btn.innerHTML = '<i class="mdi mdi-cloud-off-outline"></i>';
    showToast('Не удалось скачать расписание аудитории');
    haptic('error');
  }
}

function getDefaultWeekMondayISO() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const shift = today.getDay() === 0 ? -6 : 1 - today.getDay();
  monday.setDate(today.getDate() + shift);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

async function storeUniversityOfflineBundleInIDB(bundle) {
  if (!bundle || typeof bundle !== 'object') return;
  const weeksList = Array.isArray(bundle.availableWeeks) && bundle.availableWeeks.length > 0
    ? bundle.availableWeeks
    : appState.availableScheduleWeeks;
  if (weeksList.length > 0 && appState.availableScheduleWeeks.length === 0) {
    appState.availableScheduleWeeks = weeksList;
  }

  const now = Date.now();
  const roomEntries = [];
  if (bundle.rooms && typeof bundle.rooms === 'object') {
    for (const [roomId, rEntry] of Object.entries(bundle.rooms)) {
      if (!rEntry || !Array.isArray(rEntry.days)) continue;
      const iso = rEntry.isoDate || bundle.defaultWeek || '';
      const payload = { days: rEntry.days, empty: Boolean(rEntry.empty), isoDate: iso, savedAt: now };
      const k1 = `${roomId}:${iso || 'default'}`;
      const k2 = `${roomId}:latest`;
      offlineRoomKeysSet.add(k1);
      offlineRoomKeysSet.add(k2);
      offlineRoomMemMap.set(k1, payload);
      offlineRoomMemMap.set(k2, payload);
      roomEntries.push([k1, payload], [k2, payload]);
    }
  }

  const entityEntries = [];
  if (bundle.entities && typeof bundle.entities === 'object') {
    for (const [eKey, eBucket] of Object.entries(bundle.entities)) {
      if (!eBucket || !eBucket.weeks) continue;
      const meta = eBucket.meta || {};
      const firstColon = eKey.indexOf(':');
      const eType = meta.entityType || (firstColon > 0 ? eKey.slice(0, firstColon) : '');
      const eName = meta.name || (firstColon > 0 ? eKey.slice(firstColon + 1) : '');
      if (!eType || !eName) continue;

      for (const [wVal, wData] of Object.entries(eBucket.weeks)) {
        if (!wData || !Array.isArray(wData.days)) continue;
        const singleWeekPayload = {
          entityType: eType,
          name: eName,
          shortName: meta.shortName || eName,
          fullName: meta.fullName || eName,
          regalia: meta.regalia || '',
          department: meta.department || '',
          faculty: meta.faculty || '',
          facultyCode: meta.facultyCode || '',
          rooms: meta.rooms || [],
          lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
          days: wData.days,
          empty: Boolean(wData.empty),
          isCurrentWeek: Boolean(wData.isCurrentWeek),
          availableWeeks: weeksList,
          selectedWeekDate: wVal,
          isGenuineRealWeek: true,
          isOfflineCopy: true
        };
        const record = { data: singleWeekPayload, savedAt: now };
        const specificKey = `${eType}:${eName}:${wVal}`;
        const parity = resolveWeekParity(wVal, weeksList);
        const parityKey = `${eType}:${eName}:parity:${parity}`;
        const latestKey = `${eType}:${eName}:latest`;

        offlineEntityKeysSet.add(specificKey);
        offlineEntityKeysSet.add(parityKey);
        offlineEntityKeysSet.add(latestKey);
        offlineEntityMemMap.set(specificKey, record);
        offlineEntityMemMap.set(parityKey, record);

        entityEntries.push([specificKey, record], [parityKey, record]);
        if (wData.isCurrentWeek || !offlineEntityMemMap.has(latestKey)) {
          offlineEntityMemMap.set(latestKey, record);
          entityEntries.push([latestKey, record]);
        }
      }
    }
  }

  // Записываем батчами в IndexedDB (быстро и без перегрузки UI)
  const CHUNK = 400;
  for (let i = 0; i < roomEntries.length; i += CHUNK) {
    await idbPutBatch('rooms', roomEntries.slice(i, i + CHUNK));
  }
  for (let i = 0; i < entityEntries.length; i += CHUNK) {
    await idbPutBatch('entities', entityEntries.slice(i, i + CHUNK));
  }
  refreshOfflineBadgesInPlace();
}

let isSchedulePrecacheRunning = false;
let universitySyncFollowupTimer = null;

export async function precacheUserScheduleInBackground() {
  if (isSchedulePrecacheRunning) return;
  if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  isSchedulePrecacheRunning = true;

  try {
    await initOfflineScheduleDB();

    // 1. Приоритетные расписания пользователя (полный семестр 17 недель)
    const priorityTargets = [];
    const targetName = (appState.userProfile.targetName || '').trim();
    const role = appState.userProfile.role || 'student';
    if (targetName) {
      priorityTargets.push({ type: role === 'lecturer' ? 'lecturer' : 'group', name: targetName });
    }
    if (appState.userProfile.telegramLinked && Array.isArray(appState.userProfile.favorites)) {
      for (const fav of appState.userProfile.favorites.slice(0, 4)) {
        const [fType, fName] = String(fav).split(':');
        if (fType && fName && !priorityTargets.some(t => t.type === fType && t.name === fName)) {
          priorityTargets.push({ type: fType, name: fName });
        }
      }
    }

    for (const target of priorityTargets) {
      try {
        const res = await fetch(`/api/entity-schedule?type=${encodeURIComponent(target.type)}&name=${encodeURIComponent(target.name)}&bundle=1`, { priority: 'low' });
        if (res.ok) {
          const data = await res.json();
          processAndStoreSemesterBundle(target.type, target.name, data);
        }
      } catch (e) {}
    }

    // 2. Загрузка полного сжатого пакета расписаний ВСЕГО вуза (группы, преподаватели, аудитории)
    try {
      const bundleRes = await fetch('/api/offline-university-bundle', { priority: 'low' });
      if (bundleRes.ok) {
        const bundle = await bundleRes.json();
        await storeUniversityOfflineBundleInIDB(bundle);

        if (bundle.serverSync && !bundle.serverSync.complete && !isManualOfflineMode() && typeof navigator !== 'undefined' && navigator.onLine) {
          if (universitySyncFollowupTimer) clearTimeout(universitySyncFollowupTimer);
          universitySyncFollowupTimer = setTimeout(() => {
            precacheUserScheduleInBackground();
          }, 22000);
        } else {
          await syncRemainingDirectoryEntitiesInBackground();
        }
      }
    } catch (e) {}
  } catch (e) {
    // ignore
  } finally {
    isSchedulePrecacheRunning = false;
  }
}

async function syncRemainingDirectoryEntitiesInBackground() {
  if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const missing = [];
  for (const g of (appState.scheduleDirectory.groups || [])) {
    if (g?.name && !isEntityScheduleDownloadedOffline('group', g.name, '')) {
      missing.push({ type: 'group', name: g.name });
    }
  }
  for (const l of (appState.scheduleDirectory.lecturers || [])) {
    if (l?.name && !isEntityScheduleDownloadedOffline('lecturer', l.name, '')) {
      missing.push({ type: 'lecturer', name: l.name });
    }
  }
  for (const c of (appState.scheduleDirectory.classrooms || [])) {
    const cName = c?.name || c?.shortName;
    if (cName && !isEntityScheduleDownloadedOffline('classroom', cName, '')) {
      missing.push({ type: 'classroom', name: cName });
    }
  }
  if (missing.length === 0) return;

  const BATCH = 4;
  for (let i = 0; i < missing.length; i += BATCH) {
    if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) break;
    const chunk = missing.slice(i, i + BATCH);
    await Promise.all(chunk.map(async (item) => {
      try {
        const res = await fetch(`/api/entity-schedule?type=${encodeURIComponent(item.type)}&name=${encodeURIComponent(item.name)}&bundle=1`, { priority: 'low' });
        if (res.ok) {
          const data = await res.json();
          if (data.weeks && typeof data.weeks === 'object') {
            processAndStoreSemesterBundle(item.type, item.name, data);
          } else {
            saveEntityScheduleToOfflineStorage(item.type, item.name, '', data);
          }
        }
      } catch (e) {}
    }));
    refreshOfflineBadgesInPlace();
    if (i + BATCH < missing.length) {
      await new Promise(r => setTimeout(r, 150));
    }
  }
}

