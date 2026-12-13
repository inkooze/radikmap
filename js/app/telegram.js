import { appState } from './state.js';

// ================ TELEGRAM ================

export const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;

function syncTelegramSafeAreas() {
  if (!tg) return;
  const isFs = Boolean(tg.isFullscreen);
  document.body.classList.toggle('tg-fullscreen', isFs);
  const safeTop = Math.max(0, Number(tg.safeAreaInset?.top || 0));
  const contentTop = Math.max(0, Number(tg.contentSafeAreaInset?.top || 0));
  const safeBottom = Math.max(0, Number(tg.safeAreaInset?.bottom || 0));
  const contentBottom = Math.max(0, Number(tg.contentSafeAreaInset?.bottom || 0));
  const areaTop = safeTop;
  const totalTop = isFs
    ? Math.max(44, safeTop + contentTop)
    : (safeTop + contentTop);
  document.documentElement.style.setProperty('--tg-area-top', `${Math.round(areaTop)}px`);
  document.documentElement.style.setProperty('--tg-safe-top', `${Math.round(totalTop)}px`);
  document.documentElement.style.setProperty('--tg-safe-bottom', `${Math.round(safeBottom + contentBottom)}px`);
}

export function initTelegram() {
  if (!tg) return;
  try {
    const hasVersionCheck = typeof tg.isVersionAtLeast === 'function';
    const canDisableSwipes = hasVersionCheck && tg.isVersionAtLeast('7.7') && typeof tg.disableVerticalSwipes === 'function';
    const canRequestFs = hasVersionCheck && tg.isVersionAtLeast('8.0') && typeof tg.requestFullscreen === 'function';
    const isMobileViewport = window.innerWidth <= 900 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const shouldRequestFs = canRequestFs && isMobileViewport;

    tg.ready();
    tg.expand?.();
    if (canDisableSwipes) {
      tg.disableVerticalSwipes();
    }
    if (shouldRequestFs && !tg.isFullscreen) {
      try { tg.requestFullscreen(); } catch (e) {}
    }

    const ensureFullWindow = () => {
      try {
        tg.expand?.();
        if (canDisableSwipes) {
          tg.disableVerticalSwipes();
        }
        if (shouldRequestFs && !tg.isFullscreen) {
          tg.requestFullscreen();
        }
        syncTelegramSafeAreas();
      } catch (e) {}
    };
    setTimeout(ensureFullWindow, 180);
    setTimeout(ensureFullWindow, 600);

    document.body.classList.add('tg-webapp');
    syncTelegramSafeAreas();
    appState.telegramUser = tg.initDataUnsafe?.user || null;
    if (!localStorage.getItem('theme') && tg.colorScheme) {
      document.documentElement.dataset.theme = tg.colorScheme === 'dark' ? 'dark' : 'light';
    }
    tg.onEvent?.('themeChanged', () => {
      if (localStorage.getItem('theme')) return;
      document.documentElement.dataset.theme = tg.colorScheme === 'dark' ? 'dark' : 'light';
    });
    tg.onEvent?.('fullscreenChanged', syncTelegramSafeAreas);
    tg.onEvent?.('safeAreaChanged', syncTelegramSafeAreas);
    tg.onEvent?.('contentSafeAreaChanged', syncTelegramSafeAreas);
    tg.onEvent?.('viewportChanged', syncTelegramSafeAreas);
  } catch (e) {
    console.warn('[telegram] init failed', e);
  }
}

export function haptic(type = 'light') {
  if (!tg || !tg.initData || typeof tg.isVersionAtLeast !== 'function' || !tg.isVersionAtLeast('6.1')) return;
  if (tg.HapticFeedback) {
    try {
      if (type === 'light') tg.HapticFeedback.impactOccurred('light');
      else if (type === 'success') tg.HapticFeedback.notificationOccurred('success');
      else if (type === 'error') tg.HapticFeedback.notificationOccurred('error');
    } catch (e) { /* no-op */ }
  }
}

