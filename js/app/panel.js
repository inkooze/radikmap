import { appState, saveMapCategoryLayers } from './state.js';
import { applyFreeHighlight, clearSelectedRoom, fetchFreeRooms, scheduleLabelRefresh } from './map.js';
import { recordNavState, updateURL } from './history.js';
import { closeAiPanel, renderAiPanel } from './ai-panel.js';
import { startBrowserDeepLinkSession, updateUserMenuUI } from './profile.js';
import { renderRoutePanel } from './routing.js';
import { closeRouteStack3d } from './stack-3d.js';

// ================ СИНХРОНИЗАЦИЯ КНОПОК РЕЖИМОВ ================

export function openUserDropdown({ updateHistory = false } = {}) {
  const backdrop = document.getElementById('user-profile-backdrop');
  const dropdown = document.getElementById('user-dropdown');
  const btn = document.getElementById('user-menu-btn');
  if (!dropdown) return;
  closeSearchDropdown();
  const panel = document.getElementById('panel');
  if (panel && panel.classList.contains('open')) {
    if (appState.panelMode === 'room') closeRoomPanel();
    else if (appState.panelMode === 'ai') closeAiPanel();
    else collapseFreePanel();
  }
  dropdown.classList.remove('hidden');
  if (backdrop) backdrop.classList.remove('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('open-active');
  }
  document.body.classList.add('mobile-profile-open');
  updateUserMenuUI();
  if (!appState.userProfile.telegramLinked) {
    startBrowserDeepLinkSession();
  }
  if (updateHistory && !appState.isPoppingState) {
    try {
      const url = new URL(location.href);
      url.searchParams.set('view', 'profile');
      history.replaceState({ view: 'profile' }, '', url);
    } catch (e) {}
  }
}

export function closeUserDropdown() {
  const backdrop = document.getElementById('user-profile-backdrop');
  const dropdown = document.getElementById('user-dropdown');
  const btn = document.getElementById('user-menu-btn');
  const suggestions = document.getElementById('user-target-suggestions');
  if (backdrop) backdrop.classList.add('hidden');
  if (dropdown) dropdown.classList.add('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('open-active');
  }
  if (suggestions) suggestions.classList.add('hidden');
  document.body.classList.remove('mobile-profile-open');
  if (!appState.isPoppingState) {
    try {
      const url = new URL(location.href);
      if (url.searchParams.get('view') === 'profile' || url.searchParams.get('view') === 'my') {
        url.searchParams.delete('view');
        history.replaceState({}, '', url);
      }
    } catch (e) {}
  }
}

export function closeSearchDropdown() {
  const wrap = document.getElementById('search-wrap');
  if (wrap) wrap.classList.remove('open');
  document.body.classList.remove('mobile-search-open');
}

export function isMobileAiBarMode() {
  const panel = document.getElementById('panel');
  return Boolean(window.innerWidth <= 768 && appState.panelMode === 'ai' && !appState.scheduleViewOpen && panel && panel.classList.contains('open'));
}

export function syncModeUI() {
  const omniAiBtn = document.getElementById('omni-ai-btn');
  const omniRouteBtn = document.getElementById('omni-route-btn');
  const omniAiSendBtn = document.getElementById('omni-ai-send');
  const searchInput = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear');
  const cornerTab = document.getElementById('schedule-corner-tab');
  const cornerTabLabel = document.getElementById('schedule-corner-label');
  const panel = document.getElementById('panel');

  const isRoute = appState.panelMode === 'route';
  if (omniRouteBtn) omniRouteBtn.classList.toggle('active', isRoute);

  const isPanelOpen = Boolean(panel && panel.classList.contains('open'));
  const isAiActive = Boolean(appState.panelMode === 'ai' && isPanelOpen);
  if (omniAiBtn) omniAiBtn.classList.toggle('active', isAiActive);

  if (cornerTab) {
    cornerTab.classList.toggle('active', appState.scheduleViewOpen);
    cornerTab.setAttribute('aria-label', appState.scheduleViewOpen ? 'На карту' : 'Расписание');
  }
  if (cornerTabLabel) {
    cornerTabLabel.textContent = appState.scheduleViewOpen ? 'На карту' : 'Расписание';
  }

  document.body.classList.toggle('panel-is-open', isPanelOpen);
  document.body.classList.toggle('route-mode-active', Boolean(isRoute && isPanelOpen));
  document.body.classList.toggle('ai-mode-active', isAiActive);
  document.body.classList.toggle('schedule-is-open', appState.scheduleViewOpen);

  const mobileAi = isMobileAiBarMode();
  if (omniAiSendBtn) {
    omniAiSendBtn.classList.toggle('hidden', !mobileAi);
    omniAiSendBtn.disabled = Boolean(appState.aiLoading);
    omniAiSendBtn.classList.toggle('has-text', Boolean(searchInput && searchInput.value.trim().length > 0));
  }
  if (searchInput) {
    searchInput.placeholder = mobileAi ? "Сообщение ИИ'шке..." : 'Поиск аудиторий и мест';
    const hasText = Boolean(searchInput.value.length > 0);
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasText);
    if (omniRouteBtn) omniRouteBtn.classList.toggle('hidden', hasText || mobileAi);
  }
}

// ================ ПАНЕЛЬ ================

export function syncMobileMapViewportWithSheet() {
  if (window.innerWidth > 768) {
    document.documentElement.style.setProperty('--mobile-sheet-offset', '0px');
    return;
  }
  const panel = document.getElementById('panel');
  const isSheetActive = Boolean(
    panel &&
    panel.classList.contains('open') &&
    !appState.scheduleViewOpen
  );
  if (!isSheetActive) {
    document.documentElement.style.setProperty('--mobile-sheet-offset', '0px');
    return;
  }
  const rect = panel.getBoundingClientRect();
  const visibleH = Math.max(0, Math.min(window.innerHeight - 68, window.innerHeight - rect.top));
  document.documentElement.style.setProperty('--mobile-sheet-offset', `${Math.round(visibleH)}px`);
}

export function applyMobileSheetSnapMeasurement(panel, { preserveHeight = false } = {}) {
  if (!panel || window.innerWidth > 768 || appState.panelMode === 'ai') {
    if (panel) {
      panel.classList.remove('mobile-no-expand');
      panel.style.removeProperty('--mobile-base-snap');
      if (window.innerWidth > 768 || appState.panelMode === 'ai') panel.style.height = '';
    }
    return;
  }

  requestAnimationFrame(() => {
    if (!panel.classList.contains('open')) return;
    const dragBarEl = panel.querySelector('.panel-drag-bar');
    const fixedEl = panel.querySelector('.panel-fixed');
    const scrollEl = panel.querySelector('.panel-scroll');

    const dragH = dragBarEl ? dragBarEl.offsetHeight : 20;
    let fixedH = fixedEl ? fixedEl.offsetHeight : 0;
    if (fixedH === 0 && scrollEl) {
      const hdrEl = scrollEl.querySelector('.panel-header');
      const stEl = scrollEl.querySelector('.now-status');
      fixedH = (hdrEl ? hdrEl.offsetHeight + 14 : 72) + (stEl ? stEl.offsetHeight + 10 : 54);
    }
    const hasScrollContent = Boolean(
      scrollEl &&
      scrollEl.children.length > 0 &&
      scrollEl.textContent.trim().length > 0 &&
      !scrollEl.querySelector('.no-schedule-msg')
    );

    panel.classList.toggle('mobile-no-expand', !hasScrollContent);
    if (!hasScrollContent) {
      panel.classList.remove('mobile-expanded');
    }

    const extraPad = appState.panelMode === 'route' ? 24 : 14;
    const exactSnap = Math.min(
      Math.round(window.innerHeight * 0.68),
      Math.max(124, dragH + fixedH + extraPad)
    );
    panel.dataset.baseSnapPx = String(exactSnap);
    panel.style.setProperty('--mobile-base-snap', `${exactSnap}px`);
    if (!preserveHeight && !panel.classList.contains('mobile-expanded') && !panel.classList.contains('mobile-minimized')) {
      panel.style.height = '';
    }
    syncMobileMapViewportWithSheet();
  });
}

export function smoothInvalidateSize(duration = 260) {
  const start = performance.now();
  (function tick() {
    syncMobileMapViewportWithSheet();
    appState.map.invalidateSize({ animate: false });
    if (performance.now() - start < duration) {
      requestAnimationFrame(tick);
    } else {
      syncMobileMapViewportWithSheet();
      scheduleLabelRefresh();
    }
  })();
}

let aiClosingTimer = null;

function triggerAiModeClosingTransition() {
  if (aiClosingTimer) {
    clearTimeout(aiClosingTimer);
    aiClosingTimer = null;
  }
  document.body.classList.add('ai-mode-closing');
  aiClosingTimer = setTimeout(() => {
    document.body.classList.remove('ai-mode-closing');
    aiClosingTimer = null;
  }, 280);
}

export function openPanel() {
  if (aiClosingTimer) {
    clearTimeout(aiClosingTimer);
    aiClosingTimer = null;
  }
  document.body.classList.remove('ai-mode-closing');
  closeUserDropdown();
  closeSearchDropdown();
  const panel = document.getElementById('panel');
  panel.classList.add('open');
  panel.classList.remove('mobile-minimized');
  document.body.classList.add('panel-is-open');
  updatePanelHandle();
  smoothInvalidateSize(260);
  syncModeUI();
}

export function clearAiHighlights({ disableFreeIfAi = true, syncMessages = false } = {}) {
  if (appState.aiHighlightState.activatedLayer && Object.prototype.hasOwnProperty.call(appState.mapCategoryLayers, appState.aiHighlightState.activatedLayer)) {
    const cat = appState.aiHighlightState.activatedLayer;
    appState.mapCategoryLayers[cat] = false;
    saveMapCategoryLayers();
    const cb = document.querySelector(`#community-modal-backdrop input[data-layer-cat="${cat}"]`);
    if (cb) cb.checked = false;
    appState.aiHighlightState.activatedLayer = null;
  }
  appState.aiHighlightState.categoryRoomIds = [];
  appState.aiHighlightState.categoryBuilding = null;
  appState.aiHighlightState.categoryFloor = null;
  appState.aiHighlightState.categoryLabel = '';
  appState.aiHighlightState.category = '';
  if (disableFreeIfAi && appState.aiHighlightState.freeModeFromAi) {
    appState.aiHighlightState.freeModeFromAi = false;
    appState.freeModeOn = false;
    appState.freePanelCollapsed = false;
    try { localStorage.setItem('free_mode', '0'); } catch (e) {}
  }
  if (syncMessages && Array.isArray(appState.aiMessages)) {
    appState.aiMessages.forEach(m => { m.highlightActive = false; });
  }
  if (appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight' && typeof closeRouteStack3d === 'function') {
    closeRouteStack3d();
  }
  applyFreeHighlight();
}

export function closePanel() {
  if (typeof closeRouteStack3d === 'function') {
    closeRouteStack3d();
  }
  if (appState.panelMode === 'ai') {
    if (window.innerWidth <= 768) {
      triggerAiModeClosingTransition();
    }
    clearAiHighlights({ disableFreeIfAi: true, syncMessages: true });
  }
  const panel = document.getElementById('panel');
  panel.classList.remove('open', 'mobile-compact', 'mobile-expanded', 'mobile-minimized', 'mobile-no-expand');
  panel.style.height = '';
  panel.style.removeProperty('--mobile-base-snap');
  document.body.classList.remove('panel-is-open', 'route-mode-active', 'ai-mode-active');
  clearSelectedRoom();
  updateURL(null, { push: false });
  appState.panelMode = null;
  appState.currentRoomPanelId = null;
  smoothInvalidateSize(260);
  updatePanelHandle();
  syncModeUI();
  recordNavState();
}

export function closeRoomPanel() {
  clearSelectedRoom();
  updateURL(null, { push: false });
  appState.currentRoomPanelId = null;
  closePanel();
}

export function collapseFreePanel() {
  const panel = document.getElementById('panel');
  if (appState.panelMode === 'ai' && window.innerWidth <= 768) {
    triggerAiModeClosingTransition();
  }
  panel.classList.remove('open');
  document.body.classList.remove('panel-is-open', 'route-mode-active', 'ai-mode-active', 'stack-3d-with-panel');
  smoothInvalidateSize(260);
  updatePanelHandle();
  syncModeUI();
}

export function expandFreePanel() {
  if (appState.panelMode === 'room' || appState.panelMode === 'directory' || appState.panelMode === 'entity') {
    openPanel();
  } else if (appState.panelMode === 'route') {
    openPanel();
    renderRoutePanel();
  } else if (appState.panelMode === 'ai') {
    openPanel();
    renderAiPanel();
  }
  if (appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight') {
    const isDesktopWithPanel = Boolean(document.getElementById('panel')?.classList.contains('open')) && window.innerWidth > 1050;
    document.body.classList.toggle('stack-3d-with-panel', isDesktopWithPanel);
  }
  updatePanelHandle();
  syncModeUI();
}

export function disableFreeMode() {
  appState.freeModeOn = false;
  appState.freePanelCollapsed = false;
  appState.aiHighlightState.freeModeFromAi = false;
  try { localStorage.setItem('free_mode', '0'); } catch (e) {}
  applyFreeHighlight();
  if (appState.panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
    renderAiPanel();
  }
  updatePanelHandle();
  syncModeUI();
}

export async function toggleFreeMode(options = {}) {
  const fromAi = Boolean(options && options.fromAi);
  if (!appState.freeModeOn) {
    appState.freeModeOn = true;
    appState.freePanelCollapsed = false;
    appState.aiHighlightState.freeModeFromAi = fromAi;
    try { localStorage.setItem('free_mode', '1'); } catch (e) {}
    await fetchFreeRooms();
    applyFreeHighlight();
    if (appState.panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
    syncModeUI();
  } else {
    disableFreeMode();
  }
}

export function isAnyCollapsiblePanelMode() {
  if (appState.scheduleViewOpen) return false;
  return (
    appState.panelMode === 'room' ||
    appState.panelMode === 'route' ||
    appState.panelMode === 'ai'
  );
}

export function updatePanelHandle() {
  const h = document.getElementById('panel-handle');
  if (!h) return;

  if (!isAnyCollapsiblePanelMode()) {
    h.classList.add('hidden');
    h.classList.remove('open-panel');
    return;
  }

  const panel = document.getElementById('panel');
  const isOpen = panel.classList.contains('open');

  if (isOpen) {
    h.classList.remove('hidden');
    h.classList.add('open-panel');
    h.innerHTML = '<i class="mdi mdi-chevron-right"></i>';
    h.title = 'Свернуть панель';
  } else {
    h.classList.remove('hidden');
    h.classList.remove('open-panel');
    h.innerHTML = '<i class="mdi mdi-chevron-left"></i>';
    h.title = 'Развернуть панель';
  }
}

export function getMobileDragBarHtml() {
  return `
    <div class="panel-drag-bar" data-panel-drag="true" title="Потяните, чтобы изменить высоту панели">
      <div class="panel-drag-pill"></div>
    </div>
  `;
}

export function buildPanelLayout(fixedHtml, scrollHtml) {
  return `${getMobileDragBarHtml()}<div class="panel-fixed">${fixedHtml}</div><div class="panel-scroll">${scrollHtml}</div>`;
}

export function setupMobilePanelSheet() {
  const panel = document.getElementById('panel');
  if (!panel) return;

  let startY = 0;
  let startHeight = 0;
  let currentDeltaY = 0;
  let dragging = false;
  let activePointerId = null;

  const toggleMobileSheetState = () => {
    const noExpand = panel.classList.contains('mobile-no-expand');
    if (panel.classList.contains('mobile-minimized')) {
      panel.classList.remove('mobile-minimized');
    } else if (noExpand) {
      panel.classList.add('mobile-minimized');
    } else if (panel.classList.contains('mobile-expanded')) {
      panel.classList.remove('mobile-expanded');
      panel.classList.add('mobile-minimized');
    } else {
      panel.classList.add('mobile-minimized');
    }
    smoothInvalidateSize(260);
  };

  panel.addEventListener('click', (e) => {
    const dragBar = e.target.closest('[data-panel-drag]');
    if (dragBar && window.innerWidth <= 768 && Math.abs(currentDeltaY) < 6) {
      toggleMobileSheetState();
    }
  });

  const beginDrag = (clientY) => {
    dragging = true;
    startY = clientY;
    startHeight = panel.getBoundingClientRect().height || Number(panel.dataset.baseSnapPx) || Math.round(window.innerHeight * 0.45);
    currentDeltaY = 0;
    panel.classList.add('dragging');
  };

  const moveDrag = (clientY) => {
    if (!dragging) return;
    currentDeltaY = clientY - startY;
    const noExpand = panel.classList.contains('mobile-no-expand');
    const baseSnap = Number(panel.dataset.baseSnapPx) || startHeight;
    const maxH = noExpand
      ? Math.max(baseSnap, 140)
      : Math.max(240, window.innerHeight - 54);
    const minH = 54;
    const nextH = Math.max(minH, Math.min(maxH, startHeight - currentDeltaY));
    panel.style.height = `${nextH}px`;
    syncMobileMapViewportWithSheet();
  };

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    activePointerId = null;
    panel.classList.remove('dragging');
    const finalHeight = panel.getBoundingClientRect().height;
    panel.style.height = '';

    const vh = window.innerHeight || 800;
    const noExpand = panel.classList.contains('mobile-no-expand');
    const baseSnap = Number(panel.dataset.baseSnapPx) || Math.round(vh * 0.4);

    if (currentDeltaY > 36) {
      if (panel.classList.contains('mobile-expanded') && finalHeight > baseSnap * 0.85) {
        panel.classList.remove('mobile-expanded');
      } else {
        panel.classList.remove('mobile-expanded');
        panel.classList.add('mobile-minimized');
      }
    } else if (currentDeltaY < -36) {
      if (panel.classList.contains('mobile-minimized')) {
        panel.classList.remove('mobile-minimized');
      } else if (!noExpand) {
        panel.classList.add('mobile-expanded');
      }
    } else if (Math.abs(currentDeltaY) >= 6) {
      panel.classList.remove('mobile-expanded', 'mobile-minimized');
      if (!noExpand && finalHeight >= vh * 0.72) {
        panel.classList.add('mobile-expanded');
      } else if (finalHeight <= Math.min(130, baseSnap * 0.65)) {
        panel.classList.add('mobile-minimized');
      }
    }

    smoothInvalidateSize(260);
    setTimeout(() => { currentDeltaY = 0; }, 50);
  };

  panel.addEventListener('pointerdown', (e) => {
    if (window.innerWidth > 768) return;
    const dragHeader = e.target.closest('[data-panel-drag], .panel-header, .ai-panel-header');
    if (!dragHeader || e.target.closest('button, input, a, .share-icon')) return;
    if (dragHeader.classList.contains('panel-header')) {
      const scrollEl = panel.querySelector('.panel-scroll');
      if (scrollEl && scrollEl.contains(dragHeader) && scrollEl.scrollTop > 2) return;
    }
    activePointerId = e.pointerId;
    try { dragHeader.setPointerCapture(e.pointerId); } catch (err) {}
    beginDrag(e.clientY);
  });

  panel.addEventListener('pointermove', (e) => {
    if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    moveDrag(e.clientY);
  });

  panel.addEventListener('pointerup', finishDrag);
  panel.addEventListener('pointercancel', finishDrag);

  panel.addEventListener('touchstart', (e) => {
    if (window.innerWidth > 768 || dragging) return;
    const dragHeader = e.target.closest('[data-panel-drag], .panel-header, .ai-panel-header');
    if (!dragHeader || e.target.closest('button, input, a, .share-icon')) return;
    beginDrag(e.touches[0].clientY);
  }, { passive: true });

  panel.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    moveDrag(e.touches[0].clientY);
  }, { passive: true });

  panel.addEventListener('touchend', finishDrag);
  panel.addEventListener('touchcancel', finishDrag);
}

