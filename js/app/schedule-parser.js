import { BREAKS, LESSON_TYPES, MONTH_NAMES, normalizeClientLessonType } from './config.js';
import { escapeHtml } from './utils.js';
import { appState } from './state.js';
import { applyMobileSheetSnapMeasurement, buildPanelLayout } from './panel.js';
import { isOfflineModeActive } from './profile.js';
import {
  attachRoomActionListeners,
  computeNowStatus,
  formatRoomWithBuildingSuffix,
  onRoomClick,
  renderNowStatus,
  resolveLessonBuildingCode
} from './room-panel.js';
import {
  getRoomScheduleShortName,
  handleOfflineChipClickForRoom,
  isEntityScheduleDownloadedOffline,
  offlineRoomKeysSet
} from './schedule-offline.js';
import { DOWNLOAD_SVG_ICON, exportRoomScheduleToPng } from './schedule-export.js';
import { getDefaultAcademicWeekDisplay, openEntitySchedule } from './schedule-view.js';

// ================ ПАРСЕР РАСПИСАНИЯ ================

function parseWeekType(doc) {
  const dateSelect = doc.querySelector('select[name="date"]');
  if (!dateSelect) return null;
  const selected = dateSelect.querySelector('option[selected]') ||
                   dateSelect.options[dateSelect.selectedIndex];
  if (!selected) return null;
  const text = (selected.textContent || '').toLowerCase();
  if (text.includes('числ')) return 'числитель';
  if (text.includes('знам')) return 'знаменатель';
  return null;
}

export function splitGroupAndLecturerClient(rawTail) {
  const combined = String(rawTail || '').trim();
  if (!combined) return { group: '', lecturer: '' };

  const tokens = combined.split(',').map(t => t.trim()).filter(Boolean);
  const groupTokens = [];
  const lecturerTokens = [];
  let hitLecturer = false;

  const isGroupLike = (tok) => {
    if (/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.|к\.т\.н\.|д\.т\.н\.)/i.test(tok)) return false;
    if (/[А-ЯЁ][а-яё]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\./.test(tok)) return false;
    if (/^\d/.test(tok)) return true;
    if (/п\.?\s*г\.?/i.test(tok) || /подгр/i.test(tok)) return true;
    if (/^[А-ЯЁA-Z0-9-]{2,8}$/i.test(tok) && /\d/.test(tok)) return true;
    return false;
  };

  for (const tok of tokens) {
    if (!hitLecturer && isGroupLike(tok)) {
      groupTokens.push(tok);
    } else {
      hitLecturer = true;
      lecturerTokens.push(tok);
    }
  }

  return {
    group: groupTokens.join(', '),
    lecturer: lecturerTokens.join(', ')
  };
}

export function parseSchedule(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const weekType = parseWeekType(doc);
  const dateSelect = doc.querySelector('select[name="date"]');
  const dateOptions = dateSelect ? [...dateSelect.options].filter(o => o.value) : [];
  if (dateOptions.length === 0) return { empty: true, days: [], weekType };

  const table = doc.querySelector('table.table');
  if (!table) return { empty: false, days: [], weekType };

  const rows = [...table.rows];
  if (rows.length < 2) return { empty: false, days: [], weekType };

  const headerCells = [...rows[0].cells].slice(1);
  const days = headerCells.map(th => {
    const span = th.querySelector('span');
    const dateText = span ? span.textContent.trim() : '';
    const dm = dateText.match(/(\d{1,2})\s+([а-яёА-ЯЁ]+)/);
    let date = null;
    if (dm) {
      const d = +dm[1];
      const m = MONTH_NAMES.indexOf(dm[2].toLowerCase());
      if (m !== -1) date = { d, m: m + 1 };
    }
    const fullTitle = (th.textContent || '').replace(/\s+/g, ' ').trim();
    const dayName = fullTitle.split(' ').pop();
    return { date, dateText, dayName, lessons: [] };
  });

  for (let i = 1; i < rows.length; i++) {
    const cells = [...rows[i].cells];
    if (cells.length < 2) continue;
    const timeDivs = cells[0].querySelectorAll('div');
    const start = timeDivs[0]?.textContent.trim() || '';
    const end   = timeDivs[1]?.textContent.trim() || '';
    if (!start || !end) continue;
    const time = `${start}–${end}`;
    for (let d = 0; d < days.length; d++) {
      const cell = cells[d + 1];
      if (!cell || !cell.classList.contains('schedule-cell')) continue;
      const items = cell.querySelectorAll(':scope > div');
      items.forEach(item => {
        const badge = item.querySelector('.schedule-lesson-type-badge');
        const type  = badge ? normalizeClientLessonType(badge.textContent.trim()) : '';
        const clone = item.cloneNode(true);
        const badgeClone = clone.querySelector('.schedule-lesson-type-badge');
        if (badgeClone) badgeClone.remove();
        const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        let subject = text, group = '', lecturer = '';
        const m = text.match(/^(.*?),?\s*гр\.\s*(.+)$/);
        if (m) {
          subject = m[1].replace(/,\s*$/, '').trim();
          const parsedTail = splitGroupAndLecturerClient(m[2]);
          group = parsedTail.group;
          lecturer = parsedTail.lecturer;
        }
        days[d].lessons.push({ time, type, subject, group, lecturer });
      });
    }
  }

  days.forEach(day => {
    const byTime = new Map();
    day.lessons.forEach(l => {
      if (!byTime.has(l.time)) byTime.set(l.time, []);
      byTime.get(l.time).push(l);
    });
    day.lessons = [...byTime.entries()].map(([time, items]) => {
      if (items.length === 1) return items[0];
      const subgroups = items.map(i => ({ group: i.group, lecturer: i.lecturer }));
      return { time, type: items[0].type, subject: items[0].subject, group: '', lecturer: '', subgroups };
    });
    day.lessons.sort((a, b) => a.time.localeCompare(b.time));
  });

  const rawWeeks = dateOptions.map(o => {
    const raw = o.textContent.trim();
    const isCurrent = /текущ/i.test(raw);
    const cleanRaw = stripCurrentWeekTag(raw);
    return {
      value: o.value,
      rawLabel: cleanRaw || raw,
      label: cleanRaw || raw,
      isCurrent,
      selected: o.selected
    };
  });
  const currentWeekVal = resolveCurrentWeekValue(rawWeeks);
  const availableWeeks = rawWeeks.map(w => ({
    ...w,
    isCurrent: Boolean(currentWeekVal && w.value === currentWeekVal),
    isDefault: Boolean(currentWeekVal && w.value === currentWeekVal)
  }));

  return { empty: false, days, weekType, availableWeeks };
}

export function formatSubgroupDisplay(sg) {
  if (!sg) return '';
  const s = String(sg).trim();
  const m = s.match(/(\d+)/);
  if (m) return `п.г. ${m[1]}`;
  return s;
}

function formatInteractiveGroupAndLecturerHtml(groupStr, lecturerStr) {
  let groupPart = '';
  if (groupStr) {
    const renderedGroups = String(groupStr).replace(/(\d{2,5}[а-яёa-z]{0,4})/gi, (match) =>
      `<span class="entity-inline-link" data-entity-type="group" data-entity-name="${escapeHtml(match)}" title="Открыть расписание группы ${escapeHtml(match)}">${escapeHtml(match)}</span>`
    );
    groupPart = `гр. ${renderedGroups}`;
  }
  let lecPart = '';
  if (lecturerStr) {
    lecPart = `<span class="entity-inline-link" data-entity-type="lecturer" data-entity-name="${escapeHtml(lecturerStr)}" title="Открыть расписание преподавателя">${escapeHtml(lecturerStr)}</span>`;
  }
  return `${groupPart}${groupPart && lecPart ? ' · ' : ''}${lecPart}`;
}

export function attachEntityInlineLinks(container) {
  if (!container) return;
  container.querySelectorAll('.entity-inline-link').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const type = el.dataset.entityType;
      const name = el.dataset.entityName;
      if (type && name) {
        openEntitySchedule(type, name);
      }
    });
  });
}

// ================ РЕНДЕР РАСПИСАНИЯ ================

export function normalizeLessonTimeSlot(rawTime) {
  const s = String(rawTime || '').trim();
  if (!s) return '';
  const m = s.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!m) return s.replace('-', '–');
  const h1 = m[1].padStart(2, '0');
  const m1 = m[2];
  const h2 = m[3].padStart(2, '0');
  const m2 = m[4];
  const norm = `${h1}:${m1}–${h2}:${m2}`;
  if (norm === '18:50–20:15' || norm === '18:45–20:10') return '18:45–20:10';
  if (norm === '20:20–21:45' || norm === '20:25–21:50') return '20:25–21:50';
  return norm;
}

export const STANDARD_TIME_SLOTS = [
  '08:10–09:45',
  '09:55–11:30',
  '11:40–13:15',
  '13:35–15:10',
  '15:20–16:55',
  '17:05–18:40',
  '18:45–20:10',
  '20:25–21:50'
];

export function buildLessonNoteKey(day, slot, subject) {
  const datePart = (day && typeof day.date === 'string' && day.date.trim()) ? day.date.trim() : '';
  const dayPart = datePart || String(day && day.dayName ? day.dayName : '').trim();
  return `${dayPart}|${String(slot || '').trim()}|${String(subject || '').trim()}`;
}

export function buildWeeklyScheduleTableHtml(days = [], { mode = 'group', nowDate = null, compactSlots = false } = {}) {
  const refNow = nowDate ? new Date(nowDate) : new Date();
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

  if (!todayISO) {
    const yyyy = refNow.getFullYear();
    const mm = String(refNow.getMonth() + 1).padStart(2, '0');
    const dd = String(refNow.getDate()).padStart(2, '0');
    todayISO = `${yyyy}-${mm}-${dd}`;
    const tom = new Date(refNow);
    tom.setDate(refNow.getDate() + 1);
    tomorrowISO = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`;
    tomDay = tom.getDate();
    tomMonth = tom.getMonth() + 1;
  }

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

  const populatedSlotSet = new Set();
  days.forEach(d => {
    (d.lessons || []).forEach(l => {
      if (l.time) populatedSlotSet.add(normalizeLessonTimeSlot(l.time));
    });
  });
  const fullSlots = [...new Set([...STANDARD_TIME_SLOTS, ...populatedSlotSet])]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  let allSlots = fullSlots;
  if (compactSlots && populatedSlotSet.size > 0) {
    let maxPopulatedIdx = -1;
    for (let i = 0; i < fullSlots.length; i++) {
      if (populatedSlotSet.has(fullSlots[i])) maxPopulatedIdx = i;
    }
    if (maxPopulatedIdx >= 0) {
      allSlots = fullSlots.slice(0, maxPopulatedIdx + 1);
    }
  }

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

  const headColsHtml = days.map(day => {
    const isToday = isDayToday(day);
    const isTomorrow = isDayTomorrow(day);
    const dateLabel = formatDayHeaderDate(day);
    return `
      <th class="${isToday ? 'today-col' : ''}">
        <div class="th-day-top">
          <span class="th-day-name">${escapeHtml(day.dayName || '')}</span>
          ${isToday ? '<span class="th-today-badge">Сегодня</span>' : (isTomorrow ? '<span class="th-tomorrow-badge">Завтра</span>' : '')}
        </div>
        <span class="th-day-date">${escapeHtml(dateLabel)}</span>
      </th>
    `;
  }).join('');

  const rowsHtml = allSlots.map((slot, slotIdx) => {
    const mStart = slot.match(/^(\d{1,2}:\d{2})/);
    const breakRange = mStart && BREAKS[mStart[1]] ? BREAKS[mStart[1]] : '';
    const stdIdx = STANDARD_TIME_SLOTS.indexOf(slot);
    const pairLabel = `${(stdIdx !== -1 ? stdIdx : slotIdx) + 1} пара`;
    const isRowNow = slotIdx === nowRowIdx;
    const isRowNext = slotIdx === nextRowIdx;

    const cellsHtml = days.map(day => {
      const isToday = isDayToday(day);
      const matching = (day.lessons || []).filter(l => normalizeLessonTimeSlot(l.time || '') === slot);

      if (matching.length === 0) {
        return `<td class="slot-col empty-col ${isToday ? 'today-col' : ''}"><span class="wt-empty-dash">·</span></td>`;
      }

      // Group matching lessons by subject + type so multiple subgroups share ONE badge and ONE title:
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

      const itemsHtml = groupedLessons.map(entry => {
        let badgeHtml = '';
        if (entry.type && LESSON_TYPES[entry.type]) {
          const t = LESSON_TYPES[entry.type];
          badgeHtml = `<span class="badge ${t.cls}"><i class="mdi ${t.icon}"></i>${escapeHtml(entry.type)}</span>`;
        } else if (entry.type) {
          badgeHtml = `<span class="badge pr">${escapeHtml(entry.type)}</span>`;
        }

        const buildSubDetails = (l) => {
          const lecturerRaw = Array.isArray(l.lecturers) && l.lecturers.length > 0
            ? l.lecturers.join(', ')
            : (l.lecturer || '');

          let entityHtml = '';
          if (mode === 'room') {
            if (l.subgroups && l.subgroups.length > 1) {
              entityHtml = l.subgroups
                .map(sg => formatInteractiveGroupAndLecturerHtml(sg.group, sg.lecturer))
                .filter(Boolean)
                .join('; ');
            } else {
              entityHtml = formatInteractiveGroupAndLecturerHtml(l.group, lecturerRaw);
            }
          } else if (mode === 'group') {
            entityHtml = formatInteractiveGroupAndLecturerHtml('', lecturerRaw);
          } else {
            entityHtml = formatInteractiveGroupAndLecturerHtml(l.group, '');
          }

          let roomLinkHtml = '';
          if (mode !== 'room') {
            const cleanRoomShort = l.roomShort === '🏀' ? 'Спортзал' : (l.roomShort || '');
            const isNamedVenue = /^(спортзал|спортивный зал|зал|стадион|бассейн|каф)/i.test(cleanRoomShort);
            const prefix = isNamedVenue ? '' : 'ауд. ';
            const bld = resolveLessonBuildingCode(l);
            const shortDisp = isNamedVenue ? cleanRoomShort : formatRoomWithBuildingSuffix(cleanRoomShort, bld);
            if (l.roomId) {
              roomLinkHtml = `${prefix}<button type="button" class="wt-room-link" data-room-id="${escapeHtml(l.roomId)}" title="Открыть ${escapeHtml(shortDisp)} (${l.floor ?? ''} этаж) на карте">${escapeHtml(shortDisp)}</button>`;
            } else if (cleanRoomShort) {
              roomLinkHtml = `<span class="wt-room-unmapped">${prefix}${escapeHtml(shortDisp)}</span>`;
            }
          }

          const detailsParts = [];
          if (l.subgroup) detailsParts.push(escapeHtml(formatSubgroupDisplay(l.subgroup)));
          if (entityHtml) detailsParts.push(entityHtml);
          if (roomLinkHtml) detailsParts.push(roomLinkHtml);
          return detailsParts.join(', ');
        };

        const noteKey = buildLessonNoteKey(day, slot, entry.subject);
        const rawNoteVal = (appState.userProfile.lessonNotes && appState.userProfile.lessonNotes[noteKey]);
        const savedNote = rawNoteVal
          ? (typeof rawNoteVal === 'object' ? String(rawNoteVal.text || '') : String(rawNoteVal))
          : '';
        const dateHeaderStr = formatDayHeaderDate(day);
        const noteLabelStr = `${day.dayName || ''}${dateHeaderStr ? `, ${dateHeaderStr}` : ''} · ${slot} · ${entry.subject || ''}`;
        const noteBtnHtml = `<button type="button" class="wt-note-btn ${savedNote ? 'has-note' : ''}" data-note-key="${escapeHtml(noteKey)}" data-note-label="${escapeHtml(noteLabelStr)}" title="${savedNote ? 'Редактировать личную заметку к паре' : 'Добавить личную заметку к паре'}" aria-label="Личная заметка к паре"><i class="mdi ${savedNote ? 'mdi-note-text-outline' : 'mdi-note-plus-outline'}"></i></button>`;
        const noteBoxHtml = savedNote
          ? `<div class="wt-user-note-box" data-note-key="${escapeHtml(noteKey)}" data-note-label="${escapeHtml(noteLabelStr)}"><i class="mdi mdi-text-short"></i><span>${escapeHtml(savedNote)}</span></div>`
          : '';

        if (entry.items.length === 1) {
          const l = entry.items[0];
          const detailsLine = buildSubDetails(l);
          return `
            <div class="wt-cell-item">
              <div class="wt-cell-main">${badgeHtml}<span class="wt-cell-subject">${escapeHtml(entry.subject)}${detailsLine ? ',' : ''}</span></div>
              ${detailsLine ? `<div class="wt-cell-details">${detailsLine}</div>` : ''}
              ${noteBoxHtml}
              ${noteBtnHtml}
            </div>
          `;
        }

        // Multiple subgroups for same subject & type:
        // Render ONE badge and ONE title, with each subgroup description on its own line:
        const linesHtml = entry.items.map(l => {
          const line = buildSubDetails(l);
          return `<div class="wt-subgroup-line">${line}</div>`;
        }).join('');

        return `
          <div class="wt-cell-item wt-subgrouped-item">
            <div class="wt-cell-main">${badgeHtml}<span class="wt-cell-subject">${escapeHtml(entry.subject)},</span></div>
            <div class="wt-cell-subgroups">
              ${linesHtml}
            </div>
            ${noteBoxHtml}
            ${noteBtnHtml}
          </div>
        `;
      }).join('');

      return `<td class="slot-col ${isToday ? 'today-col' : ''}">${itemsHtml}</td>`;
    }).join('');

    const rowCls = isRowNow ? 'row-is-now' : (isRowNext ? 'row-is-next' : '');
    const rowStatusBadgeHtml = isRowNow
      ? '<span class="wt-row-now-badge">Сейчас</span>'
      : (isRowNext ? '<span class="wt-row-next-badge">Далее</span>' : '');

    return `
      <tr class="${rowCls}">
        <td class="time-col">
          ${rowStatusBadgeHtml}
          <span class="wt-pair-num">${pairLabel}</span>
          <div class="wt-time-range">${escapeHtml(slot)}</div>
          ${breakRange ? `<div class="wt-time-break">перерыв<br>${escapeHtml(breakRange)}</div>` : ''}
        </td>
        ${cellsHtml}
      </tr>
    `;
  }).join('');

  return `
    <div class="weekly-table-wrap ${mode === 'room' ? 'room-weekly-table-wrap' : ''}">
      <table class="weekly-schedule-table ${mode === 'room' ? 'room-weekly-schedule-table' : ''}">
        <thead>
          <tr>
            <th class="time-col">Время</th>
            ${headColsHtml}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

export function scrollScheduleTableToToday(rootEl) {
  if (!rootEl) return;
  requestAnimationFrame(() => {
    const wraps = rootEl.querySelectorAll('.weekly-table-wrap');
    wraps.forEach(wrap => {
      const todayTh = wrap.querySelector('thead th.today-col');
      const timeTh = wrap.querySelector('thead th.time-col');
      if (todayTh) {
        const stickyW = timeTh ? timeTh.offsetWidth : 96;
        const targetLeft = Math.max(0, todayTh.offsetLeft - stickyW);
        wrap.scrollLeft = targetLeft;
      }
    });
  });
}

function getMondayDDMMYYYY(dateObj = new Date()) {
  const day = dateObj.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mon = new Date(dateObj);
  mon.setDate(dateObj.getDate() + diffToMonday);
  const dd = String(mon.getDate()).padStart(2, '0');
  const mm = String(mon.getMonth() + 1).padStart(2, '0');
  const yyyy = mon.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function stripCurrentWeekTag(str) {
  return String(str || '')
    .replace(/\s*\([^)]*текущ[^)]*\)/gi, '')
    .replace(/\s*\bтекущ(?:ая|ий|ее|ей)\b/gi, '')
    .trim();
}

export function resolveCurrentWeekValue(weeks = []) {
  const list = Array.isArray(weeks) ? weeks.filter(Boolean) : [];
  if (list.length === 0) return '';
  const now = new Date();
  const dow = now.getDay();
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (dow === 0 ? -6 : 1 - dow));
  const curMondayISO = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
  if (list.some(w => w.value === curMondayISO)) {
    return curMondayISO;
  }
  const marked = list.filter(w => Boolean(w.isCurrent || w.isDefault) || /текущ/i.test(String(w.rawLabel || w.label || '')));
  if (marked.length > 0) {
    return marked[marked.length - 1].value || '';
  }
  return '';
}

export function getRoomWeekTriggerLabel(data) {
  const dataWeeks = (data && Array.isArray(data.availableWeeks)) ? data.availableWeeks : [];
  const sourceWeeks = dataWeeks.length > 0 ? dataWeeks : appState.availableScheduleWeeks;
  if (sourceWeeks.length > 0) {
    const curVal = resolveCurrentWeekValue(sourceWeeks);
    const found = appState.selectedRoomWeekDate
      ? sourceWeeks.find(w => w.value === appState.selectedRoomWeekDate || String(w.label || '').startsWith(appState.selectedRoomWeekDate))
      : (sourceWeeks.find(w => w.selected) || (curVal ? sourceWeeks.find(w => w.value === curVal) : null) || sourceWeeks.find(w => w.isCurrent || w.isDefault));
    if (found) {
      const raw = String(found.rawLabel || found.label || found.value || '').trim();
      const m = raw.match(/(\d{2}\.\d{2}\.\d{4})/);
      const isoM = String(found.value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const datePart = m ? m[1] : (isoM ? `${isoM[3]}.${isoM[2]}.${isoM[1]}` : stripCurrentWeekTag(raw));
      const lower = raw.toLowerCase();
      let kind = '';
      if (lower.includes('знам')) kind = 'знаменатель';
      else if (lower.includes('числ')) kind = 'числитель';
      return kind ? `${datePart} · ${kind}` : datePart;
    }
  }
  if (data && data.weekType) {
    const mondayStr = getMondayDDMMYYYY();
    return `${mondayStr} · ${data.weekType.toLowerCase()}`;
  }
  return getDefaultAcademicWeekDisplay();
}

export function isRoomScheduleCachedOffline(roomId, isoDate = '') {
  try {
    if (!roomId) return false;
    if (isoDate && (offlineRoomKeysSet.has(`${roomId}:${isoDate}`) || localStorage.getItem(`radikmap_room_html_${roomId}_${isoDate}`))) {
      return true;
    }
    if (offlineRoomKeysSet.has(`${roomId}:latest`) || localStorage.getItem(`radikmap_room_html_${roomId}_latest`)) {
      return true;
    }
    const meta = appState.roomsMeta[roomId];
    if (meta) {
      const shortName = getRoomScheduleShortName(meta) || meta.classroom || '';
      if (shortName && isEntityScheduleDownloadedOffline('classroom', shortName, appState.selectedRoomWeekDate || isoDate)) {
        return true;
      }
    }
    return false;
  } catch (e) {
    return false;
  }
}

export function renderSchedule(panel, title, data, header, descriptionBlock = '', roomId = null, isoDate = '') {
  const targetId = roomId || appState.currentRoomPanelId;
  const nowStatus = computeNowStatus(data);

  const roomWeekTriggerLabel = getRoomWeekTriggerLabel(data);
  const weeks = (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0)
    ? data.availableWeeks
    : (appState.availableScheduleWeeks.length > 0 ? appState.availableScheduleWeeks : [{ value: '', label: roomWeekTriggerLabel, selected: true }]);
  const currentWeekVal = resolveCurrentWeekValue(weeks);

  const roomWeekOptionsHtml = weeks.map(w => {
    const isCurrentWeek = Boolean(currentWeekVal && w.value === currentWeekVal);
    const isSelected = appState.selectedRoomWeekDate
      ? w.value === appState.selectedRoomWeekDate
      : (currentWeekVal ? isCurrentWeek : Boolean(w.selected));
    const cleanLabel = stripCurrentWeekTag(w.label || w.value) || String(w.value || '');
    return `
      <button type="button" class="schedule-week-option ${isSelected ? 'active' : ''}" data-room-week-val="${escapeHtml(w.value || '')}">
        <span>${escapeHtml(cleanLabel)}</span>
        ${isCurrentWeek ? '<span class="schedule-week-option-tag">текущая</span>' : ''}
      </button>
    `;
  }).join('');

  const showOfflineChip = isOfflineModeActive();
  const isRoomSavedOffline = isRoomScheduleCachedOffline(targetId, isoDate);
  const offlineBadgeHtml = !showOfflineChip
    ? ''
    : (isRoomSavedOffline
        ? `<button type="button" class="schedule-offline-chip synced" id="room-offline-chip" title="Расписание сохранено офлайн" aria-label="Расписание сохранено офлайн"><i class="mdi mdi-cloud-outline"></i></button>`
        : `<button type="button" class="schedule-offline-chip not-saved" id="room-offline-chip" title="Не сохранено офлайн — нажмите, чтобы скачать" aria-label="Не сохранено офлайн — нажмите, чтобы скачать"><i class="mdi mdi-cloud-off-outline"></i></button>`);

  const hasRoomLessons = Array.isArray(data.days) && data.days.some(d => Array.isArray(d.lessons) && d.lessons.length > 0);
  const isMissingOrEmpty = Boolean(data.missingOffline || data.empty || !hasRoomLessons);

  const roomToolbarHtml = `
    <div class="room-schedule-toolbar">
      <div class="schedule-week-picker-row borderless-picker">
        <button type="button" class="schedule-week-trigger borderless ${appState.roomWeekDropdownOpen ? 'open' : ''}" id="room-week-trigger" title="Выбрать учебную неделю">
          <span>${escapeHtml(roomWeekTriggerLabel)}</span>
          <i class="mdi mdi-chevron-down"></i>
        </button>
        <div class="schedule-week-dropdown ${appState.roomWeekDropdownOpen ? '' : 'hidden'}" id="room-week-dropdown">
          ${roomWeekOptionsHtml}
        </div>
      </div>
      <div class="schedule-toolbar-actions">
        ${offlineBadgeHtml}
        ${!isMissingOrEmpty ? `
          <button type="button" class="schedule-icon-btn-borderless schedule-export-right" id="room-export-png-btn" title="Скачать расписание аудитории в PNG" aria-label="Скачать расписание аудитории в PNG">
            ${DOWNLOAD_SVG_ICON}
          </button>
        ` : ''}
      </div>
    </div>
  `;

  const emptyRoomText = (data.missingOffline || (showOfflineChip && !isRoomSavedOffline && !hasRoomLessons))
    ? 'Расписание аудитории не сохранено в офлайн-памяти устройства'
    : 'У этой аудитории нет расписания занятий';
  const tableHtml = isMissingOrEmpty
    ? `<div class="no-schedule-msg">${escapeHtml(emptyRoomText)}</div>`
    : buildWeeklyScheduleTableHtml(data.days || [], { mode: 'room' });
  const scrollContentHtml = `
    ${header}
    ${descriptionBlock}
    ${renderNowStatus(nowStatus)}
    ${roomToolbarHtml}
    ${tableHtml}
  `;

  if (window.innerWidth <= 768) {
    panel.classList.remove('mobile-compact', 'mobile-minimized');
    panel.classList.add('mobile-expanded');
  }

  panel.innerHTML = buildPanelLayout('', scrollContentHtml);
  if (targetId) {
    attachRoomActionListeners(panel, targetId);
  }
  attachEntityInlineLinks(panel);
  scrollScheduleTableToToday(panel);
  applyMobileSheetSnapMeasurement(panel);

  const roomWeekTrig = panel.querySelector('#room-week-trigger');
  const roomWeekDd = panel.querySelector('#room-week-dropdown');
  if (roomWeekTrig && roomWeekDd) {
    roomWeekTrig.addEventListener('click', (e) => {
      e.stopPropagation();
      appState.roomWeekDropdownOpen = !appState.roomWeekDropdownOpen;
      roomWeekTrig.classList.toggle('open', appState.roomWeekDropdownOpen);
      roomWeekDd.classList.toggle('hidden', !appState.roomWeekDropdownOpen);
    });
    panel.querySelectorAll('[data-room-week-val]').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextWeek = opt.dataset.roomWeekVal || '';
        appState.selectedRoomWeekDate = nextWeek;
        appState.roomWeekDropdownOpen = false;
        roomWeekTrig.classList.remove('open');
        roomWeekDd.classList.add('hidden');
        if (appState.currentRoomPanelId) {
          onRoomClick(appState.currentRoomPanelId, { pushHistory: false, forceReload: true });
        }
      });
    });
  }

  const roomOfflineChip = panel.querySelector('#room-offline-chip');
  if (roomOfflineChip && targetId) {
    roomOfflineChip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (roomOfflineChip.classList.contains('not-saved') && !roomOfflineChip.classList.contains('syncing')) {
        handleOfflineChipClickForRoom(roomOfflineChip, targetId, isoDate, title, header, descriptionBlock);
      }
    });
  }

  const roomPngBtn = panel.querySelector('#room-export-png-btn');
  if (roomPngBtn) {
    roomPngBtn.addEventListener('click', () => {
      exportRoomScheduleToPng(title, data);
    });
  }
}

