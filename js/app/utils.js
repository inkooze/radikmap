import { haptic, tg } from './telegram.js';
import { appState } from './state.js';

// ================ УТИЛИТЫ ================

export function formatRoomName(name) {
  if (!name) return '';
  return name.replace(/^Аудитория\s+(Спортзал|Зал|Стадион|Бассейн|Буфет|Столовая|Гардероб|Деканат|Библиотека)/i, '$1');
}

export function naturalRoomSort(a, b) {
  const nameA = formatRoomName(a.meta?.name || '').toLowerCase();
  const nameB = formatRoomName(b.meta?.name || '').toLowerCase();
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return collator.compare(nameA, nameB);
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderMultiline(s) {
  return escapeHtml(s).replace(/\n/g, '<br>');
}


// ================ ПОДЕЛИТЬСЯ (ЧИСТЫЕ ССЫЛКИ + ШТОРКА НА МОБИЛЬНЫХ) ================

export function buildCleanShareUrl(paramsObj = {}) {
  const cleanUrl = new URL(location.origin + location.pathname);
  for (const [k, v] of Object.entries(paramsObj)) {
    if (v !== undefined && v !== null && v !== '') {
      cleanUrl.searchParams.set(k, String(v));
    }
  }
  cleanUrl.hash = '';
  return cleanUrl.toString();
}

async function copyTextToClipboard(text, successMsg = 'Ссылка скопирована') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
    haptic('success');
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
      haptic('success');
      document.body.removeChild(ta);
      return true;
    } catch (err) {
      document.body.removeChild(ta);
      showToast('Не удалось скопировать ссылку');
      return false;
    }
  }
}

function openMobileShareSheet(cleanUrl, shareTitle = 'Карта и расписание РГРТУ') {
  const backdrop = document.getElementById('share-sheet-backdrop');
  if (!backdrop) {
    copyTextToClipboard(cleanUrl);
    return;
  }
  const urlPreview = document.getElementById('share-sheet-url-preview');
  if (urlPreview) urlPreview.textContent = cleanUrl;
  backdrop.classList.remove('hidden');

  const closeSheet = () => backdrop.classList.add('hidden');
  document.getElementById('share-sheet-close')?.addEventListener('click', closeSheet, { once: true });
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeSheet();
  };

  const tgBtn = document.getElementById('share-sheet-tg');
  if (tgBtn) {
    tgBtn.onclick = () => {
      closeSheet();
      const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(cleanUrl)}&text=${encodeURIComponent(shareTitle)}`;
      if (tg && typeof tg.openTelegramLink === 'function') {
        tg.openTelegramLink(tgShareUrl);
      } else {
        window.open(tgShareUrl, '_blank', 'noopener');
      }
    };
  }

  const vkBtn = document.getElementById('share-sheet-vk');
  if (vkBtn) {
    vkBtn.onclick = () => {
      closeSheet();
      const vkShareUrl = `https://vk.com/share.php?url=${encodeURIComponent(cleanUrl)}&title=${encodeURIComponent(shareTitle)}`;
      window.open(vkShareUrl, '_blank', 'noopener');
    };
  }

  const nativeBtn = document.getElementById('share-sheet-native');
  if (nativeBtn) {
    nativeBtn.onclick = async () => {
      closeSheet();
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: shareTitle, url: cleanUrl });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }
      await copyTextToClipboard(cleanUrl);
    };
  }

  const copyBtn = document.getElementById('share-sheet-copy');
  if (copyBtn) {
    copyBtn.onclick = async () => {
      closeSheet();
      await copyTextToClipboard(cleanUrl);
    };
  }
}

export async function triggerSmartShare(cleanUrl, shareTitle = 'Карта и расписание РГРТУ') {
  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (!isMobile) {
    await copyTextToClipboard(cleanUrl);
    return;
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: shareTitle, url: cleanUrl });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  openMobileShareSheet(cleanUrl, shareTitle);
}

export function attachShareListener(panel, id) {
  const icon = panel.querySelector('.share-icon');
  if (!icon) return;
  icon.addEventListener('click', async (e) => {
    e.stopPropagation();
    const meta = appState.roomsMeta[id];
    if (!meta) return;
    const cleanUrl = buildCleanShareUrl({
      building: meta.building,
      floor: meta.floor != null ? meta.floor : undefined,
      room: id
    });
    const title = `${formatRoomName(meta.name || id)} · РГРТУ`;
    await triggerSmartShare(cleanUrl, title);
  });
}

// ================ TOAST ================

export function showToast(text) {
  document.querySelectorAll('#map-wrap .toast').forEach(el => el.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.getElementById('map-wrap').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, 2000);
}

