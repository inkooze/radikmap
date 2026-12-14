import { LESSON_TYPES, formatFacultyFullName } from './config.js';
import { haptic } from './telegram.js';
import { buildCleanShareUrl, escapeHtml, showToast, triggerSmartShare } from './utils.js';
import { appState } from './state.js';
import { navigateToRoom, scheduleLabelRefresh } from './map.js';
import {
  closeRoomPanel,
  closeSearchDropdown,
  closeUserDropdown,
  syncMobileMapViewportWithSheet,
  syncModeUI,
  updatePanelHandle
} from './panel.js';
import { recordNavState } from './history.js';
import {
  clearWeakNetworkSignal,
  isManualOfflineMode,
  isOfflineModeActive,
  markWeakNetworkSignal,
  syncUserProfileToServer
} from './profile.js';
import { computeClientEntityNowStatus } from './room-panel.js';
import {
  attachEntityInlineLinks,
  buildWeeklyScheduleTableHtml,
  resolveCurrentWeekValue,
  scrollScheduleTableToToday,
  stripCurrentWeekTag
} from './schedule-parser.js';
import {
  buildEntityScheduleFromCampusCache,
  buildMissingEntitySchedulePlaceholder,
  getEntityScheduleFromOfflineStorage,
  getEntityScheduleFromOfflineStorageAsync,
  handleOfflineChipClickForEntity,
  isEntityScheduleDownloadedOffline,
  processAndStoreSemesterBundle,
  refreshOfflineBadgesInPlace,
  saveEntityScheduleToOfflineStorage
} from './schedule-offline.js';
import { DOWNLOAD_SVG_ICON, exportCheatSheetToPng, exportScheduleToPng } from './schedule-export.js';
import { closeRoutePanel } from './routing.js';
import { closeAiPanel } from './ai-panel.js';
import { attachLessonNoteListeners, requireTelegramAuthPrompt } from './community.js';

// ================ ПОЛНОЭКРАННЫЙ РАЗДЕЛ РАСПИСАНИЯ (ГРУППЫ И ПРЕПОДАВАТЕЛИ) ================

function mergeClientAvailableWeeks(currentWeeks = [], incomingWeeks = []) {
  const byVal = new Map();
  const scoreLabel = (raw) => {
    const s = String(raw || '').toLowerCase();
    let sc = 0;
    if (s.includes('числ') || s.includes('знам')) sc += 4;
    if (/\d{2}\.\d{2}\.\d{4}/.test(s)) sc += 2;
    if (s.trim()) sc += 1;
    return sc;
  };
  for (const list of [currentWeeks, incomingWeeks]) {
    if (!Array.isArray(list)) continue;
    for (const w of list) {
      if (!w || !w.value) continue;
      const prev = byVal.get(w.value);
      if (!prev) {
        byVal.set(w.value, { ...w });
      } else {
        const nextRich = scoreLabel(w.rawLabel || w.label);
        const prevRich = scoreLabel(prev.rawLabel || prev.label);
        if (nextRich > prevRich) {
          byVal.set(w.value, { ...prev, ...w });
        } else {
          if (w.selected) prev.selected = true;
          if (w.isDefault) prev.isDefault = true;
          if (w.isCurrent) prev.isCurrent = true;
        }
      }
    }
  }
  return [...byVal.values()].sort((a, b) => String(a.value).localeCompare(String(b.value)));
}

export async function loadScheduleDirectory() {
  try {
    const res = await fetch('/api/schedule-directory');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    appState.scheduleDirectory = {
      ready: Boolean(data.ready),
      groups: data.groups || [],
      lecturers: data.lecturers || [],
      classrooms: data.classrooms || []
    };
    try {
      localStorage.setItem('radikmap_offline_directory', JSON.stringify(appState.scheduleDirectory));
    } catch (e) {}
    if (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0) {
      appState.availableScheduleWeeks = mergeClientAvailableWeeks(appState.availableScheduleWeeks, data.availableWeeks);
    }
  } catch (e) {
    try {
      const saved = localStorage.getItem('radikmap_offline_directory');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.groups)) {
          appState.scheduleDirectory = parsed;
        }
      }
    } catch (err) {}
    console.warn('[schedule-directory offline fallback]', e.message);
  }
}

function updateScheduleURL({ push = false } = {}) {
  if (appState.isPoppingState) return;
  const url = new URL(location);
  if (appState.scheduleViewOpen) {
    url.searchParams.set('view', 'schedule');
    url.searchParams.delete('room');
    if (appState.currentEntitySchedule && appState.currentEntitySchedule.type && appState.currentEntitySchedule.name) {
      url.searchParams.set('type', appState.currentEntitySchedule.type);
      url.searchParams.set('name', appState.currentEntitySchedule.name);
    } else {
      url.searchParams.delete('type');
      url.searchParams.delete('name');
    }
  } else {
    url.searchParams.delete('view');
    url.searchParams.delete('type');
    url.searchParams.delete('name');
  }
  const currentUrl = location.pathname + location.search;
  const newUrl = url.pathname + url.search;
  if (currentUrl === newUrl) return;
  if (push) history.pushState({}, '', url);
  else history.replaceState({}, '', url);
}

export function closeScheduleView({ updateHistory = true } = {}) {
  const view = document.getElementById('schedule-view');
  if (!view) return;
  appState.scheduleViewOpen = false;
  view.classList.remove('open');
  view.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('schedule-view-active', 'schedule-is-open');
  if (updateHistory) updateScheduleURL({ push: false });
  updatePanelHandle();
  syncModeUI();
  recordNavState();
  setTimeout(() => {
    if (!appState.scheduleViewOpen) view.classList.add('hidden');
    syncMobileMapViewportWithSheet();
    appState.map.invalidateSize({ animate: false });
    scheduleLabelRefresh();
  }, 380);
}

export async function openScheduleDirectory(tab = null, { forceOpen = false, fromDeepLink = false } = {}) {
  if (appState.scheduleViewOpen && !tab && !forceOpen) {
    closeScheduleView();
    return;
  }

  closeUserDropdown();
  closeSearchDropdown();
  if (appState.panelMode === 'room') closeRoomPanel();
  else if (appState.panelMode === 'route') closeRoutePanel();
  else if (appState.panelMode === 'ai') closeAiPanel();

  if (tab) appState.directoryActiveTab = tab;
  appState.scheduleViewOpen = true;
  appState.scheduleMobileStep = 'list';
  document.body.classList.add('schedule-view-active', 'schedule-is-open');

  const view = document.getElementById('schedule-view');
  if (view) {
    view.setAttribute('aria-hidden', 'false');
    view.classList.remove('hidden');
    requestAnimationFrame(() => view.classList.add('open'));
  }

  updatePanelHandle();
  syncModeUI();
  recordNavState();

  if (!appState.scheduleDirectory.ready || (appState.scheduleDirectory.groups.length === 0 && appState.scheduleDirectory.lecturers.length === 0)) {
    renderScheduleWorkspace();
    await loadScheduleDirectory();
  }

  if (!appState.currentEntitySchedule) {
    if (appState.userProfile.targetName) {
      const entityType = appState.userProfile.role === 'lecturer' ? 'lecturer' : 'group';
      await selectScheduleEntity(entityType, appState.userProfile.targetName, { switchMobileToDetail: Boolean(fromDeepLink) });
      return;
    }
    if (window.innerWidth > 768) {
      const favFirst = isFavoritesAllowed() && Array.isArray(appState.userProfile.favorites) ? appState.userProfile.favorites[0] : '';
      if (favFirst && favFirst.includes(':')) {
        const [fType, ...fRest] = favFirst.split(':');
        const fName = fRest.join(':');
        if ((fType === 'group' || fType === 'lecturer') && fName) {
          await selectScheduleEntity(fType, fName, { switchMobileToDetail: false });
          return;
        }
      }
      if (appState.scheduleDirectory.groups.length > 0) {
        const preferred = appState.scheduleDirectory.groups.find(g => g.name === '546')
          || appState.scheduleDirectory.groups.find(g => g.name === '445')
          || appState.scheduleDirectory.groups[0];
        await selectScheduleEntity('group', preferred.name, { switchMobileToDetail: false });
        return;
      }
    }
  }

  updateScheduleURL({ push: false });
  renderScheduleWorkspace();
}

export async function openEntitySchedule(type, name) {
  closeUserDropdown();
  closeSearchDropdown();
  if (appState.panelMode === 'room') closeRoomPanel();
  else if (appState.panelMode === 'route') closeRoutePanel();
  else if (appState.panelMode === 'ai') closeAiPanel();

  appState.scheduleViewOpen = true;
  appState.scheduleMobileStep = 'detail';
  appState.directoryActiveTab = type === 'group' ? 'groups' : 'lecturers';
  document.body.classList.add('schedule-view-active', 'schedule-is-open');

  const view = document.getElementById('schedule-view');
  if (view) {
    view.setAttribute('aria-hidden', 'false');
    view.classList.remove('hidden');
    requestAnimationFrame(() => view.classList.add('open'));
  }

  updatePanelHandle();
  syncModeUI();

  if (!appState.scheduleDirectory.ready || (appState.scheduleDirectory.groups.length === 0 && appState.scheduleDirectory.lecturers.length === 0)) {
    await loadScheduleDirectory();
  }

  await selectScheduleEntity(type, name, { switchMobileToDetail: true });
}

function computeFallbackAcademicParity(dateRef = new Date()) {
  const ref = new Date(dateRef.getFullYear(), dateRef.getMonth(), dateRef.getDate(), 12, 0, 0);
  const year = ref.getMonth() >= 8 ? ref.getFullYear() : ref.getFullYear() - 1;
  const sep1 = new Date(year, 8, 1, 12, 0, 0);
  const sep1Day = sep1.getDay() || 7;
  const firstMonday = new Date(year, 8, 1 - (sep1Day - 1), 12, 0, 0);
  const diffDays = Math.floor((ref - firstMonday) / (1000 * 60 * 60 * 24));
  const weekNumber = Math.max(1, Math.floor(diffDays / 7) + 1);
  return weekNumber % 2 === 1 ? 'числитель' : 'знаменатель';
}

export function getDefaultAcademicWeekDisplay() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diffToMonday);
  const dd = String(mon.getDate()).padStart(2, '0');
  const mm = String(mon.getMonth() + 1).padStart(2, '0');
  const yyyy = mon.getFullYear();
  return `${dd}.${mm}.${yyyy} · ${computeFallbackAcademicParity(mon)}`;
}

export function getCurrentWeekTriggerLabel() {
  let mondayDDMMYYYY = '';
  if (appState.currentEntityData && Array.isArray(appState.currentEntityData.days) && appState.currentEntityData.days[0]?.date) {
    const [yyyy, mm, dd] = String(appState.currentEntityData.days[0].date).split('-');
    if (yyyy && mm && dd) mondayDDMMYYYY = `${dd}.${mm}.${yyyy}`;
  }

  if (appState.availableScheduleWeeks.length > 0) {
    const targetDate = appState.selectedScheduleWeekDate || mondayDDMMYYYY;
    const curVal = resolveCurrentWeekValue(appState.availableScheduleWeeks);
    const found = (targetDate && appState.availableScheduleWeeks.find(w => w.value === targetDate || String(w.label || '').startsWith(targetDate))) ||
                  appState.availableScheduleWeeks.find(w => w.selected) ||
                  (curVal ? appState.availableScheduleWeeks.find(w => w.value === curVal) : null);
    if (found) {
      const raw = String(found.label || found.value || '').trim();
      const m = raw.match(/(\d{2}\.\d{2}\.\d{4})/);
      const datePart = m ? m[1] : raw;
      const lower = raw.toLowerCase();
      let kind = '';
      if (lower.includes('знам')) kind = 'знаменатель';
      else if (lower.includes('числ')) kind = 'числитель';
      return kind ? `${datePart} · ${kind}` : datePart;
    }
  }

  if (mondayDDMMYYYY) {
    const [ddS, mmS, yyS] = mondayDDMMYYYY.split('.');
    const refMon = new Date(Number(yyS), Number(mmS) - 1, Number(ddS), 12, 0, 0);
    const fallbackParity = Number.isFinite(refMon.getTime()) ? computeFallbackAcademicParity(refMon) : computeFallbackAcademicParity();
    return `${mondayDDMMYYYY} · ${fallbackParity}`;
  }
  return getDefaultAcademicWeekDisplay();
}


export async function selectScheduleEntity(type, name, { switchMobileToDetail = true, weekDate = appState.selectedScheduleWeekDate } = {}) {
  const reqToken = (appState.scheduleEntityRequestToken = (appState.scheduleEntityRequestToken || 0) + 1);
  appState.currentEntitySchedule = { type, name };
  appState.scheduleDayFilter = 'all';
  if (switchMobileToDetail) appState.scheduleMobileStep = 'detail';
  appState.entityError = null;

  // 1. Моментальная подача из локального хранилища (память / localStorage / IndexedDB) или кэша кампуса
  const cachedOffline = getEntityScheduleFromOfflineStorage(type, name, weekDate) ||
                         (await getEntityScheduleFromOfflineStorageAsync(type, name, weekDate)) ||
                         buildEntityScheduleFromCampusCache(type, name, weekDate);
  if (reqToken !== appState.scheduleEntityRequestToken) return;
  if (cachedOffline) {
    appState.currentEntityData = { ...cachedOffline, isOfflineCopy: isOfflineModeActive() };
    appState.entityLoading = false;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
    // Если включён офлайн-режим (вручную, без интернета или при слабом сигнале), сразу выходим с готовым расписанием
    if (isOfflineModeActive()) {
      return;
    }
  } else if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    appState.currentEntityData = buildMissingEntitySchedulePlaceholder(type, name, weekDate);
    appState.entityLoading = false;
    appState.entityError = null;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
    return;
  } else {
    appState.entityLoading = true;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
  }

  try {
    const isExplicitWeek = Boolean(weekDate);
    const apiUrl = isExplicitWeek
      ? `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(weekDate)}`
      : `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&bundle=1`;

    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(9000) });
    if (reqToken !== appState.scheduleEntityRequestToken) return;
    if (!res.ok) throw new Error('Расписание не найдено');
    const data = await res.json();
    if (reqToken !== appState.scheduleEntityRequestToken) return;
    clearWeakNetworkSignal();

    appState.currentEntityData = data;
    appState.currentEntitySchedule = { type: data.entityType || type, name: data.name || name };
    const entityKey = `${appState.currentEntitySchedule.type}:${appState.currentEntitySchedule.name}`;

    if (Array.isArray(data.currentWeekDays) && data.currentWeekDays.length > 0) {
      appState.currentWeekStatusByEntityKey.set(entityKey, data.currentWeekDays);
    } else if (data.isCurrentWeek !== false && Array.isArray(data.days) && data.days.length > 0) {
      appState.currentWeekStatusByEntityKey.set(entityKey, data.days);
    }
    if (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0) {
      appState.availableScheduleWeeks = mergeClientAvailableWeeks(appState.availableScheduleWeeks, data.availableWeeks);
    }
    if (data.selectedWeek && data.selectedWeek.value) {
      appState.selectedScheduleWeekDate = data.selectedWeek.value;
    } else if (data.selectedWeekDate) {
      appState.selectedScheduleWeekDate = data.selectedWeekDate;
    }

    const effectiveWeekForSave = weekDate || appState.selectedScheduleWeekDate;
    if (data.weeks && typeof data.weeks === 'object') {
      processAndStoreSemesterBundle(appState.currentEntitySchedule.type, appState.currentEntitySchedule.name, data);
      if (type !== appState.currentEntitySchedule.type || name !== appState.currentEntitySchedule.name) {
        processAndStoreSemesterBundle(type, name, data);
      }
    } else {
      saveEntityScheduleToOfflineStorage(appState.currentEntitySchedule.type, appState.currentEntitySchedule.name, effectiveWeekForSave, data);
      if (type !== appState.currentEntitySchedule.type || name !== appState.currentEntitySchedule.name) {
        saveEntityScheduleToOfflineStorage(type, name, effectiveWeekForSave, data);
      }
      fetch(`/api/entity-schedule?type=${encodeURIComponent(appState.currentEntitySchedule.type)}&name=${encodeURIComponent(appState.currentEntitySchedule.name)}&bundle=1`, { priority: 'low' })
        .then(r => r.ok ? r.json() : null)
        .then(bData => {
          if (bData) {
            processAndStoreSemesterBundle(appState.currentEntitySchedule.type, appState.currentEntitySchedule.name, bData);
            refreshOfflineBadgesInPlace();
          }
        })
        .catch(() => {});
    }

    if (!appState.userProfile.recentViews || typeof appState.userProfile.recentViews !== 'object') {
      appState.userProfile.recentViews = {};
    }
    const prevEntry = appState.userProfile.recentViews[entityKey];
    const prevCount = (prevEntry && typeof prevEntry === 'object') ? (Number(prevEntry.count) || 0) : (Number(prevEntry) ? 1 : 0);
    appState.userProfile.recentViews[entityKey] = {
      count: prevCount + 1,
      lastViewedAt: Date.now()
    };
    syncUserProfileToServer({ recentViews: appState.userProfile.recentViews });
    appState.entityLoading = false;
    appState.entityError = null;
    renderScheduleWorkspace();
    haptic('success');
  } catch (e) {
    markWeakNetworkSignal();
    const fallback = getEntityScheduleFromOfflineStorage(type, name, weekDate) ||
                     (await getEntityScheduleFromOfflineStorageAsync(type, name, weekDate)) ||
                     buildEntityScheduleFromCampusCache(type, name, weekDate);
    if (reqToken !== appState.scheduleEntityRequestToken) return;
    if (fallback) {
      appState.currentEntityData = { ...fallback, isOfflineCopy: true };
      appState.entityLoading = false;
      appState.entityError = null;
      renderScheduleWorkspace();
      showToast('Загружено из офлайн-базы расписания РГРТУ');
    } else {
      appState.currentEntityData = buildMissingEntitySchedulePlaceholder(type, name, weekDate);
      appState.entityLoading = false;
      appState.entityError = null;
      renderScheduleWorkspace();
    }
  }
}

function isFavoritesAllowed() {
  return Boolean(
    appState.userProfile &&
    (appState.userProfile.telegramLinked || appState.userProfile.isTelegramLinked || appState.userProfile.telegramId)
  );
}

function toggleScheduleFavorite(entityType, entityName) {
  if (!isFavoritesAllowed()) {
    requireTelegramAuthPrompt('избранного');
    return;
  }
  const key = `${entityType}:${entityName}`;
  const favs = Array.isArray(appState.userProfile.favorites) ? [...appState.userProfile.favorites] : [];
  const idx = favs.indexOf(key);
  if (idx >= 0) {
    favs.splice(idx, 1);
  } else {
    favs.unshift(key);
  }
  appState.userProfile.favorites = favs;
  syncUserProfileToServer({ favorites: favs });
  const view = document.getElementById('schedule-view');
  if (view) updateScheduleSidebarListInPlace(view);
}

function buildScheduleSidebarData() {
  const q = appState.directoryFilterQuery.toLowerCase().replace(/ё/g, 'е').trim();
  const canFavorite = isFavoritesAllowed();
  const favSet = canFavorite && Array.isArray(appState.userProfile.favorites)
    ? new Set(appState.userProfile.favorites)
    : new Set();
  const recentMap = (appState.userProfile.recentViews && typeof appState.userProfile.recentViews === 'object')
    ? appState.userProfile.recentViews
    : {};

  const getRecentScore = (key) => {
    const val = recentMap[key];
    if (!val) return { count: 0, lastViewedAt: 0 };
    if (typeof val === 'number') return { count: 1, lastViewedAt: val };
    return {
      count: Number(val.count) || 0,
      lastViewedAt: Number(val.lastViewedAt) || 0
    };
  };

  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  const matchedGroups = appState.scheduleDirectory.groups
    .filter(g => !q || `${g.name} группа ${g.faculty || ''} ${g.facultyCode || ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(g => ({ ...g, itemType: 'group' }));

  const matchedLecturers = appState.scheduleDirectory.lecturers
    .filter(l => !q || `${l.name} ${l.shortName || ''} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(l => ({ ...l, itemType: 'lecturer' }));

  const matchedClassrooms = (appState.scheduleDirectory.classrooms || [])
    .filter(c => !q || `${c.name} ауд аудитория ${c.fullName || ''} ${c.buildingName || ''} ${c.floor != null ? c.floor + ' этаж' : ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(c => ({ ...c, itemType: 'classroom' }));

  const typeOrder = { group: 0, lecturer: 1, classroom: 2 };
  const getItemLabel = (it) => {
    if (it.itemType === 'group') return it.name;
    if (it.itemType === 'classroom') return it.fullName || `Аудитория ${it.name}`;
    return it.fullName || it.name;
  };

  const unifiedItems = [...matchedGroups, ...matchedLecturers, ...matchedClassrooms].sort((a, b) => {
    const kA = `${a.itemType}:${a.name}`;
    const kB = `${b.itemType}:${b.name}`;

    const fA = favSet.has(kA) ? 1 : 0;
    const fB = favSet.has(kB) ? 1 : 0;
    if (fA !== fB) return fB - fA;

    const rA = getRecentScore(kA);
    const rB = getRecentScore(kB);
    if (rA.count !== rB.count) return rB.count - rA.count;
    if (rA.lastViewedAt !== rB.lastViewedAt) return rB.lastViewedAt - rA.lastViewedAt;

    if (q) {
      const aLabel = getItemLabel(a).toLowerCase().replace(/ё/g, 'е');
      const bLabel = getItemLabel(b).toLowerCase().replace(/ё/g, 'е');
      const aStarts = (aLabel.startsWith(q) || String(a.name || '').toLowerCase().startsWith(q)) ? 1 : 0;
      const bStarts = (bLabel.startsWith(q) || String(b.name || '').toLowerCase().startsWith(q)) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
    }

    if (a.itemType !== b.itemType) {
      return (typeOrder[a.itemType] ?? 9) - (typeOrder[b.itemType] ?? 9);
    }

    return collator.compare(getItemLabel(a), getItemLabel(b));
  });

  let sidebarListHtml = '';

  if (!appState.scheduleDirectory.ready) {
    sidebarListHtml = `<div class="free-warming"><div class="spinner"></div><div>Загружаем справочник расписания…</div></div>`;
  } else if (unifiedItems.length === 0) {
    sidebarListHtml = `<div class="free-panel-empty">Ничего не найдено по запросу «${escapeHtml(appState.directoryFilterQuery)}»</div>`;
  } else {
    sidebarListHtml = unifiedItems.map(item => {
      const itemType = item.itemType;
      const entityKey = `${itemType}:${item.name}`;
      const isFav = favSet.has(entityKey);
      const isActive = appState.currentEntitySchedule &&
        appState.currentEntitySchedule.type === itemType &&
        appState.currentEntitySchedule.name === item.name;
      let titleText = '';
      let subText = '';
      if (itemType === 'group') {
        titleText = `Группа ${item.name}`;
        subText = formatFacultyFullName(item.faculty || item.facultyCode || '');
      } else if (itemType === 'classroom') {
        titleText = item.fullName || `Аудитория ${item.name}`;
        subText = `${item.buildingName || 'Главный корпус'}${item.floor != null ? ' · ' + item.floor + ' этаж' : ''}`;
      } else {
        titleText = item.fullName || item.shortName || item.name;
        subText = item.regalia || '';
      }
      return `
        <div class="sched-dir-item ${isActive ? 'active' : ''}" role="button" tabindex="0" data-entity-type="${itemType}" data-entity-name="${escapeHtml(item.name)}">
          <div class="sched-dir-main">
            <div class="sched-dir-title">${escapeHtml(titleText)}</div>
            ${subText ? `<div class="sched-dir-sub">${escapeHtml(subText)}</div>` : ''}
          </div>
          <div class="sched-dir-right">
            ${canFavorite ? `<button type="button" class="sched-fav-btn ${isFav ? 'active' : ''}" data-fav-type="${itemType}" data-fav-name="${escapeHtml(item.name)}" title="${isFav ? 'Убрать из избранного' : 'В избранное'}" aria-label="Избранное"><i class="mdi ${isFav ? 'mdi-star' : 'mdi-star-outline'}"></i></button>` : ''}
            <i class="mdi mdi-chevron-right sched-dir-arrow"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  return { filteredGroups: matchedGroups, filteredLecturers: matchedLecturers, filteredClassrooms: matchedClassrooms, sidebarListHtml };
}

function attachScheduleSidebarItemListeners(container) {
  if (!container) return;
  container.querySelectorAll('.sched-fav-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleScheduleFavorite(btn.dataset.favType, btn.dataset.favName);
    });
  });
  container.querySelectorAll('.sched-dir-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.sched-fav-btn')) return;
      selectScheduleEntity(item.dataset.entityType, item.dataset.entityName, { switchMobileToDetail: true });
    });
  });
}

// Обновление списка без пересоздания <input id="sched-view-search"> (исправляет сброс цифровой клавиатуры на iOS/iPhone)
export function updateScheduleSidebarListInPlace(view) {
  const { sidebarListHtml } = buildScheduleSidebarData();
  const listEl = view.querySelector('#schedule-sidebar-list');
  if (listEl) {
    listEl.innerHTML = sidebarListHtml;
    attachScheduleSidebarItemListeners(listEl);
  }
  const clearBtn = view.querySelector('#sched-view-clear');
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !appState.directoryFilterQuery);
  }
}


export function renderScheduleWorkspace() {
  const view = document.getElementById('schedule-view');
  if (!view) return;

  view.dataset.mobileStep = appState.scheduleMobileStep;

  const { sidebarListHtml } = buildScheduleSidebarData();
  const mainHtml = renderScheduleMainPane();

  view.innerHTML = `
    <div class="schedule-workspace ${appState.scheduleSidebarCollapsed ? 'sidebar-collapsed' : ''}">
      <div class="schedule-sidebar-wrap">
        <aside class="schedule-sidebar ${appState.scheduleSidebarCollapsed ? 'collapsed' : ''}" id="schedule-sidebar">
          <div class="schedule-sidebar-top">
            <div class="schedule-sidebar-title-row">
              <h2 class="schedule-sidebar-heading">Расписание</h2>
            </div>

            <div class="sched-filter-caption">Можно вводить номер группы, фамилию преподавателя или номер аудитории</div>
            <div class="sched-filter-wrap">
              <i class="mdi mdi-magnify sched-filter-icon"></i>
              <input type="text" class="sched-filter-input" id="sched-view-search"
                     placeholder="Например: 546, Скворцов или 337…"
                     value="${escapeHtml(appState.directoryFilterQuery)}" autocomplete="off">
              <button type="button" class="input-clear-btn ${appState.directoryFilterQuery ? '' : 'hidden'}" id="sched-view-clear" title="Очистить поиск" aria-label="Очистить поиск">
                <i class="mdi mdi-close"></i>
              </button>
            </div>
          </div>

          <div class="schedule-sidebar-list" id="schedule-sidebar-list">
            ${sidebarListHtml}
          </div>
        </aside>
        <button type="button" class="schedule-sidebar-handle" id="schedule-sidebar-handle" title="${appState.scheduleSidebarCollapsed ? 'Развернуть список групп, преподавателей и аудиторий' : 'Свернуть список групп, преподавателей и аудиторий'}">
          <i class="mdi ${appState.scheduleSidebarCollapsed ? 'mdi-chevron-right' : 'mdi-chevron-left'}"></i>
        </button>
      </div>

      <main class="schedule-main" id="schedule-main">
        ${mainHtml}
      </main>
    </div>
  `;

  attachScheduleWorkspaceListeners(view);
  scrollScheduleTableToToday(view);
}

function renderScheduleMainPane() {
  if (appState.entityLoading) {
    return `
      <div class="schedule-main-empty">
        <div class="spinner"></div>
        <div class="schedule-empty-title">Загружаем расписание…</div>
      </div>
    `;
  }

  if (appState.entityError) {
    return `
      <div class="schedule-main-empty">
        <button type="button" class="schedule-back-arrow-btn" id="sched-mobile-back" title="К списку" aria-label="К списку">
          <i class="mdi mdi-chevron-left"></i>
        </button>
        <div class="schedule-empty-title">Не удалось загрузить расписание</div>
        <div class="schedule-empty-sub">${escapeHtml(appState.entityError)}</div>
      </div>
    `;
  }

  if (!appState.currentEntityData) {
    return `
      <div class="schedule-main-empty">
        <div class="schedule-empty-icon"><i class="mdi mdi-calendar-clock-outline"></i></div>
        <div class="schedule-empty-title">Выберите группу, преподавателя или аудиторию</div>
        <div class="schedule-empty-sub">В списке слева доступно расписание всех учебных групп, преподавателей и аудиторий Главного корпуса с быстрым переходом к любой аудитории на карте.</div>
      </div>
    `;
  }

  const data = appState.currentEntityData;
  const isGroup = data.entityType === 'group';
  const isClassroom = data.entityType === 'classroom';
  const title = isGroup
    ? `Группа ${data.name}`
    : (isClassroom ? (data.fullName || `Аудитория ${data.name}`) : (data.fullName || data.shortName || data.name));
  const kickerText = isGroup
    ? formatFacultyFullName(data.faculty || data.facultyCode || '')
    : (data.regalia || '');

  const weekTriggerLabel = getCurrentWeekTriggerLabel();
  const weekList = appState.availableScheduleWeeks.length > 0 ? appState.availableScheduleWeeks : [
    { value: '', label: weekTriggerLabel, selected: true }
  ];
  const currentWeekVal = resolveCurrentWeekValue(weekList);
  const weekOptionsHtml = weekList.map(w => {
    const isCurrentWeek = Boolean(currentWeekVal && w.value === currentWeekVal);
    const isSelected = appState.selectedScheduleWeekDate
      ? w.value === appState.selectedScheduleWeekDate
      : (currentWeekVal ? isCurrentWeek : Boolean(w.selected));
    const cleanLabel = stripCurrentWeekTag(w.label || w.value) || String(w.value || '');
    return `
      <button type="button" class="schedule-week-option ${isSelected ? 'active' : ''}" data-week-val="${escapeHtml(w.value || '')}">
        <span>${escapeHtml(cleanLabel)}</span>
        ${isCurrentWeek ? '<span class="schedule-week-option-tag">текущая</span>' : ''}
      </button>
    `;
  }).join('');

  const days = data.days || [];
  const hasEntityLessons = Array.isArray(days) && days.length > 0 && days.some(d => Array.isArray(d.lessons) && d.lessons.length > 0);
  const isMissingOrEmpty = Boolean(data.missingOffline || data.empty || !hasEntityLessons);

  const st = computeClientEntityNowStatus(data);
  const statusCardHtml = isMissingOrEmpty ? '' : `
    <div class="now-status ${st.type === 'busy' ? 'busy' : 'free'} schedule-hero-status">
      <div class="now-body">
        <div class="now-top-row">
          <div class="now-title">${escapeHtml(st.title)}</div>
        </div>
        <div class="now-bottom-row">
          ${st.details ? `<div class="now-details">${escapeHtml(st.details)}</div>` : '<div class="now-details"></div>'}
          ${st.roomId ? `
            <button type="button" class="now-locate-btn" data-room-id="${escapeHtml(st.roomId)}" title="Показать аудиторию на карте" aria-label="Показать аудиторию на карте">
              <i class="mdi mdi-map-marker-radius-outline"></i>
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  const entityTypeForCache = data.entityType || appState.currentEntitySchedule?.type || '';
  const entityNameForCache = data.name || appState.currentEntitySchedule?.name || '';
  const showOfflineChip = isOfflineModeActive();
  const isSavedOffline = isEntityScheduleDownloadedOffline(entityTypeForCache, entityNameForCache, appState.selectedScheduleWeekDate);
  const offlineBadgeHtml = !showOfflineChip
    ? ''
    : (isSavedOffline
        ? `<button type="button" class="schedule-offline-chip synced" id="schedule-offline-chip" title="Расписание сохранено офлайн" aria-label="Расписание сохранено офлайн"><i class="mdi mdi-cloud-outline"></i></button>`
        : `<button type="button" class="schedule-offline-chip not-saved" id="schedule-offline-chip" title="Не сохранено офлайн — нажмите, чтобы скачать" aria-label="Не сохранено офлайн — нажмите, чтобы скачать"><i class="mdi mdi-cloud-off-outline"></i></button>`);

  const tableMode = isClassroom ? 'room' : (isGroup ? 'group' : 'lecturer');
  const emptyScheduleMsg = (data.missingOffline || (showOfflineChip && !isSavedOffline && !hasEntityLessons))
    ? 'Расписание не сохранено в памяти устройства для работы офлайн'
    : 'Расписание занятий для выбранного объекта отсутствует';
  const tableHtml = isMissingOrEmpty
    ? `<div class="no-schedule-msg">${escapeHtml(emptyScheduleMsg)}</div>`
    : buildWeeklyScheduleTableHtml(days, { mode: tableMode });

  const toolbarHtml = `
    <div class="schedule-table-toolbar">
      <div class="schedule-week-picker-row borderless-picker">
        <button type="button" class="schedule-week-trigger borderless ${appState.scheduleWeekDropdownOpen ? 'open' : ''}" id="schedule-week-trigger" title="Выбрать учебную неделю">
          <span>${escapeHtml(weekTriggerLabel)}</span>
          <i class="mdi mdi-chevron-down"></i>
        </button>
        <div class="schedule-week-dropdown ${appState.scheduleWeekDropdownOpen ? '' : 'hidden'}" id="schedule-week-dropdown">
          ${weekOptionsHtml}
        </div>
      </div>
      <div class="schedule-toolbar-actions">
        ${offlineBadgeHtml}
        ${!isMissingOrEmpty ? `
          <button type="button" class="schedule-icon-btn-borderless schedule-export-right" id="schedule-export-png-btn" title="Скачать расписание в PNG" aria-label="Скачать расписание в PNG">
            ${DOWNLOAD_SVG_ICON}
          </button>
        ` : ''}
      </div>
    </div>
  `;

  return `
    <div class="schedule-main-header">
      <div class="schedule-hero-top">
        <button type="button" class="schedule-detail-close-btn" id="sched-detail-close" title="Закрыть" aria-label="Закрыть">✕</button>
        <div class="schedule-hero-title-block">
          ${kickerText ? `<div class="schedule-entity-kicker">${escapeHtml(kickerText)}</div>` : ''}
          <h1 class="schedule-entity-title">
            <span class="schedule-entity-title-text">${escapeHtml(title)}</span><button type="button" class="share-icon schedule-share-icon" id="schedule-share-btn" title="Скопировать прямую ссылку на расписание" aria-label="Скопировать прямую ссылку на расписание"><i class="mdi mdi-share"></i></button>
          </h1>
        </div>
      </div>

      ${statusCardHtml}
    </div>

    ${toolbarHtml}

    ${tableHtml}
  `;
}

function renderLessonTypeBadgeHtml(typeStr) {
  const t = LESSON_TYPES[typeStr];
  if (t) {
    return `<span class="badge ${t.cls}"><i class="mdi ${t.icon}"></i>${escapeHtml(typeStr)}</span>`;
  }
  return `<span class="badge pr">${escapeHtml(typeStr || 'Занятие')}</span>`;
}

export function openCheatSheetModal() {
  const modal = document.getElementById('cheatsheet-modal-backdrop');
  if (!modal || !appState.currentEntityData) return;
  const list = Array.isArray(appState.currentEntityData.cheatSheet) ? appState.currentEntityData.cheatSheet : [];

  const renderLecturerInteractive = (lec) => {
    const display = lec.displayTitle || lec.display || lec.fullFio || lec.fullName || lec.shortName || '';
    const lookup = lec.shortName || lec.fullFio || lec.fullName || '';
    if (!lookup) return escapeHtml(display);
    return `<button type="button" class="cheatsheet-lecturer-inline" data-cs-lecturer="${escapeHtml(lookup)}">${escapeHtml(display)}</button>`;
  };

  let bodyHtml = '';
  if (list.length === 0) {
    bodyHtml = `<div class="free-panel-empty">На выбранной неделе дисциплины и преподаватели не указаны</div>`;
  } else {
    const trsHtml = list.map((item) => {
      const subjectFull = String(item.subject || item.headerLabel || 'Дисциплина').replace(/:+$/, '');
      const rows = Array.isArray(item.rows) ? item.rows : [];
      const rowsHtml = rows.map(row => {
        const badgesHtml = (row.types || []).map(renderLessonTypeBadgeHtml).join(' ');
        const lecsHtml = Array.isArray(row.lecturers) && row.lecturers.length > 0
          ? row.lecturers.map(renderLecturerInteractive).join(' и ')
          : escapeHtml(row.text || 'преподаватель не указан');
        return `
          <div class="cheatsheet-table-row-item">
            <div class="cheatsheet-table-badges">${badgesHtml}</div>
            <div class="cheatsheet-table-lecturers">${lecsHtml}</div>
          </div>
        `;
      }).join('');

      return `
        <tr>
          <td class="cs-col-subject">${escapeHtml(subjectFull)}</td>
          <td class="cs-col-details">${rowsHtml}</td>
        </tr>
      `;
    }).join('');

    bodyHtml = `
      <div class="cheatsheet-table-wrap">
        <table class="cheatsheet-table">
          <thead>
            <tr>
              <th class="cs-col-subject">Дисциплина</th>
              <th class="cs-col-details">Вид занятий и преподаватели</th>
            </tr>
          </thead>
          <tbody>
            ${trsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  modal.innerHTML = `
    <div class="cheatsheet-modal-card">
      <div class="cheatsheet-modal-header">
        <div class="cheatsheet-modal-title">
          <i class="mdi mdi-notebook-outline"></i>
          <span>Группа ${escapeHtml(appState.currentEntityData.name)}</span>
        </div>
        <div class="cheatsheet-modal-header-actions">
          ${list.length > 0 ? `
            <button type="button" class="schedule-icon-btn-borderless" id="cheatsheet-export-png-btn" title="Скачать шпаргалку в PNG" aria-label="Скачать шпаргалку в PNG">
              ${DOWNLOAD_SVG_ICON}
            </button>
          ` : ''}
          <button type="button" class="cheatsheet-modal-close" id="cheatsheet-modal-close" aria-label="Закрыть">✕</button>
        </div>
      </div>
      <div class="cheatsheet-modal-body">${bodyHtml}</div>
    </div>
  `;
  modal.classList.remove('hidden');

  modal.querySelector('#cheatsheet-modal-close')?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });
  modal.querySelector('#cheatsheet-export-png-btn')?.addEventListener('click', () => {
    exportCheatSheetToPng();
  });
  modal.onclick = (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  };
  modal.querySelectorAll('[data-cs-lecturer]').forEach(btn => {
    btn.addEventListener('click', () => {
      const lec = btn.dataset.csLecturer;
      modal.classList.add('hidden');
      if (lec) selectScheduleEntity('lecturer', lec, { switchMobileToDetail: true });
    });
  });
}


function attachScheduleWorkspaceListeners(view) {
  const weekTrigger = view.querySelector('#schedule-week-trigger');
  const weekDropdown = view.querySelector('#schedule-week-dropdown');
  if (weekTrigger && weekDropdown) {
    weekTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      appState.scheduleWeekDropdownOpen = !appState.scheduleWeekDropdownOpen;
      weekTrigger.classList.toggle('open', appState.scheduleWeekDropdownOpen);
      weekDropdown.classList.toggle('hidden', !appState.scheduleWeekDropdownOpen);
    });
    view.querySelectorAll('.schedule-week-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextWeek = opt.dataset.weekVal || '';
        appState.selectedScheduleWeekDate = nextWeek;
        appState.scheduleWeekDropdownOpen = false;
        weekTrigger.classList.remove('open');
        weekDropdown.classList.add('hidden');
        if (appState.currentEntitySchedule) {
          selectScheduleEntity(appState.currentEntitySchedule.type, appState.currentEntitySchedule.name, {
            switchMobileToDetail: false,
            weekDate: nextWeek
          });
        } else {
          renderScheduleWorkspace();
        }
      });
    });
  }

  const csBtn = view.querySelector('#schedule-cheatsheet-btn');
  if (csBtn) {
    csBtn.addEventListener('click', openCheatSheetModal);
  }

  const offlineChipBtn = view.querySelector('#schedule-offline-chip');
  if (offlineChipBtn && appState.currentEntityData) {
    offlineChipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (offlineChipBtn.classList.contains('not-saved') && !offlineChipBtn.classList.contains('syncing')) {
        const t = appState.currentEntityData.entityType || appState.currentEntitySchedule?.type || '';
        const n = appState.currentEntityData.name || appState.currentEntitySchedule?.name || '';
        handleOfflineChipClickForEntity(offlineChipBtn, t, n, appState.selectedScheduleWeekDate);
      }
    });
  }

  const pngBtn = view.querySelector('#schedule-export-png-btn');
  if (pngBtn) {
    pngBtn.addEventListener('click', exportScheduleToPng);
  }

  const sidebarHandle = view.querySelector('#schedule-sidebar-handle');
  if (sidebarHandle) {
    sidebarHandle.addEventListener('click', () => {
      appState.scheduleSidebarCollapsed = !appState.scheduleSidebarCollapsed;
      const sidebar = view.querySelector('#schedule-sidebar');
      const workspace = view.querySelector('.schedule-workspace');
      if (sidebar) sidebar.classList.toggle('collapsed', appState.scheduleSidebarCollapsed);
      if (workspace) workspace.classList.toggle('sidebar-collapsed', appState.scheduleSidebarCollapsed);
      sidebarHandle.title = appState.scheduleSidebarCollapsed
        ? 'Развернуть список групп и преподавателей'
        : 'Свернуть список групп и преподавателей';
      const icon = sidebarHandle.querySelector('i');
      if (icon) {
        icon.className = `mdi ${appState.scheduleSidebarCollapsed ? 'mdi-chevron-right' : 'mdi-chevron-left'}`;
      }
    });
  }

  const detailCloseBtn = view.querySelector('#sched-detail-close');
  if (detailCloseBtn) {
    detailCloseBtn.addEventListener('click', () => {
      appState.scheduleWeekDropdownOpen = false;
      if (window.innerWidth <= 768) {
        appState.scheduleMobileStep = 'list';
        view.dataset.mobileStep = 'list';
      } else {
        appState.currentEntitySchedule = null;
        appState.currentEntityData = null;
        appState.scheduleSidebarCollapsed = false;
        updateScheduleURL({ push: false });
        renderScheduleWorkspace();
      }
    });
  }

  const mobileBackBtn = view.querySelector('#sched-mobile-back');
  if (mobileBackBtn) {
    mobileBackBtn.addEventListener('click', () => {
      if (window.innerWidth <= 768) {
        appState.scheduleMobileStep = 'list';
        view.dataset.mobileStep = 'list';
      } else {
        appState.currentEntitySchedule = null;
        appState.currentEntityData = null;
        appState.scheduleSidebarCollapsed = false;
        updateScheduleURL({ push: false });
        renderScheduleWorkspace();
      }
    });
  }

  const shareBtn = view.querySelector('#schedule-share-btn');
  if (shareBtn && appState.currentEntitySchedule) {
    shareBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cleanUrl = buildCleanShareUrl({
        view: 'schedule',
        type: appState.currentEntitySchedule.type,
        name: appState.currentEntitySchedule.name
      });
      const shareTitle = appState.currentEntitySchedule.type === 'group'
        ? `Расписание группы ${appState.currentEntitySchedule.name} · РГРТУ`
        : (appState.currentEntitySchedule.type === 'classroom'
          ? `Расписание ауд. ${appState.currentEntitySchedule.name} · РГРТУ`
          : `Расписание ${appState.currentEntitySchedule.name} · РГРТУ`);
      await triggerSmartShare(cleanUrl, shareTitle);
    });
  }

  const searchInput = view.querySelector('#sched-view-search');
  const clearBtn = view.querySelector('#sched-view-clear');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      appState.directoryFilterQuery = searchInput.value;
      updateScheduleSidebarListInPlace(view);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      appState.directoryFilterQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      updateScheduleSidebarListInPlace(view);
    });
  }

  attachScheduleSidebarItemListeners(view);

  view.querySelectorAll('[data-room-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.entity-inline-link')) return;
      e.stopPropagation();
      const roomId = el.dataset.roomId;
      if (roomId) {
        navigateToRoom(roomId);
      }
    });
  });

  attachEntityInlineLinks(view);
  attachLessonNoteListeners(view);
}

