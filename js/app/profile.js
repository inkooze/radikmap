import { formatFacultyFullName } from './config.js';
import { haptic, tg } from './telegram.js';
import { escapeHtml, showToast } from './utils.js';
import { appState } from './state.js';
import { updateSmartNextClassPill } from './map.js';
import { closeUserDropdown, openUserDropdown } from './panel.js';
import { precacheUserScheduleInBackground, refreshOfflineBadgesInPlace } from './schedule-offline.js';
import {
  openCheatSheetModal,
  openEntitySchedule,
  selectScheduleEntity,
  updateScheduleSidebarListInPlace
} from './schedule-view.js';
import { renderLocalMarkers } from './community.js';

// ================ ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ, ТЕМА И TELEGRAM ================

export function ensureUserId() {
  if (!appState.currentUserId) {
    appState.currentUserId = 'web_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
    try { localStorage.setItem('rsreu_user_id', appState.currentUserId); } catch (e) {}
  }
  return appState.currentUserId;
}

function resolveThemePreference(themePref) {
  const pref = (themePref === 'dark' || themePref === 'light' || themePref === 'system') ? themePref : 'system';
  if (pref === 'system') {
    if (tg && tg.colorScheme) {
      return tg.colorScheme === 'dark' ? 'dark' : 'light';
    }
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  return pref;
}

function applyTheme(themePref) {
  const pref = (themePref === 'dark' || themePref === 'light' || themePref === 'system') ? themePref : 'system';
  const resolved = resolveThemePreference(pref);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePref = pref;
  appState.userProfile.theme = pref;
  try { localStorage.setItem('theme', pref); } catch (e) {}
  document.querySelectorAll('[data-theme-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeVal === pref);
  });
}

export function getBrowserConnectionInfo() {
  if (typeof navigator === 'undefined') return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

export function isWeakNetworkSignal() {
  if (Date.now() < appState.networkWeakSignalUntil) return true;
  const conn = getBrowserConnectionInfo();
  if (!conn) return false;
  const eff = String(conn.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g') return true;
  if (typeof conn.rtt === 'number' && conn.rtt >= 900) return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink <= 0.45) return true;
  if (conn.saveData === true) return true;
  return false;
}

export function isManualOfflineMode() {
  return appState.userProfile.networkMode === 'offline';
}

export function isOfflineModeActive() {
  if (appState.userProfile.networkMode === 'offline') return true;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (isWeakNetworkSignal()) return true;
  return false;
}

export function markWeakNetworkSignal(durationMs = 90000) {
  const wasOffline = isOfflineModeActive();
  appState.networkWeakSignalUntil = Math.max(appState.networkWeakSignalUntil, Date.now() + durationMs);
  syncOfflineModeUIState();
  if (!wasOffline && isOfflineModeActive()) {
    showToast('Слабый сигнал сети — включён офлайн-режим');
  }
}

export function clearWeakNetworkSignal() {
  if (appState.networkWeakSignalUntil > 0) {
    appState.networkWeakSignalUntil = 0;
    syncOfflineModeUIState();
  }
}

export function syncOfflineModeUIState() {
  const active = isOfflineModeActive();
  document.documentElement.dataset.offlineMode = active ? 'true' : 'false';
  document.querySelectorAll('[data-netmode-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.netmodeVal === (appState.userProfile.networkMode === 'offline' ? 'offline' : 'normal'));
  });
  refreshOfflineBadgesInPlace();
}

function applyNetworkMode(modePref, { notify = false } = {}) {
  const pref = modePref === 'offline' ? 'offline' : 'normal';
  appState.userProfile.networkMode = pref;
  try { localStorage.setItem('radikmap_network_mode', pref); } catch (e) {}
  syncOfflineModeUIState();
  if (notify) {
    if (pref === 'offline') {
      showToast('Включён офлайн-режим');
    } else if (isOfflineModeActive()) {
      showToast('Обычный режим (активен авто-офлайн из-за слабого сигнала или отсутствия сети)');
    } else {
      showToast('Включён обычный режим');
      precacheUserScheduleInBackground();
    }
  }
}

export function saveUserProfileLocalCache() {
  try {
    localStorage.setItem('rsreu_user_role', appState.userProfile.role || 'student');
    localStorage.setItem('rsreu_user_target', appState.userProfile.targetName || '');
    const legacyFallback = appState.userProfile.notificationsEnabled !== false;
    const lessonNotif = appState.userProfile.lessonRemindersEnabled !== undefined ? Boolean(appState.userProfile.lessonRemindersEnabled) : legacyFallback;
    const nextDayNotif = appState.userProfile.nextDayRemindersEnabled !== undefined ? Boolean(appState.userProfile.nextDayRemindersEnabled) : legacyFallback;
    localStorage.setItem('rsreu_user_notif_lesson', lessonNotif ? 'true' : 'false');
    localStorage.setItem('rsreu_user_notif_nextday', nextDayNotif ? 'true' : 'false');
    localStorage.setItem('rsreu_user_notif', (lessonNotif || nextDayNotif) ? 'true' : 'false');
    localStorage.setItem('rsreu_user_linked', appState.userProfile.telegramLinked ? 'true' : 'false');
    localStorage.setItem('rsreu_user_first_name', appState.userProfile.firstName || '');
    localStorage.setItem('rsreu_user_username', appState.userProfile.username || '');
    if (appState.userProfile.telegramLinked && Array.isArray(appState.userProfile.favorites)) {
      localStorage.setItem('rsreu_user_favorites', JSON.stringify(appState.userProfile.favorites));
    } else {
      localStorage.removeItem('rsreu_user_favorites');
    }
    if (appState.userProfile.recentViews && typeof appState.userProfile.recentViews === 'object') {
      localStorage.setItem('rsreu_user_recent', JSON.stringify(appState.userProfile.recentViews));
    }
    if (appState.userProfile.lessonNotes && typeof appState.userProfile.lessonNotes === 'object') {
      localStorage.setItem('rsreu_user_notes', JSON.stringify(appState.userProfile.lessonNotes));
    }
  } catch (e) {}
}

function mergeServerUserIntoProfile(srvUser) {
  if (!srvUser) return;
  const prevLinked = Boolean(appState.userProfile.telegramLinked || appState.userProfile.isTelegramLinked || appState.userProfile.telegramId);
  const localFavs = prevLinked && Array.isArray(appState.userProfile.favorites) ? [...appState.userProfile.favorites] : [];
  const localRecent = (appState.userProfile.recentViews && typeof appState.userProfile.recentViews === 'object') ? { ...appState.userProfile.recentViews } : {};
  const localNotes = (appState.userProfile.lessonNotes && typeof appState.userProfile.lessonNotes === 'object') ? { ...appState.userProfile.lessonNotes } : {};
  const localTarget = appState.userProfile.targetName || '';
  const localRole = appState.userProfile.role || 'student';
  let localTargetTs = 0;
  try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
  const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
  const keepLocalTarget = (localTargetTs > srvUpdatedAt) || (!srvUser.targetName && Boolean(localTarget));

  Object.assign(appState.userProfile, srvUser);
  const srvLegacyNotif = srvUser.notificationsEnabled !== false;
  appState.userProfile.lessonRemindersEnabled = srvUser.lessonRemindersEnabled !== undefined
    ? Boolean(srvUser.lessonRemindersEnabled)
    : srvLegacyNotif;
  appState.userProfile.nextDayRemindersEnabled = srvUser.nextDayRemindersEnabled !== undefined
    ? Boolean(srvUser.nextDayRemindersEnabled)
    : srvLegacyNotif;
  appState.userProfile.notificationsEnabled = Boolean(appState.userProfile.lessonRemindersEnabled || appState.userProfile.nextDayRemindersEnabled);
  appState.userProfile.telegramLinked = Boolean(srvUser.isTelegramLinked || srvUser.telegramLinked || srvUser.telegramId || srvUser.username);
  if (keepLocalTarget) {
    appState.userProfile.targetName = localTarget;
    appState.userProfile.role = localRole;
  }
  if (!appState.userProfile.telegramLinked) {
    appState.userProfile.favorites = [];
  } else if ((!Array.isArray(appState.userProfile.favorites) || appState.userProfile.favorites.length === 0) && prevLinked && localFavs.length > 0) {
    appState.userProfile.favorites = localFavs;
  }
  if ((!appState.userProfile.recentViews || Object.keys(appState.userProfile.recentViews).length === 0) && Object.keys(localRecent).length > 0) {
    appState.userProfile.recentViews = localRecent;
  }
  if (!appState.userProfile.lessonNotes || typeof appState.userProfile.lessonNotes !== 'object') {
    appState.userProfile.lessonNotes = localNotes;
  } else {
    appState.userProfile.lessonNotes = { ...localNotes, ...appState.userProfile.lessonNotes };
  }
  if (Array.isArray(srvUser.localMarkers)) {
    appState.userProfile.localMarkers = srvUser.localMarkers;
  } else if (!Array.isArray(appState.userProfile.localMarkers)) {
    appState.userProfile.localMarkers = [];
  }
  saveUserProfileLocalCache();
  try { renderLocalMarkers(); } catch (e) {}
}

export async function syncUserProfileToServer(patch = {}) {
  if (patch.targetName !== undefined || patch.role !== undefined) {
    try { localStorage.setItem('rsreu_user_target_ts', String(Date.now())); } catch (e) {}
    setTimeout(precacheUserScheduleInBackground, 300);
  }
  Object.assign(appState.userProfile, patch);
  saveUserProfileLocalCache();

  try {
    const uid = ensureUserId();
    const payload = { userId: uid, ...patch };
    const res = await fetch('/api/user/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(payload)
    });
    if (!res.ok) return;
    const data = await res.json();
    const srvUser = data.user || data.profile;
    if (data.ok && srvUser) {
      appState.currentUserId = srvUser.id || uid;
      try { localStorage.setItem('rsreu_user_id', appState.currentUserId); } catch (e) {}
      mergeServerUserIntoProfile(srvUser);
      updateUserMenuUI();
      updateSmartNextClassPill();
      appState.aiLastContextMeta = null;
    }
  } catch (e) {
    console.warn('[profile] sync failed', e.message);
  }
}

export function updateUserMenuUI() {
  const menuBtn = document.getElementById('user-menu-btn');
  const menuIcon = document.getElementById('user-menu-icon');
  const menuInitial = document.getElementById('user-menu-initial');
  const statusDot = document.getElementById('user-status-dot');
  const nameEl = document.getElementById('user-dropdown-name');
  const subEl = document.getElementById('user-dropdown-sub');
  const academicSec = document.getElementById('user-academic-section');
  const tgSec = document.getElementById('user-tg-section');
  const targetInput = document.getElementById('user-target-input');
  const targetClear = document.getElementById('user-target-clear');
  const quickRow = document.getElementById('user-quick-actions-row');
  const openSchedBtn = document.getElementById('user-open-schedule-btn');
  const openSchedText = document.getElementById('user-open-schedule-text');
  const openCheatsheetBtn = document.getElementById('user-open-cheatsheet-btn');
  const tgUnauth = document.getElementById('user-tg-unlinked');
  const tgAuth = document.getElementById('user-tg-linked');
  const notifyLessonCheck = document.getElementById('user-notif-lesson-checkbox');
  const notifyNextDayCheck = document.getElementById('user-notif-nextday-checkbox');
  const logoutBtn = document.getElementById('user-logout-btn');

  const isLinked = Boolean(appState.userProfile.telegramLinked || appState.userProfile.isTelegramLinked || appState.userProfile.telegramId);
  appState.userProfile.telegramLinked = isLinked;
  if (!isLinked) {
    appState.userProfile.favorites = [];
    try { localStorage.removeItem('rsreu_user_favorites'); } catch (e) {}
  }

  const hasProfile = Boolean(isLinked);
  if (menuBtn) menuBtn.classList.toggle('active', hasProfile);
  if (menuIcon && menuInitial) {
    if (isLinked) {
      const rawName = String(appState.userProfile.firstName || appState.userProfile.username || 'П').trim().replace(/^@+/, '');
      const initialChar = rawName ? rawName.charAt(0).toUpperCase() : 'П';
      menuInitial.textContent = initialChar;
      menuInitial.classList.remove('hidden');
      menuIcon.classList.add('hidden');
    } else {
      menuInitial.textContent = '';
      menuInitial.classList.add('hidden');
      menuIcon.classList.remove('hidden');
    }
  }
  if (statusDot) statusDot.classList.toggle('hidden', !hasProfile);
  if (logoutBtn) logoutBtn.classList.toggle('hidden', !isLinked);
  const addPoiBtn = document.getElementById('map-add-poi-btn');
  if (addPoiBtn) {
    addPoiBtn.classList.toggle('hidden', !isLinked);
    if (!isLinked && appState.addingPoiMode) {
      appState.addingPoiMode = false;
      addPoiBtn.classList.remove('active');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = '';
    }
  }

  if (academicSec) {
    academicSec.classList.toggle('hidden', !isLinked);
  }
  if (tgSec) {
    tgSec.classList.toggle('hidden', isLinked);
  }

  if (nameEl) {
    if (isLinked) {
      nameEl.textContent = appState.userProfile.firstName || (appState.userProfile.username ? `@${appState.userProfile.username}` : 'Telegram-профиль');
    } else {
      nameEl.textContent = 'Гость';
    }
  }
  if (subEl) {
    if (isLinked && appState.userProfile.targetName) {
      const displayLec = appState.scheduleDirectory.lecturers.find(l => l.name === appState.userProfile.targetName);
      subEl.textContent = appState.userProfile.role === 'lecturer'
        ? `Преподаватель · ${displayLec ? (displayLec.fullName || displayLec.name) : appState.userProfile.targetName}`
        : `Студент · Группа ${appState.userProfile.targetName}`;
    } else if (isLinked) {
      subEl.textContent = 'Укажите свою учебную группу или ФИО преподавателя';
    } else {
      subEl.textContent = 'Войдите через Telegram для наиболее удобного взаимодействия!';
    }
  }
  if (targetInput) {
    if (document.activeElement !== targetInput) {
      if (appState.userProfile.role === 'lecturer' && appState.userProfile.targetName) {
        const displayLec = appState.scheduleDirectory.lecturers.find(l => l.name === appState.userProfile.targetName);
        targetInput.value = displayLec ? (displayLec.fullName || displayLec.name) : appState.userProfile.targetName;
      } else {
        targetInput.value = appState.userProfile.targetName || '';
      }
    }
  }
  if (targetClear) {
    targetClear.classList.toggle('hidden', !(targetInput && targetInput.value));
  }
  const canShowSched = Boolean(isLinked && appState.userProfile.targetName);
  const canShowCheatsheet = Boolean(isLinked && appState.userProfile.role === 'student' && appState.userProfile.targetName);
  if (openSchedBtn) {
    openSchedBtn.classList.toggle('hidden', !canShowSched);
  }
  if (openSchedText) {
    openSchedText.textContent = 'Моё расписание';
  }
  if (openCheatsheetBtn) {
    openCheatsheetBtn.classList.toggle('hidden', !canShowCheatsheet);
  }
  if (quickRow) {
    quickRow.classList.toggle('hidden', !canShowSched);
    quickRow.classList.toggle('single-col', canShowSched && !canShowCheatsheet);
  }
  if (tgUnauth) tgUnauth.classList.toggle('hidden', isLinked);
  if (tgAuth) tgAuth.classList.toggle('hidden', !isLinked);
  const lessonNotifOn = appState.userProfile.lessonRemindersEnabled !== undefined
    ? Boolean(appState.userProfile.lessonRemindersEnabled)
    : (appState.userProfile.notificationsEnabled !== false);
  const nextDayNotifOn = appState.userProfile.nextDayRemindersEnabled !== undefined
    ? Boolean(appState.userProfile.nextDayRemindersEnabled)
    : (appState.userProfile.notificationsEnabled !== false);
  if (notifyLessonCheck) {
    notifyLessonCheck.checked = lessonNotifOn;
  }
  if (notifyNextDayCheck) {
    notifyNextDayCheck.checked = nextDayNotifOn;
  }
  const activeThemePref = appState.userProfile.theme || document.documentElement.dataset.themePref || localStorage.getItem('theme') || 'system';
  document.querySelectorAll('[data-theme-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeVal === activeThemePref);
  });
}

function stopAuthSessionPolling() {
  if (appState.authPollTimer) {
    clearInterval(appState.authPollTimer);
    appState.authPollTimer = null;
  }
}

async function checkPendingAuthSessionOnce() {
  if (!appState.activeAuthSessionToken || appState.userProfile.telegramLinked) {
    stopAuthSessionPolling();
    return;
  }
  try {
    const res = await fetch('/api/user/auth-telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'session-check',
        sessionToken: appState.activeAuthSessionToken,
        role: appState.userProfile.role,
        targetName: appState.userProfile.targetName,
        theme: appState.userProfile.theme
      })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.status === 'expired') {
      stopAuthSessionPolling();
      appState.activeAuthSessionToken = '';
      return;
    }
    if (data.status === 'verified' && data.user) {
      stopAuthSessionPolling();
      appState.activeAuthSessionToken = '';
      appState.currentUserId = data.user.id;
      try { localStorage.setItem('rsreu_user_id', appState.currentUserId); } catch (e) {}
      mergeServerUserIntoProfile(data.user);
      appState.userProfile.telegramLinked = true;
      const feedbackEl = document.getElementById('user-tg-feedback');
      if (feedbackEl) feedbackEl.classList.add('hidden');
      updateUserMenuUI();
      renderLocalMarkers();
      if (appState.scheduleViewOpen) {
        const view = document.getElementById('schedule-view');
        if (view) updateScheduleSidebarListInPlace(view);
      }
      showToast('Telegram успешно подключён!');
      haptic('success');
    }
  } catch (e) {}
}

function startAuthSessionPolling() {
  stopAuthSessionPolling();
  if (!appState.activeAuthSessionToken || appState.userProfile.telegramLinked) return;
  appState.authPollTimer = setInterval(checkPendingAuthSessionOnce, 2000);
}

export async function startBrowserDeepLinkSession() {
  try {
    const res = await fetch('/api/user/auth-telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'session-start' })
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.botUsername) appState.botUsername = data.botUsername;
    if (data.sessionToken) {
      appState.activeAuthSessionToken = data.sessionToken;
      startAuthSessionPolling();
    }
    const botLink = document.getElementById('user-tg-deeplink');
    if (botLink && data.botLink) {
      botLink.href = data.botLink;
      botLink.classList.remove('hidden');
    }
    return data;
  } catch (e) {
    return null;
  }
}

export function setupUserProfileAndTheme() {
  const wrap = document.getElementById('user-menu-wrap');
  const btn = document.getElementById('user-menu-btn');
  const dropdown = document.getElementById('user-dropdown');
  const targetInput = document.getElementById('user-target-input');
  const targetClear = document.getElementById('user-target-clear');
  const suggestions = document.getElementById('user-target-suggestions');
  const openSchedBtn = document.getElementById('user-open-schedule-btn');
  const botLink = document.getElementById('user-tg-deeplink');
  const feedbackEl = document.getElementById('user-tg-feedback');
  const notifyLessonCheck = document.getElementById('user-notif-lesson-checkbox');
  const notifyNextDayCheck = document.getElementById('user-notif-nextday-checkbox');
  const logoutBtn = document.getElementById('user-logout-btn');

  applyTheme(localStorage.getItem('theme') || 'system');
  applyNetworkMode(localStorage.getItem('radikmap_network_mode') || 'normal', { notify: false });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      if ((appState.userProfile.theme || localStorage.getItem('theme') || 'system') === 'system') {
        applyTheme('system');
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemThemeChange);
    else if (mq.addListener) mq.addListener(onSystemThemeChange);
  }

  if (!wrap || !btn || !dropdown) return;

  window.addEventListener('focus', () => {
    if (appState.activeAuthSessionToken && !appState.userProfile.telegramLinked) {
      checkPendingAuthSessionOnce();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && appState.activeAuthSessionToken && !appState.userProfile.telegramLinked) {
      checkPendingAuthSessionOnce();
    }
  });

  if (botLink) {
    botLink.addEventListener('click', async (e) => {
      if (appState.userProfile.telegramLinked) return;
      if (feedbackEl) {
        feedbackEl.textContent = 'Нажмите «Запустить / Start» в открывшемся боте Telegram — вход выполнится автоматически…';
        feedbackEl.classList.remove('error', 'hidden');
      }
      if (appState.activeAuthSessionToken && botLink.href && botLink.href.includes('start=login_')) {
        startAuthSessionPolling();
        return;
      }
      e.preventDefault();
      const data = await startBrowserDeepLinkSession();
      if (data && data.botLink) {
        window.open(data.botLink, '_blank', 'noopener');
      }
    });
  }

  const closeDropdownBtn = document.getElementById('user-dropdown-close');
  if (closeDropdownBtn) {
    closeDropdownBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeUserDropdown();
    });
  }

  const backdrop = document.getElementById('user-profile-backdrop');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = backdrop ? backdrop.classList.contains('hidden') : dropdown.classList.contains('hidden');
    if (isHidden) {
      openUserDropdown();
    } else {
      closeUserDropdown();
    }
  });

  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeUserDropdown();
      }
    });
  }

  const renderTargetSuggestions = () => {
    if (!suggestions || !targetInput) return;
    const q = targetInput.value.trim().toLowerCase().replace(/ё/g, 'е');
    if (targetClear) targetClear.classList.toggle('hidden', !targetInput.value);

    const groupMatches = (appState.scheduleDirectory.groups || [])
      .filter(item => {
        if (!q) return true;
        const hay = `${item.name} группа ${item.faculty || ''} ${item.facultyCode || ''}`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q);
      })
      .map(item => ({
        role: 'student',
        name: item.name,
        display: item.name,
        label: `Группа ${item.name}`,
        meta: formatFacultyFullName(item.faculty || item.facultyCode || '')
      }));

    const lecMatches = (appState.scheduleDirectory.lecturers || [])
      .filter(item => {
        if (!q) return true;
        const hay = `${item.name} ${item.fullName || ''} ${item.regalia || ''}`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q);
      })
      .map(item => ({
        role: 'lecturer',
        name: item.name,
        display: item.fullName || item.name,
        label: item.fullName || item.name,
        meta: item.regalia || 'Преподаватель'
      }));

    const matches = [...groupMatches.slice(0, 8), ...lecMatches.slice(0, 8)].slice(0, 14);

    if (matches.length === 0) {
      suggestions.innerHTML = `<div class="user-target-option" style="color:var(--text-muted);cursor:default">Ничего не найдено</div>`;
      suggestions.classList.remove('hidden');
      return;
    }

    suggestions.innerHTML = matches.map(item => `
      <button type="button" class="user-target-option ${appState.userProfile.targetName === item.name ? 'active' : ''}" data-target-role="${escapeHtml(item.role)}" data-target-val="${escapeHtml(item.name)}" data-target-display="${escapeHtml(item.display)}">
        <span>${escapeHtml(item.label)}</span>
        <span style="color:var(--text-dim);font-size:11px">${escapeHtml(item.meta)}</span>
      </button>
    `).join('');
    suggestions.classList.remove('hidden');

    suggestions.querySelectorAll('[data-target-val]').forEach(optBtn => {
      optBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextRole = optBtn.dataset.targetRole === 'lecturer' ? 'lecturer' : 'student';
        const val = optBtn.dataset.targetVal;
        const display = optBtn.dataset.targetDisplay || val;
        appState.userProfile.role = nextRole;
        targetInput.value = display;
        suggestions.classList.add('hidden');
        syncUserProfileToServer({ role: nextRole, targetName: val });
        updateUserMenuUI();
        showToast(nextRole === 'lecturer' ? `Выбран преподаватель: ${display}` : `Выбрана группа ${val}`);
      });
    });
  };

  const commitTypedTargetInput = (showFeedback = false) => {
    if (!targetInput) return;
    const rawVal = targetInput.value.trim();
    if (!rawVal) {
      if (appState.userProfile.targetName) {
        syncUserProfileToServer({ targetName: '' });
        updateUserMenuUI();
      }
      return;
    }
    const norm = rawVal.toLowerCase().replace(/ё/g, 'е').replace(/^группа\s+/i, '').trim();
    const exactGroup = (appState.scheduleDirectory.groups || []).find(
      g => String(g.name || '').toLowerCase().replace(/ё/g, 'е') === norm
    );
    if (exactGroup) {
      if (appState.userProfile.targetName !== exactGroup.name || appState.userProfile.role !== 'student') {
        appState.userProfile.role = 'student';
        targetInput.value = exactGroup.name;
        syncUserProfileToServer({ role: 'student', targetName: exactGroup.name });
        updateUserMenuUI();
        if (showFeedback) showToast(`Выбрана группа ${exactGroup.name}`);
      }
      return;
    }
    const exactLec = (appState.scheduleDirectory.lecturers || []).find(
      l => String(l.name || '').toLowerCase().replace(/ё/g, 'е') === norm ||
           String(l.fullName || '').toLowerCase().replace(/ё/g, 'е') === norm
    );
    if (exactLec) {
      const disp = exactLec.fullName || exactLec.name;
      if (appState.userProfile.targetName !== exactLec.name || appState.userProfile.role !== 'lecturer') {
        appState.userProfile.role = 'lecturer';
        targetInput.value = disp;
        syncUserProfileToServer({ role: 'lecturer', targetName: exactLec.name });
        updateUserMenuUI();
        if (showFeedback) showToast(`Выбран преподаватель: ${disp}`);
      }
      return;
    }
    // Если пользователь ввёл номер группы вручную (даже если справочник ещё грузится)
    const cleanedGroup = rawVal.replace(/^группа\s+/i, '').trim();
    if (cleanedGroup && cleanedGroup !== appState.userProfile.targetName) {
      const nextRole = /\s/.test(cleanedGroup) && !/\d/.test(cleanedGroup) ? 'lecturer' : 'student';
      appState.userProfile.role = nextRole;
      syncUserProfileToServer({ role: nextRole, targetName: cleanedGroup });
      updateUserMenuUI();
      if (showFeedback) {
        showToast(nextRole === 'lecturer' ? `Выбран преподаватель: ${cleanedGroup}` : `Выбрана группа ${cleanedGroup}`);
      }
    }
  };

  if (targetInput) {
    targetInput.addEventListener('focus', renderTargetSuggestions);
    targetInput.addEventListener('input', renderTargetSuggestions);
    targetInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (suggestions) suggestions.classList.add('hidden');
        commitTypedTargetInput(true);
        targetInput.blur();
      }
    });
    targetInput.addEventListener('change', () => {
      setTimeout(() => commitTypedTargetInput(false), 120);
    });
    targetInput.addEventListener('blur', () => {
      setTimeout(() => commitTypedTargetInput(false), 180);
    });
  }

  if (targetClear && targetInput) {
    targetClear.addEventListener('click', (e) => {
      e.stopPropagation();
      targetInput.value = '';
      if (suggestions) suggestions.classList.add('hidden');
      syncUserProfileToServer({ targetName: '' });
      updateUserMenuUI();
      targetInput.focus();
    });
  }

  if (openSchedBtn) {
    openSchedBtn.addEventListener('click', () => {
      if (!appState.userProfile.targetName) return;
      closeUserDropdown();
      const entityType = appState.userProfile.role === 'lecturer' ? 'lecturer' : 'group';
      openEntitySchedule(entityType, appState.userProfile.targetName);
    });
  }

  const openCheatsheetBtn = document.getElementById('user-open-cheatsheet-btn');
  if (openCheatsheetBtn) {
    openCheatsheetBtn.addEventListener('click', async () => {
      if (!appState.userProfile.targetName) return;
      closeUserDropdown();
      await openEntitySchedule('group', appState.userProfile.targetName);
      openCheatSheetModal();
    });
  }

  document.querySelectorAll('[data-theme-val]').forEach(tBtn => {
    tBtn.addEventListener('click', () => {
      const nextTheme = tBtn.dataset.themeVal;
      applyTheme(nextTheme);
      syncUserProfileToServer({ theme: nextTheme });
    });
  });

  document.querySelectorAll('[data-netmode-val]').forEach(nBtn => {
    nBtn.addEventListener('click', () => {
      const nextMode = nBtn.dataset.netmodeVal === 'offline' ? 'offline' : 'normal';
      applyNetworkMode(nextMode, { notify: true });
    });
  });

  if (notifyLessonCheck) {
    notifyLessonCheck.addEventListener('change', () => {
      const nextLesson = Boolean(notifyLessonCheck.checked);
      const nextAny = nextLesson || Boolean(appState.userProfile.nextDayRemindersEnabled);
      syncUserProfileToServer({
        lessonRemindersEnabled: nextLesson,
        notificationsEnabled: nextAny
      });
      showToast(nextLesson ? 'Напоминания за 15 мин включены' : 'Напоминания за 15 мин отключены');
    });
  }

  if (notifyNextDayCheck) {
    notifyNextDayCheck.addEventListener('change', () => {
      const nextDay = Boolean(notifyNextDayCheck.checked);
      const nextAny = Boolean(appState.userProfile.lessonRemindersEnabled) || nextDay;
      syncUserProfileToServer({
        nextDayRemindersEnabled: nextDay,
        notificationsEnabled: nextAny
      });
      showToast(nextDay ? 'Сводка пар на завтра включена' : 'Сводка пар на завтра отключена');
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      appState.currentUserId = '';
      appState.userProfile = {
        role: 'student',
        targetName: '',
        notificationsEnabled: true,
        lessonRemindersEnabled: true,
        nextDayRemindersEnabled: true,
        telegramLinked: false,
        firstName: '',
        username: '',
        favorites: [],
        recentViews: {},
        lessonNotes: {},
        localMarkers: [],
        theme: appState.userProfile.theme || 'system',
        networkMode: appState.userProfile.networkMode || 'normal'
      };
      try {
        localStorage.removeItem('rsreu_user_id');
        localStorage.removeItem('rsreu_user_role');
        localStorage.removeItem('rsreu_user_target');
        localStorage.removeItem('rsreu_user_target_ts');
        localStorage.removeItem('rsreu_user_notif');
        localStorage.removeItem('rsreu_user_notif_lesson');
        localStorage.removeItem('rsreu_user_notif_nextday');
        localStorage.removeItem('rsreu_user_linked');
        localStorage.removeItem('rsreu_user_first_name');
        localStorage.removeItem('rsreu_user_username');
        localStorage.removeItem('rsreu_user_favorites');
        localStorage.removeItem('rsreu_user_recent');
        localStorage.removeItem('rsreu_user_notes');
      } catch (e) {}
      updateUserMenuUI();
      renderLocalMarkers();
      if (appState.scheduleViewOpen) {
        const view = document.getElementById('schedule-view');
        if (view) updateScheduleSidebarListInPlace(view);
      }
      showToast('Вы вышли из аккаунта');
    });
  }

  (async () => {
    try {
      if (tg && tg.initData && appState.telegramUser) {
        let localTargetTs = 0;
        try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
        const res = await fetch('/api/user/auth-telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'webapp',
            initData: tg.initData,
            role: appState.userProfile.role,
            targetName: appState.userProfile.targetName,
            theme: appState.userProfile.theme,
            targetUpdatedAt: localTargetTs
          })
        });
        if (res.ok) {
          const data = await res.json();
          const srvUser = data.user || data.profile;
          if (data.ok && srvUser) {
            appState.currentUserId = srvUser.id;
            try { localStorage.setItem('rsreu_user_id', appState.currentUserId); } catch (e) {}
            const prevWasLinked = Boolean(appState.userProfile.telegramLinked);
            const prevLocalFavs = prevWasLinked && Array.isArray(appState.userProfile.favorites) ? [...appState.userProfile.favorites] : [];
            const prevLocalTarget = appState.userProfile.targetName || '';
            const prevLocalRole = appState.userProfile.role || 'student';
            const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
            mergeServerUserIntoProfile(srvUser);
            appState.userProfile.telegramLinked = true;
            saveUserProfileLocalCache();
            const restorePatch = {};
            if ((!Array.isArray(srvUser.favorites) || srvUser.favorites.length === 0) && prevWasLinked && prevLocalFavs.length > 0) {
              restorePatch.favorites = prevLocalFavs;
            }
            if ((!srvUser.targetName || localTargetTs > srvUpdatedAt) && prevLocalTarget && srvUser.targetName !== prevLocalTarget) {
              restorePatch.targetName = prevLocalTarget;
              restorePatch.role = prevLocalRole;
            }
            if (Object.keys(restorePatch).length > 0) {
              syncUserProfileToServer(restorePatch);
            }
            updateUserMenuUI();
            updateSmartNextClassPill();
            if (appState.scheduleViewOpen) {
              const view = document.getElementById('schedule-view');
              if (view) updateScheduleSidebarListInPlace(view);
              if (!appState.currentEntitySchedule && appState.userProfile.targetName) {
                const entityType = appState.userProfile.role === 'lecturer' ? 'lecturer' : 'group';
                selectScheduleEntity(entityType, appState.userProfile.targetName, { switchMobileToDetail: true });
              }
            }
            return;
          }
        }
      }

      if (appState.currentUserId) {
        let localTargetTs = 0;
        try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
        const res = await fetch(`/api/user/profile?userId=${encodeURIComponent(appState.currentUserId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.botUsername) appState.botUsername = data.botUsername;
          const srvUser = data.user || data.profile;
          if (srvUser) {
            const localTheme = localStorage.getItem('theme');
            const prevWasLinked = Boolean(appState.userProfile.telegramLinked);
            const prevLocalFavs = prevWasLinked && Array.isArray(appState.userProfile.favorites) ? [...appState.userProfile.favorites] : [];
            const prevLocalTarget = appState.userProfile.targetName || '';
            const prevLocalRole = appState.userProfile.role || 'student';
            const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
            mergeServerUserIntoProfile(srvUser);
            if (!localTheme) {
              appState.userProfile.theme = 'system';
            }
            applyTheme(appState.userProfile.theme);
            const restorePatch = {};
            if ((!Array.isArray(srvUser.favorites) || srvUser.favorites.length === 0) && prevWasLinked && prevLocalFavs.length > 0) {
              restorePatch.favorites = prevLocalFavs;
            }
            if ((!srvUser.targetName || localTargetTs > srvUpdatedAt) && prevLocalTarget && srvUser.targetName !== prevLocalTarget) {
              restorePatch.targetName = prevLocalTarget;
              restorePatch.role = prevLocalRole;
            }
            if (Object.keys(restorePatch).length > 0) {
              syncUserProfileToServer(restorePatch);
            }
            updateSmartNextClassPill();
            if (appState.scheduleViewOpen) {
              const view = document.getElementById('schedule-view');
              if (view) updateScheduleSidebarListInPlace(view);
              if (!appState.currentEntitySchedule && appState.userProfile.targetName) {
                const entityType = appState.userProfile.role === 'lecturer' ? 'lecturer' : 'group';
                selectScheduleEntity(entityType, appState.userProfile.targetName, { switchMobileToDetail: true });
              }
            }
          } else if (appState.userProfile.telegramLinked || appState.userProfile.targetName || appState.userProfile.firstName || appState.userProfile.username) {
            const lessonFlag = appState.userProfile.lessonRemindersEnabled !== false;
            const nextDayFlag = appState.userProfile.nextDayRemindersEnabled !== false;
            await syncUserProfileToServer({
              role: appState.userProfile.role || 'student',
              targetName: appState.userProfile.targetName || '',
              notificationsEnabled: lessonFlag || nextDayFlag,
              lessonRemindersEnabled: lessonFlag,
              nextDayRemindersEnabled: nextDayFlag,
              firstName: appState.userProfile.firstName || '',
              username: appState.userProfile.username || '',
              favorites: Array.isArray(appState.userProfile.favorites) ? appState.userProfile.favorites : [],
              recentViews: appState.userProfile.recentViews && typeof appState.userProfile.recentViews === 'object' ? appState.userProfile.recentViews : {},
              theme: appState.userProfile.theme || 'system'
            });
          }
        }
      }
    } catch (e) {}
    updateUserMenuUI();
  })();
}

