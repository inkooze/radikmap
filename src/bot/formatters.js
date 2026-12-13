const { renderTelegramMarkdownToRichHtml } = require('../../js/user-store.js');
const { escTgHtml } = require('./rich-renderer.js');

const LESSON_BREAKS = {
  '08:10': '08:55–09:00',
  '09:55': '10:40–10:45',
  '11:40': '12:25–12:30',
  '13:35': '14:20–14:25',
  '15:20': '16:05–16:10',
  '17:05': '17:50–17:55',
  '18:45': '19:25–19:30',
  '18:50': '19:30–19:35',
  '20:25': '21:05–21:10'
};

const BUILDING_TITLES = {
  C: 'Главный корпус',
  С: 'Главный корпус',
  L: 'Лабораторный корпус',
  B: 'Бизнес-инкубатор',
  F: 'Первый корпус'
};

function getTypeTagEmoji(typeRaw) {
  const t = String(typeRaw || '').replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (!t) return '📚';
  if (t.startsWith('лек')) return '📖';
  if (t.startsWith('упр') || t.startsWith('пр')) return '✒️';
  if (t.startsWith('лаб')) return '🔬';
  if (t.startsWith('конс')) return '💬';
  if (t.startsWith('зач')) return '✅';
  if (t.startsWith('экз')) return '🎓';
  return '📚';
}

function getLessonBreakForTime(timeStr, explicitBreak = '') {
  if (explicitBreak) return String(explicitBreak).trim();
  const m = String(timeStr || '').trim().match(/^(\d{1,2}:\d{2})/);
  if (!m) return '';
  const startKey = m[1].padStart(5, '0');
  return LESSON_BREAKS[startKey] || '';
}

function formatCleanRoomCode(lesson = {}) {
  const raw = String(lesson.roomShort || lesson.room || lesson.roomName || '')
    .replace(/^Ауд\.?\s*/i, '')
    .trim();
  if (!raw || raw === '—') return '';
  const bCode = String(lesson.building || 'C').trim().toUpperCase();
  if (bCode && bCode !== 'C' && bCode !== 'С' && !raw.toUpperCase().startsWith(bCode)) {
    return `${bCode}-${raw}`;
  }
  return raw;
}

function groupDayLessonsByTimeSlot(lessons = [], { mergeSubgroups = true } = {}) {
  const list = Array.isArray(lessons) ? lessons.filter(Boolean) : [];
  if (!mergeSubgroups) {
    return list.map(l => {
      const time = String(l.time || '').trim();
      return {
        time,
        breakTime: getLessonBreakForTime(time, l.breakTime),
        items: [l]
      };
    });
  }

  const slotMap = new Map();
  const orderedSlots = [];
  for (const l of list) {
    const time = String(l.time || '').trim();
    const key = time || `slot_${orderedSlots.length}`;
    if (!slotMap.has(key)) {
      const group = {
        time,
        breakTime: getLessonBreakForTime(time, l.breakTime),
        items: []
      };
      slotMap.set(key, group);
      orderedSlots.push(group);
    }
    slotMap.get(key).items.push(l);
  }
  return orderedSlots;
}

function getExactMoscowMinutesNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now);
  const map = {};
  parts.forEach(p => { map[p.type] = p.value; });
  const h = (parseInt(map.hour || '0', 10) || 0) % 24;
  const m = parseInt(map.minute || '0', 10) || 0;
  const s = parseInt(map.second || '0', 10) || 0;
  return h * 60 + m + s / 60;
}

function computeMoscowStartUnix(lessonTimeStr) {
  const m = String(lessonTimeStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    const hh = String(m[1]).padStart(2, '0');
    const mm = String(m[2]).padStart(2, '0');
    const iso = `${map.year}-${map.month}-${map.day}T${hh}:${mm}:00+03:00`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? String(Math.floor(ms / 1000)) : '';
  } catch (e) {
    return '';
  }
}

function computeDynamicMinutesLeft(lessonTimeStr, fallbackMinutesLeft = 15, isLiveNotification = false) {
  const m = String(lessonTimeStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    const startMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    const nowMin = getExactMoscowMinutesNow();
    const diff = Math.round(startMin - nowMin);
    if (isLiveNotification || (diff >= 1 && diff <= 30)) {
      return Math.max(1, diff);
    }
  }
  const fb = Number(fallbackMinutesLeft);
  return Number.isFinite(fb) && fb > 0 ? Math.round(fb) : 15;
}

function escapeMarkdownTableCell(str) {
  return String(str == null ? '' : str).replace(/\|/g, '/').replace(/\r?\n+/g, ' ').trim();
}

function formatSlotLessonMarkdownCell(slotGroup, { role = 'student' } = {}) {
  const items = Array.isArray(slotGroup.items) ? slotGroup.items : [];
  if (items.length === 0) return '—';

  const formatSingleItem = (l, includeSubject = true) => {
    const typeStr = String(l.type || '').replace(/^\[|\]$/g, '').trim();
    const emoji = getTypeTagEmoji(typeStr);
    const subjStr = escapeMarkdownTableCell(String(l.subject || 'Занятие').trim());
    const roomCode = formatCleanRoomCode(l);
    const whoStr = role === 'lecturer'
      ? (l.group ? `гр. ${l.group}` : '')
      : (l.lecturer || '');
    const subStr = String(l.subgroup || '').trim();

    if (!includeSubject) {
      const details = [];
      if (subStr) details.push(`_${escapeMarkdownTableCell(subStr)}:_`);
      if (whoStr) details.push(escapeMarkdownTableCell(whoStr));
      if (roomCode) details.push(`*ауд. ${escapeMarkdownTableCell(roomCode)}*`);
      return `• ${details.join(' · ') || 'занятие'}`;
    }

    const metaParts = [];
    if (whoStr) metaParts.push(escapeMarkdownTableCell(whoStr));
    if (subStr) metaParts.push(escapeMarkdownTableCell(subStr));
    const metaSuffix = metaParts.length ? ` · _${metaParts.join(', ')}_` : '';
    const roomSuffix = roomCode ? ` · *ауд. ${escapeMarkdownTableCell(roomCode)}*` : '';
    return `${emoji} *${typeStr ? escapeMarkdownTableCell(typeStr) + ' ' : ''}${subjStr}*${metaSuffix}${roomSuffix}`;
  };

  if (items.length === 1) {
    return formatSingleItem(items[0], true);
  }

  const firstSubj = String(items[0].subject || '').trim().toLowerCase();
  const firstType = String(items[0].type || '').replace(/^\[|\]$/g, '').trim().toLowerCase();
  const sameSubjectAndType = items.every(x =>
    String(x.subject || '').trim().toLowerCase() === firstSubj &&
    String(x.type || '').replace(/^\[|\]$/g, '').trim().toLowerCase() === firstType
  );

  if (sameSubjectAndType) {
    const typeStr = String(items[0].type || '').replace(/^\[|\]$/g, '').trim();
    const emoji = getTypeTagEmoji(typeStr);
    const subjStr = escapeMarkdownTableCell(String(items[0].subject || 'Занятие').trim());
    const head = `${emoji} *${typeStr ? escapeMarkdownTableCell(typeStr) + ' ' : ''}${subjStr}*`;
    const subLines = items.map(l => formatSingleItem(l, false));
    return `${head}<br>${subLines.join('<br>')}`;
  }

  return items.map(l => formatSingleItem(l, true)).join('<br>');
}

function formatSlotLessonRichHtmlCell(slotGroup) {
  const items = Array.isArray(slotGroup.items) ? slotGroup.items : [];
  if (items.length === 0) return '—';

  const formatSingleRich = (l, includeSubject = true) => {
    const typeStr = String(l.type || '').replace(/^\[|\]$/g, '').trim();
    const emoji = getTypeTagEmoji(typeStr);
    const roomRaw = formatCleanRoomCode(l);
    const whoPart = l.lecturer || (l.group ? `гр. ${l.group}` : '');
    const subPart = String(l.subgroup || '').trim();

    if (!includeSubject) {
      const bits = [];
      if (subPart) bits.push(`<i>${escTgHtml(subPart)}:</i>`);
      if (whoPart) bits.push(escTgHtml(whoPart));
      if (roomRaw) bits.push(`<b>ауд. ${escTgHtml(roomRaw)}</b>`);
      return `• ${bits.join(' · ') || 'занятие'}`;
    }

    const metaBits = [whoPart, subPart].filter(Boolean).join(', ');
    const metaHtml = metaBits ? ` · <i>${escTgHtml(metaBits)}</i>` : '';
    const roomHtml = roomRaw ? ` · <b>ауд. ${escTgHtml(roomRaw)}</b>` : '';
    return `${emoji} ${typeStr ? `<b>${escTgHtml(typeStr)}</b> ` : ''}<b>${escTgHtml(l.subject || '')}</b>${metaHtml}${roomHtml}`;
  };

  if (items.length === 1) {
    return formatSingleRich(items[0], true);
  }

  const firstSubj = String(items[0].subject || '').trim().toLowerCase();
  const firstType = String(items[0].type || '').replace(/^\[|\]$/g, '').trim().toLowerCase();
  const sameSubjectAndType = items.every(x =>
    String(x.subject || '').trim().toLowerCase() === firstSubj &&
    String(x.type || '').replace(/^\[|\]$/g, '').trim().toLowerCase() === firstType
  );

  if (sameSubjectAndType) {
    const typeStr = String(items[0].type || '').replace(/^\[|\]$/g, '').trim();
    const emoji = getTypeTagEmoji(typeStr);
    const head = `${emoji} ${typeStr ? `<b>${escTgHtml(typeStr)}</b> ` : ''}<b>${escTgHtml(items[0].subject || '')}</b>`;
    const subLines = items.map(l => formatSingleRich(l, false));
    return `${head}<br>${subLines.join('<br>')}`;
  }

  return items.map(l => formatSingleRich(l, true)).join('<br>');
}

function buildFreeRoomsMarkdownTable(mainRooms = []) {
  if (!Array.isArray(mainRooms) || mainRooms.length === 0) return '';
  const rows = mainRooms.map(r => {
    const until = String(r.untilText || 'свободна').trim();
    const statusFmt = /конца дня/i.test(until)
      ? `==${escapeMarkdownTableCell(until)}==`
      : `\`${escapeMarkdownTableCell(until)}\``;
    return `| *${escapeMarkdownTableCell(r.name)}* | ${statusFmt} |`;
  });
  return [
    '| Ауд. | Статус |',
    '| :--- | :--- |',
    ...rows
  ].join('\n');
}

function formatAiTextToTgHtml(str) {
  let s = escTgHtml(str || '');
  const codeTokens = [];
  s = s.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `ZXVAICODE${idx}VXZ`;
  });
  s = s.replace(/(^|\n)\s*[-*]\s+/g, '$1• ');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<i>$2</i>');
  s = s.replace(/ZXVAICODE(\d+)VXZ/g, (_, idx) => codeTokens[Number(idx)] || '');
  return s;
}

function formatAiTextToRichHtml(str, { asQuote = false } = {}) {
  const raw = String(str || '').trim();
  if (!raw) return '';
  if (asQuote && !raw.startsWith('>') && !raw.startsWith('#')) {
    const quoted = raw
      .split('\n')
      .map(line => (/^\s*(?:[-•*]|\d+\.)\s+/.test(line) || !line.trim()) ? line : `> ${line}`)
      .join('\n');
    return renderTelegramMarkdownToRichHtml(quoted, {});
  }
  return renderTelegramMarkdownToRichHtml(raw, {});
}

function createBotFormatters({
  userStore,
  getWebAppUrl,
  getScheduleWebAppUrl,
  getProfileWebAppUrl,
  getFreeRoomsWebAppUrl,
  getMainReplyKeyboard,
  buildInlineButtonObject,
  buildTelegramMarkupFromTemplateButtons
}) {
  function buildLessonReminderVariables(item = {}, { recalculateLive = false } = {}) {
    const l = item.lesson || {};
    const cleanType = String(l.type || '').replace(/^\[|\]$/g, '').trim();
    const typeEmoji = getTypeTagEmoji(cleanType);

    const timeStr = String(l.time || '').trim();
    const breakTime = getLessonBreakForTime(timeStr, l.breakTime);

    const roomClean = String(l.roomShort || l.room || '')
      .replace(/^Ауд\.?\s*/i, '')
      .trim();
    const bCode = String(l.building || '').trim().toUpperCase();
    const buildingClean = l.buildingName || BUILDING_TITLES[bCode] ||
      ((!bCode || bCode === 'C' || bCode === 'С') ? 'Главный корпус' : bCode);
    const floorClean = (l.floor !== undefined && l.floor !== null && l.floor !== '')
      ? String(l.floor).trim()
      : '';

    const locationLine = [
      roomClean,
      buildingClean,
      floorClean ? `${floorClean} этаж` : ''
    ].filter(Boolean).join(', ');

    const lecturerClean = String(
      l.lecturer ||
      (Array.isArray(l.lecturers) ? l.lecturers.join(', ') : '') ||
      (item.role === 'lecturer' ? (item.targetName || '') : '')
    ).trim();

    const groupClean = String(
      l.group ||
      (item.role !== 'lecturer' ? (item.targetName || '') : '')
    ).trim();

    const subgroupClean = String(l.subgroup || '').trim();

    const extraParts = [];
    if (item.role === 'lecturer') {
      if (groupClean) extraParts.push(groupClean);
      if (subgroupClean) extraParts.push(subgroupClean);
      if (lecturerClean && lecturerClean !== item.targetName) extraParts.push(lecturerClean);
    } else {
      if (lecturerClean) extraParts.push(lecturerClean);
      if (groupClean) extraParts.push(groupClean);
      if (subgroupClean) extraParts.push(subgroupClean);
    }
    const extraInfo = extraParts.join(', ');

    const cleanDayNote = String(item.dayName || item.dayNote || '')
      .replace(/^\s*\(|\)\s*$/g, '')
      .trim();

    const dynamicMinutesLeft = computeDynamicMinutesLeft(
      timeStr,
      item.minutesLeft != null ? item.minutesLeft : 15,
      recalculateLive
    );

    const webUrl = getWebAppUrl();
    const targetStr = String(item.targetName || '').trim();
    const targetType = item.role === 'lecturer' ? 'lecturer' : 'group';
    const schedUrl = targetStr
      ? getScheduleWebAppUrl(`type=${encodeURIComponent(targetType)}&name=${encodeURIComponent(targetStr)}`)
      : getScheduleWebAppUrl();
    const roomQueryTarget = l.roomId || roomClean;

    return {
      webappUrl: webUrl,
      scheduleUrl: schedUrl,
      profileUrl: getProfileWebAppUrl(),
      freeUrl: getFreeRoomsWebAppUrl(),
      roomUrl: roomQueryTarget ? `${webUrl}?room=${encodeURIComponent(roomQueryTarget)}` : webUrl,
      minutesLeft: String(dynamicMinutesLeft),
      dayName: cleanDayNote,
      dayNote: cleanDayNote,
      type: cleanType,
      typeTag: cleanType,
      typeTagEmoji: typeEmoji,
      subject: String(l.subject || 'Учебное занятие').trim(),
      time: timeStr,
      startUnix: computeMoscowStartUnix(timeStr),
      breakTime,
      room: roomClean,
      building: buildingClean,
      floor: floorClean,
      locationLine,
      group: groupClean,
      subgroup: subgroupClean,
      lecturer: lecturerClean,
      extraInfo,
      name: String(item.firstName || 'друг').trim(),
      target: String(item.targetName || '').trim()
    };
  }

  function buildNextDayReminderVariables(item = {}) {
    const botCfg = userStore.getBotConfig();
    const rawLessons = Array.isArray(item.lessons) ? item.lessons : [];
    const slotGroups = groupDayLessonsByTimeSlot(rawLessons, {
      mergeSubgroups: botCfg.scheduleMergeSubgroups !== false
    });

    let firstLessonTime = '';
    if (slotGroups.length > 0 && slotGroups[0].time) {
      const m = String(slotGroups[0].time).trim().match(/^(\d{1,2}:\d{2})/);
      firstLessonTime = m ? m[1] : String(slotGroups[0].time).trim().split(/[–-]/)[0].trim();
    }

    const showBreak = botCfg.scheduleShowBreak !== false;
    const tableRows = slotGroups.map((slot) => {
      const timeStr = escapeMarkdownTableCell(String(slot.time || '').trim());
      const breakPart = (showBreak && slot.breakTime)
        ? `<br>[--пер. ${escapeMarkdownTableCell(slot.breakTime)}--]`
        : '';
      const lessonCell = formatSlotLessonMarkdownCell(slot, { role: item.role || 'student' });
      return `| \`${timeStr}\`${breakPart} | ${lessonCell} |`;
    });

    const tableStr = tableRows.length > 0
      ? [
        '| Время | Занятие |',
        '| :--- | :--- |',
        ...tableRows
      ].join('\n')
      : '';

    const targetStr = String(item.targetName || '').trim();
    const targetType = item.role === 'lecturer' ? 'lecturer' : 'group';
    const schedUrl = targetStr
      ? getScheduleWebAppUrl(`type=${encodeURIComponent(targetType)}&name=${encodeURIComponent(targetStr)}`)
      : getScheduleWebAppUrl();

    return {
      webappUrl: getWebAppUrl(),
      scheduleUrl: schedUrl,
      profileUrl: getProfileWebAppUrl(),
      freeUrl: getFreeRoomsWebAppUrl(),
      dayName: String(item.dayName || 'Завтра').trim(),
      date: String(item.date || '').trim(),
      target: targetStr,
      lessonsCount: String(slotGroups.length || item.lessonsCount || 0),
      firstLessonTime,
      lessonsList: tableStr,
      name: String(item.firstName || 'друг').trim()
    };
  }

  function buildScheduleDaysRichHtml(days = [], { maxDays = 6, title = '', subtitle = '' } = {}) {
    const botCfg = userStore.getBotConfig();
    const mergeSubgroups = botCfg.scheduleMergeSubgroups !== false;
    const showBreak = botCfg.scheduleShowBreak !== false;
    const openAllDays = Boolean(botCfg.scheduleOpenAllDays);

    const detailBlocks = [];
    let rowBudget = 0;

    for (const d of (days || []).slice(0, maxDays)) {
      if (!d || !Array.isArray(d.lessons) || d.lessons.length === 0) continue;
      const slotGroups = groupDayLessonsByTimeSlot(d.lessons, { mergeSubgroups });
      if (slotGroups.length === 0) continue;

      const dateSuffix = d.dateText || d.dateLabel || d.date || '';
      const pairCount = slotGroups.length;
      const countLabel = `${pairCount} пар${pairCount === 1 ? 'а' : (pairCount >= 2 && pairCount <= 4 ? 'ы' : '')}`;
      const summaryText = `<b>${escTgHtml(d.dayName || 'День')}</b>${dateSuffix ? ` · ${escTgHtml(dateSuffix)}` : ''} <i>(${escTgHtml(countLabel)})</i>`;

      const trs = ['<tr><th>Время</th><th>Занятие</th></tr>'];
      for (const slot of slotGroups) {
        if (rowBudget >= 55) break;
        rowBudget++;
        const timeCode = `<code>${escTgHtml(slot.time || '')}</code>`;
        const breakHtml = (showBreak && slot.breakTime)
          ? `<br><i>пер. ${escTgHtml(slot.breakTime)}</i>`
          : '';
        const subjHtml = formatSlotLessonRichHtmlCell(slot);
        trs.push(`<tr><td>${timeCode}${breakHtml}</td><td>${subjHtml}</td></tr>`);
      }

      const isOpen = (openAllDays || detailBlocks.length === 0) ? ' open' : '';
      detailBlocks.push(
        `<details${isOpen}><summary>${summaryText}</summary><table bordered striped compact>${trs.join('')}</table></details>`
      );
    }

    if (!detailBlocks.length) return '';
    let headerBlock = '';
    if (title || subtitle) {
      const titlePart = title ? `<b>📅 ${escTgHtml(title)}</b>` : '';
      const subPart = subtitle ? `${titlePart ? '<br>' : ''}<i>${escTgHtml(subtitle)}</i>` : '';
      headerBlock = `<blockquote>${titlePart}${subPart}</blockquote>`;
    }
    return `${headerBlock}${detailBlocks.join('')}`;
  }

  function buildScheduleDaysTgHtml(days = [], { maxDays = 6 } = {}) {
    const botCfg = userStore.getBotConfig();
    const mergeSubgroups = botCfg.scheduleMergeSubgroups !== false;
    const showBreak = botCfg.scheduleShowBreak !== false;

    const blocks = [];
    let totalLines = 0;
    for (const d of (days || []).slice(0, maxDays)) {
      if (!d || !Array.isArray(d.lessons) || d.lessons.length === 0) continue;
      const slotGroups = groupDayLessonsByTimeSlot(d.lessons, { mergeSubgroups });
      if (slotGroups.length === 0) continue;

      const dateSuffix = d.dateText || d.dateLabel || d.date || '';
      const pairCount = slotGroups.length;
      const countLabel = `${pairCount} пар${pairCount === 1 ? 'а' : (pairCount >= 2 && pairCount <= 4 ? 'ы' : '')}`;
      const dayHead = `<b>${escTgHtml(d.dayName || '')}${dateSuffix ? ` · ${escTgHtml(dateSuffix)}` : ''} (${countLabel})</b>`;

      const lessonLines = slotGroups.map(slot => {
        totalLines++;
        const breakNote = (showBreak && slot.breakTime) ? ` <i>[пер. ${escTgHtml(slot.breakTime)}]</i>` : '';
        const itemsText = slot.items.map(l => {
          const typeStr = String(l.type || '').replace(/^\[|\]$/g, '').trim();
          const emoji = getTypeTagEmoji(typeStr);
          const roomRaw = formatCleanRoomCode(l);
          const whoPart = l.lecturer || (l.group ? `гр. ${l.group}` : '');
          const metaParts = [typeStr, whoPart, l.subgroup, roomRaw ? `ауд. ${roomRaw}` : ''].filter(Boolean);
          return `${emoji} <b>${escTgHtml(l.subject || '')}</b>${metaParts.length ? ` <i>(${escTgHtml(metaParts.join(', '))})</i>` : ''}`;
        }).join(' / ');
        return `• <code>${escTgHtml(slot.time || '')}</code>${breakNote} — ${itemsText}`;
      });
      blocks.push(`${dayHead}\n${lessonLines.join('\n')}`);
    }
    if (!blocks.length) return '';
    const inner = blocks.join('\n\n');
    return (blocks.length > 1 || totalLines > 5)
      ? `<blockquote expandable>${inner}</blockquote>`
      : `<blockquote>${inner}</blockquote>`;
  }

  function buildFreeRoomsViewPayload(freeData, { floorFilter = 'all', page = 1, name = 'друг', chatType = 'private' } = {}) {
    const botCfg = userStore.getBotConfig();
    const pageSize = Math.max(5, Math.min(25, Number(botCfg.freePageSize) || 10));
    const collator = new Intl.Collator('ru', { numeric: true });

    const allCRooms = (Array.isArray(freeData?.free) ? freeData.free : [])
      .filter(r => r && r.building === 'C')
      .sort((a, b) => collator.compare(String(a.name || ''), String(b.name || '')));

    const normFloor = (floorFilter !== 'all' && Number.isFinite(Number(floorFilter)))
      ? String(Number(floorFilter))
      : 'all';

    const filteredRooms = normFloor === 'all'
      ? allCRooms
      : allCRooms.filter(r => Number(r.floor) === Number(normFloor));

    const totalFiltered = filteredRooms.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
    const startIdx = (safePage - 1) * pageSize;
    const pageRooms = filteredRooms.slice(startIdx, startIdx + pageSize);

    const floorCounts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const r of allCRooms) {
      const fl = Number(r.floor);
      if (Object.prototype.hasOwnProperty.call(floorCounts, fl)) {
        floorCounts[fl]++;
      }
    }

    const makeFloorBtn = (flKey, label) => {
      const isCurrent = String(normFloor) === String(flKey);
      const btnObj = {
        text: isCurrent ? `• ${label} •` : label,
        callback_data: `free_nav:${flKey}:1`
      };
      if (isCurrent) btnObj.style = 'primary';
      return btnObj;
    };

    const inlineKeyboard = [
      [
        makeFloorBtn('all', `Все (${allCRooms.length})`),
        makeFloorBtn('0', `0 эт. (${floorCounts[0]})`),
        makeFloorBtn('1', `1 эт. (${floorCounts[1]})`)
      ],
      [
        makeFloorBtn('2', `2 эт. (${floorCounts[2]})`),
        makeFloorBtn('3', `3 эт. (${floorCounts[3]})`),
        makeFloorBtn('4', `4 эт. (${floorCounts[4]})`)
      ]
    ];

    if (totalPages > 1) {
      const prevPage = safePage > 1 ? safePage - 1 : totalPages;
      const nextPage = safePage < totalPages ? safePage + 1 : 1;
      inlineKeyboard.push([
        { text: '⬅️ Пред.', callback_data: `free_nav:${normFloor}:${prevPage}` },
        { text: `📄 ${safePage} / ${totalPages}`, callback_data: `free_nav:${normFloor}:${safePage}` },
        { text: 'След. ➡️', callback_data: `free_nav:${normFloor}:${nextPage}` }
      ]);
    }

    const freeMapUrl = getFreeRoomsWebAppUrl(normFloor);
    const mapBtn = buildInlineButtonObject(
      { text: '🗺 Посмотреть на карте', type: 'webapp', value: freeMapUrl, style: 'success' },
      { chatType }
    );
    if (mapBtn) {
      inlineKeyboard.push([mapBtn]);
    }

    const replyMarkup = { reply_markup: { inline_keyboard: inlineKeyboard } };
    const floorLabel = normFloor === 'all' ? 'Все этажи (0–4)' : `${normFloor} этаж`;
    const pageInfo = `Стр. ${safePage} из ${totalPages}`;

    if (pageRooms.length === 0) {
      return {
        isEmpty: true,
        templateId: 'free_empty',
        variables: { name, floorLabel, pageInfo, freeUrl: freeMapUrl },
        replyMarkup
      };
    }

    const roomsTableMd = buildFreeRoomsMarkdownTable(pageRooms);
    const shownFrom = startIdx + 1;
    const shownTo = startIdx + pageRooms.length;
    const footer = totalFiltered > pageSize
      ? `Показаны ${shownFrom}–${shownTo} из ${totalFiltered} · выбирай этаж или листай страницы кнопками ниже`
      : `Показаны все ${totalFiltered} ауд. (${floorLabel})`;

    return {
      isEmpty: false,
      templateId: 'free_list',
      variables: {
        name,
        totalCount: String(totalFiltered),
        floorLabel,
        pageInfo,
        roomsList: roomsTableMd,
        moreFooter: footer,
        freeUrl: freeMapUrl
      },
      replyMarkup
    };
  }

  function formatAiPayloadForTelegram(data = {}, { chatType = 'private', registerFollowUp = null } = {}) {
    const fallbackParts = [];
    const richParts = [];
    const replyText = String(data.reply_text || data.reply || data.answer || '').trim();
    const cards = Array.isArray(data.ui_cards) ? data.ui_cards : [];
    const hasCards = cards.length > 0;

    if (replyText) {
      const tgHtmlText = formatAiTextToTgHtml(replyText);
      fallbackParts.push(hasCards ? `<blockquote>${tgHtmlText}</blockquote>` : tgHtmlText);
      richParts.push(formatAiTextToRichHtml(replyText, { asQuote: hasCards }));
    }

    for (const card of cards) {
      if (!card || !card.type) continue;
      if (card.type === 'schedule_day') {
        const schedHtml = buildScheduleDaysTgHtml(card.days || [], { maxDays: 4 });
        if (schedHtml) fallbackParts.push(schedHtml);
        const schedRich = buildScheduleDaysRichHtml(card.days || [], { maxDays: 6 });
        if (schedRich) richParts.push(schedRich);
      } else if (card.type === 'meal_feasibility') {
        const lines = [
          `<b>🍽 ${escTgHtml(card.verdictLabel || 'Проверка времени')}</b> — ${escTgHtml(card.targetName || 'Столовая')} (${escTgHtml(String(card.floor ?? 1))} эт.)`,
          card.breakRemainingMin != null ? `• Перемена: <b>${card.breakRemainingMin} мин</b>` : null,
          `• Путь туда-обратно: <b>~${card.roundTripWalkMin ?? 3} мин</b> (${card.totalMeters ?? 0} м)`
        ].filter(Boolean);
        fallbackParts.push(`<blockquote>${lines.join('\n')}</blockquote>`);

        const mealRows = [
          '<tr><th>Параметр</th><th>Оценка</th></tr>',
          `<tr><td>Итог</td><td><mark><b>${escTgHtml(card.verdictLabel || 'Проверка')}</b></mark></td></tr>`,
          `<tr><td>Точка</td><td><b>${escTgHtml(card.targetName || 'Столовая')}</b> (${escTgHtml(String(card.floor ?? 1))} эт.)</td></tr>`,
          card.breakRemainingMin != null
            ? `<tr><td>Перемена</td><td><code>${escTgHtml(String(card.breakRemainingMin))} мин</code></td></tr>`
            : '',
          `<tr><td>Путь туда-обратно</td><td><code>~${escTgHtml(String(card.roundTripWalkMin ?? 3))} мин</code> (${escTgHtml(String(card.totalMeters ?? 0))} м)</td></tr>`
        ].filter(Boolean).join('');
        richParts.push(`<h4>🍽 ${escTgHtml(card.verdictLabel || 'Проверка времени')}</h4><table bordered striped compact>${mealRows}</table>`);
      } else if (card.type === 'room_list' && Array.isArray(card.rooms) && card.rooms.length > 0) {
        const sliceRooms = card.rooms.slice(0, 10);
        const lines = sliceRooms.slice(0, 8).map(r => {
          const fl = r.floor != null ? ` (${escTgHtml(String(r.floor))} эт.)` : '';
          const st = r.statusText ? ` — <i>${escTgHtml(r.statusText)}</i>` : '';
          return `• <b>${escTgHtml(r.name || '')}</b>${fl}${st}`;
        });
        const tag = lines.length > 4 ? 'blockquote expandable' : 'blockquote';
        const head = card.title ? `<b>📍 ${escTgHtml(card.title)}</b>\n` : '';
        fallbackParts.push(`<${tag}>${head}${lines.join('\n')}</${tag.split(' ')[0]}>`);

        const trs = ['<tr><th>Помещение</th><th>Статус</th></tr>'];
        for (const r of sliceRooms) {
          const fl = r.floor != null ? ` <i>(${escTgHtml(String(r.floor))} эт.)</i>` : '';
          const st = r.statusText ? `<i>${escTgHtml(r.statusText)}</i>` : 'свободна';
          trs.push(`<tr><td><b>${escTgHtml(r.name || '')}</b>${fl}</td><td>${st}</td></tr>`);
        }
        const listTitle = escTgHtml(card.title || `Подходящие помещения (${sliceRooms.length})`);
        richParts.push(
          `<details open><summary><b>📍 ${listTitle}</b></summary><table bordered striped compact>${trs.join('')}</table></details>`
        );
      } else if (card.type === 'common_windows' && Array.isArray(card.days)) {
        const formatSlotRange = (s) => escTgHtml(s?.time || (s?.start && s?.end ? `${s.start}–${s.end}` : ''));
        const daysWithSlots = card.days.filter(d => Array.isArray(d.commonSlots) && d.commonSlots.length > 0).slice(0, 6);
        const winLines = daysWithSlots
          .map(d => `• <b>${escTgHtml(d.dayName || '')}:</b> ${d.commonSlots.map(s => `<code>${formatSlotRange(s)}</code>`).filter(Boolean).join(', ')}`);
        if (winLines.length) {
          fallbackParts.push(`<blockquote expandable><b>🪟 Общие окна: ${escTgHtml(card.myName || '')} и ${escTgHtml(card.peerName || '')}</b>\n${winLines.join('\n')}</blockquote>`);

          const trs = ['<tr><th>День</th><th>Свободные окна</th></tr>'];
          for (const d of daysWithSlots) {
            const slotsHtml = d.commonSlots.map(s => `<code>${formatSlotRange(s)}</code>`).filter(Boolean).join(', ');
            trs.push(`<tr><td><b>${escTgHtml(d.dayName || '')}</b></td><td>${slotsHtml}</td></tr>`);
          }
          richParts.push(
            `<details open><summary><b>🪟 Общие окна: ${escTgHtml(card.myName || '')} и ${escTgHtml(card.peerName || '')}</b></summary><table bordered striped compact>${trs.join('')}</table></details>`
          );
        }
      } else if (card.type === 'guide_excerpt' && card.excerpt) {
        const excerpt = String(card.excerpt).slice(0, 600);
        fallbackParts.push(`<blockquote><b>📖 ${escTgHtml(card.title || 'Справка')}</b>\n${formatAiTextToTgHtml(excerpt)}</blockquote>`);
        richParts.push(`<blockquote><b>📖 ${escTgHtml(card.title || 'Справка')}</b><br>${escTgHtml(excerpt).replace(/\n/g, '<br>')}</blockquote>`);
      }
    }

    let html = fallbackParts.filter(Boolean).join('\n\n').trim();
    if (html.length > 3950) {
      html = `<blockquote>${formatAiTextToTgHtml(replyText)}</blockquote>\n\n<i>Подробная информация доступна по кнопке ниже.</i>`;
    }

    let richHtml = richParts.filter(Boolean).join('').trim();
    if (richHtml.length > 32000) {
      richHtml = `${formatAiTextToRichHtml(replyText, { asQuote: true })}<footer>Полные данные открываются по кнопке ниже.</footer>`;
    }

    const webUrl = getWebAppUrl();
    const inlineButtons = [];
    const seenLabels = new Set();
    for (const btn of (Array.isArray(data.action_buttons) ? data.action_buttons : [])) {
      if (!btn || !btn.type || inlineButtons.length >= 3) continue;
      let label = String(btn.label || '').trim();
      let url = '';
      let style = 'primary';
      if (btn.type === 'open_schedule') {
        label = label || 'Открыть расписание';
        const qParts = [];
        if (btn.entityType) qParts.push(`type=${encodeURIComponent(btn.entityType)}`);
        if (btn.entityName) qParts.push(`name=${encodeURIComponent(btn.entityName)}`);
        url = getScheduleWebAppUrl(qParts.join('&'));
        if (!label.startsWith('📅')) label = `📅 ${label}`;
        style = 'primary';
      } else if (btn.type === 'build_route' && btn.toRoomId) {
        label = label || 'Построить маршрут';
        url = (btn.fromRoomId && btn.fromRoomId !== '__GPS__' && btn.fromRoomId !== btn.toRoomId)
          ? `${webUrl}?from=${encodeURIComponent(btn.fromRoomId)}&to=${encodeURIComponent(btn.toRoomId)}`
          : `${webUrl}?room=${encodeURIComponent(btn.toRoomId)}`;
        if (!label.startsWith('🧭')) label = `🧭 ${label}`;
        style = 'success';
      } else if (btn.type === 'focus_room' && btn.roomId) {
        label = label || 'На карте';
        url = `${webUrl}?room=${encodeURIComponent(btn.roomId)}`;
        if (!label.startsWith('🗺')) label = `🗺 ${label}`;
        style = 'primary';
      } else if (btn.type === 'open_guide') {
        label = '📖 Открыть справку';
        url = `${webUrl}?view=guide`;
      }
      if (url && !seenLabels.has(label)) {
        seenLabels.add(label);
        inlineButtons.push({ text: label, type: 'webapp', value: url, style });
      }
    }

    if (inlineButtons.length === 0 && (data.openFreePanel || (Array.isArray(data.roomIds) && data.roomIds.length > 0))) {
      const targetUrl = (Array.isArray(data.roomIds) && data.roomIds.length === 1)
        ? `${webUrl}?room=${encodeURIComponent(data.roomIds[0])}`
        : (data.openFreePanel ? getFreeRoomsWebAppUrl(data.map_action?.floor ?? 'all') : webUrl);
      inlineButtons.push({ text: '🗺 Открыть на карте', type: 'webapp', value: targetUrl, style: 'primary' });
    }

    if (inlineButtons.length === 0 && data.needsLogin && chatType === 'private') {
      inlineButtons.push({ text: '👤 Выбрать группу / профиль', type: 'callback', value: 'my_profile', style: 'primary' });
    }

    if (typeof registerFollowUp === 'function' && Array.isArray(data.follow_up_chips)) {
      let addedChips = 0;
      for (const chipRaw of data.follow_up_chips) {
        if (addedChips >= 2 || inlineButtons.length >= 4) break;
        const chip = String(chipRaw || '').trim();
        if (!chip) continue;
        const label = `💬 ${chip.length > 42 ? `${chip.slice(0, 41)}…` : chip}`;
        if (seenLabels.has(label)) continue;
        const chipId = registerFollowUp(chip);
        if (!chipId) continue;
        seenLabels.add(label);
        inlineButtons.push({ text: label, type: 'callback', value: `ai_q:${chipId}` });
        addedChips++;
      }
    }

    const replyKb = getMainReplyKeyboard(chatType);
    const markup = inlineButtons.length > 0
      ? buildTelegramMarkupFromTemplateButtons(inlineButtons, replyKb, { chatType, buttonsPerRow: 1 })
      : replyKb;

    return {
      richHtml,
      html,
      plain: replyText || 'Готово!',
      markup,
      inlineButtons
    };
  }

  return {
    buildLessonReminderVariables,
    buildNextDayReminderVariables,
    buildScheduleDaysRichHtml,
    buildScheduleDaysTgHtml,
    buildFreeRoomsMarkdownTable,
    buildFreeRoomsViewPayload,
    formatAiPayloadForTelegram
  };
}

module.exports = {
  groupDayLessonsByTimeSlot,
  buildFreeRoomsMarkdownTable,
  createBotFormatters
};
