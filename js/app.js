import { BUILDINGS } from './app/config.js';
import { initTelegram } from './app/telegram.js';
import { showToast } from './app/utils.js';
import { appState } from './app/state.js';
import {
  createFloorSwitcher,
  initMap,
  navigateToRoom,
  resolveRoomIdFromParam,
  setupHotkeys,
  setupMapRotation,
  setupPanelHandle,
  showFloor,
  updateFloorSwitcher,
  updateSmartNextClassPill
} from './app/map.js';
import { openUserDropdown, setupMobilePanelSheet, syncModeUI, toggleFreeMode } from './app/panel.js';
import { setupPopstateListener } from './app/history.js';
import { setupSearch } from './app/search.js';
import { openAiPanel, openSiteGuideModal, setAiPromptsMenuOpen } from './app/ai-panel.js';
import {
  clearWeakNetworkSignal,
  getBrowserConnectionInfo,
  isManualOfflineMode,
  isOfflineModeActive,
  isWeakNetworkSignal,
  setupUserProfileAndTheme,
  syncOfflineModeUIState
} from './app/profile.js';
import {
  initOfflineScheduleDB,
  loadCampusFullScheduleCache,
  precacheUserScheduleInBackground
} from './app/schedule-offline.js';
import {
  closeScheduleView,
  loadScheduleDirectory,
  openEntitySchedule,
  openScheduleDirectory
} from './app/schedule-view.js';
import { executeRouteBetween, loadGraph, openRoutePanel } from './app/routing.js';
import { loadCommunityState, openLessonNoteModal } from './app/community.js';
import { setupHybridGpsTracking } from './app/gps.js';

// ================ СТАРТ ================

(async function init() {
  initTelegram();
  initMap();
  setupPopstateListener();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  window.addEventListener('offline', () => {
    syncOfflineModeUIState();
    showToast('Офлайн-режим — используются сохранённые данные');
  });
  window.addEventListener('online', () => {
    clearWeakNetworkSignal();
    syncOfflineModeUIState();
    if (!isManualOfflineMode()) {
      showToast('Соединение с сетью восстановлено');
      precacheUserScheduleInBackground();
    }
  });
  const browserConn = getBrowserConnectionInfo();
  if (browserConn && typeof browserConn.addEventListener === 'function') {
    browserConn.addEventListener('change', () => {
      const wasActive = document.documentElement.dataset.offlineMode === 'true';
      syncOfflineModeUIState();
      const nowActive = isOfflineModeActive();
      if (!wasActive && nowActive && !isManualOfflineMode() && navigator.onLine) {
        showToast('Слабый сигнал сети — включён офлайн-режим');
      }
    });
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setTimeout(() => showToast('Офлайн-режим — используются сохранённые данные'), 1000);
  } else if (isWeakNetworkSignal() && !isManualOfflineMode()) {
    setTimeout(() => showToast('Слабый сигнал сети — включён офлайн-режим'), 1000);
  }

  // Сразу добавляем переключатель этажей на карту и инициализируем базовый UI без ожидания фоновых API
  createFloorSwitcher().addTo(appState.map);
  updateFloorSwitcher();
  setupSearch();
  setupUserProfileAndTheme();
  setupPanelHandle();
  setupMobilePanelSheet();
  setupMapRotation();
  setupHybridGpsTracking();
  setupHotkeys();

  // Глобальный делегированный обработчик клика по кнопке/плашке заметки к паре
  document.addEventListener('click', (e) => {
    const noteEl = e.target.closest('[data-note-key]');
    if (noteEl) {
      e.preventDefault();
      e.stopPropagation();
      const key = noteEl.dataset.noteKey;
      const label = noteEl.dataset.noteLabel || '';
      if (key) openLessonNoteModal(key, label);
      return;
    }

    if (appState.scheduleWeekDropdownOpen && !e.target.closest('#schedule-week-trigger') && !e.target.closest('#schedule-week-dropdown')) {
      appState.scheduleWeekDropdownOpen = false;
      const dd = document.getElementById('schedule-week-dropdown');
      const tr = document.getElementById('schedule-week-trigger');
      if (dd) dd.classList.add('hidden');
      if (tr) tr.classList.remove('open');
    }
    if (appState.roomWeekDropdownOpen && !e.target.closest('#room-week-trigger') && !e.target.closest('#room-week-dropdown')) {
      appState.roomWeekDropdownOpen = false;
      const dd = document.getElementById('room-week-dropdown');
      const tr = document.getElementById('room-week-trigger');
      if (dd) dd.classList.add('hidden');
      if (tr) tr.classList.remove('open');
    }
    if (appState.aiPromptsMenuOpen && !e.target.closest('#ai-prompts-curtain, #ai-prompts-btn')) {
      setAiPromptsMenuOpen(false);
    }
  });

  const cornerTab = document.getElementById('schedule-corner-tab');
  if (cornerTab) {
    cornerTab.addEventListener('click', () => {
      if (appState.scheduleViewOpen) {
        closeScheduleView();
      } else {
        openScheduleDirectory();
      }
    });
  }

  const scheduleIdleTask = (fn, fallbackMs = 650) => {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(fn, { timeout: 1200 });
    } else {
      setTimeout(fn, fallbackMs);
    }
  };

  // Загружаем критичные справочники параллельно, не блокируя первый рендер этажа лишними шагами
  const roomsPromise = fetch('data/rooms.json?v=1.6.0')
    .then(r => r.json())
    .catch((e) => {
      console.warn('[init] Не удалось загрузить rooms.json:', e.message);
      return {};
    });
  const graphPromise = loadGraph().catch(() => {});
  const dbPromise = initOfflineScheduleDB().catch(() => {});

  appState.roomsMeta = await roomsPromise;

  const dirPromise = loadScheduleDirectory().catch(() => {});
  const warmSecondaryData = () => {
    scheduleIdleTask(() => {
      loadCampusFullScheduleCache().catch(() => {});
      loadCommunityState().catch(() => {});
      dirPromise.then(() => {
        dbPromise.then(() => setTimeout(precacheUserScheduleInBackground, 400));
      });
    }, 650);
  };

  syncModeUI();
  updateSmartNextClassPill();

  const params = new URLSearchParams(location.search);
  const tgStartParam = String(
    params.get('tgWebAppStartParam')
    || (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe && window.Telegram.WebApp.initDataUnsafe.start_param)
    || ''
  ).trim();

  let viewParam = (params.get('view') || params.get('tab') || '').trim().toLowerCase();
  let entityTypeParam = params.get('type');
  let entityNameParam = params.get('name');
  let rawRoomParam = params.get('room');
  const buildingParam = params.get('building');
  const floorParam = params.get('floor');
  const fromParam = params.get('from');
  const toParam = params.get('to');
  const outdoorParam = params.get('outdoor');

  if (!viewParam && !rawRoomParam && tgStartParam) {
    const spLower = tgStartParam.toLowerCase();
    if (spLower === 'profile' || spLower === 'my') viewParam = 'profile';
    else if (spLower === 'schedule') viewParam = 'schedule';
    else if (spLower === 'free') viewParam = 'free';
    else if (spLower === 'ai') viewParam = 'ai';
    else if (spLower === 'route') viewParam = 'route';
    else if (spLower === 'guide') viewParam = 'guide';
    else if (spLower.startsWith('room_')) rawRoomParam = tgStartParam.slice(5);
    else if (spLower.startsWith('schedule_')) {
      viewParam = 'schedule';
      entityNameParam = tgStartParam.slice(9);
    }
  }

  if (outdoorParam === '1') appState.routeIncludeOutdoor = true;

  const resolvedFromId = resolveRoomIdFromParam(fromParam);
  const resolvedToId = resolveRoomIdFromParam(toParam);
  const resolvedRoomId = resolveRoomIdFromParam(rawRoomParam);

  if (resolvedFromId && resolvedToId && appState.roomsMeta[resolvedFromId] && appState.roomsMeta[resolvedToId]) {
    await Promise.all([
      graphPromise,
      showFloor(appState.roomsMeta[resolvedFromId].building || 'C', appState.roomsMeta[resolvedFromId].floor ?? 1)
    ]);
    await executeRouteBetween(resolvedFromId, resolvedToId);
    warmSecondaryData();
  } else if (resolvedRoomId && appState.roomsMeta[resolvedRoomId]) {
    await dbPromise;
    appState.isPoppingState = true;
    await navigateToRoom(resolvedRoomId);
    appState.isPoppingState = false;
    warmSecondaryData();
  } else {
    const startBld = (buildingParam && BUILDINGS[buildingParam]) ? buildingParam : 'C';
    const startFlr = (floorParam !== null && BUILDINGS[startBld]?.floors?.[Number(floorParam)])
      ? Number(floorParam)
      : 1;

    if (viewParam === 'schedule') {
      // Открываем экран расписания сразу, не дожидаясь загрузки тяжёлого SVG карты
      const floorTask = showFloor(startBld, startFlr).catch(() => {});
      await Promise.all([dirPromise, dbPromise]);
      if (entityNameParam) {
        const inferredType = entityTypeParam || (/^\d/.test(entityNameParam.trim()) ? 'group' : 'lecturer');
        await openEntitySchedule(inferredType, entityNameParam);
      } else {
        await openScheduleDirectory(null, { forceOpen: true, fromDeepLink: true });
      }
      await floorTask;
      warmSecondaryData();
    } else if (viewParam === 'profile' || viewParam === 'my') {
      openUserDropdown();
      await showFloor(startBld, startFlr);
      warmSecondaryData();
    } else {
      await showFloor(startBld, startFlr);
      warmSecondaryData();
      if (viewParam === 'free') {
        if (!appState.freeModeOn) await toggleFreeMode();
      } else if (viewParam === 'ai') {
        openAiPanel(params.get('q') || params.get('query') || null);
      } else if (viewParam === 'route') {
        await graphPromise;
        openRoutePanel();
      } else if (viewParam === 'guide') {
        await openSiteGuideModal();
      }
    }
  }
})();