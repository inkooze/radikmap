import { BREAKS, LESSON_TYPES, MONTH_NAMES, normalizeClientLessonType } from './config.js';
import { tg } from './telegram.js';
import { showToast } from './utils.js';
import { appState } from './state.js';
import { formatRoomWithBuildingSuffix, resolveLessonBuildingCode } from './room-panel.js';
import {
  STANDARD_TIME_SLOTS,
  buildLessonNoteKey,
  formatSubgroupDisplay,
  getRoomWeekTriggerLabel,
  normalizeLessonTimeSlot
} from './schedule-parser.js';
import { getCurrentWeekTriggerLabel } from './schedule-view.js';

export const DOWNLOAD_SVG_ICON = `<svg class="action-icon-download" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11.5"/><path d="m7.75 11.25 4.25 4.25 4.25-4.25"/><path d="M5 19.5h14"/></svg>`;

const MDI_BADGE_PATHS = {
  book: 'M19 2L14 6.5V17.5L19 13V2M6.5 5C4.55 5 2.45 5.4 1 6.5V21.16C1 21.41 1.25 21.66 1.5 21.66C1.6 21.66 1.65 21.59 1.75 21.59C3.1 20.94 5.05 20.5 6.5 20.5C8.45 20.5 10.55 20.9 12 22C13.35 21.15 15.8 20.5 17.5 20.5C19.15 20.5 20.85 20.81 22.25 21.56C22.35 21.61 22.4 21.59 22.5 21.59C22.75 21.59 23 21.34 23 21.09V6.5C22.4 6.05 21.75 5.75 21 5.5V19C19.9 18.65 18.7 18.5 17.5 18.5C15.8 18.5 13.35 19.15 12 20V6.5C10.55 5.4 8.45 5 6.5 5Z',
  fx: 'M12.42 5.29C11.32 5.19 10.35 5.93 10.17 7.01L9.67 10H13V12H9.33L8.24 18.59C7.92 20.57 6.19 22 4.19 22C3.5 22 2.86 21.84 2.27 21.54L3.16 19.75C3.47 19.91 3.82 20 4.19 20C5.21 20 6.09 19.27 6.26 18.26L7.31 12H5V10H7.65L8.2 6.68C8.55 4.54 10.5 3.09 12.66 3.29C13.39 3.36 14.08 3.63 14.66 4.07L13.46 5.67C13.15 5.44 12.79 5.32 12.42 5.29M22 13.65L20.59 12.24L17.76 15.07L14.93 12.24L13.5 13.65L16.35 16.5L13.5 19.31L14.93 20.72L17.76 17.89L20.59 20.72L22 19.31L19.17 16.5L22 13.65Z',
  microscope: 'M11.68 4.4L9.56 2.28L6.03 5.81L8.15 7.93L6.74 9.35L5.32 7.93L3.91 9.35L7.44 12.88L8.86 11.47L7.44 10.05L8.86 8.64L10.97 10.76L14.5 7.23L12.39 5.11L13.1 4.4C14.12 3.92 15.27 3.74 16.41 3.92C19.55 4.41 21.7 7.35 21.21 10.5C20.92 12.37 19.72 13.97 18 14.79V13.17C19.24 12.08 19.65 10.32 19 8.79C18.35 7.27 16.79 6.34 15.14 6.5C14.43 6.57 13.75 6.84 13.19 7.29L11.78 5.88L12.39 5.11L11.68 4.4M5 16V18H10.5C11.47 18 12.35 18.56 12.76 19.44L13 20H3V22H21V20H18C19.93 18.54 21 16.27 21 13.85V11H19V13.85C19 16.14 17.14 18 14.85 18H14.15C13.61 16.8 12.41 16 11.09 16H5Z',
  comment: 'M9,22A1,1 0 0,1 8,21V18H4A2,2 0 0,1 2,16V4C2,2.89 2.9,2 4,2H20A2,2 0 0,1 22,4V16A2,2 0 0,1 20,18H13.9L10.2,21.71C10,21.9 9.75,22 9.5,22V22H9M10,16V19.08L13.08,16H20V4H4V16H10Z',
  check: 'M12 2C6.5 2 2 6.5 2 12S6.5 22 12 22 22 17.5 22 12 17.5 2 12 2M10 17L5 12L6.41 10.59L10 14.17L17.59 6.58L19 8L10 17Z',
  school: 'M12,3L1,9L12,15L21,10.09V17H23V9M5,13.18V17.18L12,21L19,17.18V13.18L12,17L5,13.18Z'
};

function drawCanvasBadge(ctx, text, x, y) {
  ctx.save();
  const norm = normalizeClientLessonType(text);
  const badgeMap = {
    'Лек.': { bg: '#e4ffe8', text: '#1b952d', border: '#c6f5cd', icon: 'book' },
    'Упр.': { bg: '#eff7fd', text: '#4386bb', border: '#d2e8fb', icon: 'fx' },
    'Лаб.': { bg: '#fbf0fe', text: '#c05fdd', border: '#f3d9fd', icon: 'microscope' },
    'Конс.': { bg: '#fef3c7', text: '#d97706', border: '#fde68a', icon: 'comment' },
    'Зач.': { bg: '#ccfbf1', text: '#0d9488', border: '#99f6e4', icon: 'check' },
    'Экз.': { bg: '#ffe4e6', text: '#e11d48', border: '#fecdd3', icon: 'school' }
  };
  const cfg = badgeMap[norm] || { bg: '#f1f5f9', text: '#475569', border: '#e2e8f0', icon: 'dot' };
  const h = 20;

  ctx.font = 'bold 11px Onest, sans-serif';
  const textW = norm ? ctx.measureText(norm).width : 0;
  const w = norm ? Math.max(58, Math.ceil(22 + textW + 8)) : 32;
  const r = 6;

  ctx.fillStyle = cfg.bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = cfg.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  if (MDI_BADGE_PATHS[cfg.icon] && typeof Path2D !== 'undefined') {
    ctx.save();
    ctx.translate(x + 5, y + 4);
    ctx.scale(12 / 24, 12 / 24);
    ctx.fillStyle = cfg.text;
    ctx.fill(new Path2D(MDI_BADGE_PATHS[cfg.icon]));
    ctx.restore();
  }

  ctx.font = 'bold 11px Onest, sans-serif';
  ctx.fillStyle = cfg.text;
  ctx.textAlign = 'left';
  ctx.fillText(norm || '', x + 20, y + 14);

  ctx.restore();
  return w;
}

async function saveCanvasPng(canvas, filename, title = '') {
  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

  if (isMobile && blob && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        // Передаём только файл картинки без дублирующего текста или заголовка
        await navigator.share({
          files: [file]
        });
        showToast('Изображение готово к отправке');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const dataUrl = canvas.toDataURL('image/png');

  if (isMobile) {
    try {
      const tgId = appState.telegramUser?.id || appState.userProfile?.telegramId || null;
      const inTgWebApp = Boolean(tg && tg.initData);
      const res = await fetch('/api/export-png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          filename,
          title: '',
          sendToTelegram: Boolean(inTgWebApp && tgId),
          telegramId: tgId,
          initData: inTgWebApp ? tg.initData : '',
          userId: appState.currentUserId || ''
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.url) {
          const fullUrl = new URL(data.url, location.origin).toString();
          if (inTgWebApp && typeof tg.downloadFile === 'function') {
            try {
              tg.downloadFile({ url: fullUrl, file_name: filename });
            } catch (e) {}
          }
          if (data.sentToTelegram) {
            showToast('Отправлено в чат с ботом — сохраните в галерею в 1 касание');
            return;
          }
          const a = document.createElement('a');
          a.href = fullUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          showToast('Изображение сохранено в PNG');
          return;
        }
      }
    } catch (e) {}
  }

  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Изображение сохранено в PNG');
}

function wrapCanvasLines(ctx, text, maxWidth) {
  if (!text) return [];
  const words = String(text).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function formatSchedulePngSubtitle(triggerLabel) {
  const raw = String(triggerLabel || '').trim();
  const m = raw.match(/(\d{2}\.\d{2}\.\d{4})/);
  const dateStr = m ? m[1] : raw;
  const isZnam = raw.toLowerCase().includes('знам');
  const isChisl = raw.toLowerCase().includes('числ');
  const parity = isZnam ? 'Знаменатель' : (isChisl ? 'Числитель' : '');
  return parity ? `Неделя ${dateStr} · ${parity}` : `Неделя ${dateStr}`;
}


export function exportCheatSheetToPng() {
  if (!appState.currentEntityData) return;
  const list = Array.isArray(appState.currentEntityData.cheatSheet) ? appState.currentEntityData.cheatSheet : [];
  if (!list.length) return;

  const bg = '#ffffff';
  const cardBg = '#f8fafc';
  const textMain = '#0f172a';
  const textMuted = '#64748b';
  const borderCol = '#e2e8f0';

  const W = 960;
  const subjColW = 230;
  const detColW = W - 48 - subjColW;
  const padX = 24;
  const tableTop = 58;
  const headerH = 40;

  // Pre-measure dynamic row heights using offscreen canvas context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = '600 13px Onest, sans-serif';

  const rowHeights = list.map(item => {
    const subj = String(item.subject || item.headerLabel || '').replace(/:+$/, '');
    const subjLines = wrapCanvasLines(mctx, subj, subjColW - 28);
    const subjH = Math.max(24, subjLines.length * 18);

    mctx.font = '500 12.5px Onest, sans-serif';
    const rows = Array.isArray(item.rows) ? item.rows : [];
    let rowsTotalH = 0;
    rows.forEach(row => {
      const badgesCount = (row.types || []).length;
      const badgesWidth = badgesCount * 58;
      const textMaxW = Math.max(160, detColW - badgesWidth - 28);
      const textLines = wrapCanvasLines(mctx, row.text || '', textMaxW);
      const rowItemH = Math.max(24, textLines.length * 18 + 4);
      rowsTotalH += rowItemH + 6;
    });

    return Math.max(54, Math.max(subjH, rowsTotalH) + 18);
  });

  const totalTableH = headerH + rowHeights.reduce((a, b) => a + b, 0);
  const H = tableTop + totalTableH + 28;

  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Clean title without subtitle
  ctx.fillStyle = textMain;
  ctx.font = 'bold 22px Onest, sans-serif';
  ctx.fillText(`Группа ${appState.currentEntityData.name}`, padX, 36);

  // Table header
  ctx.fillStyle = cardBg;
  ctx.fillRect(padX, tableTop, W - padX * 2, headerH);

  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1;
  ctx.strokeRect(padX, tableTop, W - padX * 2, totalTableH);

  ctx.fillStyle = textMuted;
  ctx.font = 'bold 11.5px Onest, sans-serif';
  ctx.fillText('ДИСЦИПЛИНА', padX + 14, tableTop + 25);
  ctx.fillText('ВИД ЗАНЯТИЙ И ПРЕПОДАВАТЕЛИ', padX + subjColW + 14, tableTop + 25);

  // Vertical column divider
  ctx.beginPath();
  ctx.moveTo(padX + subjColW, tableTop);
  ctx.lineTo(padX + subjColW, tableTop + totalTableH);
  ctx.stroke();

  let curY = tableTop + headerH;
  list.forEach((item, idx) => {
    const rH = rowHeights[idx];
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, curY);
    ctx.lineTo(W - padX, curY);
    ctx.stroke();

    ctx.fillStyle = textMain;
    ctx.font = '600 13px Onest, sans-serif';
    const subj = String(item.subject || item.headerLabel || '').replace(/:+$/, '');
    const subjLines = wrapCanvasLines(ctx, subj, subjColW - 28);
    subjLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, padX + 14, curY + 24 + lIdx * 18);
    });

    const rows = Array.isArray(item.rows) ? item.rows : [];
    let rowItemY = curY + 14;
    rows.forEach(row => {
      let bx = padX + subjColW + 14;
      (row.types || []).forEach(t => {
        const bw = drawCanvasBadge(ctx, t, bx, rowItemY);
        bx += bw + 6;
      });

      ctx.fillStyle = textMain;
      ctx.font = '500 12.5px Onest, sans-serif';
      const textMaxW = Math.max(160, detColW - (bx - (padX + subjColW)) - 14);
      const lecLines = wrapCanvasLines(ctx, row.text || '', textMaxW);
      lecLines.forEach((ln, lnIdx) => {
        ctx.fillText(ln, bx + 4, rowItemY + 14 + lnIdx * 18);
      });

      const itemTotalH = Math.max(24, lecLines.length * 18 + 4);
      rowItemY += itemTotalH + 6;
    });

    curY += rH;
  });

  saveCanvasPng(canvas, `cheatsheet-${appState.currentEntityData.name}.png`, `Шпаргалка группы ${appState.currentEntityData.name}`);
}

const SITE_BADGE_PALETTE = {
  lec:  { bg: '#e4ffe8', text: '#1b952d' },
  pr:   { bg: '#eff7fd', text: '#4386bb' },
  lab:  { bg: '#fbf0fe', text: '#c05fdd' },
  cons: { bg: '#fff7ed', text: '#d97706' },
  zach: { bg: '#ecfdf5', text: '#059669' },
  exam: { bg: '#fef2f2', text: '#dc2626' }
};

function getSiteBadgeSpec(rawType) {
  const norm = normalizeClientLessonType(rawType);
  if (!norm) return null;
  const info = LESSON_TYPES[norm];
  if (info && SITE_BADGE_PALETTE[info.cls]) {
    return { cls: info.cls, ...SITE_BADGE_PALETTE[info.cls], label: norm };
  }
  return { cls: 'pr', bg: '#eff7fd', text: '#4386bb', label: norm };
}

function drawSiteLessonTypeBadge(ctx, spec, x, y) {
  if (!spec) return 0;
  ctx.save();
  ctx.font = '700 11px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
  const textW = ctx.measureText(spec.label).width;
  const iconSpace = 13;
  const padL = 6;
  const padR = 8;
  const bw = Math.ceil(padL + iconSpace + textW + padR);
  const bh = 20;

  ctx.fillStyle = spec.bg;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 10);
  ctx.fill();

  // Mini vector icon inside badge matching .badge .mdi
  ctx.strokeStyle = spec.text;
  ctx.fillStyle = spec.text;
  ctx.lineWidth = 1.4;
  const ix = x + padL + 5;
  const iy = y + bh / 2;
  if (spec.cls === 'lec') {
    ctx.beginPath();
    ctx.roundRect(ix - 4.5, iy - 3.5, 9, 7, 1.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ix, iy - 3.5);
    ctx.lineTo(ix, iy + 3.5);
    ctx.stroke();
  } else if (spec.cls === 'lab') {
    ctx.beginPath();
    ctx.moveTo(ix - 2, iy - 4);
    ctx.lineTo(ix + 2, iy - 4);
    ctx.moveTo(ix - 1, iy - 4);
    ctx.lineTo(ix - 1, iy - 1);
    ctx.lineTo(ix - 4, iy + 4);
    ctx.lineTo(ix + 4, iy + 4);
    ctx.lineTo(ix + 1, iy - 1);
    ctx.lineTo(ix + 1, iy - 4);
    ctx.stroke();
  } else if (spec.cls === 'pr') {
    ctx.beginPath();
    ctx.moveTo(ix - 3.5, iy + 3.5);
    ctx.lineTo(ix + 2.5, iy - 2.5);
    ctx.lineTo(ix + 4, iy - 1);
    ctx.lineTo(ix - 2, iy + 5);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(ix, iy, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = spec.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.label, x + padL + iconSpace, y + bh / 2 + 0.5);
  ctx.restore();
  return bw;
}

function layoutSubjectWithInlineBadge(ctx, subjectText, badgeW, maxWidth) {
  const words = String(subjectText || 'Занятие').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return ['Занятие'];
  const lines = [];
  let cur = '';
  let isFirstLine = true;
  const firstLineAvail = Math.max(60, maxWidth - (badgeW > 0 ? badgeW + 6 : 0));

  for (const w of words) {
    const avail = isFirstLine ? firstLineAvail : maxWidth;
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > avail && cur) {
      lines.push(cur);
      cur = w;
      isFirstLine = false;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function layoutColoredSegmentsLines(ctx, segments, maxWidth) {
  const tokens = [];
  for (const seg of segments) {
    const parts = String(seg.text || '').split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      tokens.push({ text: p, color: seg.color, weight: seg.weight || '500' });
    }
  }
  const lines = [];
  let currentLine = [];
  let currentWidth = 0;

  for (const tok of tokens) {
    const isSpace = /^\s+$/.test(tok.text);
    if (isSpace && currentLine.length === 0) continue;
    ctx.font = `${tok.weight} 12.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif`;
    const w = ctx.measureText(tok.text).width;
    if (currentWidth + w > maxWidth && currentLine.length > 0 && !isSpace) {
      lines.push(currentLine);
      currentLine = [tok];
      currentWidth = w;
    } else {
      currentLine.push(tok);
      currentWidth += w;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);
  return lines;
}

function renderScheduleTableToPng({ title, subtitle, rawDays, mode = 'group', filename = 'schedule.png' }) {
  const days = (Array.isArray(rawDays) && rawDays.length > 0)
    ? rawDays
    : ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'].map(dayName => ({
        dayName, date: '', lessons: []
      }));

  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const palette = isLight
    ? {
        canvasBg: '#f8fafc',
        panelBg: '#ffffff',
        headerBg: '#f1f5f9',
        timeColBg: '#f8fafc',
        border: '#e2e8f0',
        cellBorder: 'rgba(226, 232, 240, 0.9)',
        textBright: '#0f172a',
        textMain: '#1e293b',
        textMuted: '#64748b',
        textDim: '#94a3b8',
        textAccent: '#2563eb',
        btnActive: '#2563eb',
        todayColBg: 'rgba(37, 99, 235, 0.035)',
        todayHeadBg: 'rgba(37, 99, 235, 0.08)',
        rowNowBg: 'rgba(37, 99, 235, 0.05)',
        rowNowTodayBg: 'rgba(37, 99, 235, 0.09)',
        pairPillBg: '#ffffff',
        pairPillBorder: '#cbd5e1',
        noteBg: 'rgba(245, 158, 11, 0.12)',
        noteBorder: 'rgba(245, 158, 11, 0.35)',
        noteText: '#b45309'
      }
    : {
        canvasBg: '#0e0f12',
        panelBg: '#18181b',
        headerBg: '#1f2229',
        timeColBg: '#22242a',
        border: '#27272a',
        cellBorder: 'rgba(63, 63, 70, 0.55)',
        textBright: '#fafafa',
        textMain: '#e4e4e7',
        textMuted: '#a1a1aa',
        textDim: '#71717a',
        textAccent: '#60a5fa',
        btnActive: '#3b82f6',
        todayColBg: 'rgba(59, 130, 246, 0.045)',
        todayHeadBg: 'rgba(59, 130, 246, 0.11)',
        rowNowBg: 'rgba(59, 130, 246, 0.055)',
        rowNowTodayBg: 'rgba(59, 130, 246, 0.10)',
        pairPillBg: '#18181b',
        pairPillBorder: '#3f3f46',
        noteBg: 'rgba(245, 158, 11, 0.14)',
        noteBorder: 'rgba(245, 158, 11, 0.35)',
        noteText: '#fbbf24'
      };

  const refNow = new Date();
  let todayISO = '';
  let tomorrowISO = '';
  let mskDay = refNow.getDate();
  let mskMonth = refNow.getMonth() + 1;
  let tomDay = mskDay;
  let tomMonth = mskMonth;
  let nowMin = refNow.getHours() * 60 + refNow.getMinutes();

  try {
    const parts = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Moscow',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(refNow).forEach(p => { parts[p.type] = p.value; });
    if (parts.year && parts.month && parts.day) {
      todayISO = `${parts.year}-${parts.month}-${parts.day}`;
      mskDay = parseInt(parts.day, 10);
      mskMonth = parseInt(parts.month, 10);
      const h = parseInt(parts.hour || '0', 10);
      const m = parseInt(parts.minute || '0', 10);
      nowMin = (h === 24 ? 0 : h) * 60 + m;

      const tomRef = new Date(Date.UTC(parseInt(parts.year, 10), mskMonth - 1, mskDay + 1, 12, 0, 0));
      const tParts = {};
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Moscow',
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(tomRef).forEach(p => { tParts[p.type] = p.value; });
      if (tParts.year && tParts.month && tParts.day) {
        tomorrowISO = `${tParts.year}-${tParts.month}-${tParts.day}`;
        tomDay = parseInt(tParts.day, 10);
        tomMonth = parseInt(tParts.month, 10);
      }
    }
  } catch (e) {}

  const isDayToday = (day) => {
    if (!day) return false;
    if (typeof day.date === 'string' && day.date) return day.date === todayISO;
    if (day.date && typeof day.date === 'object') {
      return day.date.d === mskDay && day.date.m === mskMonth;
    }
    return false;
  };

  const isDayTomorrow = (day) => {
    if (!day) return false;
    if (typeof day.date === 'string' && day.date) return day.date === tomorrowISO;
    if (day.date && typeof day.date === 'object') {
      return day.date.d === tomDay && day.date.m === tomMonth;
    }
    return false;
  };

  const formatDayHeaderDate = (day) => {
    if (day.dateText) return day.dateText;
    if (day.dateLabel) return day.dateLabel;
    if (typeof day.date === 'string' && day.date.includes('-')) {
      const [, mStr, dStr] = day.date.split('-');
      if (dStr && mStr) {
        return `${parseInt(dStr, 10)} ${MONTH_NAMES[parseInt(mStr, 10) - 1] || ''}`;
      }
    }
    return '';
  };

  const slotSet = new Set(STANDARD_TIME_SLOTS);
  days.forEach(d => {
    (d.lessons || []).forEach(l => {
      if (l.time) slotSet.add(normalizeLessonTimeSlot(l.time));
    });
  });
  const allSlots = [...slotSet].filter(Boolean).sort((a, b) => a.localeCompare(b));

  const hasTodayCol = days.some(d => isDayToday(d));
  let nowRowIdx = -1;
  let nextRowIdx = -1;
  if (hasTodayCol && allSlots.length > 0) {
    const slotBounds = allSlots.map(s => {
      const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
      return m
        ? { startMin: parseInt(m[1], 10) * 60 + parseInt(m[2], 10), endMin: parseInt(m[3], 10) * 60 + parseInt(m[4], 10) }
        : null;
    });
    const activeIdx = slotBounds.findIndex(b => b && nowMin >= b.startMin && nowMin <= b.endMin);
    if (activeIdx !== -1) {
      nowRowIdx = activeIdx;
      nextRowIdx = activeIdx + 1 < allSlots.length ? activeIdx + 1 : -1;
    } else {
      const futureIdx = slotBounds.findIndex(b => b && b.startMin > nowMin);
      nextRowIdx = futureIdx !== -1 ? futureIdx : 0;
    }
  }

  const outerPad = 24;
  const topTitleBlockH = 68;
  const timeColW = 112;
  const dayColW = 244;
  const tableHeaderH = 58;
  const cellPadX = 14;
  const cellPadY = 13;
  const itemGapY = 20;

  const tableW = timeColW + days.length * dayColW;
  const totalW = outerPad * 2 + tableW;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');

  const buildSubgroupDetailsSegments = (l) => {
    const segments = [];
    const pushComma = () => {
      if (segments.length > 0) segments.push({ text: ', ', color: palette.textMuted, weight: '500' });
    };

    if (l.subgroup) {
      segments.push({ text: formatSubgroupDisplay(l.subgroup), color: palette.textMuted, weight: '500' });
    }

    const lecturerRaw = Array.isArray(l.lecturers) && l.lecturers.length > 0
      ? l.lecturers.join(', ')
      : (l.lecturer || '');

    if (mode === 'room') {
      if (Array.isArray(l.subgroups) && l.subgroups.length > 0 && !l.group && !lecturerRaw) {
        l.subgroups.forEach((sg, idx) => {
          if (idx > 0) pushComma();
          if (sg.group) {
            if (idx === 0) pushComma();
            segments.push({ text: `гр. ${sg.group}`, color: palette.textAccent, weight: '500' });
          }
          if (sg.lecturer) {
            if (sg.group) pushComma();
            segments.push({ text: sg.lecturer, color: palette.textAccent, weight: '500' });
          }
        });
      } else {
        if (l.group) {
          pushComma();
          segments.push({ text: `гр. ${l.group}`, color: palette.textAccent, weight: '500' });
        }
        if (lecturerRaw) {
          pushComma();
          segments.push({ text: lecturerRaw, color: palette.textAccent, weight: '500' });
        }
      }
    } else if (mode === 'group') {
      if (lecturerRaw) {
        pushComma();
        segments.push({ text: lecturerRaw, color: palette.textAccent, weight: '500' });
      }
    } else {
      if (l.group) {
        pushComma();
        segments.push({ text: `гр. ${l.group}`, color: palette.textAccent, weight: '500' });
      }
    }

    if (mode !== 'room') {
      const cleanRoomShort = l.roomShort === '🏀' ? 'Спортзал' : (l.roomShort || '');
      if (cleanRoomShort) {
        const isNamedVenue = /^(спортзал|спортивный зал|зал|стадион|бассейн|каф)/i.test(cleanRoomShort);
        const prefix = isNamedVenue ? '' : 'ауд. ';
        const bld = resolveLessonBuildingCode(l);
        const shortDisp = isNamedVenue ? cleanRoomShort : formatRoomWithBuildingSuffix(cleanRoomShort, bld);
        pushComma();
        if (l.roomId) {
          segments.push({ text: `${prefix}${shortDisp}`, color: palette.textAccent, weight: '600' });
        } else {
          segments.push({ text: `${prefix}${shortDisp}`, color: palette.textMuted, weight: '500' });
        }
      }
    }

    return segments;
  };

  const rowLayouts = allSlots.map((slot, slotIdx) => {
    const mStart = slot.match(/^(\d{1,2}:\d{2})/);
    const breakStr = mStart && BREAKS[mStart[1]] ? BREAKS[mStart[1]] : '';
    const pairNum = slotIdx + 1;
    const isRowNow = slotIdx === nowRowIdx;
    const isRowNext = slotIdx === nextRowIdx;

    const minTimeColH = (isRowNow || isRowNext ? 22 : 0) + 22 + 20 + (breakStr ? 30 : 0) + 24;
    let maxRowH = Math.max(92, minTimeColH);

    const cellLayouts = days.map(day => {
      const matching = (day.lessons || []).filter(l => normalizeLessonTimeSlot(l.time || '') === slot);
      if (matching.length === 0) {
        return { empty: true, items: [] };
      }

      const groupedLessons = [];
      const groupMap = new Map();
      matching.forEach(l => {
        const key = `${(l.subject || '').trim()}|${(l.type || '').trim()}`;
        if (!groupMap.has(key)) {
          const entry = { subject: l.subject, type: l.type, items: [] };
          groupMap.set(key, entry);
          groupedLessons.push(entry);
        }
        groupMap.get(key).items.push(l);
      });

      const innerW = dayColW - cellPadX * 2;
      const items = groupedLessons.map(entry => {
        const badgeSpec = getSiteBadgeSpec(entry.type);
        let badgeW = 0;
        if (badgeSpec) {
          mctx.font = '700 11px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
          badgeW = Math.ceil(6 + 13 + mctx.measureText(badgeSpec.label).width + 8);
        }

        const subDetailsList = entry.items.map(l => {
          const segs = buildSubgroupDetailsSegments(l);
          return segs.length > 0 ? layoutColoredSegmentsLines(mctx, segs, innerW) : [];
        }).filter(lines => lines.length > 0);

        const hasAnyDetails = subDetailsList.length > 0;
        const subjectText = `${entry.subject || 'Занятие'}${hasAnyDetails ? ',' : ''}`;
        mctx.font = '600 13.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
        const subjLines = layoutSubjectWithInlineBadge(mctx, subjectText, badgeW, innerW);

        const noteKey = buildLessonNoteKey(day, slot, entry.subject);
        const rawNoteVal = (appState.userProfile && appState.userProfile.lessonNotes && appState.userProfile.lessonNotes[noteKey]);
        const savedNote = rawNoteVal
          ? (typeof rawNoteVal === 'object' ? String(rawNoteVal.text || '') : String(rawNoteVal))
          : '';
        let noteLines = [];
        if (savedNote) {
          mctx.font = '500 11.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
          noteLines = wrapCanvasLines(mctx, savedNote, innerW - 16);
        }

        const subjBlockH = Math.max(20, subjLines.length * 19);
        const totalDetailLinesCount = subDetailsList.reduce((acc, lines) => acc + lines.length, 0);
        const detailBlockH = totalDetailLinesCount > 0 ? 5 + totalDetailLinesCount * 18 + Math.max(0, subDetailsList.length - 1) * 3 : 0;
        const noteBlockH = noteLines.length > 0 ? 6 + (noteLines.length * 15 + 10) : 0;
        const itemH = Math.max(32, subjBlockH + detailBlockH + noteBlockH);

        return {
          badgeSpec,
          badgeW,
          subjLines,
          subDetailsList,
          noteLines,
          itemH
        };
      });

      const totalCellContentH = items.reduce((acc, it) => acc + it.itemH, 0) + (items.length - 1) * itemGapY;
      const cellH = cellPadY * 2 + totalCellContentH;
      if (cellH > maxRowH) maxRowH = cellH;

      return { empty: false, items };
    });

    return {
      slot,
      pairNum,
      breakStr,
      isRowNow,
      isRowNext,
      rowH: maxRowH,
      cellLayouts
    };
  });

  const totalRowsH = rowLayouts.reduce((s, r) => s + r.rowH, 0);
  const tableH = tableHeaderH + totalRowsH;
  const totalH = outerPad * 2 + topTitleBlockH + tableH;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = totalW * dpr;
  canvas.height = totalH * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 1. Canvas background
  ctx.fillStyle = palette.canvasBg;
  ctx.fillRect(0, 0, totalW, totalH);

  // 2. Title & Subtitle header block
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.textBright;
  ctx.font = '700 22px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(title || 'Расписание', outerPad, outerPad);

  if (subtitle) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 13px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(subtitle, outerPad, outerPad + 30);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textDim;
  ctx.font = '600 12px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Путеводитель РГРТУ', totalW - outerPad, outerPad + 6);
  ctx.textAlign = 'left';

  // 3. Table container (.weekly-table-wrap)
  const tableX = outerPad;
  const tableY = outerPad + topTitleBlockH;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(tableX, tableY, tableW, tableH, 12);
  ctx.fillStyle = palette.panelBg;
  ctx.fill();
  ctx.clip();

  // 4. Table Header Row (thead)
  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(tableX, tableY, tableW, tableHeaderH);

  ctx.fillStyle = palette.textDim;
  ctx.font = '700 11px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ВРЕМЯ', tableX + timeColW / 2, tableY + tableHeaderH / 2);
  ctx.textAlign = 'left';

  days.forEach((d, dIdx) => {
    const colX = tableX + timeColW + dIdx * dayColW;
    const isToday = isDayToday(d);
    const isTomorrow = !isToday && isDayTomorrow(d);

    if (isToday) {
      ctx.fillStyle = palette.todayHeadBg;
      ctx.fillRect(colX, tableY, dayColW, tableHeaderH);
      ctx.fillStyle = palette.btnActive;
      ctx.fillRect(colX, tableY, dayColW, 3);
    }

    ctx.strokeStyle = palette.cellBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(colX, tableY);
    ctx.lineTo(colX, tableY + tableHeaderH);
    ctx.stroke();

    const dateSub = formatDayHeaderDate(d);
    const dayNameText = String(d.dayName || '').toUpperCase();

    ctx.fillStyle = isToday ? palette.textAccent : palette.textBright;
    ctx.font = '700 12px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'top';
    const nameY = dateSub ? tableY + 12 : tableY + 21;
    ctx.fillText(dayNameText, colX + 14, nameY);

    if (isToday || isTomorrow) {
      const badgeLabel = isToday ? 'СЕГОДНЯ' : 'ЗАВТРА';
      const nameW = ctx.measureText(dayNameText).width;
      ctx.font = '700 9.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
      const bTextW = ctx.measureText(badgeLabel).width;
      const bW = Math.ceil(bTextW + 14);
      const bH = 17;
      const bX = colX + 14 + nameW + 8;
      const bY = nameY - 2;

      ctx.beginPath();
      ctx.roundRect(bX, bY, bW, bH, 9);
      if (isToday) {
        ctx.fillStyle = palette.btnActive;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = palette.textAccent;
      }
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, bX + 7, bY + bH / 2 + 0.5);
    }

    if (dateSub) {
      ctx.fillStyle = palette.textMuted;
      ctx.font = '500 11px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(dateSub, colX + 14, tableY + 32);
    }
  });

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tableX, tableY + tableHeaderH);
  ctx.lineTo(tableX + tableW, tableY + tableHeaderH);
  ctx.stroke();

  // 5. Table Body Rows (tbody)
  let curRowY = tableY + tableHeaderH;
  rowLayouts.forEach((row) => {
    const { slot, pairNum, breakStr, isRowNow, isRowNext, rowH, cellLayouts } = row;

    ctx.fillStyle = palette.timeColBg;
    ctx.fillRect(tableX, curRowY, timeColW, rowH);

    let tCursorY = curRowY + 12;
    ctx.textAlign = 'center';

    if (isRowNow || isRowNext) {
      const stLabel = isRowNow ? 'СЕЙЧАС' : 'ДАЛЕЕ';
      ctx.font = '700 9.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
      const stW = Math.ceil(ctx.measureText(stLabel).width + 12);
      const stH = 16;
      const stX = tableX + (timeColW - stW) / 2;
      ctx.beginPath();
      ctx.roundRect(stX, tCursorY, stW, stH, 5);
      if (isRowNow) {
        ctx.fillStyle = palette.btnActive;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = palette.textAccent;
      }
      ctx.textBaseline = 'middle';
      ctx.fillText(stLabel, tableX + timeColW / 2, tCursorY + stH / 2 + 0.5);
      tCursorY += stH + 5;
    }

    // .wt-pair-num bordered pill ("1 ПАРА" .. "8 ПАРА")
    const pairLabel = `${pairNum} ПАРА`;
    ctx.font = '700 10px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
    const pW = Math.ceil(ctx.measureText(pairLabel).width + 14);
    const pH = 18;
    const pX = tableX + (timeColW - pW) / 2;
    ctx.beginPath();
    ctx.roundRect(pX, tCursorY, pW, pH, 5);
    ctx.fillStyle = palette.pairPillBg;
    ctx.fill();
    ctx.strokeStyle = palette.pairPillBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = palette.textMuted;
    ctx.textBaseline = 'middle';
    ctx.fillText(pairLabel, tableX + timeColW / 2, tCursorY + pH / 2 + 0.5);
    tCursorY += pH + 5;

    // .wt-time-range
    ctx.fillStyle = isRowNow ? palette.textAccent : palette.textBright;
    ctx.font = '700 12.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(slot, tableX + timeColW / 2, tCursorY);
    tCursorY += 19;

    // .wt-time-break ("перерыв\nHH:MM–HH:MM")
    if (breakStr) {
      ctx.fillStyle = palette.textDim;
      ctx.font = '500 10.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText('перерыв', tableX + timeColW / 2, tCursorY);
      ctx.fillText(breakStr, tableX + timeColW / 2, tCursorY + 13);
    }
    ctx.textAlign = 'left';

    cellLayouts.forEach((cell, dIdx) => {
      const colX = tableX + timeColW + dIdx * dayColW;
      const isToday = isDayToday(days[dIdx]);

      ctx.fillStyle = palette.panelBg;
      ctx.fillRect(colX, curRowY, dayColW, rowH);
      if (isRowNow && isToday) {
        ctx.fillStyle = palette.rowNowTodayBg;
        ctx.fillRect(colX, curRowY, dayColW, rowH);
      } else if (isRowNow) {
        ctx.fillStyle = palette.rowNowBg;
        ctx.fillRect(colX, curRowY, dayColW, rowH);
      } else if (isToday) {
        ctx.fillStyle = palette.todayColBg;
        ctx.fillRect(colX, curRowY, dayColW, rowH);
      }

      ctx.strokeStyle = palette.cellBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(colX, curRowY);
      ctx.lineTo(colX, curRowY + rowH);
      ctx.stroke();

      if (cell.empty) {
        ctx.fillStyle = palette.border;
        ctx.font = '600 15px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('·', colX + dayColW / 2, curRowY + rowH / 2);
        ctx.textAlign = 'left';
        return;
      }

      let itemY = curRowY + cellPadY;
      const innerX = colX + cellPadX;
      const innerW = dayColW - cellPadX * 2;

      cell.items.forEach((it, itemIdx) => {
        if (itemIdx > 0) {
          const divY = itemY - itemGapY / 2;
          ctx.save();
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(innerX, divY);
          ctx.lineTo(innerX + innerW, divY);
          ctx.stroke();
          ctx.restore();
        }

        let curLineY = itemY;
        if (it.badgeSpec) {
          drawSiteLessonTypeBadge(ctx, it.badgeSpec, innerX, curLineY - 1);
        }

        ctx.fillStyle = palette.textBright;
        ctx.font = '600 13.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textBaseline = 'top';
        it.subjLines.forEach((lineStr, lIdx) => {
          const lineX = (lIdx === 0 && it.badgeW > 0) ? innerX + it.badgeW + 6 : innerX;
          ctx.fillText(lineStr, lineX, curLineY + 1);
          curLineY += 19;
        });

        if (it.subDetailsList && it.subDetailsList.length > 0) {
          curLineY += 4;
          it.subDetailsList.forEach((segLines, sgIdx) => {
            if (sgIdx > 0) curLineY += 3;
            segLines.forEach((segLine) => {
              let segX = innerX;
              segLine.forEach((tok) => {
                ctx.font = `${tok.weight} 12.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif`;
                ctx.fillStyle = tok.color;
                ctx.textBaseline = 'top';
                ctx.fillText(tok.text, segX, curLineY);
                segX += ctx.measureText(tok.text).width;
              });
              curLineY += 18;
            });
          });
        }

        if (it.noteLines && it.noteLines.length > 0) {
          curLineY += 5;
          const nBoxH = it.noteLines.length * 15 + 10;
          ctx.beginPath();
          ctx.roundRect(innerX, curLineY, innerW, nBoxH, 7);
          ctx.fillStyle = palette.noteBg;
          ctx.fill();
          ctx.strokeStyle = palette.noteBorder;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = palette.noteText;
          ctx.font = '500 11.5px Onest, -apple-system, BlinkMacSystemFont, sans-serif';
          it.noteLines.forEach((nLine, nIdx) => {
            ctx.fillText(nLine, innerX + 8, curLineY + 5 + nIdx * 15);
          });
        }

        itemY += it.itemH + itemGapY;
      });
    });

    ctx.strokeStyle = palette.cellBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tableX, curRowY + rowH);
    ctx.lineTo(tableX + tableW, curRowY + rowH);
    ctx.stroke();

    curRowY += rowH;
  });

  ctx.restore();

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(tableX, tableY, tableW, tableH, 12);
  ctx.stroke();

  saveCanvasPng(canvas, filename, title);
}

export function exportScheduleToPng() {
  if (!appState.currentEntityData) return;
  const title = appState.currentEntityData.entityType === 'group'
    ? `Группа ${appState.currentEntityData.name}`
    : (appState.currentEntityData.entityType === 'classroom'
      ? (appState.currentEntityData.fullName || `Аудитория ${appState.currentEntityData.name}`)
      : (appState.currentEntityData.fullName || appState.currentEntityData.name));
  const subtitle = formatSchedulePngSubtitle(getCurrentWeekTriggerLabel());
  const mode = appState.currentEntityData.entityType === 'lecturer'
    ? 'lecturer'
    : (appState.currentEntityData.entityType === 'classroom' ? 'room' : 'group');

  renderScheduleTableToPng({
    title,
    subtitle,
    rawDays: appState.currentEntityData.days || [],
    mode,
    filename: `schedule-${appState.currentEntityData.name}.png`
  });
}

export function exportRoomScheduleToPng(title, data) {
  if (!data) return;
  const subtitle = formatSchedulePngSubtitle(getRoomWeekTriggerLabel(data));
  renderScheduleTableToPng({
    title,
    subtitle,
    rawDays: data.days || [],
    mode: 'room',
    filename: `schedule-${String(title || 'room').replace(/\s+/g, '-')}.png`
  });
}

