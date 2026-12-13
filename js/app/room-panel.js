import { BUILDINGS, DAY_GENITIVE } from './config.js';
import { haptic } from './telegram.js';
import { attachShareListener, escapeHtml, formatRoomName, renderMultiline, showToast } from './utils.js';
import { appState } from './state.js';
import { selectRoom } from './map.js';
import {
  applyMobileSheetSnapMeasurement,
  buildPanelLayout,
  closeRoomPanel,
  openPanel,
  syncModeUI,
  updatePanelHandle
} from './panel.js';
import { recordNavState, updateURL } from './history.js';
import {
  clearWeakNetworkSignal,
  isManualOfflineMode,
  isOfflineModeActive,
  markWeakNetworkSignal
} from './profile.js';
import { parseSchedule, renderSchedule } from './schedule-parser.js';
import { getRoomScheduleFromOfflineStorageAsync, saveRoomScheduleToOfflineStorage } from './schedule-offline.js';
import { startRouteFromRoom, startRouteToRoom } from './routing.js';
import {
  attachLessonNoteListeners,
  openBuffetReviewModal,
  openRoomDescriptionSuggestModal
} from './community.js';

// ================ «СЕЙЧАС В АУДИТОРИИ» ================

export function computeNowStatus(data) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayD = now.getDate();
  const todayM = now.getMonth() + 1;
  const todayISO = `${now.getFullYear()}-${String(todayM).padStart(2, '0')}-${String(todayD).padStart(2, '0')}`;

  const days = Array.isArray(data?.days) ? data.days : [];
  const totalLessons = days.reduce((sum, d) => sum + (d.lessons ? d.lessons.length : 0), 0);
  if (totalLessons === 0) return { type: 'none' };

  const parseStart = (t) => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const parseEnd = (t) => {
    const m = String(t || '').match(/[–-](\d{1,2}):(\d{2})/);
    return m ? +m[1] * 60 + +m[2] : null;
  };

  const todayIdx = days.findIndex(d => {
    if (!d || !d.date) return false;
    if (typeof d.date === 'string') return d.date === todayISO;
    return d.date.d === todayD && d.date.m === todayM;
  });

  if (todayIdx !== -1) {
    const todayLessons = days[todayIdx].lessons || [];
    const current = todayLessons.find(l => {
      const s = parseStart(l.time);
      const e = parseEnd(l.time);
      return s !== null && e !== null && nowMin >= s && nowMin <= e;
    });
    if (current) {
      const endMatch = current.time.match(/[–-](\d{1,2}:\d{2})/);
      return { type: 'busy', subject: current.subject, untilText: endMatch ? endMatch[1] : '' };
    }
    const next = todayLessons.find(l => {
      const s = parseStart(l.time);
      return s !== null && s > nowMin;
    });
    if (next) {
      const startMatch = next.time.match(/^(\d{1,2}:\d{2})/);
      return { type: 'free', untilText: startMatch ? startMatch[1] : '' };
    }
  }

  const startIdx = todayIdx === -1 ? 0 : todayIdx + 1;
  for (let i = startIdx; i < days.length; i++) {
    if ((days[i].lessons || []).length > 0) {
      const dayName = days[i].dayName || '';
      const genitive = DAY_GENITIVE[dayName] || dayName.toLowerCase();
      const firstLesson = days[i].lessons[0];
      const startMatch = firstLesson.time.match(/^(\d{1,2}:\d{2})/);
      return {
        type: 'free',
        untilText: `${genitive}` + (startMatch ? ` в ${startMatch[1]}` : '')
      };
    }
  }
  return { type: 'free', untilText: 'до конца недели' };
}

export function resolveLessonBuildingCode(lesson) {
  if (!lesson) return 'C';
  const rawBld = String(lesson.building || '').trim().toUpperCase().replace(/С/g, 'C');
  if (rawBld && rawBld !== 'C') return rawBld;
  const bName = String(lesson.buildingName || '').toLowerCase();
  if (bName.includes('бизнес') || bName.includes('инкубатор')) return 'B';
  if (bName.includes('лаборат')) return 'L';
  if (bName.includes('перв')) return 'F';
  const roomText = `${lesson.room || ''} ${lesson.roomShort || ''}`;
  if (/(?:корп\.?\s*B|бизнес|\(B\)|\sB$)/i.test(roomText)) return 'B';
  if (/(?:корп\.?\s*L|лаб\.?\s*корп|лабораторн|\(L\)|\sL$)/i.test(roomText)) return 'L';
  if (/(?:корп\.?\s*F|1\s*корп|перв|\(F\)|\sF$)/i.test(roomText)) return 'F';
  if (lesson.roomId && typeof appState.roomsMeta === 'object' && appState.roomsMeta && appState.roomsMeta[lesson.roomId]?.building) {
    return String(appState.roomsMeta[lesson.roomId].building).toUpperCase().replace(/С/g, 'C');
  }
  return rawBld || 'C';
}

export function formatRoomWithBuildingSuffix(cleanRoomShort, bldCode) {
  const clean = String(cleanRoomShort || '').replace(/\s*\([CСBLF]\)\s*$/i, '').trim();
  if (!clean) return '';
  const bld = String(bldCode || 'C').toUpperCase().replace(/С/g, 'C');
  if (new RegExp(`\\s+${bld}$`, 'i').test(clean)) return clean;
  return `${clean} ${bld}`;
}

function formatStatusRoomLabelClient(lesson) {
  if (!lesson) return '';
  const raw = lesson.roomShort === '🏀' ? 'Спортзал' : String(lesson.roomShort || '').trim();
  if (!raw) return '';
  if (/^(спортзал|спортивный зал|зал|стадион|бассейн|каф)/i.test(raw)) return raw;
  const bld = resolveLessonBuildingCode(lesson);
  const withBld = formatRoomWithBuildingSuffix(raw, bld);
  return `ауд. ${withBld}`;
}

export function computeClientEntityNowStatus(data) {
  if (!data) return { type: 'free', title: 'Сейчас пар нет', details: '', roomId: null };
  const entityKey = `${data.entityType || 'group'}:${data.name || ''}`;
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayISO = `${yyyy}-${mm}-${dd}`;
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const sourceDays = (Array.isArray(data.currentWeekDays) && data.currentWeekDays.length > 0)
    ? data.currentWeekDays
    : (appState.currentWeekStatusByEntityKey.get(entityKey) || data.days || []);

  if (!Array.isArray(sourceDays) || sourceDays.length === 0) {
    return data.nowStatus || { type: 'free', title: 'Сейчас пар нет', details: '', roomId: null };
  }

  const parseRange = (t) => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return {
      start: +m[1] * 60 + +m[2],
      end: +m[3] * 60 + +m[4],
      startStr: `${m[1].padStart(2, '0')}:${m[2]}`,
      endStr: `${m[3].padStart(2, '0')}:${m[4]}`
    };
  };

  let todayIdx = sourceDays.findIndex(d => d && d.date === todayISO);
  if (todayIdx === -1 && data.isCurrentWeek !== false && !appState.selectedScheduleWeekDate) {
    const dayNamesByDow = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    const todayName = dayNamesByDow[now.getDay()];
    todayIdx = sourceDays.findIndex(d => d && d.dayName === todayName);
  }

  if (todayIdx !== -1) {
    const todayLessons = sourceDays[todayIdx].lessons || [];
    const activeLessons = todayLessons.filter(l => {
      const r = parseRange(l.time);
      return r && nowMin >= r.start && nowMin <= r.end;
    });

    if (activeLessons.length > 0) {
      const first = activeLessons[0];
      const r = parseRange(first.time);
      const leftMin = Math.max(1, r.end - nowMin);
      const roomLabels = [...new Set(activeLessons.map(formatStatusRoomLabelClient).filter(Boolean))];
      const roomSuffix = roomLabels.length > 0 ? ` · ${roomLabels.join(' / ')}` : '';
      const subjects = [...new Set(activeLessons.map(l => l.subject).filter(Boolean))];
      const subjectText = subjects.join(' / ');
      const primaryRoomId = activeLessons.find(l => l.roomId)?.roomId || null;

      return {
        type: 'busy',
        title: `Сейчас идёт пара${roomSuffix}`,
        details: `${subjectText} · до ${r.endStr} (осталось ${leftMin} мин)`,
        roomId: primaryRoomId
      };
    }

    const upcomingToday = todayLessons.filter(l => {
      const r = parseRange(l.time);
      return r && r.start > nowMin;
    });

    if (upcomingToday.length > 0) {
      const firstNext = upcomingToday[0];
      const nextRange = parseRange(firstNext.time);
      const sameSlotNext = upcomingToday.filter(l => {
        const r = parseRange(l.time);
        return r && r.start === nextRange.start;
      });
      const untilMin = nextRange.start - nowMin;
      const roomLabels = [...new Set(sameSlotNext.map(formatStatusRoomLabelClient).filter(Boolean))];
      const roomText = roomLabels.join(' / ');
      const subjects = [...new Set(sameSlotNext.map(l => l.subject).filter(Boolean))].join(' / ');
      const primaryRoomId = sameSlotNext.find(l => l.roomId)?.roomId || null;

      if (untilMin <= 25) {
        return {
          type: 'free',
          title: `Перемена · скоро пара${roomText ? ' · ' + roomText : ''}`,
          details: `${subjects} · начало в ${nextRange.startStr} (через ${untilMin} мин)`,
          roomId: primaryRoomId
        };
      }
      return {
        type: 'free',
        title: 'Сейчас пар нет',
        details: `Следующая пара в ${nextRange.startStr}${roomText ? ' · ' + roomText : ''} (${subjects})`,
        roomId: primaryRoomId
      };
    }
  }

  const searchStart = todayIdx !== -1 ? todayIdx + 1 : 0;
  for (let i = searchStart; i < sourceDays.length; i++) {
    const d = sourceDays[i];
    if (d && Array.isArray(d.lessons) && d.lessons.length > 0) {
      if (todayIdx === -1 && typeof d.date === 'string' && d.date < todayISO) continue;
      const first = d.lessons[0];
      const r = parseRange(first.time);
      const roomLabel = formatStatusRoomLabelClient(first);
      const hadLessonsToday = todayIdx !== -1 && (sourceDays[todayIdx].lessons || []).length > 0;
      return {
        type: 'free',
        title: hadLessonsToday ? 'На сегодня пары закончились' : 'Сегодня по расписанию пар нет',
        details: `Ближайшая пара: ${d.dayName}${r ? ' в ' + r.startStr : ''}${roomLabel ? ' · ' + roomLabel : ''} (${first.subject})`,
        roomId: first.roomId || null
      };
    }
  }

  return {
    type: 'free',
    title: 'На этой неделе пар больше нет',
    details: 'Свободное время',
    roomId: null
  };
}

export function renderNowStatus(status) {
  if (status.type === 'none') {
    return `
      <div class="now-status none">
        <div class="now-body">
          <div class="now-top-row">
            <div class="now-title">Пар на этой неделе нет</div>
          </div>
          <div class="now-bottom-row">
            <div class="now-details">Аудитория всегда свободна</div>
          </div>
        </div>
      </div>
    `;
  }
  if (status.type === 'busy') {
    return `
      <div class="now-status busy">
        <div class="now-body">
          <div class="now-top-row">
            <div class="now-title">Сейчас идёт пара</div>
          </div>
          <div class="now-bottom-row">
            <div class="now-details">${escapeHtml(status.subject)}${status.untilText ? ' · до ' + status.untilText : ''}</div>
          </div>
        </div>
      </div>
    `;
  }
  return `
    <div class="now-status free">
      <div class="now-body">
        <div class="now-top-row">
          <div class="now-title">Аудитория свободна</div>
        </div>
        <div class="now-bottom-row">
          <div class="now-details">${status.untilText ? 'до ' + status.untilText : 'до конца дня'}</div>
        </div>
      </div>
    </div>
  `;
}

function buildRoomActionBar(roomId) {
  return `
    <div class="room-action-bar">
      <button type="button" class="room-action-btn primary" data-route-to="${escapeHtml(roomId)}">
        <i class="mdi mdi-directions"></i>
        <span>Маршрут сюда</span>
      </button>
      <button type="button" class="room-action-btn" data-route-from="${escapeHtml(roomId)}">
        <i class="mdi mdi-ray-start-arrow"></i>
        <span>Отсюда</span>
      </button>
    </div>
  `;
}

function buildRoomCommunityBlockHtml(roomId, meta) {
  const isBuffet = meta && meta.type === 'buffet';
  const reviews = (appState.communityState.reviews || []).filter(r => r.roomId === roomId);

  const descSuggestHtml = `
    <div class="room-community-actions">
      <button type="button" class="room-community-btn" data-open-desc-suggest="${escapeHtml(roomId)}">
        <svg class="room-community-btn-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20h9"/>
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
        </svg>
        <span>${meta?.description ? 'Дополнить описание' : 'Предложить описание'}</span>
      </button>
    </div>
  `;

  let buffetHtml = '';
  if (isBuffet) {
    const avg = reviews.length > 0
      ? (reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / reviews.length).toFixed(1)
      : '—';

    const existingUserReview = appState.currentUserId
      ? ((appState.communityState.userReviews || []).find(r => r && r.roomId === roomId) ||
         reviews.find(r => r && r.authorId === appState.currentUserId))
      : null;

    const listHtml = reviews.length > 0
      ? `<div class="buffet-reviews-list">${reviews.slice(0, 12).map(r => `
          <div class="buffet-review-item">
            <div class="buffet-review-top">
              <span class="buffet-review-author">${escapeHtml(r.authorName || 'Студент')}</span>
              <span class="buffet-review-stars">${'★'.repeat(Number(r.rating) || 5)}</span>
            </div>
            ${r.text ? `<div class="buffet-review-text">${escapeHtml(r.text)}</div>` : ''}
          </div>
        `).join('')}</div>`
      : `<div style="font-size:12px;color:var(--text-muted);padding:4px 0">Пока нет опубликованных отзывов. Будьте первым!</div>`;

    const addReviewSvg = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="12" y1="5" x2="12" y2="19"/>
        <line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
    `;

    const editReviewSvg = `
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
      </svg>
    `;

    const commentSvg = `
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    `;

    buffetHtml = `
      <div class="buffet-reviews-box">
        <div class="buffet-reviews-header">
          <div class="buffet-rating-summary">
            <span class="buffet-rating-score">${avg}</span>
            <i class="mdi mdi-star buffet-star-icon" aria-hidden="true"></i>
            <span class="buffet-summary-sep">·</span>
            <span class="buffet-comments-count">
              <span>${reviews.length}</span>
              <span class="buffet-comment-icon">${commentSvg}</span>
            </span>
          </div>
          <button type="button" class="buffet-review-action-btn" data-open-review="${escapeHtml(roomId)}" title="${existingUserReview ? 'Редактировать отзыв' : 'Оставить отзыв'}" aria-label="${existingUserReview ? 'Редактировать отзыв' : 'Оставить отзыв'}">
            ${existingUserReview ? editReviewSvg : addReviewSvg}
          </button>
        </div>
        ${listHtml}
      </div>
    `;
  }

  return `
    ${descSuggestHtml}
    ${buffetHtml}
  `;
}

export function attachRoomActionListeners(panel, id) {
  panel.querySelectorAll('[data-close-panel="room"]').forEach(btn => btn.addEventListener('click', () => closeRoomPanel()));
  attachShareListener(panel, id);
  const toBtn = panel.querySelector('[data-route-to]');
  if (toBtn) {
    toBtn.addEventListener('click', () => startRouteToRoom(id));
  }
  const fromBtn = panel.querySelector('[data-route-from]');
  if (fromBtn) {
    fromBtn.addEventListener('click', () => startRouteFromRoom(id));
  }
  const revBtn = panel.querySelector('[data-open-review]');
  if (revBtn) {
    revBtn.addEventListener('click', () => openBuffetReviewModal(id));
  }
  const descBtn = panel.querySelector('[data-open-desc-suggest]');
  if (descBtn) {
    descBtn.addEventListener('click', () => openRoomDescriptionSuggestModal(id));
  }
  attachLessonNoteListeners(panel);
}

// ================ КЛИК ПО АУДИТОРИИ ================

export async function onRoomClick(id, { pushHistory = true, forceReload = false } = {}) {
  const meta = appState.roomsMeta[id];
  const panel = document.getElementById('panel');

  if (appState.currentRoomPanelId === id && appState.panelMode === 'room' && !forceReload) {
    closeRoomPanel();
    return;
  }

  const token = ++appState.roomRequestToken;

  // Если у помещения нет расписания (гардероб, буфет, туалет и т.д.), на мобилке открываем компактную панель,
  // а для аудитории с расписанием — разворачиваем панель полностью
  const isCompactRoom = !meta || !meta.building || !meta.classroom;
  panel.classList.toggle('mobile-compact', isCompactRoom);
  panel.classList.remove('mobile-minimized');
  panel.classList.toggle('mobile-expanded', !isCompactRoom && window.innerWidth <= 768);

  openPanel();
  appState.panelMode = 'room';
  appState.currentRoomPanelId = id;

  selectRoom(id);
  updateURL(id, { push: pushHistory });
  updatePanelHandle();
  syncModeUI();

  const title = formatRoomName(meta?.name || id);
  const b = meta ? BUILDINGS[meta.building] : null;

  const crumbs = b ? `${b.name}${meta.floor != null ? ' · ' + meta.floor + ' этаж' : ''}` : '';
  const shareIcon = `<i class="mdi mdi-share share-icon" title="Поделиться ссылкой"></i>`;
  const closeBtn = `<button type="button" class="close" data-close-panel="room" aria-label="Закрыть">✕</button>`;

  const header = `
    <div class="panel-header">
      ${closeBtn}
      ${crumbs ? `<div class="panel-crumbs">${escapeHtml(crumbs)}</div>` : ''}
      <h2>${escapeHtml(title)}${shareIcon}</h2>
    </div>
  `;

  const descriptionBlock = meta?.description
    ? `<div class="room-notes">${renderMultiline(meta.description)}</div>`
    : '';
  const communityBlock = buildRoomCommunityBlockHtml(id, meta);

  if (isCompactRoom) {
    const block = descriptionBlock ||
      `<div class="room-notes empty">Служебное или общественное помещение корпуса.</div>`;
    panel.innerHTML = buildPanelLayout(`${header}${block}${communityBlock}`, '');
    attachRoomActionListeners(panel, id);
    applyMobileSheetSnapMeasurement(panel);
    recordNavState();
    return;
  }

  panel.innerHTML = buildPanelLayout(
    '',
    `${header}${descriptionBlock}${communityBlock}<p class="muted-text">Загрузка расписания…</p>`
  );
  attachRoomActionListeners(panel, id);
  applyMobileSheetSnapMeasurement(panel);
  recordNavState();

  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const shift = today.getDay() === 0 ? -6 : 1 - today.getDay();
  monday.setDate(today.getDate() + shift);
  const yyyy = monday.getFullYear();
  const mm = String(monday.getMonth() + 1).padStart(2, '0');
  const dd = String(monday.getDate()).padStart(2, '0');
  let isoDate = `${yyyy}-${mm}-${dd}`;
  if (appState.selectedRoomWeekDate) {
    if (appState.selectedRoomWeekDate.includes('-')) {
      isoDate = appState.selectedRoomWeekDate;
    } else if (appState.selectedRoomWeekDate.includes('.')) {
      isoDate = appState.selectedRoomWeekDate.split('.').reverse().join('-');
    }
  }

  const url = `/api/schedule?building=${encodeURIComponent(meta.building)}&classroom=${encodeURIComponent(meta.classroom)}&date=${isoDate}`;

  const renderCachedRoomOffline = async (showNotice = false) => {
    try {
      const cachedHtml = localStorage.getItem(`radikmap_room_html_${id}_${isoDate}`) ||
                         localStorage.getItem(`radikmap_room_html_${id}_latest`);
      if (cachedHtml) {
        const data = parseSchedule(cachedHtml);
        if (data.empty) {
          panel.classList.add('mobile-compact');
          panel.classList.remove('mobile-expanded');
          panel.innerHTML = buildPanelLayout(
            `${header}${descriptionBlock}${communityBlock}`,
            `<div class="no-schedule-msg">У этой аудитории нет расписания занятий</div>`
          );
          attachRoomActionListeners(panel, id);
          applyMobileSheetSnapMeasurement(panel);
          return true;
        }
        panel.classList.remove('mobile-compact');
        renderSchedule(panel, title, data, header, `${descriptionBlock}${communityBlock}`, id, isoDate);
        applyMobileSheetSnapMeasurement(panel);
        if (showNotice) showToast('Показано сохранённое расписание кабинета');
        return true;
      }

      const offlineRoomEntry = await getRoomScheduleFromOfflineStorageAsync(id, isoDate, meta);
      if (offlineRoomEntry) {
        if (offlineRoomEntry.empty) {
          panel.classList.add('mobile-compact');
          panel.classList.remove('mobile-expanded');
          panel.innerHTML = buildPanelLayout(
            `${header}${descriptionBlock}${communityBlock}`,
            `<div class="no-schedule-msg">У этой аудитории нет расписания занятий</div>`
          );
          attachRoomActionListeners(panel, id);
          applyMobileSheetSnapMeasurement(panel);
          return true;
        }
        panel.classList.remove('mobile-compact');
        renderSchedule(panel, title, offlineRoomEntry, header, `${descriptionBlock}${communityBlock}`, id, isoDate);
        applyMobileSheetSnapMeasurement(panel);
        if (showNotice) showToast('Показано сохранённое расписание кабинета');
        return true;
      }
    } catch (e) {}
    return false;
  };

  const renderMissingRoomOfflinePlaceholder = () => {
    panel.classList.remove('mobile-compact');
    renderSchedule(
      panel,
      title,
      {
        empty: true,
        missingOffline: isOfflineModeActive(),
        days: [],
        availableWeeks: appState.availableScheduleWeeks
      },
      header,
      `${descriptionBlock}${communityBlock}`,
      id,
      isoDate
    );
    applyMobileSheetSnapMeasurement(panel);
  };

  if (isOfflineModeActive()) {
    const shownOffline = await renderCachedRoomOffline(false);
    if (shownOffline) return;
    if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      renderMissingRoomOfflinePlaceholder();
      return;
    }
  }

  try {
    const reqStart = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (token !== appState.roomRequestToken) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const elapsed = Date.now() - reqStart;
    if (elapsed > 2600) {
      markWeakNetworkSignal();
    } else if (elapsed < 1200) {
      clearWeakNetworkSignal();
    }
    const data = parseSchedule(html);
    saveRoomScheduleToOfflineStorage(id, isoDate, html, data);

    if (token !== appState.roomRequestToken) return;
    if (appState.currentRoomPanelId !== id || appState.panelMode !== 'room') return;

    if (data.empty) {
      panel.classList.add('mobile-compact');
      panel.classList.remove('mobile-expanded');
      panel.innerHTML = buildPanelLayout(
        `${header}${descriptionBlock}${communityBlock}`,
        `<div class="no-schedule-msg">У этой аудитории нет расписания занятий</div>`
      );
      attachRoomActionListeners(panel, id);
      applyMobileSheetSnapMeasurement(panel);
      return;
    }
    panel.classList.remove('mobile-compact');
    renderSchedule(panel, title, data, header, `${descriptionBlock}${communityBlock}`, id, isoDate);
    applyMobileSheetSnapMeasurement(panel);
    haptic('success');
  } catch (err) {
    if (token !== appState.roomRequestToken) return;
    if (appState.currentRoomPanelId !== id || appState.panelMode !== 'room') return;

    markWeakNetworkSignal();
    const shownOffline = await renderCachedRoomOffline(true);
    if (shownOffline) return;

    renderMissingRoomOfflinePlaceholder();
  }
}

