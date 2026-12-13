import { appState } from './state.js';
import { navigateToRoom, resolveRoomIdFromParam, showFloor } from './map.js';
import {
  closePanel,
  closeRoomPanel,
  closeUserDropdown,
  openUserDropdown,
  toggleFreeMode
} from './panel.js';
import { closeAiPanel, openAiPanel, openSiteGuideModal, panToRoom } from './ai-panel.js';
import { onRoomClick } from './room-panel.js';
import { closeScheduleView, openEntitySchedule, openScheduleDirectory } from './schedule-view.js';
import { closeRoutePanel, onBuildRouteClick, openRoutePanel } from './routing.js';

// ================ URL / HISTORY & UNDO/REDO ================

function getNavSnapshot() {
  return {
    scheduleViewOpen: Boolean(appState.scheduleViewOpen),
    entity: appState.currentEntitySchedule ? { ...appState.currentEntitySchedule } : null,
    weekDate: appState.selectedScheduleWeekDate || '',
    building: appState.currentBuilding || 'C',
    floor: appState.currentFloor ?? 1,
    panelMode: appState.panelMode || null,
    roomId: appState.currentRoomPanelId || null,
    routeFrom: appState.routeState.fromRoomId || null,
    routeTo: appState.routeState.toRoomId || null
  };
}

function snapshotsEqual(a, b) {
  if (!a || !b) return false;
  return (
    a.scheduleViewOpen === b.scheduleViewOpen &&
    (a.entity?.type || '') === (b.entity?.type || '') &&
    (a.entity?.name || '') === (b.entity?.name || '') &&
    a.weekDate === b.weekDate &&
    a.building === b.building &&
    a.floor === b.floor &&
    a.panelMode === b.panelMode &&
    a.roomId === b.roomId &&
    a.routeFrom === b.routeFrom &&
    a.routeTo === b.routeTo
  );
}

export function recordNavState() {
  if (appState.isPoppingState || appState.isApplyingNavHistory) return;
  const snap = getNavSnapshot();
  if (appState.navHistoryIndex >= 0 && snapshotsEqual(appState.navHistoryStack[appState.navHistoryIndex], snap)) {
    return;
  }
  appState.navHistoryStack.splice(appState.navHistoryIndex + 1);
  appState.navHistoryStack.push(snap);
  if (appState.navHistoryStack.length > 50) {
    appState.navHistoryStack.shift();
  }
  appState.navHistoryIndex = appState.navHistoryStack.length - 1;
}

async function applyNavSnapshot(snap) {
  if (!snap) return;
  appState.isApplyingNavHistory = true;
  try {
    if (snap.building && snap.floor != null && (snap.building !== appState.currentBuilding || snap.floor !== appState.currentFloor)) {
      await showFloor(snap.building, snap.floor);
    }
    if (snap.scheduleViewOpen) {
      if (snap.entity && snap.entity.type && snap.entity.name) {
        appState.selectedScheduleWeekDate = snap.weekDate || '';
        await openEntitySchedule(snap.entity.type, snap.entity.name);
      } else {
        await openScheduleDirectory();
      }
      return;
    } else if (appState.scheduleViewOpen) {
      closeScheduleView({ updateHistory: false });
    }

    if (snap.panelMode === 'room' && snap.roomId && appState.roomsMeta[snap.roomId]) {
      await onRoomClick(snap.roomId, { pushHistory: false });
      panToRoom(snap.roomId);
    } else if (snap.panelMode === 'route') {
      appState.routeState.fromRoomId = snap.routeFrom;
      appState.routeState.toRoomId = snap.routeTo;
      openRoutePanel();
      if (snap.routeFrom && snap.routeTo) {
        await onBuildRouteClick();
      }
    } else {
      if (appState.panelMode === 'room') closeRoomPanel();
      else if (appState.panelMode === 'route') closeRoutePanel();
      else if (appState.panelMode === 'ai') closeAiPanel();
      else if (document.getElementById('panel')?.classList.contains('open')) closePanel();
    }
  } finally {
    appState.isApplyingNavHistory = false;
  }
}

async function undoNavHistory() {
  if (appState.navHistoryIndex <= 0) return;
  appState.navHistoryIndex--;
  await applyNavSnapshot(appState.navHistoryStack[appState.navHistoryIndex]);
}

async function redoNavHistory() {
  if (appState.navHistoryIndex >= appState.navHistoryStack.length - 1) return;
  appState.navHistoryIndex++;
  await applyNavSnapshot(appState.navHistoryStack[appState.navHistoryIndex]);
}

export function updateURL(id, { push = true } = {}) {
  if (appState.isPoppingState) return;
  const url = new URL(location);
  if (!id) {
    url.searchParams.delete('room');
    url.searchParams.delete('building');
    url.searchParams.delete('floor');
  } else {
    const meta = appState.roomsMeta[id];
    if (meta) {
      url.searchParams.set('building', meta.building);
      if (meta.floor != null) url.searchParams.set('floor', meta.floor);
      url.searchParams.set('room', id);
    }
  }
  const currentUrl = location.pathname + location.search;
  const newUrl = url.pathname + url.search;
  if (currentUrl === newUrl) return;

  const state = { roomId: id || null };
  if (push) history.pushState(state, '', url);
  else history.replaceState(state, '', url);
}


export function setupPopstateListener() {
  window.addEventListener('popstate', async () => {
    appState.isPoppingState = true;
    try {
      const params = new URLSearchParams(location.search);
      const viewParam = (params.get('view') || params.get('tab') || '').trim().toLowerCase();
      const typeParam = params.get('type');
      const nameParam = params.get('name');
      const resolvedRoomId = resolveRoomIdFromParam(params.get('room'));
      if (viewParam === 'schedule') {
        if (nameParam) {
          const inferredType = typeParam || (/^\d/.test(nameParam.trim()) ? 'group' : 'lecturer');
          await openEntitySchedule(inferredType, nameParam);
        } else {
          await openScheduleDirectory(null, { forceOpen: true, fromDeepLink: true });
        }
      } else if (viewParam === 'profile' || viewParam === 'my') {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        openUserDropdown();
      } else if (viewParam === 'free') {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        closeUserDropdown();
        if (!appState.freeModeOn) await toggleFreeMode();
      } else if (viewParam === 'ai') {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        closeUserDropdown();
        openAiPanel(params.get('q') || params.get('query') || null);
      } else if (viewParam === 'route') {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        closeUserDropdown();
        openRoutePanel();
      } else if (viewParam === 'guide') {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        closeUserDropdown();
        await openSiteGuideModal();
      } else {
        if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
        closeUserDropdown();
        if (resolvedRoomId && appState.roomsMeta[resolvedRoomId]) {
          await navigateToRoom(resolvedRoomId);
        } else {
          if (appState.panelMode === 'room') closeRoomPanel();
          else if (appState.panelMode === 'route') closeRoutePanel();
          else closePanel();
        }
      }
    } finally {
      appState.isPoppingState = false;
    }
  });

}
