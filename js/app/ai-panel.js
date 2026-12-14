import { AI_QUICK_PROMPTS, AI_QUICK_PROMPT_GROUPS, BUILDINGS } from './config.js';
import { haptic } from './telegram.js';
import { escapeHtml, formatRoomName, naturalRoomSort, showToast } from './utils.js';
import { appState, resolveRoomShapesInMap, saveMapCategoryLayers } from './state.js';
import {
  applyFreeHighlight,
  clearSelectedRoom,
  fetchFreeRooms,
  scheduleLabelRefresh,
  selectRoom,
  showFloor
} from './map.js';
import {
  clearAiHighlights,
  closePanel,
  closeSearchDropdown,
  collapseFreePanel,
  getMobileDragBarHtml,
  isMobileAiBarMode,
  openPanel,
  syncMobileMapViewportWithSheet,
  syncModeUI
} from './panel.js';
import { ensureUserId, startBrowserDeepLinkSession, updateUserMenuUI } from './profile.js';
import { buildWeeklyScheduleTableHtml, scrollScheduleTableToToday } from './schedule-parser.js';
import { closeScheduleView, openEntitySchedule } from './schedule-view.js';
import {
  clearRoute,
  executeRouteBetween,
  getShapeCentroidSvg,
  resolveDefaultRouteOriginRoomId,
  startRouteToRoom
} from './routing.js';
import { closeRouteStack3d, openHighlightStack3d } from './stack-3d.js';

// ================ ИИ-НАВИГАТОР РГРТУ ================

export function formatAiInlineMarkdown(rawText) {
  const renderInline = (line) => {
    const parts = String(line || '').split(/(`[^`\n]+`)/g);
    return parts.map(part => {
      if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      let seg = escapeHtml(part);
      seg = seg.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      seg = seg.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<em>$2</em>');
      return seg;
    }).join('');
  };

  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let paraLines = [];
  let listType = null;
  let listBuf = [];
  let inLi = false;
  let inSublist = false;

  const flushPara = () => {
    if (paraLines.length === 0) return;
    blocks.push(`<p class="ai-md-p">${paraLines.map(renderInline).join('<br>')}</p>`);
    paraLines = [];
  };
  const closeSublist = () => {
    if (!inSublist) return;
    listBuf.push('</ul>');
    inSublist = false;
  };
  const closeLi = () => {
    closeSublist();
    if (!inLi) return;
    listBuf.push('</li>');
    inLi = false;
  };
  const closeList = () => {
    closeLi();
    if (!listType) return;
    blocks.push(`${listBuf.join('')}</${listType}>`);
    listType = null;
    listBuf = [];
  };

  for (const line of lines) {
    if (!line.trim()) {
      flushPara();
      closeList();
      continue;
    }

    const headMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headMatch) {
      flushPara();
      closeList();
      blocks.push(`<div class="ai-md-heading">${renderInline(headMatch[1].trim())}</div>`);
      continue;
    }

    const ulMatch = line.match(/^(\s*)(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      const indent = ulMatch[1].replace(/\t/g, '  ').length;
      if (indent >= 2 && listType === 'ul' && inLi) {
        if (!inSublist) {
          listBuf.push('<ul class="ai-md-sublist">');
          inSublist = true;
        }
        listBuf.push(`<li>${renderInline(ulMatch[2])}</li>`);
      } else {
        if (listType !== 'ul') {
          closeList();
          listType = 'ul';
          listBuf = ['<ul class="ai-md-list">'];
        } else {
          closeLi();
        }
        listBuf.push(`<li>${renderInline(ulMatch[2])}`);
        inLi = true;
      }
      continue;
    }

    const olMatch = line.match(/^(\s*)(\d+)[.)]\s+(.+)$/);
    if (olMatch) {
      flushPara();
      if (listType !== 'ol') {
        closeList();
        const startNum = Number(olMatch[2]);
        const startAttr = Number.isFinite(startNum) && startNum > 1 ? ` start="${startNum}"` : '';
        listType = 'ol';
        listBuf = [`<ol class="ai-md-olist"${startAttr}>`];
      } else {
        closeLi();
      }
      listBuf.push(`<li>${renderInline(olMatch[3])}`);
      inLi = true;
      continue;
    }

    closeList();
    paraLines.push(line);
  }

  flushPara();
  closeList();
  return blocks.join('');
}

function buildScheduleDayCardHtml(card) {
  const days = Array.isArray(card.days) ? card.days : [];
  const nonEmptyDays = days.filter(d => Array.isArray(d.lessons) && d.lessons.length > 0);
  const tableMode = card.entityType === 'lecturer' ? 'lecturer' : (card.entityType === 'classroom' ? 'room' : 'group');

  let innerHtml = '';
  if (nonEmptyDays.length > 0) {
    const normalizedDays = nonEmptyDays.map(d => ({
      dayName: d.dayName || '',
      date: d.date || '',
      dateText: d.dateText || '',
      dateLabel: d.dateLabel || '',
      lessons: (d.lessons || []).map(l => ({
        ...l,
        roomShort: l.roomShort || l.roomName || '',
        lecturers: Array.isArray(l.lecturers) ? l.lecturers : (l.lecturer ? [l.lecturer] : [])
      }))
    }));
    innerHtml = `<div class="ai-sched-table-host">${buildWeeklyScheduleTableHtml(normalizedDays, { mode: tableMode, compactSlots: true })}</div>`;
  } else {
    innerHtml = `<div class="ai-card-empty">Пар по расписанию нет.</div>`;
  }

  const headHtml = card.filtered
    ? `<div class="ai-card-head">
        ${card.title ? `<div class="ai-card-title">${escapeHtml(card.title)}</div>` : ''}
        ${card.subtitle ? `<div class="ai-card-sub">${escapeHtml(card.subtitle)}</div>` : ''}
      </div>`
    : '';

  return `
    <div class="ai-card ai-card-schedule" data-sched-days="${nonEmptyDays.length}">
      ${headHtml}
      ${innerHtml}
    </div>
  `;
}

function buildRoomListCardHtml(card) {
  const list = Array.isArray(card.rooms) ? card.rooms.filter(r => r && appState.roomsMeta[r.id]) : [];
  if (!list.length) return '';
  const itemsHtml = list.map(r => {
    const meta = appState.roomsMeta[r.id];
    const floorText = meta.floor != null ? `${meta.floor} этаж` : '';
    const statusPart = r.statusText ? ` · ${r.statusText}` : (meta.description ? ` · ${meta.description.split('\n')[0]}` : '');
    return `
      <div class="ai-room-row" data-room-id="${escapeHtml(r.id)}">
        <div class="ai-room-info">
          <div class="ai-room-title">${escapeHtml(formatRoomName(meta.name))}</div>
          <div class="ai-room-sub tabular-nums">${escapeHtml(floorText)}${escapeHtml(statusPart)}</div>
        </div>
        <div class="ai-room-actions">
          <button type="button" class="ai-room-btn" data-action="locate" data-room-id="${escapeHtml(r.id)}" title="Показать на карте" aria-label="Показать на карте">
            <i class="mdi mdi-map-marker-radius-outline"></i>
          </button>
          <button type="button" class="ai-room-btn" data-action="route" data-room-id="${escapeHtml(r.id)}" title="Построить маршрут сюда">
            <i class="mdi mdi-directions"></i><span>Маршрут</span>
          </button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="ai-card ai-card-rooms">
      <div class="ai-room-list">${itemsHtml}</div>
    </div>
  `;
}

function buildMealCardHtml(card) {
  const isOk = card.verdict === 'yes' || card.verdict === 'fits';
  const isNo = card.verdict === 'no' || card.verdict === 'unlikely';
  const verdictTone = isOk ? 'is-ok' : (card.verdict === 'tight' ? 'is-warn' : (isNo ? 'is-no' : 'is-info'));
  const breakCell = card.breakRemainingMin != null
    ? `<div class="ai-metric-cell"><span class="ai-metric-val tabular-nums">${card.breakRemainingMin} мин</span><span class="ai-metric-lbl">перемена</span></div>`
    : '';
  return `
    <div class="ai-card ai-card-meal ${verdictTone}">
      <div class="ai-metrics-strip">
        ${breakCell}
        <div class="ai-metric-cell"><span class="ai-metric-val tabular-nums">~${card.roundTripWalkMin ?? 3} мин</span><span class="ai-metric-lbl">путь туда-обратно</span></div>
        <div class="ai-metric-cell"><span class="ai-metric-val tabular-nums">${card.totalMeters ?? 0} м</span><span class="ai-metric-lbl">дистанция</span></div>
      </div>
    </div>
  `;
}

function buildCommonWindowsCardHtml(card) {
  const days = Array.isArray(card.days) ? card.days : [];
  const activeDays = days.filter(d => Array.isArray(d.commonSlots) && d.commonSlots.length > 0);
  const bodyHtml = activeDays.length > 0
    ? activeDays.map(d => `
        <div class="ai-win-row">
          <div class="ai-win-day">${escapeHtml(d.dayName || '')}</div>
          <div class="ai-win-slots tabular-nums">${d.commonSlots.map(s => `${s.num} пара (${s.start}–${s.end})`).join(', ')}</div>
        </div>
      `).join('')
    : `<div class="ai-card-empty">Совпадающих окон между парой и парой на этой неделе нет.</div>`;

  return `
    <div class="ai-card ai-card-windows">
      <div class="ai-card-head">
        <div class="ai-card-title">Общие окна: ${escapeHtml(card.myName || '')} и ${escapeHtml(card.peerName || '')}</div>
      </div>
      <div class="ai-win-list">${bodyHtml}</div>
    </div>
  `;
}

function buildGuideExcerptCardHtml(card) {
  return `
    <div class="ai-card ai-card-guide">
      <div class="ai-card-head">
        <div class="ai-card-title">${escapeHtml(card.title || 'Справка по сайту')}</div>
      </div>
      <div class="ai-guide-excerpt">${formatAiInlineMarkdown(card.excerpt || '')}</div>
    </div>
  `;
}

function buildAiUiCardsHtml(msg) {
  const cards = Array.isArray(msg.uiCards) ? msg.uiCards : [];
  if (cards.length > 0) {
    return cards.map(card => {
      if (!card || !card.type) return '';
      if (card.type === 'schedule_day') return buildScheduleDayCardHtml(card);
      if (card.type === 'room_list') return buildRoomListCardHtml(card);
      if (card.type === 'free_rooms_widget') return buildAiFreeMenuHtml();
      if (card.type === 'meal_feasibility') return buildMealCardHtml(card);
      if (card.type === 'common_windows') return buildCommonWindowsCardHtml(card);
      if (card.type === 'guide_excerpt') return buildGuideExcerptCardHtml(card);
      return '';
    }).join('');
  }
  if (msg.openFreePanel) return buildAiFreeMenuHtml();
  if (Array.isArray(msg.rooms) && msg.rooms.length > 0) {
    return buildRoomListCardHtml({ type: 'room_list', title: 'Подходящие места', rooms: msg.rooms });
  }
  return '';
}

function buildAiActionButtonsHtml(msg) {
  const hasExplicitActions = Array.isArray(msg.actionButtons);
  const cards = Array.isArray(msg.uiCards) ? msg.uiCards : [];
  const listedRoomIds = new Set();
  for (const c of cards) {
    if (c && c.type === 'room_list' && Array.isArray(c.rooms)) {
      c.rooms.forEach(r => { if (r && r.id) listedRoomIds.add(r.id); });
    }
  }

  let actions = hasExplicitActions ? [...msg.actionButtons] : [];
  if (!hasExplicitActions) {
    if (msg.entitySchedule && msg.entitySchedule.type && msg.entitySchedule.name) {
      actions.push({
        type: 'open_schedule',
        entityType: msg.entitySchedule.type,
        entityName: msg.entitySchedule.name,
        label: msg.entitySchedule.type === 'lecturer'
          ? `Расписание: ${msg.entitySchedule.name}`
          : `Расписание гр. ${msg.entitySchedule.name}`
      });
    }
    if (msg.route && msg.route.fromRoomId && msg.route.toRoomId && !listedRoomIds.has(msg.route.toRoomId)) {
      const toMeta = appState.roomsMeta[msg.route.toRoomId];
      actions.push({
        type: 'build_route',
        fromRoomId: msg.route.fromRoomId,
        toRoomId: msg.route.toRoomId,
        label: `Показать маршрут → ${toMeta ? formatRoomName(toMeta.name) : ''}`
      });
    }
  }
  actions = actions.filter(b => b && !(b.type === 'build_route' && b.toRoomId && listedRoomIds.has(b.toRoomId)));
  if (actions.length === 0) return '';

  const btnsHtml = actions.map(btn => {
    if (!btn || !btn.type) return '';
    if (btn.type === 'open_login') {
      return `<button type="button" class="ai-action-btn primary" data-ai-action="open_login"><i class="mdi mdi-telegram"></i><span>${escapeHtml(btn.label || 'Войти через Telegram')}</span></button>`;
    }
    if (btn.type === 'build_route' && btn.fromRoomId && btn.toRoomId) {
      return `<button type="button" class="ai-action-btn route" data-ai-action="build_route" data-from="${escapeHtml(btn.fromRoomId)}" data-to="${escapeHtml(btn.toRoomId)}"><i class="mdi mdi-routes"></i><span>${escapeHtml(btn.label || 'Показать маршрут')}</span></button>`;
    }
    if (btn.type === 'open_schedule' && btn.entityType && btn.entityName) {
      return `<button type="button" class="ai-action-btn" data-ai-action="open_schedule" data-entity-type="${escapeHtml(btn.entityType)}" data-entity-name="${escapeHtml(btn.entityName)}"><i class="mdi mdi-calendar-clock"></i><span>${escapeHtml(btn.label || 'Открыть расписание')}</span></button>`;
    }
    if (btn.type === 'open_guide') {
      return `<button type="button" class="ai-action-btn" data-ai-action="open_guide"><i class="mdi mdi-book-open-variant"></i><span>${escapeHtml(btn.label || 'Открыть инструкцию')}</span></button>`;
    }
    if (btn.type === 'focus_room' && btn.roomId) {
      return `<button type="button" class="ai-action-btn" data-ai-action="focus_room" data-room-id="${escapeHtml(btn.roomId)}"><i class="mdi mdi-map-marker-outline"></i><span>${escapeHtml(btn.label || 'На карте')}</span></button>`;
    }
    return '';
  }).filter(Boolean).join('');

  return btnsHtml ? `<div class="ai-actions-row">${btnsHtml}</div>` : '';
}

function buildAiFreeMenuHtml() {
  const filterFloor = appState.aiFreeFloorFilter;
  const relevantFree = [...appState.freeRoomIds]
    .map(id => ({ id, meta: appState.roomsMeta[id], data: appState.freeRoomData.get(id) || {} }))
    .filter(x => x.meta && x.meta.building === appState.currentBuilding)
    .filter(x => filterFloor === 'all' ? true : x.meta.floor === Number(filterFloor))
    .sort(naturalRoomSort);

  const relevantBusy = [...appState.busyRoomIds]
    .map(id => ({ id, meta: appState.roomsMeta[id], data: appState.busyRoomData.get(id) || {} }))
    .filter(x => x.meta && x.meta.building === appState.currentBuilding)
    .filter(x => filterFloor === 'all' ? true : x.meta.floor === Number(filterFloor))
    .sort(naturalRoomSort);

  const floors = ['all', 0, 1, 2, 3, 4];
  const floorBtns = floors.map(f => {
    const active = String(filterFloor) === String(f);
    const label = f === 'all' ? 'Все' : `${f} эт.`;
    return `<button type="button" class="ai-free-floor-btn ${active ? 'active' : ''}" data-free-floor="${f}">${label}</button>`;
  }).join('');

  const itemsHtml = relevantFree.slice(0, 45).map(x => {
    const untilHtml = x.data.noSchedule ? 'свободна' : escapeHtml(x.data.untilText || 'до конца дня');
    return `
      <div class="ai-free-item" data-free-room-id="${escapeHtml(x.id)}">
        <span class="free-dot"></span>
        <span class="ai-free-item-name">${escapeHtml(formatRoomName(x.meta.name))}</span>
        <span class="ai-free-item-until tabular-nums">${untilHtml}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="ai-free-menu">
      <div class="ai-free-menu-header">
        <span class="ai-free-stat tabular-nums">Свободно: <strong>${relevantFree.length}</strong> · Занято: <strong>${relevantBusy.length}</strong></span>
      </div>
      <div class="ai-free-floors">${floorBtns}</div>
      <div class="ai-free-list">
        ${itemsHtml || `<div class="muted-text" style="padding:6px 4px">Свободных аудиторий по выбранному фильтру не найдено</div>`}
      </div>
    </div>
  `;
}

function openUserLoginModal() {
  const backdrop = document.getElementById('user-profile-backdrop');
  const dropdown = document.getElementById('user-dropdown');
  const btn = document.getElementById('user-menu-btn');
  if (!dropdown) return;
  closeSearchDropdown();
  if (backdrop) backdrop.classList.remove('hidden');
  dropdown.classList.remove('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('open-active');
  }
  document.body.classList.add('mobile-profile-open');
  updateUserMenuUI();
  if (!appState.userProfile.telegramLinked && typeof startBrowserDeepLinkSession === 'function') {
    startBrowserDeepLinkSession();
  }
  const tgSec = document.getElementById('user-tg-section');
  if (tgSec && !tgSec.classList.contains('hidden')) {
    setTimeout(() => tgSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  }
}

function parseSiteGuideSections(guideText, customFacts = []) {
  const sections = [];
  const raw = String(guideText || '').trim();
  if (raw) {
    const chunks = raw.split(/\n(?=#{2,3}\s+)/);
    for (const chunk of chunks) {
      const lines = chunk.trim().split('\n');
      const firstLine = (lines[0] || '').trim();
      if (/^#{2,3}\s+/.test(firstLine)) {
        sections.push({
          title: firstLine.replace(/^#{2,3}\s*/, '').trim(),
          body: lines.slice(1).join('\n').trim()
        });
      } else if (chunk.trim()) {
        sections.push({ title: 'Общая справка', body: chunk.trim() });
      }
    }
  }
  const cleanFacts = (Array.isArray(customFacts) ? customFacts : []).filter(f => f && (f.title || f.answer || f.content));
  if (cleanFacts.length > 0) {
    sections.push({
      title: 'Полезные факты о кампусе и сервисах',
      body: cleanFacts.map(f => `• **${f.title || 'Факт'}**: ${f.answer ?? f.content ?? ''}`).join('\n')
    });
  }
  return sections;
}

function renderSiteGuideBody(filterQuery = '') {
  const bodyEl = document.getElementById('site-guide-body');
  if (!bodyEl) return;
  const kb = appState.siteGuideCache || { siteGuide: '', customFacts: [] };
  const sections = parseSiteGuideSections(kb.siteGuide, kb.customFacts);
  const q = String(filterQuery || '').toLowerCase().replace(/ё/g, 'е').trim();
  const matched = q
    ? sections.filter(s => `${s.title}\n${s.body}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    : sections;

  if (matched.length === 0) {
    bodyEl.innerHTML = `<div class="site-guide-empty">По запросу «${escapeHtml(filterQuery)}» ничего не найдено.</div>`;
    return;
  }

  bodyEl.innerHTML = matched.map(sec => `
    <div class="site-guide-section">
      <h3 class="site-guide-sec-title">${escapeHtml(sec.title)}</h3>
      <div class="site-guide-sec-text">${formatAiInlineMarkdown(sec.body)}</div>
    </div>
  `).join('');
}

export function closeSiteGuideModal() {
  const backdrop = document.getElementById('site-guide-backdrop');
  if (backdrop) backdrop.classList.add('hidden');
}

export async function openSiteGuideModal(initialFilter = '') {
  const backdrop = document.getElementById('site-guide-backdrop');
  const bodyEl = document.getElementById('site-guide-body');
  const searchEl = document.getElementById('site-guide-search');
  if (!backdrop || !bodyEl) return;

  backdrop.classList.remove('hidden');
  if (searchEl) searchEl.value = initialFilter;

  if (!backdrop.dataset.bound) {
    backdrop.dataset.bound = '1';
    document.getElementById('site-guide-close')?.addEventListener('click', closeSiteGuideModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSiteGuideModal();
    });
    searchEl?.addEventListener('input', (e) => {
      renderSiteGuideBody(e.target.value);
    });
  }

  if (!appState.siteGuideCache) {
    try {
      const cached = localStorage.getItem('radikmap_kb_cache');
      if (cached) appState.siteGuideCache = JSON.parse(cached);
    } catch (e) {}
  }

  if (appState.siteGuideCache) {
    renderSiteGuideBody(initialFilter);
  } else {
    bodyEl.innerHTML = `<div class="site-guide-empty">Загружаю инструкцию…</div>`;
  }

  try {
    const res = await fetch('/api/knowledge-base');
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok) {
        appState.siteGuideCache = {
          siteGuide: data.siteGuide || '',
          customFacts: Array.isArray(data.customFacts) ? data.customFacts : []
        };
        try { localStorage.setItem('radikmap_kb_cache', JSON.stringify(appState.siteGuideCache)); } catch (e) {}
        renderSiteGuideBody(searchEl ? searchEl.value : initialFilter);
      }
    }
  } catch (e) {}
}

export function openAiPanel(initialQuery = null) {
  if (appState.scheduleViewOpen) closeScheduleView({ updateHistory: false });
  const panel = document.getElementById('panel');
  if (!panel) return;

  if (appState.panelMode === 'ai' && panel.classList.contains('open') && !initialQuery) {
    closeAiPanel();
    return;
  }

  if (appState.panelMode === 'route') clearRoute();

  appState.panelMode = 'ai';
  clearSelectedRoom();
  panel.classList.remove('mobile-compact', 'mobile-expanded', 'mobile-no-expand', 'mobile-minimized');
  panel.style.height = '';
  panel.style.removeProperty('--mobile-base-snap');

  openPanel();
  renderAiPanel();
  syncModeUI();

  if (initialQuery && initialQuery.trim()) {
    submitAiQuery(initialQuery.trim());
  } else if (window.innerWidth > 768) {
    setTimeout(() => {
      document.getElementById('ai-panel-input')?.focus();
    }, 60);
  }
}

export function closeAiPanel() {
  if (appState.panelMode === 'ai') {
    closePanel();
  }
}

const AI_PAPER_PLANE_SVG = '<svg class="ai-plane-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.2 3.4 10.6 14"/><path d="M21.2 3.4 14.3 20.6a.65.65 0 0 1-1.2.04l-2.9-6.6-6.6-2.9a.65.65 0 0 1 .04-1.2L21.2 3.4Z"/></svg>';

function buildAiQuickPromptsGroupsHtml() {
  return AI_QUICK_PROMPT_GROUPS.map((group) => {
    const itemsHtml = group.items.map((p) =>
      `<button type="button" class="ai-prompt-menu-item" data-prompt="${escapeHtml(p)}" role="menuitem">`
      + `<span class="ai-prompt-item-text">${escapeHtml(p)}</span>`
      + `<span class="ai-prompt-item-arrow" aria-hidden="true">${AI_PAPER_PLANE_SVG}</span>`
      + `</button>`
    ).join('');
    return `
      <section class="ai-prompts-group" aria-label="${escapeHtml(group.title)}">
        <div class="ai-prompts-group-title">${escapeHtml(group.title)}</div>
        <div class="ai-prompts-group-list">${itemsHtml}</div>
      </section>
    `;
  }).join('');
}

function syncAiPromptsScrollHints() {
  const sheet = document.getElementById('ai-prompts-sheet');
  const scrollEl = document.getElementById('ai-prompts-scroll');
  if (!sheet || !scrollEl) return;
  const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
  sheet.classList.toggle('is-scrolled-top', scrollEl.scrollTop > 4);
  sheet.classList.toggle('has-scroll-more', maxScroll > 6 && (maxScroll - scrollEl.scrollTop) > 6);
}

export function setAiPromptsMenuOpen(nextOpen, { instant = false } = {}) {
  const open = Boolean(nextOpen);
  appState.aiPromptsMenuOpen = open;

  if (appState.aiPromptsSettleTimer) {
    clearTimeout(appState.aiPromptsSettleTimer);
    appState.aiPromptsSettleTimer = null;
  }

  const stage = document.getElementById('ai-chat-stage');
  const curtain = document.getElementById('ai-prompts-curtain');
  const btn = document.getElementById('ai-prompts-btn');
  const scrollEl = document.getElementById('ai-prompts-scroll');

  if (!curtain) return;

  if (btn) {
    btn.classList.toggle('active', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('title', open ? 'Свернуть быстрые вопросы' : 'Быстрые вопросы');
  }
  if (stage) {
    stage.classList.toggle('prompts-open', open);
  }
  curtain.setAttribute('aria-hidden', open ? 'false' : 'true');

  const prefersReduced = typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (open) {
    curtain.classList.remove('is-settled');
    if (scrollEl) scrollEl.scrollTop = 0;
    syncAiPromptsScrollHints();

    const finishOpen = () => {
      if (!appState.aiPromptsMenuOpen) return;
      curtain.classList.add('is-settled');
      syncAiPromptsScrollHints();
    };

    if (instant || prefersReduced) {
      curtain.classList.add('open');
      finishOpen();
      return;
    }

    // Гарантируем, что браузер зафиксирует стартовую позицию перед запуском анимации
    void curtain.offsetHeight;
    curtain.classList.add('open');

    const onEnd = (ev) => {
      if (ev.target !== curtain || ev.propertyName !== 'transform') return;
      curtain.removeEventListener('transitionend', onEnd);
      if (appState.aiPromptsSettleTimer) {
        clearTimeout(appState.aiPromptsSettleTimer);
        appState.aiPromptsSettleTimer = null;
      }
      finishOpen();
    };
    curtain.addEventListener('transitionend', onEnd);
    appState.aiPromptsSettleTimer = setTimeout(() => {
      curtain.removeEventListener('transitionend', onEnd);
      appState.aiPromptsSettleTimer = null;
      finishOpen();
    }, 360);
  } else {
    curtain.classList.remove('is-settled', 'open');
  }
}

export function renderAiPanel() {
  const panel = document.getElementById('panel');
  if (!panel) return;

  const prevScrollEl = document.getElementById('ai-chat-scroll');
  const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
  const prevTableScrolls = [...panel.querySelectorAll('.ai-card-schedule .weekly-table-wrap')].map(el => el.scrollLeft);

  let feedHtml = '';
  if (appState.aiMessages.length === 0 && !appState.aiLoading) {
    const starterBtns = AI_QUICK_PROMPTS.slice(0, 6).map(p =>
      `<button type="button" class="ai-starter-btn" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`
    ).join('');
    feedHtml = `
      <div class="ai-empty-state">
        <div class="ai-empty-icon">
          <i class="mdi mdi-creation"></i>
        </div>
        <div class="ai-empty-title">Умный навигатор РГРТУ</div>
        <div class="ai-empty-desc">
          Расписание групп и преподавателей, свободные аудитории, время до звонка и маршруты по корпусу.
        </div>
        <div class="ai-starter-grid">${starterBtns}</div>
      </div>
    `;
  } else {
    let lastAssistantIdx = -1;
    for (let i = appState.aiMessages.length - 1; i >= 0; i--) {
      if (appState.aiMessages[i].role === 'assistant') {
        lastAssistantIdx = i;
        break;
      }
    }

    const messagesInner = appState.aiMessages.map((msg, idx) => {
      if (msg.role === 'user') {
        return `<div class="ai-user-msg">${escapeHtml(msg.text)}</div>`;
      }

      const cardsHtml = buildAiUiCardsHtml(msg);
      const actionsHtml = buildAiActionButtonsHtml(msg);
      const chips = (idx === lastAssistantIdx && !appState.aiLoading && Array.isArray(msg.followUpChips) && msg.followUpChips.length > 0)
        ? `<div class="ai-followups">${msg.followUpChips.map(c => `<button type="button" class="ai-followup-btn" data-prompt="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`
        : '';

      const hasHighlight = Boolean(msg.mapAction && msg.mapAction.type && msg.mapAction.type !== 'none');
      const is3dActive = Boolean(hasHighlight && msg.highlightActive && appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight');
      const hlToggleHtml = hasHighlight
        ? `
          <div class="ai-msg-hl-group">
            <button type="button" class="ai-msg-hl-btn ${msg.highlightActive ? 'active' : ''}" data-toggle-msg-highlight="${idx}" aria-pressed="${msg.highlightActive ? 'true' : 'false'}" title="${msg.highlightActive ? 'Выключить подсветку на карте' : 'Подсветить на карте'}">
              <i class="mdi ${msg.highlightActive ? 'mdi-layers' : 'mdi-layers-outline'}"></i>
              <span>Подсвечивать</span>
            </button>
            <button type="button" class="ai-msg-3d-btn ${is3dActive ? 'active' : ''}" data-toggle-msg-3d="${idx}" aria-pressed="${is3dActive ? 'true' : 'false'}" title="Посмотреть выделенные объекты на всех этажах в 2.5D">
              <i class="mdi mdi-layers-triple-outline"></i>
              <span>2.5D</span>
            </button>
          </div>
        `
        : '';

      return `
        <div class="ai-bot-turn" data-msg-idx="${idx}">
          <div class="ai-bot-header">
            <div class="ai-bot-brand">
              <i class="mdi mdi-creation"></i>
              <span>ИИ'шка</span>
            </div>
            ${hlToggleHtml}
          </div>
          <div class="ai-bot-answer">${formatAiInlineMarkdown(msg.answer || '')}</div>
          ${cardsHtml}
          ${actionsHtml}
          ${chips}
        </div>
      `;
    }).join('');

    const loadingHtml = appState.aiLoading
      ? `
        <div class="ai-loading">
          <div class="spinner"></div>
          <span>ИИ'шка проверяет расписание и карту…</span>
        </div>
      `
      : '';

    feedHtml = `<div class="ai-feed" id="ai-feed">${messagesInner}${loadingHtml}</div>`;
  }

  const existingStage = document.getElementById('ai-chat-stage');
  const existingCurtain = document.getElementById('ai-prompts-curtain');
  const existingScroll = document.getElementById('ai-chat-scroll');
  const hasScaffold = Boolean(existingStage && existingCurtain && existingScroll && panel.querySelector('#ai-panel-form'));

  if (!hasScaffold) {
    const promptsGroupsHtml = buildAiQuickPromptsGroupsHtml();
    const headerHtml = `
      ${getMobileDragBarHtml()}
      <div class="ai-panel-header">
        <div class="panel-header">
          <div class="ai-header-title-group">
            <h2 class="ai-title-heading">
              <i class="mdi mdi-creation ai-title-sparkle" aria-hidden="true"></i>
              <span>ИИ'шка</span>
            </h2>
          </div>
          <div class="ai-header-actions">
            <button type="button" class="ai-guide-btn" id="ai-open-guide-btn" title="Инструкция по сайту RadikMap" aria-label="Инструкция по сайту">
              <i class="mdi mdi-book-open-page-variant-outline"></i>
            </button>
            <button type="button" class="close" id="ai-close" aria-label="Закрыть чат" title="Закрыть чат">✕</button>
          </div>
        </div>
      </div>
    `;

    const curtainHtml = `
      <div class="ai-prompts-curtain ${appState.aiPromptsMenuOpen ? 'open is-settled' : ''}" id="ai-prompts-curtain" aria-hidden="${appState.aiPromptsMenuOpen ? 'false' : 'true'}">
        <div class="ai-prompts-sheet" id="ai-prompts-sheet" role="menu" aria-label="Быстрые вопросы">
          <div class="ai-prompts-scroll" id="ai-prompts-scroll">${promptsGroupsHtml}</div>
        </div>
        <div class="ai-prompts-tongue-dock">
          <button type="button" class="ai-prompts-tongue ${appState.aiPromptsMenuOpen ? 'active' : ''}" id="ai-prompts-btn" title="${appState.aiPromptsMenuOpen ? 'Свернуть быстрые вопросы' : 'Быстрые вопросы'}" aria-label="Быстрые вопросы" aria-expanded="${appState.aiPromptsMenuOpen ? 'true' : 'false'}">
            <span>Быстрые вопросы</span>
            <i class="mdi mdi-chevron-down ai-tongue-caret"></i>
          </button>
        </div>
      </div>
    `;

    const dockHtml = `
      <div class="ai-chat-dock">
        <form class="ai-composer-form" id="ai-panel-form">
          <div class="ai-input-wrap">
            <input type="text" class="ai-input" id="ai-panel-input" placeholder="Спросите про пары, аудиторию или еду…" autocomplete="off" ${appState.aiLoading ? 'disabled' : ''}>
            <button type="button" class="input-clear-btn hidden" id="ai-input-clear" title="Очистить" aria-label="Очистить">
              <i class="mdi mdi-close"></i>
            </button>
          </div>
          <button type="submit" class="ai-send-btn" id="ai-panel-send" ${appState.aiLoading ? 'disabled' : ''} title="Отправить сообщение">
            ${AI_PAPER_PLANE_SVG}
          </button>
        </form>
      </div>
    `;

    panel.innerHTML = `${headerHtml}<div class="ai-chat-stage ${appState.aiPromptsMenuOpen ? 'prompts-open' : ''}" id="ai-chat-stage"><div class="ai-chat-scroll" id="ai-chat-scroll">${feedHtml}</div>${curtainHtml}</div>${dockHtml}`;

    document.getElementById('ai-close')?.addEventListener('click', () => {
      setAiPromptsMenuOpen(false, { instant: true });
      closeAiPanel();
    });
    document.getElementById('ai-open-guide-btn')?.addEventListener('click', () => {
      setAiPromptsMenuOpen(false);
      openSiteGuideModal();
    });

    document.getElementById('ai-prompts-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setAiPromptsMenuOpen(!appState.aiPromptsMenuOpen);
    });

    document.getElementById('ai-prompts-scroll')?.addEventListener('scroll', syncAiPromptsScrollHints, { passive: true });

    panel.querySelectorAll('.ai-prompt-menu-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (appState.aiLoading) return;
        setAiPromptsMenuOpen(false);
        submitAiQuery(btn.dataset.prompt);
      });
    });

    const form = document.getElementById('ai-panel-form');
    const input = document.getElementById('ai-panel-input');
    const aiClearBtn = document.getElementById('ai-input-clear');
    const aiPanelSendBtn = document.getElementById('ai-panel-send');
    if (form && input) {
      const syncAiClear = () => {
        if (aiClearBtn) aiClearBtn.classList.toggle('hidden', !input.value);
        if (aiPanelSendBtn) aiPanelSendBtn.classList.toggle('has-text', input.value.trim().length > 0);
      };
      syncAiClear();
      input.addEventListener('input', syncAiClear);
      if (aiClearBtn) {
        aiClearBtn.addEventListener('click', () => {
          input.value = '';
          syncAiClear();
          input.focus();
        });
      }
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (!q || appState.aiLoading) return;
        input.value = '';
        syncAiClear();
        submitAiQuery(q);
      });
    }
  } else {
    existingScroll.innerHTML = feedHtml;
    const input = document.getElementById('ai-panel-input');
    const aiPanelSendBtn = document.getElementById('ai-panel-send');
    if (input) input.disabled = appState.aiLoading;
    if (aiPanelSendBtn) aiPanelSendBtn.disabled = appState.aiLoading;
  }

  const scrollContainer = document.getElementById('ai-chat-scroll');
  const feedScope = scrollContainer || panel;

  feedScope.querySelectorAll('.ai-followup-btn, .ai-starter-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (appState.aiLoading) return;
      setAiPromptsMenuOpen(false);
      submitAiQuery(btn.dataset.prompt);
    });
  });

  const resolveMsgHighlightIds = (msg) => {
    if (!msg || !msg.mapAction) return [];
    if (msg.mapAction.type === 'open_free_mode') {
      const liveIds = [...(appState.freeRoomIds || []), ...(appState.busyRoomIds || [])].filter(id => appState.roomsMeta[id]);
      if (liveIds.length > 0) return [...new Set(liveIds)];
      if (Array.isArray(msg.rooms) && msg.rooms.length > 0) {
        return msg.rooms.map(r => r.id).filter(id => appState.roomsMeta[id]);
      }
      return [];
    }
    if (Array.isArray(msg.mapAction.roomIds) && msg.mapAction.roomIds.length > 0) {
      return msg.mapAction.roomIds.filter(id => appState.roomsMeta[id]);
    }
    if (Array.isArray(msg.rooms) && msg.rooms.length > 0) {
      return msg.rooms.map(r => r.id).filter(id => appState.roomsMeta[id]);
    }
    return [];
  };

  feedScope.querySelectorAll('[data-toggle-msg-highlight]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      setAiPromptsMenuOpen(false);
      const idx = Number(btn.getAttribute('data-toggle-msg-highlight'));
      if (!Number.isInteger(idx) || idx < 0) return;
      const msg = appState.aiMessages[idx];
      if (!msg || !msg.mapAction) return;
      if (msg.highlightActive) {
        msg.highlightActive = false;
        if (msg.mapAction.type === 'open_free_mode' && appState.freeModeOn) {
          appState.freeModeOn = false;
          appState.aiHighlightState.freeModeFromAi = false;
          try { localStorage.setItem('free_mode', '0'); } catch (err) {}
        }
        clearAiHighlights({ disableFreeIfAi: true });
        renderAiPanel();
      } else {
        appState.aiMessages.forEach((m, i) => { m.highlightActive = i === idx; });
        clearAiHighlights({ disableFreeIfAi: true });
        await applyAiMapAction({
          map_action: msg.mapAction,
          openFreePanel: msg.openFreePanel,
          roomIds: (msg.rooms || []).map(r => r.id)
        });
        renderAiPanel();
      }
    });
  });

  feedScope.querySelectorAll('[data-toggle-msg-3d]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      setAiPromptsMenuOpen(false);
      const idx = Number(btn.getAttribute('data-toggle-msg-3d'));
      if (!Number.isInteger(idx) || idx < 0) return;
      const msg = appState.aiMessages[idx];
      if (!msg || !msg.mapAction) return;

      const alreadyOpenForMsg = msg.highlightActive && appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight';
      if (alreadyOpenForMsg) {
        closeRouteStack3d({ restorePanel: window.innerWidth <= 1050 });
        renderAiPanel();
        return;
      }

      try {
        if (!msg.highlightActive) {
          appState.aiMessages.forEach((m, i) => { m.highlightActive = i === idx; });
          clearAiHighlights({ disableFreeIfAi: true });
          await applyAiMapAction({
            map_action: msg.mapAction,
            openFreePanel: msg.openFreePanel,
            roomIds: (msg.rooms || []).map(r => r.id)
          });
        } else if (msg.mapAction.type === 'open_free_mode' && (!appState.freeRoomIds || appState.freeRoomIds.size === 0)) {
          await fetchFreeRooms();
        }

        const hlIds = resolveMsgHighlightIds(msg);
        const hlLabel = msg.mapAction.label || (msg.mapAction.type === 'open_free_mode' ? 'Свободные аудитории' : 'Выделенные объекты');
        const hlCategory = msg.mapAction.category || '';
        if (window.innerWidth <= 1050) {
          appState.routeStackState.reopenPanelAfterClose = true;
          collapseFreePanel();
        } else {
          appState.routeStackState.reopenPanelAfterClose = false;
        }
        await openHighlightStack3d(hlIds, hlLabel, { category: hlCategory });
        renderAiPanel();
      } catch (err) {
        console.error('[2.5D highlight]', err);
        showToast('Не удалось открыть 2.5D-обзор');
      }
    });
  });

  feedScope.querySelectorAll('[data-free-floor]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const f = btn.dataset.freeFloor;
      appState.aiFreeFloorFilter = f === 'all' ? 'all' : Number(f);
      if (f !== 'all' && Number(f) !== appState.currentFloor) {
        showFloor(appState.currentBuilding, Number(f));
      }
      renderAiPanel();
    });
  });

  feedScope.querySelectorAll('[data-free-room-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const roomId = el.dataset.freeRoomId;
      if (roomId) {
        if (window.innerWidth <= 768) collapseFreePanel();
        focusRoomFromAi(roomId);
      }
    });
  });

  feedScope.querySelectorAll('.ai-room-btn, .ai-sched-room-btn, .ai-card-schedule .wt-room-link').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const roomId = btn.dataset.roomId;
      const action = btn.dataset.action || 'locate';
      if (!roomId) return;
      if (action === 'route') {
        startRouteToRoom(roomId);
      } else {
        if (window.innerWidth <= 768) collapseFreePanel();
        focusRoomFromAi(roomId);
      }
    });
  });

  // Make inline group/lecturer links inside AI schedule table navigate cleanly without overlap
  feedScope.querySelectorAll('.ai-card-schedule .entity-inline-link').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const type = el.dataset.entityType;
      const name = el.dataset.entityName;
      if (type && name) {
        closeAiPanel();
        openEntitySchedule(type, name);
      }
    });
  });

  feedScope.querySelectorAll('.ai-room-row').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.ai-room-btn')) return;
      const roomId = card.dataset.roomId;
      if (roomId) {
        if (window.innerWidth <= 768) collapseFreePanel();
        focusRoomFromAi(roomId);
      }
    });
  });

  feedScope.querySelectorAll('[data-ai-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = btn.dataset.aiAction;
      if (act === 'open_login') {
        openUserLoginModal();
      } else if (act === 'open_guide') {
        openSiteGuideModal();
      } else if (act === 'build_route') {
        const fromId = btn.dataset.from;
        const toId = btn.dataset.to;
        if (toId) {
          const safeFrom = (fromId && fromId !== toId) ? fromId : resolveDefaultRouteOriginRoomId(toId);
          executeRouteBetween(safeFrom, toId);
        }
      } else if (act === 'open_schedule') {
        const type = btn.dataset.entityType;
        const name = btn.dataset.entityName;
        if (type && name) {
          closeAiPanel();
          openEntitySchedule(type, name);
        }
      } else if (act === 'focus_room') {
        const roomId = btn.dataset.roomId;
        if (roomId) {
          if (window.innerWidth <= 768) collapseFreePanel();
          focusRoomFromAi(roomId);
        }
      }
    });
  });

  if (scrollContainer) {
    if (appState.aiPendingScrollToBottom) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      scrollScheduleTableToToday(panel);
      appState.aiPendingScrollToBottom = false;
    } else {
      scrollContainer.scrollTop = prevScrollTop;
      const nextTables = [...panel.querySelectorAll('.ai-card-schedule .weekly-table-wrap')];
      nextTables.forEach((el, idx) => {
        if (typeof prevTableScrolls[idx] === 'number') {
          el.scrollLeft = prevTableScrolls[idx];
        }
      });
    }
  }

  syncAiPromptsScrollHints();
  syncModeUI();
}

export function panToRoom(roomId) {
  const centroid = getShapeCentroidSvg(roomId);
  if (!centroid) return;
  syncMobileMapViewportWithSheet();
  const { W, H } = appState.currentSvgViewBox;
  let targetLatLng = L.latLng(H - centroid.y, centroid.x);
  if (appState.mapBearingDeg) {
    const cLayer = appState.map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = appState.map.latLngToLayerPoint(targetLatLng);
    const rad = (appState.mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const rx = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const ry = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    targetLatLng = appState.map.layerPointToLatLng(L.point(rx, ry));
  }
  const targetZoom = Math.max(appState.map.getZoom(), 0.25);
  appState.map.flyTo(targetLatLng, targetZoom, { animate: true, duration: 0.42 });
  scheduleLabelRefresh();
}

async function focusRoomFromAi(roomId) {
  if (appState.scheduleViewOpen) {
    closeScheduleView({ updateHistory: false });
  }
  const meta = appState.roomsMeta[roomId];
  if (!meta) return;
  const b = BUILDINGS[meta.building];
  if (!b) return;
  const availableFloors = Object.keys(b.floors).map(Number);
  const targetFloor = (meta.floor != null && availableFloors.includes(meta.floor)) ? meta.floor : availableFloors[0];

  if (appState.currentBuilding !== meta.building || appState.currentFloor !== targetFloor) {
    await showFloor(meta.building, targetFloor);
  }
  selectRoom(roomId);
  panToRoom(roomId);
  const shapes = resolveRoomShapesInMap(roomId);
  if (shapes && shapes.length) {
    shapes.forEach(s => { s.style.opacity = '0.7'; });
    setTimeout(() => shapes.forEach(s => { s.style.opacity = ''; }), 1500);
  }
  haptic('light');
}

async function applyAiMapAction(data) {
  const act = data && data.map_action && data.map_action.type ? data.map_action : null;
  const wants3d = Boolean(data && data.wants3d);

  if (data.openFreePanel || (act && act.type === 'open_free_mode')) {
    await fetchFreeRooms();
    if (!appState.freeModeOn) {
      appState.freeModeOn = true;
      appState.aiHighlightState.freeModeFromAi = true;
    }
    if (act && act.floor !== null && act.floor !== undefined && act.floor !== 'all') {
      const targetFl = Number(act.floor);
      appState.aiFreeFloorFilter = targetFl;
      if (Number.isFinite(targetFl) && targetFl !== appState.currentFloor && BUILDINGS[appState.currentBuilding]?.floors[targetFl]) {
        await showFloor(appState.currentBuilding, targetFl);
      }
    }
    applyFreeHighlight();
    if (wants3d) {
      if (window.innerWidth <= 768) collapseFreePanel();
      await openHighlightStack3d([...new Set([...appState.freeRoomIds, ...appState.busyRoomIds])], 'Свободные аудитории', { category: 'free' });
    }
    return;
  }

  if (act && act.type === 'highlight_category_floor' && Array.isArray(act.roomIds) && act.roomIds.length > 0) {
    const cat = String(act.category || '').toLowerCase();
    appState.aiHighlightState.categoryRoomIds = act.roomIds.filter(id => appState.roomsMeta[id]);
    appState.aiHighlightState.categoryFloor = act.floor != null ? Number(act.floor) : appState.currentFloor;
    appState.aiHighlightState.categoryLabel = act.label || '';
    appState.aiHighlightState.category = cat;
    if (['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].includes(cat)) {
      appState.mapCategoryLayers[cat] = true;
      appState.aiHighlightState.activatedLayer = cat;
      saveMapCategoryLayers();
      const cb = document.querySelector(`#community-modal-backdrop input[data-layer-cat="${cat}"]`);
      if (cb) cb.checked = true;
    }
    if (act.floor != null && Number(act.floor) !== appState.currentFloor && BUILDINGS[appState.currentBuilding]?.floors[Number(act.floor)]) {
      await showFloor(appState.currentBuilding, Number(act.floor));
    }
    applyFreeHighlight();
    if (wants3d) {
      if (window.innerWidth <= 1050) {
        appState.routeStackState.reopenPanelAfterClose = true;
        collapseFreePanel();
      }
      await openHighlightStack3d(appState.aiHighlightState.categoryRoomIds, appState.aiHighlightState.categoryLabel || 'Выделенные объекты', { category: cat });
    }
    return;
  }

  if (act && act.type === 'highlight_rooms' && Array.isArray(act.roomIds) && act.roomIds.length > 0 && !appState.scheduleViewOpen) {
    const validIds = act.roomIds.filter(id => appState.roomsMeta[id]);
    if (validIds.length === 1 && !wants3d) {
      await focusRoomFromAi(validIds[0]);
    } else if (validIds.length >= 1) {
      appState.aiHighlightState.categoryRoomIds = validIds;
      appState.aiHighlightState.categoryFloor = act.floor != null ? Number(act.floor) : (appState.roomsMeta[validIds[0]]?.floor ?? appState.currentFloor);
      appState.aiHighlightState.categoryLabel = act.label || '';
      appState.aiHighlightState.category = act.category || '';
      if (appState.aiHighlightState.categoryFloor !== appState.currentFloor && BUILDINGS[appState.currentBuilding]?.floors[appState.aiHighlightState.categoryFloor]) {
        await showFloor(appState.currentBuilding, appState.aiHighlightState.categoryFloor);
      }
      applyFreeHighlight();
      if (wants3d) {
        if (window.innerWidth <= 1050) {
          appState.routeStackState.reopenPanelAfterClose = true;
          collapseFreePanel();
        }
        await openHighlightStack3d(validIds, appState.aiHighlightState.categoryLabel || 'Выделенные объекты', { category: act.category || '' });
      }
    }
    return;
  }

  const fallbackRooms = Array.isArray(data.roomIds) ? data.roomIds.filter(id => appState.roomsMeta[id]) : [];
  if (fallbackRooms.length === 1 && !data.route && !appState.scheduleViewOpen) {
    focusRoomFromAi(fallbackRooms[0]);
  }
}

export async function submitAiQuery(query) {
  setAiPromptsMenuOpen(false);
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.value = '';
    const searchClear = document.getElementById('search-clear');
    if (searchClear) searchClear.classList.add('hidden');
    const omniRouteBtn = document.getElementById('omni-route-btn');
    if (omniRouteBtn && !isMobileAiBarMode()) omniRouteBtn.classList.remove('hidden');
    const inlineAiBtn = document.getElementById('ai-inline-trigger');
    if (inlineAiBtn) inlineAiBtn.classList.add('hidden');
  }
  const panelInput = document.getElementById('ai-panel-input');
  if (panelInput) {
    panelInput.value = '';
    const panelClear = document.getElementById('ai-input-clear');
    if (panelClear) panelClear.classList.add('hidden');
  }

  clearAiHighlights({ disableFreeIfAi: true, syncMessages: true });

  const historyPayload = appState.aiMessages.slice(-10).map(m => ({
    role: m.role,
    text: m.role === 'user' ? (m.text || '') : (m.answer || ''),
    roomIds: Array.isArray(m.rooms) ? m.rooms.map(r => r.id).filter(Boolean) : [],
    entitySchedule: m.entitySchedule || null
  }));

  appState.aiMessages.push({ role: 'user', text: query });
  appState.aiLoading = true;
  appState.aiPendingScrollToBottom = true;
  renderAiPanel();

  try {
    const requestPayload = {
      query,
      currentBuilding: appState.currentBuilding,
      currentFloor: appState.currentFloor,
      userId: ensureUserId(),
      clientProfile: {
        role: appState.userProfile.role || 'student',
        targetName: appState.userProfile.targetName || '',
        firstName: appState.userProfile.firstName || '',
        telegramLinked: Boolean(appState.userProfile.telegramLinked)
      },
      gps: {
        active: Boolean(appState.gpsState && appState.gpsState.active && appState.gpsState.snapped),
        building: appState.gpsState?.building || appState.currentBuilding,
        floor: appState.gpsState?.floor ?? appState.currentFloor,
        x: appState.gpsState?.snapped?.x ?? null,
        y: appState.gpsState?.snapped?.y ?? null,
        nearestRoomId: appState.gpsState?.nearestRoom?.roomId || appState.gpsState?.nearestRoom?.id || null
      },
      history: historyPayload
    };

    const res = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestPayload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data.context_meta) {
      appState.aiLastContextMeta = data.context_meta;
    }

    const queryWants3d = /\b(?:2[.,]5\s*d|25d|3\s*d|в\s+объ[её]ме|объ[её]мн\w+\s+режим)/i.test(query);
    await applyAiMapAction({ ...data, wants3d: queryWants3d });

    const roomStatusMap = new Map((data.rooms || []).map(r => [r.id, r]));
    const validRooms = (data.roomIds || [])
      .filter(id => appState.roomsMeta[id])
      .map(id => {
        const enriched = roomStatusMap.get(id);
        return {
          id,
          statusType: enriched ? enriched.statusType : null,
          statusText: enriched ? enriched.statusText : ''
        };
      });

    let normalizedMapAction = (data.map_action && data.map_action.type && data.map_action.type !== 'none')
      ? data.map_action
      : null;
    if (!normalizedMapAction && data.openFreePanel) {
      normalizedMapAction = { type: 'open_free_mode', floor: appState.aiFreeFloorFilter === 'all' ? null : appState.aiFreeFloorFilter };
    }
    if (!normalizedMapAction && validRooms.length === 1 && !data.route) {
      normalizedMapAction = {
        type: 'highlight_rooms',
        roomIds: [validRooms[0].id],
        floor: appState.roomsMeta[validRooms[0].id]?.floor ?? appState.currentFloor
      };
    }

    appState.aiMessages.push({
      role: 'assistant',
      answer: data.reply_text || data.answer || data.reply || 'Готово!',
      uiCards: Array.isArray(data.ui_cards) ? data.ui_cards : [],
      actionButtons: Array.isArray(data.action_buttons) ? data.action_buttons : [],
      followUpChips: Array.isArray(data.follow_up_chips) ? data.follow_up_chips : [],
      rooms: validRooms,
      route: data.route || null,
      entitySchedule: data.entitySchedule || null,
      openFreePanel: Boolean(data.openFreePanel),
      mapAction: normalizedMapAction,
      highlightActive: Boolean(normalizedMapAction)
    });

    haptic('success');
  } catch (err) {
    console.error('[ai-assistant]', err);
    appState.aiMessages.push({
      role: 'assistant',
      answer: 'Не удалось связаться с сервером помощника. Попробуйте ещё раз.',
      uiCards: [],
      actionButtons: [],
      followUpChips: ['Какие аудитории сейчас свободны?', 'Расписание звонков'],
      rooms: [],
      route: null,
      entitySchedule: null,
      openFreePanel: false,
      mapAction: null,
      highlightActive: false
    });
    haptic('error');
  } finally {
    appState.aiLoading = false;
    appState.aiPendingScrollToBottom = true;
    if (appState.panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
  }
}

