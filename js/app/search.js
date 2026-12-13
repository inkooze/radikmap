import { BUILDINGS, QUICK_TAGS, SEARCH_CATEGORY_RULES, formatFacultyFullName } from './config.js';
import { tg } from './telegram.js';
import { escapeHtml, formatRoomName } from './utils.js';
import { appState } from './state.js';
import { navigateToRoom } from './map.js';
import { closeUserDropdown, isMobileAiBarMode } from './panel.js';
import { openAiPanel, submitAiQuery } from './ai-panel.js';
import { openEntitySchedule, openScheduleDirectory } from './schedule-view.js';
import { openRoutePanel, startRouteToRoom } from './routing.js';

// ================ УМНЫЙ ПОИСК БЕЗ ЛОЖНЫХ СРАБАТЫВАНИЙ ================

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function tokenizeWords(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9]+/i)
    .filter(Boolean);
}

export function wordMatchesToken(words, queryToken) {
  for (const w of words) {
    if (w === queryToken) return true;
    // Защита: слово «кафе» не должно совпадать с «кафедра» / «кафедры»
    if (queryToken === 'кафе' && w.startsWith('кафедр')) continue;
    if (w.startsWith(queryToken)) return true;
  }
  return false;
}

export function searchRooms(query, limit = 30) {
  const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!q) return [];

  const isStairsQuery = q.includes('лестниц');
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  // 1. Проверяем семантическую категорию (столовая/буфет, спортзал, туалет, деканат и т.д.)
  const matchedRule = SEARCH_CATEGORY_RULES.find(rule =>
    rule.triggers.some(t => q === t || (q.length >= 4 && levenshtein(q, t) <= 1))
  );

  if (matchedRule) {
    const results = [];
    for (const [id, meta] of Object.entries(appState.roomsMeta)) {
      if (!meta || (meta.type === 'stairs' && !isStairsQuery)) continue;
      const typeMatch = matchedRule.types.includes(meta.type);
      const textWords = tokenizeWords(`${meta.name || ''} ${meta.shortName || ''} ${meta.description || ''}`);
      const kwMatch = matchedRule.keywords.some(kw => wordMatchesToken(textWords, kw.toLowerCase()));
      if (typeMatch || kwMatch) {
        if (matchedRule.types.includes('buffet') && meta.type === 'lab') continue;
        results.push({ id, meta });
      }
    }
    return results.slice(0, limit);
  }

  // 2. Поиск по номеру аудитории, названию и описанию (включая префиксы и подстроки от 1 символа)
  const queryTokens = tokenizeWords(q);
  const scored = [];

  for (const [id, meta] of Object.entries(appState.roomsMeta)) {
    if (!meta || (meta.type === 'stairs' && !isStairsQuery)) continue;

    const name = (meta.name || '').toLowerCase().replace(/ё/g, 'е');
    const shortName = (meta.shortName || '').toLowerCase().replace(/ё/g, 'е');
    const desc = (meta.description || '').toLowerCase().replace(/ё/g, 'е');
    const classroom = String(meta.classroom || '').toLowerCase();

    if (shortName === q || name === q || id.toLowerCase() === q) {
      scored.push({ id, meta, score: 200 });
      continue;
    }

    if (shortName && shortName.startsWith(q)) {
      scored.push({ id, meta, score: 150 });
      continue;
    }

    const shortTokens = tokenizeWords(shortName);
    if (shortTokens.some(t => t === q || t.startsWith(q))) {
      scored.push({ id, meta, score: 125 });
      continue;
    }

    if (shortName && shortName.includes(q)) {
      scored.push({ id, meta, score: 105 });
      continue;
    }

    const words = tokenizeWords(`${name} ${shortName} ${desc}`);
    let allTokensMatched = queryTokens.length > 0;
    let tokenScoreSum = 0;

    for (const qt of queryTokens) {
      let bestTokenScore = 0;
      for (const w of words) {
        if (qt === 'кафе' && w.startsWith('кафедр')) continue;
        if (w === qt) {
          bestTokenScore = Math.max(bestTokenScore, 85);
        } else if (w.startsWith(qt)) {
          bestTokenScore = Math.max(bestTokenScore, 70);
        } else if (qt.length >= 2 && w.includes(qt)) {
          bestTokenScore = Math.max(bestTokenScore, 50);
        } else if (qt.length >= 4 && w.length >= 4 && Math.abs(w.length - qt.length) <= 1 && levenshtein(qt, w) <= 1) {
          bestTokenScore = Math.max(bestTokenScore, 35);
        }
      }
      if (bestTokenScore === 0) {
        allTokensMatched = false;
        break;
      }
      tokenScoreSum += bestTokenScore;
    }

    if (allTokensMatched && tokenScoreSum > 0) {
      const typeBoost = meta.type === 'room' && classroom ? 5 : 0;
      scored.push({ id, meta, score: tokenScoreSum + typeBoost });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const keyA = String(a.meta.shortName || formatRoomName(a.meta.name || ''));
    const keyB = String(b.meta.shortName || formatRoomName(b.meta.name || ''));
    return collator.compare(keyA, keyB);
  });

  return scored.slice(0, limit).map(({ id, meta }) => ({ id, meta }));
}

function searchEntitiesLocal(query, limit = 5) {
  const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!q || !appState.scheduleDirectory.ready) return { lecturers: [], groups: [] };

  const lecturers = appState.scheduleDirectory.lecturers
    .filter(l => {
      const hay = `${l.name} ${l.shortName} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е');
      return hay.includes(q);
    })
    .slice(0, limit);

  const cleanGroupQ = q.replace(/^(?:гр\.?|группа)\s*/i, '').trim();
  const groups = cleanGroupQ
    ? appState.scheduleDirectory.groups
        .filter(g => g.name.toLowerCase().replace(/ё/g, 'е').startsWith(cleanGroupQ) || g.name.toLowerCase() === cleanGroupQ)
        .slice(0, limit)
    : [];

  return { lecturers, groups };
}

function isLikelyAiQuestion(raw, foundCount) {
  const q = raw.toLowerCase().trim();
  if (!q) return false;
  if (q.includes('?')) return true;
  if (/^(где|как|какие|какая|какой|в каких|у кого|куда|почему|сколько|покажи|найди|подскажи|расскажи|свободн|маршрут|пройти|дойти)\b/i.test(q)) {
    return true;
  }
  const words = q.split(/\s+/);
  if (words.length >= 3) return true;
  if (foundCount === 0 && q.length >= 3) return true;
  return false;
}

export function setupSearch() {
  const wrap          = document.getElementById('search-wrap');
  const input         = document.getElementById('search-input');
  const clearBtn      = document.getElementById('search-clear');
  const omniRouteBtn  = document.getElementById('omni-route-btn');
  const omniSubmitBtn = document.getElementById('omni-search-submit');
  const omniAiBtn     = document.getElementById('omni-ai-btn');
  const inlineAiBtn   = document.getElementById('ai-inline-trigger');
  const inlineAiQuery = document.getElementById('ai-inline-query');
  const results       = document.getElementById('search-results');
  const tagsEl        = document.getElementById('quick-tags');
  const historyEl     = document.getElementById('search-history');

  let history = [];
  try { history = JSON.parse(localStorage.getItem('search_history') || '[]'); } catch (e) { history = []; }

  function saveHistory(q) {
    q = (q || '').trim();
    if (!q) return;
    history = [q, ...history.filter(h => h !== q)].slice(0, 5);
    try { localStorage.setItem('search_history', JSON.stringify(history)); } catch (e) {}
  }

  const omniAiSendBtn = document.getElementById('omni-ai-send');

  function updateClearAndInlineAi() {
    const hasText = Boolean(input.value.length > 0);
    const raw = input.value.trim();
    const mobileAi = isMobileAiBarMode();
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasText);
    if (omniRouteBtn) omniRouteBtn.classList.toggle('hidden', hasText || mobileAi);
    if (omniAiSendBtn) {
      omniAiSendBtn.classList.toggle('hidden', !mobileAi);
      omniAiSendBtn.classList.toggle('has-text', raw.length > 0);
    }
    if (inlineAiBtn && inlineAiQuery) {
      if (raw.length >= 2 && !mobileAi) {
        inlineAiQuery.textContent = raw;
        inlineAiBtn.classList.remove('hidden');
      } else {
        inlineAiBtn.classList.add('hidden');
      }
    }
  }

  function renderTags() {
    tagsEl.innerHTML = '';
    QUICK_TAGS.forEach(t => {
      const btn = document.createElement('button');
      btn.className = 'quick-tag';
      btn.textContent = t.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (t.action === 'directory') {
          wrap.classList.remove('open');
          openScheduleDirectory();
          return;
        }
        input.value = t.query;
        updateClearAndInlineAi();
        renderResults();
      });
      tagsEl.appendChild(btn);
    });
  }

  function renderHistory() {
    historyEl.innerHTML = '';
    if (input.value.trim()) return;
    history.slice(0, 4).forEach(h => {
      const btn = document.createElement('button');
      btn.className = 'history-item';
      btn.innerHTML = `<i class="mdi mdi-history" style="margin-right:4px"></i>${escapeHtml(h)}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        input.value = h;
        updateClearAndInlineAi();
        renderResults();
      });
      historyEl.appendChild(btn);
    });
  }

  function renderResults() {
    const raw = input.value.trim();
    updateClearAndInlineAi();
    results.innerHTML = '';
    if (!raw) {
      renderHistory();
      return;
    }
    historyEl.innerHTML = '';
    const entities = searchEntitiesLocal(raw, 4);
    const found = searchRooms(raw, 40);

    if (!found.length && !entities.lecturers.length && !entities.groups.length) {
      const li = document.createElement('li');
      li.className = 'res-empty';
      li.innerHTML = `По прямому совпадению не найдено — нажмите <strong>Enter</strong> или кнопку выше, чтобы спросить ИИ'шку`;
      results.appendChild(li);
      return;
    }

    // 1. Сначала аудитории и помещения на карте
    found.forEach(({ id, meta }) => {
      const bName = BUILDINGS[meta.building]?.name || meta.building || '?';
      const li = document.createElement('li');
      li.innerHTML = `
        <div class="res-main">
          <div class="res-name">${escapeHtml(formatRoomName(meta.name))}</div>
          <div class="res-meta">${escapeHtml(bName)}${meta.floor != null ? ' · ' + meta.floor + ' этаж' : ''}${meta.description ? ' · ' + escapeHtml(meta.description.split('\n')[0]) : ''}</div>
        </div>
        <button class="res-route-btn" type="button" title="Построить маршрут сюда">
          <i class="mdi mdi-directions"></i> Маршрут
        </button>
      `;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.res-route-btn')) return;
        saveHistory(raw);
        navigateToRoom(id);
        wrap.classList.remove('open');
      });
      const rBtn = li.querySelector('.res-route-btn');
      if (rBtn) {
        rBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          saveHistory(raw);
          wrap.classList.remove('open');
          startRouteToRoom(id);
        });
      }
      results.appendChild(li);
    });

    // 2. Группы
    entities.groups.forEach(grp => {
      const li = document.createElement('li');
      li.innerHTML = `
        <div class="res-main">
          <div class="res-name">Группа ${escapeHtml(grp.name)}</div>
          <div class="res-meta">${escapeHtml(formatFacultyFullName(grp.faculty || grp.facultyCode || 'Учебная группа'))}</div>
        </div>
        <span class="res-badge-entity"><i class="mdi mdi-account-group-outline"></i> Расписание</span>
      `;
      li.addEventListener('click', () => {
        saveHistory(raw);
        wrap.classList.remove('open');
        openEntitySchedule('group', grp.name);
      });
      results.appendChild(li);
    });

    // 3. Преподаватели
    entities.lecturers.forEach(lec => {
      const li = document.createElement('li');
      li.innerHTML = `
        <div class="res-main">
          <div class="res-name">${escapeHtml(lec.fullName || lec.name)}</div>
          <div class="res-meta">${escapeHtml(lec.regalia || 'Преподаватель')}</div>
        </div>
        <span class="res-badge-entity"><i class="mdi mdi-calendar-clock"></i> Расписание</span>
      `;
      li.addEventListener('click', () => {
        saveHistory(raw);
        wrap.classList.remove('open');
        openEntitySchedule('lecturer', lec.name);
      });
      results.appendChild(li);
    });
  }

  const setSearchOpen = (isOpen) => {
    wrap.classList.toggle('open', isOpen);
    document.body.classList.toggle('mobile-search-open', isOpen);
    if (isOpen) {
      closeUserDropdown();
    }
  };

  renderTags();
  renderHistory();
  updateClearAndInlineAi();

  // Синхронизация подъёма #omni-bar, панели поиска и чата ИИ с экранной клавиатурой на мобильных без задержки
  const isIOSDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  let baseMobileViewportH = Math.max(
    document.documentElement.clientHeight || 0,
    window.innerHeight || 0,
    window.visualViewport ? Math.round(window.visualViewport.height) : 0
  );
  let savedKbH = 0;
  try {
    const parsedKb = parseInt(localStorage.getItem('rsreu_kb_h') || '0', 10);
    if (parsedKb >= 180 && parsedKb <= 450) savedKbH = parsedKb;
  } catch (e) {}
  let estimatedKbH = savedKbH || Math.round(
    Math.min(isIOSDevice ? 336 : 300, Math.max(240, (window.screen?.height || 800) * (isIOSDevice ? 0.39 : 0.35)))
  );
  let isSearchBarFocused = false;
  let focusStartTime = 0;
  let kbPollRafId = null;
  let kbBlurCleanupTimer = null;

  const syncMobileKeyboardOffset = () => {
    if (window.innerWidth > 768) {
      document.documentElement.style.setProperty('--kb-offset', '0px');
      document.documentElement.style.removeProperty('--vvh');
      document.body.classList.remove('kb-lifting', 'kb-synced');
      return;
    }

    const layoutH = document.documentElement.clientHeight || window.innerHeight;
    const vv = window.visualViewport;
    const vvH = vv ? vv.height : (tg?.viewportHeight || layoutH);
    const vvTop = vv ? vv.offsetTop : 0;
    const vvBottom = vvH + vvTop;

    if (!isSearchBarFocused) {
      const currentMaxH = Math.round(Math.max(layoutH, vvH));
      if (currentMaxH > 360 && Math.abs(currentMaxH - baseMobileViewportH) > 20) {
        baseMobileViewportH = currentMaxH;
      }
      document.documentElement.style.setProperty('--kb-offset', '0px');
      document.documentElement.style.setProperty('--vvh', `${Math.round(vvH)}px`);
      return;
    }

    if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0) {
      window.scrollTo(0, 0);
    }

    const browserTotalShrink = Math.max(0, Math.round(baseMobileViewportH - vvBottom));
    const layoutShrink = Math.max(0, Math.round(baseMobileViewportH - layoutH));
    const vvOffsetFromLayout = Math.max(0, Math.round(layoutH - vvBottom));
    const elapsed = performance.now() - focusStartTime;

    if (browserTotalShrink >= 80) {
      if (browserTotalShrink >= 170 && browserTotalShrink <= 450 && browserTotalShrink !== estimatedKbH) {
        estimatedKbH = browserTotalShrink;
        try { localStorage.setItem('rsreu_kb_h', String(estimatedKbH)); } catch (e) {}
      }
      document.body.classList.remove('kb-lifting');
      document.body.classList.add('kb-synced');
      document.documentElement.style.setProperty('--kb-offset', `${vvOffsetFromLayout}px`);
      document.documentElement.style.setProperty('--vvh', `${Math.round(vvH)}px`);
    } else if (elapsed < 580) {
      // Упреждающий подъём в момент нажатия, пока WebView ещё не обновил размер вьюпорта под клавиатуру
      const predictedOffset = Math.max(0, estimatedKbH - layoutShrink);
      const predictedVvh = Math.max(240, baseMobileViewportH - estimatedKbH);
      document.body.classList.add('kb-lifting');
      document.body.classList.remove('kb-synced');
      document.documentElement.style.setProperty('--kb-offset', `${predictedOffset}px`);
      document.documentElement.style.setProperty('--vvh', `${predictedVvh}px`);
    } else {
      document.body.classList.remove('kb-lifting');
      document.body.classList.add('kb-synced');
      document.documentElement.style.setProperty('--kb-offset', `${vvOffsetFromLayout}px`);
      document.documentElement.style.setProperty('--vvh', `${Math.round(vvH)}px`);
    }

    if (appState.panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      const scrollContainer = document.getElementById('ai-chat-scroll');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  };

  const startKbRafTracking = (durationMs = 600) => {
    if (kbPollRafId) cancelAnimationFrame(kbPollRafId);
    const start = performance.now();
    const step = () => {
      syncMobileKeyboardOffset();
      if (performance.now() - start < durationMs) {
        kbPollRafId = requestAnimationFrame(step);
      } else {
        kbPollRafId = null;
        syncMobileKeyboardOffset();
      }
    };
    kbPollRafId = requestAnimationFrame(step);
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncMobileKeyboardOffset);
    window.visualViewport.addEventListener('scroll', syncMobileKeyboardOffset);
  }
  window.addEventListener('resize', syncMobileKeyboardOffset);
  tg?.onEvent?.('viewportChanged', syncMobileKeyboardOffset);

  input.addEventListener('focus', () => {
    if (kbBlurCleanupTimer) {
      clearTimeout(kbBlurCleanupTimer);
      kbBlurCleanupTimer = null;
    }
    if (window.innerWidth <= 768) {
      const layoutH = document.documentElement.clientHeight || window.innerHeight;
      const vvH = window.visualViewport ? window.visualViewport.height : layoutH;
      if (!isSearchBarFocused && Math.max(layoutH, vvH) > 360) {
        baseMobileViewportH = Math.round(Math.max(layoutH, vvH));
      }
      isSearchBarFocused = true;
      focusStartTime = performance.now();
      syncMobileKeyboardOffset();
      startKbRafTracking(620);
    }
    if (isMobileAiBarMode()) {
      setSearchOpen(false);
      return;
    }
    setSearchOpen(true);
    if (input.value.trim()) renderResults();
    else renderHistory();
  });

  input.addEventListener('blur', () => {
    if (window.innerWidth <= 768) {
      isSearchBarFocused = false;
      document.body.classList.remove('kb-synced');
      document.body.classList.add('kb-lifting');
      document.documentElement.style.setProperty('--kb-offset', '0px');
      document.documentElement.style.setProperty('--vvh', `${baseMobileViewportH}px`);
      startKbRafTracking(320);
      kbBlurCleanupTimer = setTimeout(() => {
        document.body.classList.remove('kb-lifting');
        kbBlurCleanupTimer = null;
      }, 240);
    }
  });

  input.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isMobileAiBarMode()) {
      setSearchOpen(false);
      return;
    }
    setSearchOpen(true);
  });

  input.addEventListener('input', () => {
    if (isMobileAiBarMode()) {
      updateClearAndInlineAi();
      return;
    }
    setSearchOpen(true);
    renderResults();
  });

  function triggerSearchSubmit() {
    const raw = input.value.trim();
    if (isMobileAiBarMode()) {
      if (!raw || appState.aiLoading) {
        input.focus();
        return;
      }
      input.value = '';
      updateClearAndInlineAi();
      submitAiQuery(raw);
      return;
    }
    if (!raw) {
      setSearchOpen(true);
      input.focus();
      return;
    }
    const entities = searchEntitiesLocal(raw, 2);
    const found = searchRooms(raw, 5);
    saveHistory(raw);
    setSearchOpen(false);
    input.blur();
    if (isLikelyAiQuestion(raw, found.length + entities.lecturers.length + entities.groups.length)) {
      input.value = '';
      updateClearAndInlineAi();
      openAiPanel(raw);
    } else if (found.length > 0) {
      navigateToRoom(found[0].id);
    } else if (entities.groups.length > 0) {
      openEntitySchedule('group', entities.groups[0].name);
    } else if (entities.lecturers.length > 0) {
      openEntitySchedule('lecturer', entities.lecturers[0].name);
    } else {
      input.value = '';
      updateClearAndInlineAi();
      openAiPanel(raw);
    }
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerSearchSubmit();
    }
  });

  if (omniSubmitBtn) {
    omniSubmitBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerSearchSubmit();
    });
  }

  if (omniAiSendBtn) {
    omniAiSendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerSearchSubmit();
    });
  }

  if (omniRouteBtn) {
    omniRouteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setSearchOpen(false);
      openRoutePanel();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      input.value = '';
      updateClearAndInlineAi();
      if (!isMobileAiBarMode()) {
        results.innerHTML = '';
        renderHistory();
      }
      input.focus();
    });
  }

  if (omniAiBtn) {
    omniAiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = input.value.trim();
      setSearchOpen(false);
      input.value = '';
      updateClearAndInlineAi();
      openAiPanel(raw || null);
    });
  }

  if (inlineAiBtn) {
    inlineAiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = input.value.trim();
      setSearchOpen(false);
      input.value = '';
      updateClearAndInlineAi();
      if (raw) {
        saveHistory(raw);
        openAiPanel(raw);
      } else {
        openAiPanel(null);
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) setSearchOpen(false);
  });

  const params = new URLSearchParams(location.search);
  const searchQuery = params.get('search');
  if (searchQuery) {
    input.value = searchQuery;
    setSearchOpen(true);
    renderResults();
  }
}

