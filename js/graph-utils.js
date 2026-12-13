// Pure graph, routing, smart search, schedule parsing, and AI tone utility functions for RadikMap (Карта РГРТУ)

function normalizeGraphNodes(graph) {
  const nodeMap = {};
  if (!graph || !graph.nodes) return nodeMap;
  if (Array.isArray(graph.nodes)) {
    for (const n of graph.nodes) {
      if (n && n.id) nodeMap[n.id] = n;
    }
  } else if (typeof graph.nodes === 'object') {
    for (const [id, n] of Object.entries(graph.nodes)) {
      if (n) nodeMap[id] = { id, ...n };
    }
  }
  return nodeMap;
}

/**
 * Generates the next smart gap-filling node ID for a given building and floor.
 */
function generateNextNodeId(nodes, building, floor) {
  const bCode = String(building || 'C').toLowerCase();
  const suffix = `_${bCode}_f${floor}`;
  const usedNumbers = new Set();

  const keys = Array.isArray(nodes) ? nodes.map(n => n.id) : Object.keys(nodes || {});
  keys.forEach(id => {
    if (id && id.endsWith(suffix)) {
      const match = id.match(/^n(\d+)_/);
      if (match) {
        usedNumbers.add(parseInt(match[1], 10));
      }
    }
  });

  let nextNum = 1;
  while (usedNumbers.has(nextNum)) {
    nextNum++;
  }
  return `n${nextNum}${suffix}`;
}

function distanceBetween(a, b) {
  if (!a || !b) return 1;
  return Math.round(Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0)));
}

const _compiledGraphCache = new WeakMap();

function getCompiledGraph(graph) {
  if (!graph || !graph.nodes) return null;
  const rawNodes = graph.nodes;
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : [];
  const rawNodeCount = Array.isArray(rawNodes) ? rawNodes.length : Object.keys(rawNodes).length;
  const edgeCount = rawEdges.length;

  const cached = _compiledGraphCache.get(graph);
  if (cached && cached.rawNodeCount === rawNodeCount && cached.edgeCount === edgeCount) {
    return cached;
  }

  const nodeMap = normalizeGraphNodes(graph);
  const nodeIds = Object.keys(nodeMap);
  const n = nodeIds.length;
  const idToIdx = new Map();
  const isOutdoor = new Uint8Array(n);
  const adj = Array.from({ length: n }, () => []);

  for (let i = 0; i < n; i++) {
    const id = nodeIds[i];
    idToIdx.set(id, i);
    const node = nodeMap[id];
    if (node && node.type === 'outdoor') isOutdoor[i] = 1;
  }

  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    if (!e) continue;
    const fromIdx = idToIdx.get(e.from);
    const toIdx = idToIdx.get(e.to);
    if (fromIdx === undefined || toIdx === undefined) continue;
    const w = Number(e.weight) || distanceBetween(nodeMap[e.from], nodeMap[e.to]);
    adj[fromIdx].push({ to: toIdx, weight: w });
    adj[toIdx].push({ to: fromIdx, weight: w });
  }

  const compiled = {
    rawNodeCount,
    edgeCount,
    nodeIds,
    idToIdx,
    isOutdoor,
    adj,
    n
  };
  _compiledGraphCache.set(graph, compiled);
  return compiled;
}

/**
 * Finds the shortest path between startId and endId using Dijkstra's algorithm
 * with cached adjacency lists and a binary min-heap O((V + E) log V).
 * Supports options.includeOutdoor (default true).
 */
function dijkstra(graph, startId, endId, options = {}) {
  const compiled = getCompiledGraph(graph);
  if (!compiled) return null;
  const startIdx = compiled.idToIdx.get(startId);
  const endIdx = compiled.idToIdx.get(endId);
  if (startIdx === undefined || endIdx === undefined) return null;
  if (startIdx === endIdx) return [startId];

  const includeOutdoor = options.includeOutdoor !== false;
  const { n, adj, isOutdoor, nodeIds } = compiled;
  const dist = new Float64Array(n);
  const prev = new Int32Array(n);
  const visited = new Uint8Array(n);
  dist.fill(Infinity);
  prev.fill(-1);
  dist[startIdx] = 0;

  // Compact parallel-array binary min-heap
  const heapNode = [];
  const heapDist = [];
  const heapPush = (nodeIdx, d) => {
    let idx = heapNode.length;
    heapNode.push(nodeIdx);
    heapDist.push(d);
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heapDist[parent] <= d) break;
      heapNode[idx] = heapNode[parent];
      heapDist[idx] = heapDist[parent];
      idx = parent;
    }
    heapNode[idx] = nodeIdx;
    heapDist[idx] = d;
  };
  const heapPop = () => {
    const topNode = heapNode[0];
    const lastNode = heapNode.pop();
    const lastDist = heapDist.pop();
    const len = heapNode.length;
    if (len > 0) {
      let idx = 0;
      const half = len >> 1;
      while (idx < half) {
        let left = (idx << 1) + 1;
        const right = left + 1;
        if (right < len && heapDist[right] < heapDist[left]) left = right;
        if (lastDist <= heapDist[left]) break;
        heapNode[idx] = heapNode[left];
        heapDist[idx] = heapDist[left];
        idx = left;
      }
      heapNode[idx] = lastNode;
      heapDist[idx] = lastDist;
    }
    return topNode;
  };

  heapPush(startIdx, 0);

  while (heapNode.length > 0) {
    const u = heapPop();
    if (visited[u]) continue;
    if (u === endIdx) break;
    visited[u] = 1;

    const uDist = dist[u];
    const neighbors = adj[u];
    for (let i = 0; i < neighbors.length; i++) {
      const edge = neighbors[i];
      const v = edge.to;
      if (visited[v]) continue;
      if (!includeOutdoor && isOutdoor[v] && v !== startIdx && v !== endIdx) continue;
      const alt = uDist + edge.weight;
      if (alt < dist[v]) {
        dist[v] = alt;
        prev[v] = u;
        heapPush(v, alt);
      }
    }
  }

  if (dist[endIdx] === Infinity) return null;

  const path = [];
  let cur = endIdx;
  while (cur !== -1) {
    path.push(nodeIds[cur]);
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

function computeRouteLength(graph, path) {
  if (!path || path.length < 2) return 0;
  const nodeMap = normalizeGraphNodes(graph);
  let sum = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = nodeMap[path[i]];
    const b = nodeMap[path[i + 1]];
    if (a && b && a.floor === b.floor && a.building === b.building) {
      sum += distanceBetween(a, b);
    }
  }
  return Math.round(sum);
}

/**
 * Computes human-friendly route metrics:
 * - 10 SVG pixels ≈ 1 meter on floor plan
 * - Each floor change via stairs adds ~8m of stairs and ~22s of vertical traversal time
 * - Flat walking speed ≈ 1.25 m/s (~75 m/min)
 */
function computeRouteMetrics(graph, path) {
  const nodeMap = normalizeGraphNodes(graph);
  if (!path || path.length < 2 || Object.keys(nodeMap).length === 0) {
    return { meters: 0, seconds: 0, minutesText: '< 1 мин', floorChanges: 0, transitions: [] };
  }

  let flatPixels = 0;
  let floorChanges = 0;
  const transitions = [];

  for (let i = 0; i < path.length - 1; i++) {
    const a = nodeMap[path[i]];
    const b = nodeMap[path[i + 1]];
    if (!a || !b) continue;

    if (a.floor === b.floor && a.building === b.building) {
      flatPixels += Math.hypot(a.x - b.x, a.y - b.y);
    } else if (a.floor !== b.floor) {
      const diff = Math.abs(b.floor - a.floor);
      floorChanges += diff;
      transitions.push({
        fromFloor: a.floor,
        toFloor: b.floor,
        building: b.building,
        direction: b.floor > a.floor ? 'up' : 'down'
      });
    }
  }

  const flatMeters = flatPixels / 10;
  const stairMeters = floorChanges * 8;
  const meters = Math.max(1, Math.round(flatMeters + stairMeters));

  const flatSeconds = flatMeters / 1.25;
  const stairSeconds = floorChanges * 22;
  const seconds = Math.max(5, Math.round(flatSeconds + stairSeconds));

  let minutesText = '< 1 мин';
  if (seconds >= 45) {
    const mins = Math.max(1, Math.round(seconds / 60));
    minutesText = `~${mins} мин`;
  }

  return {
    meters,
    seconds,
    minutesText,
    floorChanges,
    transitions
  };
}

function computeTurn(graph, prevId, curId, nextId) {
  if (!nextId || !graph || !graph.nodes) return null;
  const nodeMap = normalizeGraphNodes(graph);
  const p = nodeMap[prevId];
  const c = nodeMap[curId];
  const n = nodeMap[nextId];
  if (!p || !c || !n) return null;
  if (p.floor !== c.floor || c.floor !== n.floor) return null;

  const v1 = { x: c.x - p.x, y: c.y - p.y };
  const v2 = { x: n.x - c.x, y: n.y - c.y };
  const a1 = Math.atan2(v1.y, v1.x);
  const a2 = Math.atan2(v2.y, v2.x);
  let diff = (a2 - a1) * 180 / Math.PI;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;

  const abs = Math.abs(diff);
  if (abs < 20) return 'прямо';
  if (abs > 150) return 'разворот';
  return diff > 0 ? 'поверните налево' : 'поверните направо';
}

const CATEGORY_RULES = [
  {
    triggers: ['столовая', 'столовка', 'буфет', 'поесть', 'еда', 'перекус', 'кафе', 'кофейня', 'обед'],
    types: ['buffet'],
    wordPrefixes: ['столов', 'буфет']
  },
  {
    triggers: ['спорт', 'спортзал', 'спортивный', 'тренажерный', 'тренажёрный', 'тренажерка', 'фитнес', 'физра', 'физкультура'],
    types: ['gym'],
    wordPrefixes: ['спорт', 'тренаж', 'фитнес', 'физвосп']
  },
  {
    triggers: ['туалет', 'wc', 'санузел', 'уборная', 'туалеты'],
    types: ['wc'],
    wordPrefixes: ['туалет', 'санузел']
  },
  {
    triggers: ['гардероб', 'раздевалка', 'вешалка', 'верхняя одежда', 'душ'],
    types: ['wardrobe'],
    wordPrefixes: ['гардероб', 'раздевалк', 'душ']
  },
  {
    triggers: ['медпункт', 'врач', 'медик', 'медкaбинет', 'аптечка'],
    types: ['medical'],
    wordPrefixes: ['медпункт', 'медиц']
  },
  {
    triggers: ['деканат', 'деканаты'],
    types: ['dekanat'],
    wordPrefixes: ['деканат']
  },
  {
    triggers: ['вход', 'выход', 'вахта'],
    types: ['entrance'],
    wordPrefixes: ['вход', 'выход', 'переход']
  },
  {
    triggers: ['музей'],
    types: ['museum'],
    wordPrefixes: ['музей']
  }
];

function levenshtein(a, b) {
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

function tokenizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .match(/[а-яa-z0-9-]+/g) || [];
}

/**
 * Smart room search that avoids substring false positives (like "кафе" matching "кафедра").
 */
function searchRoomsInMeta(roomsMeta, query, limit = 30) {
  const raw = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (!raw) return [];

  const queryTokens = tokenizeText(raw).filter(t => !['где', 'находится', 'как', 'найти'].includes(t));
  if (!queryTokens.length) return [];

  const matchedCategories = CATEGORY_RULES.filter(rule =>
    rule.triggers.some(tr => tr === raw || queryTokens.includes(tr))
  );

  const isStairsQuery = raw.includes('лестниц');
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  const scored = [];

  for (const [id, meta] of Object.entries(roomsMeta || {})) {
    if (!meta) continue;
    if (meta.type === 'stairs' && !isStairsQuery) continue;

    const nameNorm = String(meta.name || '').toLowerCase().replace(/ё/g, 'е');
    const shortNorm = String(meta.shortName || '').toLowerCase().replace(/ё/g, 'е');
    const descNorm = String(meta.description || '').toLowerCase().replace(/ё/g, 'е');
    const words = tokenizeText(`${nameNorm} ${shortNorm} ${descNorm}`);

    let score = 0;

    if (matchedCategories.length > 0) {
      let catHit = false;
      for (const cat of matchedCategories) {
        if (cat.types.includes(meta.type)) {
          score += 100;
          catHit = true;
        } else if (cat.wordPrefixes.some(pref => words.some(w => w.startsWith(pref)))) {
          if (cat.types.includes('buffet') && meta.type === 'lab') continue;
          score += 90;
          catHit = true;
        }
      }
      if (catHit) {
        scored.push({ id, meta, room: meta, score });
      }
      continue;
    }

    if (shortNorm === raw || nameNorm === raw) {
      scored.push({ id, meta, room: meta, score: 200 });
      continue;
    }

    if (shortNorm && shortNorm.startsWith(raw)) {
      scored.push({ id, meta, room: meta, score: 150 });
      continue;
    }

    const shortTokens = tokenizeText(shortNorm);
    if (shortTokens.some(t => t === raw || t.startsWith(raw))) {
      scored.push({ id, meta, room: meta, score: 125 });
      continue;
    }

    if (shortNorm && shortNorm.includes(raw)) {
      scored.push({ id, meta, room: meta, score: 105 });
      continue;
    }

    let allTokensMatched = true;
    let tokenScoreSum = 0;

    for (const qToken of queryTokens) {
      const isCafeQuery = qToken === 'кафе';

      let bestTokenScore = 0;
      for (const w of words) {
        if (isCafeQuery && w.startsWith('кафедр')) continue;

        if (w === qToken) {
          bestTokenScore = Math.max(bestTokenScore, 85);
        } else if (w.startsWith(qToken)) {
          bestTokenScore = Math.max(bestTokenScore, 70);
        } else if (qToken.length >= 2 && w.includes(qToken)) {
          bestTokenScore = Math.max(bestTokenScore, 50);
        } else if (
          qToken.length >= 4 &&
          w.length >= 4 &&
          Math.abs(qToken.length - w.length) <= 1 &&
          levenshtein(qToken, w) <= 1
        ) {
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
      const typeBoost = meta.type === 'room' && meta.classroom ? 5 : 0;
      scored.push({ id, meta, room: meta, score: tokenScoreSum + typeBoost });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const keyA = String(a.meta.shortName || a.meta.name || '');
    const keyB = String(b.meta.shortName || b.meta.name || '');
    return collator.compare(keyA, keyB);
  });

  return scored.slice(0, limit).map(({ id, meta }) => ({ id, meta, room: meta }));
}

function findBestRooms(query, rooms, limit = 5) {
  return searchRoomsInMeta(rooms, query, limit);
}

/**
 * Extracts normalized group names and optional subgroup tag from a raw group string.
 */
function extractGroupTokens(rawGroupStr) {
  if (!rawGroupStr || typeof rawGroupStr !== 'string') {
    return { groups: [], subgroup: '' };
  }
  const normalized = rawGroupStr.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  let subgroup = '';
  const subMatch = normalized.match(/(?:п\.?\s*г\.?\s*(\d+)|(?:^|,\s*)([1-4])\s*п\.?\s*г\.?)/i);
  if (subMatch) {
    const num = subMatch[1] || subMatch[2];
    subgroup = `п.г. ${num}`;
  }
  const withoutSub = normalized
    .replace(/,?\s*п\.?\s*г\.?\s*\d+/gi, '')
    .replace(/(?:^|,)\s*[1-4]\s*п\.?\s*г\.?/gi, '')
    .replace(/^гр\.?\s*/i, '')
    .trim();

  const parts = withoutSub.split(',').map(s => s.trim()).filter(Boolean);
  const groups = [];
  for (const part of parts) {
    const clean = part.replace(/^гр\.?\s*/i, '').trim();
    if (!clean) continue;
    if (/^(?:\d+\s*п\.?\s*г\.?|п\.?\s*г\.?\s*\d+|\d)$/i.test(clean)) continue;
    if (/^[\dА-Яа-яЁёA-Za-z-]+$/.test(clean)) {
      if (!groups.includes(clean)) groups.push(clean);
    } else {
      const leadMatch = clean.match(/^(\d{2,5}[А-Яа-яЁёA-Za-z]?)(?:[^0-9А-Яа-яЁёA-Za-z]|$)/);
      if (leadMatch && !groups.includes(leadMatch[1])) {
        groups.push(leadMatch[1]);
      }
    }
  }
  return { groups, subgroup };
}

/**
 * Formats an academic week date ("2026-11-02") and raw label ("02.11.2026, знам. (текущая)")
 * into a clean display label: "02.11.2026 · знаменатель"
 */
function formatWeekTriggerLabel(dateIso, rawLabel = '') {
  let ddmmyyyy = '';
  const isoMatch = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    ddmmyyyy = `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
  } else {
    const dMatch = String(rawLabel || '').match(/(\d{2}\.\d{2}\.\d{4})/);
    if (dMatch) ddmmyyyy = dMatch[1];
  }
  const lower = String(rawLabel || '').toLowerCase();
  let parity = '';
  if (lower.includes('числ')) parity = 'числитель';
  else if (lower.includes('знам')) parity = 'знаменатель';

  if (ddmmyyyy && parity) return `${ddmmyyyy} · ${parity}`;
  if (ddmmyyyy) return ddmmyyyy;
  return rawLabel || 'Текущая неделя';
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#039;/gi, "'");
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const RU_MONTHS_MAP = {
  'января': '01', 'февраля': '02', 'марта': '03', 'апреля': '04',
  'мая': '05', 'июня': '06', 'июля': '07', 'августа': '08',
  'сентября': '09', 'октября': '10', 'ноября': '11', 'декабря': '12'
};

function normalizeLessonType(rawType) {
  const s = String(rawType || '').trim();
  if (!s) return '';
  if (/конс/i.test(s)) return 'Конс.';
  if (/зач/i.test(s)) return 'Зач.';
  if (/экз/i.test(s)) return 'Экз.';
  if (/^лек/i.test(s)) return 'Лек.';
  if (/^(?:упр|прак|сем)/i.test(s)) return 'Упр.';
  if (/^лаб/i.test(s)) return 'Лаб.';
  return s;
}

/**
 * Parses a single schedule cell `<td>` from rasp.rsreu.ru (works for group, lecturer, or classroom tables).
 * Returns an array of lesson items in that cell (supporting multiple subgroups or multiple lessons in one slot).
 */
function parseScheduleCellHtml(tdHtml, timeRange, context = {}) {
  const { entityType = 'classroom', entityName = '', classroomToRoomMap = {} } = context;
  if (!tdHtml || !tdHtml.includes('schedule-lesson-type-badge')) return [];

  const parts = tdHtml.split(/<div(?:\s+class="schedule-cell-subgroup-item"|\s*)>/i)
    .filter(chunk => chunk.includes('schedule-lesson-type-badge'));

  const blocks = parts.length > 0 ? parts : [tdHtml];
  const results = [];

  for (const block of blocks) {
    const badgeMatch = block.match(/<span class="schedule-lesson-type-badge">[\s\S]*?<\/i>\s*([^<]+)<\/span>/i);
    const type = normalizeLessonType(badgeMatch ? stripTags(badgeMatch[1]) : '');

    const lecturers = [];
    const lectRe = /<a[^>]*href="[^"]*\/schedule-frame\/lecturer\?[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = lectRe.exec(block)) !== null) {
      const lName = stripTags(lm[1]).replace(/^((?:доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s+)ИнЯз\s+/i, '$1').trim();
      if (lName && !lecturers.includes(lName)) lecturers.push(lName);
    }

    const linkedGroups = [];
    const grpRe = /<a[^>]*href="[^"]*\/schedule-frame\/group\?[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let gm;
    while ((gm = grpRe.exec(block)) !== null) {
      const gName = stripTags(gm[1]);
      if (gName && !linkedGroups.includes(gName)) linkedGroups.push(gName);
    }

    const classrooms = [];
    const clsRe = /<a[^>]*href="[^"]*\/schedule-frame\/classroom\?([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let cm;
    while ((cm = clsRe.exec(block)) !== null) {
      const queryPart = decodeHtmlEntities(cm[1]);
      const idMatch = queryPart.match(/classroom=(\d+)/);
      const classroomId = idMatch ? idMatch[1] : null;
      const label = stripTags(cm[2]);
      classrooms.push({ classroomId, label });
    }

    const afterBadgeIdx = block.indexOf('</span>');
    let bodyAfterBadge = afterBadgeIdx >= 0 ? block.slice(afterBadgeIdx + 7) : block;
    let subjectArea = bodyAfterBadge.split(/<br\s*\/?>/i)[0] || '';
    subjectArea = subjectArea
      .replace(/,?\s*ауд\.?\s*<a[^>]*href="[^"]*classroom[^"]*"[\s\S]*$/i, '')
      .replace(/,?\s*<a[^>]*href="[^"]*classroom[^"]*"[\s\S]*$/i, '')
      .replace(/,?\s*<a[^>]*href="[^"]*lecturer[^"]*"[\s\S]*$/i, '');

    let rawSubject = stripTags(subjectArea).replace(/,+$/, '').trim();
    const subjParts = rawSubject.split(',').map(s => s.trim()).filter(Boolean);
    let subgroup = '';
    const filteredSubjParts = [];
    for (const sp of subjParts) {
      if (/^(?:п\.?\s*г\.?\s*\d+|\d+\s*п\.?\s*г\.?)$/i.test(sp)) {
        subgroup = sp.replace(/\s+/g, ' ');
      } else {
        filteredSubjParts.push(sp);
      }
    }
    const dedupedSubj = [];
    for (const p of filteredSubjParts) {
      if (dedupedSubj[dedupedSubj.length - 1] !== p) dedupedSubj.push(p);
    }
    const subject = dedupedSubj.join(', ') || rawSubject;

    let groupStr = '';
    let groups = [];
    if (entityType === 'group') {
      const baseGroup = entityName;
      groupStr = subgroup ? `${baseGroup} ${subgroup}` : baseGroup;
      groups = baseGroup ? [baseGroup] : [];
    } else if (linkedGroups.length > 0) {
      groupStr = subgroup ? `${linkedGroups.join(', ')} ${subgroup}` : linkedGroups.join(', ');
      const parsedTokens = extractGroupTokens(groupStr);
      groups = parsedTokens.groups.length > 0 ? parsedTokens.groups : linkedGroups;
      if (!subgroup && parsedTokens.subgroup) subgroup = parsedTokens.subgroup;
    }

    let lecturerStr = lecturers.join(', ');
    if (entityType === 'lecturer' && !lecturerStr && entityName) {
      lecturerStr = entityName;
    }

    let roomId = null;
    let roomShort = '';
    let roomFloor = null;
    let building = 'C';
    let buildingName = 'Главный корпус';

    const BUILDING_CODE_NAMES = {
      C: 'Главный корпус',
      L: 'Лабораторный корпус',
      B: 'Бизнес-инкубатор',
      F: 'Первый корпус'
    };
    const normalizeBuildingLetter = (rawLetter) => {
      const ch = String(rawLetter || '').trim().toUpperCase();
      if (ch === 'L' || ch === 'Л') return 'L';
      if (ch === 'B' || ch === 'В') return 'B';
      if (ch === 'F' || ch === 'Ф') return 'F';
      return 'C';
    };

    if (classrooms.length > 0) {
      const firstCls = classrooms[0];
      const rawLbl = String(firstCls.label || '').trim();
      const bldMatch = rawLbl.match(/\s+([CBFLСВФЛ])$/i);
      const cleanLabel = rawLbl ? rawLbl.replace(/\s+[CBFLСВФЛ]$/i, '').trim() : '';
      const mapped = firstCls.classroomId ? classroomToRoomMap[String(firstCls.classroomId)] : null;
      if (bldMatch) {
        building = normalizeBuildingLetter(bldMatch[1]);
        buildingName = BUILDING_CODE_NAMES[building] || 'Главный корпус';
      } else if (mapped && mapped.building) {
        building = normalizeBuildingLetter(mapped.building);
        buildingName = mapped.buildingName || BUILDING_CODE_NAMES[building] || 'Главный корпус';
      }
      if (mapped) {
        roomId = mapped.roomId || null;
        roomShort = (cleanLabel && cleanLabel !== '🏀') ? cleanLabel : (mapped.roomShort || cleanLabel);
        roomFloor = mapped.floor !== undefined ? mapped.floor : null;
        if (!bldMatch && mapped.buildingName) {
          buildingName = mapped.buildingName;
        }
      } else if (rawLbl) {
        roomShort = cleanLabel || rawLbl;
        const flMatch = String(roomShort).match(/^(\d)/);
        if (flMatch) roomFloor = parseInt(flMatch[1], 10);
      }
    }

    results.push({
      time: timeRange,
      type,
      subject: normalizeSubjectNameForCheatSheet(subject),
      subgroup,
      group: groupStr,
      groups,
      lecturer: lecturerStr,
      lecturers,
      roomId,
      roomShort,
      floor: roomFloor,
      building,
      buildingName
    });
  }

  return results;
}

/**
 * Parses a full rasp.rsreu.ru schedule-frame HTML page for a group, lecturer, or classroom.
 */
function parseRaspSchedulePageHtml(html, options = {}) {
  const { entityType = 'group', entityName = '', classroomToRoomMap = {}, fallbackYear = new Date().getFullYear() } = options;

  const availableWeeks = [];
  let selectedWeek = null;
  const dateSelectMatch = String(html || '').match(/<select[^>]*name="date"[^>]*>([\s\S]*?)<\/select>/i);
  if (dateSelectMatch) {
    const optRe = /<option\s+value="([^"]*)"([^>]*)>([\s\S]*?)<\/option>/gi;
    let om;
    while ((om = optRe.exec(dateSelectMatch[1])) !== null) {
      const val = om[1].trim();
      if (!val) continue;
      const rawLabel = stripTags(om[3]);
      const isSelected = /\bselected\b/i.test(om[2]);
      const isCurrent = /текущ/i.test(rawLabel);
      const weekObj = {
        value: val,
        rawLabel,
        label: formatWeekTriggerLabel(val, rawLabel),
        isSelected,
        isCurrent
      };
      availableWeeks.push(weekObj);
      if (isSelected) selectedWeek = weekObj;
    }
  }
  if (!selectedWeek && availableWeeks.length > 0) {
    selectedWeek = availableWeeks.find(w => w.isCurrent) || availableWeeks[0];
  }

  const baseYear = selectedWeek && selectedWeek.value
    ? Number(selectedWeek.value.slice(0, 4)) || fallbackYear
    : fallbackYear;
  const startMonthNum = selectedWeek && selectedWeek.value
    ? Number(selectedWeek.value.slice(5, 7)) || 0
    : 0;

  if (!html || html.includes('Расписание не найдено') || html.includes('Для просмотра расписания выберите')) {
    return { empty: true, days: [], availableWeeks, selectedWeek };
  }

  const tableMatch = html.match(/<table class="table[^"]*">([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    return { empty: true, days: [], availableWeeks, selectedWeek };
  }

  const tableHtml = tableMatch[1];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const rows = [];
  let m;
  while ((m = trRegex.exec(tableHtml)) !== null) rows.push(m[1]);
  if (rows.length < 2) {
    return { empty: true, days: [], availableWeeks, selectedWeek };
  }

  const thRegex = /<th[^>]*>([\s\S]*?)<\/th>/gi;
  const days = [];
  let thIdx = 0;
  while ((m = thRegex.exec(rows[0])) !== null) {
    if (thIdx > 0) {
      const raw = m[1];
      const dateSpan = raw.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
      const dateStr = dateSpan ? stripTags(dateSpan[1]) : '';
      const dayName = stripTags(raw.replace(/<span[^>]*>[\s\S]*?<\/span>/i, ''));

      let isoDate = '';
      const parts = dateStr.split(/\s+/);
      if (parts.length === 2 && RU_MONTHS_MAP[parts[1].toLowerCase()]) {
        const day = parts[0].padStart(2, '0');
        const month = RU_MONTHS_MAP[parts[1].toLowerCase()];
        const yr = (startMonthNum === 12 && month === '01') ? (baseYear + 1) : baseYear;
        isoDate = `${yr}-${month}-${day}`;
      }
      days.push({ date: isoDate, dateLabel: dateStr, dayName, lessons: [] });
    }
    thIdx++;
  }

  for (let r = 1; r < rows.length; r++) {
    const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const cells = [];
    while ((m = tdRegex.exec(rows[r])) !== null) cells.push(m[1]);
    if (cells.length < 2) continue;

    const timeMatches = stripTags(cells[0]).match(/\b\d{1,2}:\d{2}\b/g) || [];
    const rawTimeRange = timeMatches.length >= 2
      ? `${timeMatches[0]}–${timeMatches[1]}`
      : stripTags(cells[0]);
    const timeRange = normalizeScheduleTimeSlot(rawTimeRange);

    for (let c = 1; c < cells.length && (c - 1) < days.length; c++) {
      const cellLessons = parseScheduleCellHtml(cells[c], timeRange, {
        entityType,
        entityName,
        classroomToRoomMap
      });
      for (const lesson of cellLessons) {
        days[c - 1].lessons.push(lesson);
      }
    }
  }

  return {
    empty: false,
    days,
    availableWeeks,
    selectedWeek
  };
}

function normalizeScheduleTimeSlot(rawTime) {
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

const SUBJECT_SHORT_OVERRIDES = [
  { re: /^вычислительная\s+математика$/i, short: 'ВычМат' },
  { re: /^высшая\s+математика$/i, short: 'ВышМат' },
  { re: /^дискретная\s+математика$/i, short: 'ДискрМат' },
  { re: /^прикладная\s+математика$/i, short: 'ПриклМат' },
  { re: /^теория\s+вероятностей\s+и\s+математическая\s+статистика$/i, short: 'ТерВер' },
  { re: /^теория\s+вероятностей$/i, short: 'ТерВер' },
  { re: /^иностранный\s+язык$/i, short: 'ИнЯз' },
  { re: /^базы\s+данных$/i, short: 'БД' },
  { re: /^экономика\s+промышленности\s+и\s+управление\s+предприятием$/i, short: 'ЭПУП' },
  { re: /^интеллектуальные\s+методы\s+оптимизации$/i, short: 'ИМО' },
  { re: /^эвм\s+и\s+периферийные\s+устройства$/i, short: 'ЭВМиПУ' },
  { re: /^операционные\s+системы$/i, short: 'ОС' },
  { re: /^компьютерные\s+сети$/i, short: 'КС' },
  { re: /^сетевые\s+технологии$/i, short: 'СТ' },
  { re: /^физическая\s+культура\s+и\s+спорт$/i, short: 'Физкультура' },
  { re: /^элективные\s+дисциплины\s+по\s+физической\s+культуре\s+и\s+спорту$/i, short: 'Физкультура' },
  { re: /^безопасность\s+жизнедеятельности$/i, short: 'БЖД' },
  { re: /^учебная\s+практика$/i, short: 'УчПрак' },
  { re: /^производственная\s+практика$/i, short: 'ПроизвПрак' }
];

function normalizeSubjectNameForCheatSheet(rawSubject) {
  let s = String(rawSubject || 'Дисциплина').trim();
  const parts = s.split(/\s*(?:\/|,)\s*/).map(p => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const uniq = [];
    for (const p of parts) {
      if (!uniq.some(u => u.toLowerCase() === p.toLowerCase())) uniq.push(p);
    }
    if (uniq.length === 1) s = uniq[0];
  }
  return s;
}

function buildSubjectAbbreviation(subjectName) {
  const clean = normalizeSubjectNameForCheatSheet(subjectName);
  for (const item of SUBJECT_SHORT_OVERRIDES) {
    if (item.re.test(clean)) {
      return {
        shortName: item.short,
        fullName: clean,
        headerLabel: item.short.toLowerCase() === clean.toLowerCase()
          ? `${clean}:`
          : `${item.short} (${clean}):`
      };
    }
  }

  const stopWords = new Set(['и', 'в', 'на', 'по', 'для', 'с', 'со', 'к', 'от', 'из', 'о', 'об', 'при', 'или']);
  const words = clean.split(/[\s-]+/).map(w => w.replace(/[^А-Яа-яЁёA-Za-z0-9]/g, '')).filter(Boolean);
  const significant = words.filter(w => !stopWords.has(w.toLowerCase()));

  if (significant.length >= 2) {
    const abbr = words
      .map(w => {
        const lw = w.toLowerCase();
        if (lw === 'и') return 'и';
        if (stopWords.has(lw)) return '';
        if (w === w.toUpperCase() && w.length <= 5) return w;
        return w[0].toUpperCase();
      })
      .join('');
    if (abbr.length >= 2 && abbr.length <= 7) {
      return {
        shortName: abbr,
        fullName: clean,
        headerLabel: `${abbr} (${clean}):`
      };
    }
  }

  return {
    shortName: clean,
    fullName: clean,
    headerLabel: `${clean}:`
  };
}

function formatLecturerCheatSheetTitle(lectShort, meta = {}) {
  const fullFio = String(meta.fullFio || meta.fullName || '').trim();
  let pos = String(meta.positionShort || '').trim();
  let deg = String(meta.degreeShort || '').trim();

  if (!pos) {
    const prefixMatch = String(lectShort || '').match(/^(проф\.|доц\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)/i);
    if (prefixMatch) pos = prefixMatch[1].replace(/\s+/g, ' ').trim();
  }
  const regaliaSource = String(meta.metaLine || meta.regalia || '').trim();
  if (!deg && regaliaSource) {
    const degMatch = regaliaSource.match(/(?:^|[\s,;])((?:д|к)\.[а-яё.-]+н\.)/i);
    if (degMatch) deg = degMatch[1].trim();
  }
  if (!pos && regaliaSource) {
    const posMatch = regaliaSource.match(/(?:^|[\s,;])(проф\.|доц\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)/i);
    if (posMatch) pos = posMatch[1].replace(/\s+/g, ' ').trim();
  }

  const fioPart = fullFio || String(lectShort || '').replace(/^(проф\.|доц\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*/i, '').trim();
  return [pos, deg, fioPart].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Builds a structured "Шпаргалка" (Cheat Sheet) grouped by discipline/subject.
 * Each subject entry contains its short abbreviation, full name, headerLabel,
 * and rows pairing lesson types (Лек., Упр., Лаб.) with full lecturer titles.
 */
function buildGroupCheatSheet(days, resolveLecturerMeta) {
  const bySubject = new Map();
  const TYPE_ORDER = ['Лек.', 'Упр.', 'Лаб.', 'Конс.', 'Зач.', 'Экз.'];

  for (const day of (days || [])) {
    for (const lesson of (day.lessons || [])) {
      const rawLecturers = Array.isArray(lesson.lecturers) && lesson.lecturers.length > 0
        ? lesson.lecturers
        : (lesson.lecturer ? lesson.lecturer.split(',').map(s => s.trim()).filter(Boolean) : []);
      if (rawLecturers.length === 0) continue;

      const cleanSubj = normalizeSubjectNameForCheatSheet(lesson.subject || 'Дисциплина');
      const subjKey = cleanSubj.toLowerCase();
      if (!bySubject.has(subjKey)) {
        bySubject.set(subjKey, {
          subject: cleanSubj,
          shortSubject: cleanSubj,
          headerLabel: cleanSubj,
          typeToLecturers: new Map()
        });
      }

      const subjEntry = bySubject.get(subjKey);
      const lType = String(lesson.type || 'Занятие').trim();
      if (!subjEntry.typeToLecturers.has(lType)) {
        subjEntry.typeToLecturers.set(lType, new Map());
      }
      const lectMap = subjEntry.typeToLecturers.get(lType);

      for (const lectShort of rawLecturers) {
        if (!lectShort) continue;
        if (!lectMap.has(lectShort)) {
          const meta = typeof resolveLecturerMeta === 'function' ? (resolveLecturerMeta(lectShort) || {}) : {};
          const fullFio = meta.fullFio || meta.fullName || lectShort;
          const displayTitle = formatLecturerCheatSheetTitle(lectShort, meta);
          lectMap.set(lectShort, {
            shortName: lectShort,
            fullFio,
            displayTitle,
            metaLine: meta.metaLine || meta.regalia || '',
            department: meta.department || ''
          });
        }
      }
    }
  }

  const list = [];
  for (const subjEntry of bySubject.values()) {
    const orderedTypes = Array.from(subjEntry.typeToLecturers.keys()).sort((a, b) => {
      const ia = TYPE_ORDER.indexOf(a);
      const ib = TYPE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'ru');
    });

    // Merge lesson types that share the exact same set of lecturers for this subject
    const mergedRows = [];
    for (const lType of orderedTypes) {
      const lecturersArr = Array.from(subjEntry.typeToLecturers.get(lType).values());
      const sig = lecturersArr.map(l => l.shortName).sort().join('|');
      const existingRow = mergedRows.find(r => r._sig === sig);
      if (existingRow) {
        if (!existingRow.types.includes(lType)) existingRow.types.push(lType);
      } else {
        mergedRows.push({
          _sig: sig,
          types: [lType],
          lecturers: lecturersArr,
          text: lecturersArr.map(l => l.displayTitle).join(' и ')
        });
      }
    }

    const allLecturersMap = new Map();
    for (const r of mergedRows) {
      delete r._sig;
      for (const l of r.lecturers) {
        if (!allLecturersMap.has(l.shortName)) allLecturersMap.set(l.shortName, l);
      }
    }
    const allLecturers = Array.from(allLecturersMap.values());

    list.push({
      subject: subjEntry.subject,
      shortSubject: subjEntry.shortSubject,
      headerLabel: subjEntry.headerLabel,
      rows: mergedRows,
      lecturers: allLecturers,
      // Backward-compatible summary fields
      fullFio: allLecturers.map(l => l.fullFio).join(', '),
      shortName: allLecturers.map(l => l.shortName).join(', '),
      disciplines: [{
        subject: subjEntry.subject,
        types: orderedTypes
      }]
    });
  }

  list.sort((a, b) => a.subject.localeCompare(b.subject, 'ru'));
  return list;
}

/**
 * Computes the map pan delta (in layer pixels) required when changing rotation angle
 * from oldAngleDeg to newAngleDeg so that the map point currently under the camera pivot
 * (pivotX, pivotY) remains completely stationary on screen (Yandex Maps camera-axis style).
 */
function computeCameraPivotRotationOffset({ pivotX, pivotY, centerX, centerY, oldAngleDeg, newAngleDeg }) {
  const vx = (Number(pivotX) || 0) - (Number(centerX) || 0);
  const vy = (Number(pivotY) || 0) - (Number(centerY) || 0);
  const dRad = ((Number(newAngleDeg) || 0) - (Number(oldAngleDeg) || 0)) * (Math.PI / 180);
  if (Math.abs(dRad) < 1e-7) return { shiftX: 0, shiftY: 0 };
  const cos = Math.cos(dRad);
  const sin = Math.sin(dRad);
  const rvx = vx * cos - vy * sin;
  const rvy = vx * sin + vy * cos;
  return {
    shiftX: rvx - vx,
    shiftY: rvy - vy
  };
}

/**
 * Consolidates multiple lesson entries occurring in the exact same time slot
 * (e.g. subgroup 1 and subgroup 2, or multi-lecturer splits) into a single merged lesson
 * so that notifications are never duplicated and {{lecturer}} contains all lecturers.
 */
function consolidateSameSlotLessons(rawLessons = []) {
  if (!Array.isArray(rawLessons) || rawLessons.length === 0) return [];
  const byTime = new Map();

  for (const l of rawLessons) {
    if (!l) continue;
    const timeKey = String(l.time || '').trim();
    if (!timeKey) continue;
    if (!byTime.has(timeKey)) byTime.set(timeKey, []);
    byTime.get(timeKey).push(l);
  }

  const consolidated = [];
  for (const [time, groupLessons] of byTime.entries()) {
    const first = groupLessons[0];
    const types = [];
    const subjects = [];
    const subgroups = [];
    const lecturerEntries = [];
    const allLecturersRaw = [];
    const roomEntries = [];
    const groupsList = [];

    const hasDistinctSubgroups = groupLessons.length > 1 && groupLessons.some(item => item.subgroup);

    for (const item of groupLessons) {
      const t = String(item.type || '').trim();
      if (t && !types.includes(t)) types.push(t);

      const cleanSubj = normalizeSubjectNameForCheatSheet(item.subject || '');
      if (cleanSubj && !subjects.some(s => s.toLowerCase() === cleanSubj.toLowerCase())) {
        subjects.push(cleanSubj);
      }

      const sg = String(item.subgroup || '').trim();
      if (sg && !subgroups.includes(sg)) subgroups.push(sg);

      const itemLects = Array.isArray(item.lecturers) && item.lecturers.length > 0
        ? item.lecturers.map(x => String(x || '').trim()).filter(Boolean)
        : String(item.lecturer || '').split(',').map(x => x.trim()).filter(Boolean);

      for (const lk of itemLects) {
        if (!allLecturersRaw.includes(lk)) allLecturersRaw.push(lk);
      }

      if (itemLects.length > 0) {
        const joinedItemLect = itemLects.join(', ');
        const formattedLect = (hasDistinctSubgroups && sg) ? `${joinedItemLect} (${sg})` : joinedItemLect;
        if (!lecturerEntries.includes(formattedLect)) lecturerEntries.push(formattedLect);
      }

      const rShort = String(item.roomShort || '').trim();
      const bldCode = String(item.building || 'C').trim().toUpperCase();
      const rWithBld = (rShort && bldCode && bldCode !== 'C' && !rShort.endsWith(` ${bldCode}`))
        ? `${rShort} (${bldCode})`
        : rShort;
      if (rWithBld) {
        const formattedRoom = (hasDistinctSubgroups && sg && groupLessons.some(other => other.roomShort !== item.roomShort))
          ? `${rWithBld} (${sg})`
          : rWithBld;
        if (!roomEntries.includes(formattedRoom)) roomEntries.push(formattedRoom);
      }

      const gStr = String(item.group || '').replace(/\s*(?:п\.?\s*г\.?\s*\d+|\d+\s*п\.?\s*г\.?)$/i, '').trim();
      if (gStr && !groupsList.includes(gStr)) groupsList.push(gStr);
    }

    consolidated.push({
      time,
      type: types.join('/') || first.type || '',
      subject: subjects.join(' / ') || normalizeSubjectNameForCheatSheet(first.subject || ''),
      subgroup: subgroups.length === 1 ? subgroups[0] : (subgroups.length > 1 ? subgroups.join(', ') : ''),
      roomId: first.roomId || null,
      roomShort: roomEntries.join(', ') || first.roomShort || '',
      floor: first.floor !== undefined ? first.floor : null,
      building: first.building || 'C',
      buildingName: first.buildingName || 'Главный корпус',
      group: groupsList.join(', ') || first.group || '',
      groups: Array.isArray(first.groups) ? first.groups : groupsList,
      lecturer: lecturerEntries.join(', ') || allLecturersRaw.join(', '),
      lecturers: allLecturersRaw
    });
  }

  return consolidated;
}

function resolveUserNotificationFlags(user) {
  const legacy = !user || user.notificationsEnabled !== false;
  const lessonRemindersEnabled = (user && user.lessonRemindersEnabled !== undefined)
    ? Boolean(user.lessonRemindersEnabled)
    : legacy;
  const nextDayRemindersEnabled = (user && user.nextDayRemindersEnabled !== undefined)
    ? Boolean(user.nextDayRemindersEnabled)
    : legacy;
  return {
    lessonRemindersEnabled,
    nextDayRemindersEnabled,
    notificationsEnabled: lessonRemindersEnabled || nextDayRemindersEnabled
  };
}

/**
 * Finds upcoming lessons starting within [minLead, maxLead] minutes (default 1..15 min)
 * for a Telegram-subscribed user. When days carry ISO dates and strictDateMatch is enabled,
 * refuses to match a different week by weekday name alone (preventing parity mismatches).
 */
function findUpcomingLessonRemindersForUser({
  user,
  days = [],
  todayISO = '',
  todayDayName = '',
  nowMin = 0,
  minLead = 1,
  maxLead = 15,
  strictDateMatch = true
}) {
  if (!user || !user.telegramId || !user.targetName) return [];
  if (!resolveUserNotificationFlags(user).lessonRemindersEnabled) return [];
  if (!Array.isArray(days) || days.length === 0) return [];

  const hasExplicitDates = days.some(d => d && Boolean(d.date));
  let todayDay = todayISO ? days.find(d => d && d.date === todayISO) : null;
  if (!todayDay && todayDayName && (!strictDateMatch || !todayISO || !hasExplicitDates)) {
    const normTarget = String(todayDayName).trim().toLowerCase();
    todayDay = days.find(d => d && String(d.dayName || '').trim().toLowerCase() === normTarget);
  }
  if (!todayDay || !Array.isArray(todayDay.lessons) || todayDay.lessons.length === 0) return [];

  const notifiedSet = new Set(Array.isArray(user.notifiedSlots) ? user.notifiedSlots : []);
  if (user.lastNotifiedSlot) notifiedSet.add(user.lastNotifiedSlot);

  const dayKey = todayISO || todayDay.date || todayDayName;
  const mergedLessons = consolidateSameSlotLessons(todayDay.lessons);

  const results = [];
  for (const lesson of mergedLessons) {
    const m = String(lesson.time || '').match(/^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (!m) continue;
    const startMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    const diffMin = startMin - nowMin;
    if (diffMin >= minLead && diffMin <= maxLead) {
      const slotKey = `${dayKey}|${startMin}`;
      const legacyPrefix = `${dayKey}|${lesson.time}|`;
      const alreadyNotified = notifiedSet.has(slotKey) ||
        Array.from(notifiedSet).some(k => String(k).startsWith(legacyPrefix));
      if (alreadyNotified) continue;
      notifiedSet.add(slotKey);
      results.push({
        slotKey,
        minutesLeft: diffMin,
        lesson: {
          time: lesson.time,
          type: lesson.type || '',
          subject: lesson.subject || '',
          subgroup: lesson.subgroup || '',
          roomId: lesson.roomId || null,
          roomShort: lesson.roomShort || '',
          floor: lesson.floor,
          building: lesson.building || 'C',
          buildingName: lesson.buildingName || 'Главный корпус',
          group: lesson.group || '',
          lecturer: lesson.lecturer || (Array.isArray(lesson.lecturers) ? lesson.lecturers.join(', ') : ''),
          lecturers: Array.isArray(lesson.lecturers) ? lesson.lecturers : []
        }
      });
    }
  }
  return results;
}

/**
 * Builds a day-before (evening) reminder payload for tomorrow's classes if the user has classes
 * tomorrow and has not yet been notified for that date.
 */
function findNextDayScheduleReminderForUser({
  user,
  days = [],
  tomorrowISO = '',
  tomorrowDayName = '',
  strictDateMatch = true
}) {
  if (!user || !user.telegramId || !user.targetName) return null;
  if (!resolveUserNotificationFlags(user).nextDayRemindersEnabled) return null;
  if (!Array.isArray(days) || days.length === 0) return null;

  const hasExplicitDates = days.some(d => d && Boolean(d.date));
  let tomorrowDay = tomorrowISO ? days.find(d => d && d.date === tomorrowISO) : null;
  if (!tomorrowDay && tomorrowDayName && (!strictDateMatch || !tomorrowISO || !hasExplicitDates)) {
    const normTarget = String(tomorrowDayName).trim().toLowerCase();
    tomorrowDay = days.find(d => d && String(d.dayName || '').trim().toLowerCase() === normTarget);
  }
  if (!tomorrowDay || !Array.isArray(tomorrowDay.lessons) || tomorrowDay.lessons.length === 0) return null;

  const dayKey = tomorrowISO || tomorrowDay.date || tomorrowDayName;
  const slotKey = `nextday|${dayKey}`;
  const notifiedSet = new Set(Array.isArray(user.notifiedSlots) ? user.notifiedSlots : []);
  if (user.lastNotifiedSlot) notifiedSet.add(user.lastNotifiedSlot);
  if (notifiedSet.has(slotKey)) return null;

  const mergedLessons = consolidateSameSlotLessons(tomorrowDay.lessons);
  if (mergedLessons.length === 0) return null;

  mergedLessons.sort((a, b) => {
    const ma = String(a.time || '').match(/^(\d{1,2}):(\d{2})/);
    const mb = String(b.time || '').match(/^(\d{1,2}):(\d{2})/);
    const sa = ma ? parseInt(ma[1], 10) * 60 + parseInt(ma[2], 10) : 0;
    const sb = mb ? parseInt(mb[1], 10) * 60 + parseInt(mb[2], 10) : 0;
    return sa - sb;
  });

  return {
    slotKey,
    date: dayKey,
    dateLabel: tomorrowDay.dateLabel || dayKey,
    dayName: tomorrowDay.dayName || tomorrowDayName || 'Завтра',
    lessons: mergedLessons
  };
}

/**
 * Detects user conversational tone for mood-aware "ИИ'шка" responses.
 * Returns 'rude' | 'friendly' | 'neutral'.
 */
function detectUserTone(message) {
  const q = String(message || '').toLowerCase().trim();
  if (!q) return 'neutral';

  const rudePatterns = [
    /(?:^|[^а-яёa-z0-9])(туп(ой|ая|ое|ые|ица)|идиот|дурак|дура|дебил|кретин|бесполезн|отстой|хрень|фигн|херн|говн|дерьм|урод|бесишь|достал|заткнись|тормоз|лох|чмо|мусор|помойк|кривой|убог)/i,
    /(ничего не (знаешь|умеешь|можешь)|толку от тебя|ты вообще работаешь|че за бред|что за бред|какого черта|какого фига)/i
  ];
  for (const re of rudePatterns) {
    if (re.test(q)) return 'rude';
  }

  const friendlyPatterns = [
    /(?:^|[^а-яёa-z0-9])(привет|здравствуй|добр(ый|ое|ого)|хай|хелло|салют|спасибо|благодарю|пасиб|сяп|пожалуйста|красавчик|молодец|супер|отлично|круто|лучший|умница|как дела|как жизнь|как ты)(?:$|[^а-яёa-z0-9])/i
  ];
  for (const re of friendlyPatterns) {
    if (re.test(q)) return 'friendly';
  }

  return 'neutral';
}

/**
 * Snaps an indoor (rawX, rawY) SVG coordinate to the nearest corridor segment or node
 * on the given building and floor (Map-Matching).
 */
function snapPointToGraphCorridor(graph, building, floor, rawX, rawY, maxSnapDist = 350) {
  const nodeMap = normalizeGraphNodes(graph);
  const bCode = String(building || 'C');
  const floorNum = Number(floor);
  const floorNodes = Object.values(nodeMap).filter(
    n => String(n.building || 'C') === bCode && Number(n.floor) === floorNum
  );
  if (floorNodes.length === 0) {
    return { x: rawX, y: rawY, nearestNodeId: null, dist: 0, snapped: false };
  }

  let bestX = rawX;
  let bestY = rawY;
  let bestDist = Infinity;
  let nearestNodeId = null;

  for (const n of floorNodes) {
    const d = Math.hypot((n.x || 0) - rawX, (n.y || 0) - rawY);
    if (d < bestDist) {
      bestDist = d;
      bestX = n.x;
      bestY = n.y;
      nearestNodeId = n.id;
    }
  }

  const edges = Array.isArray(graph && graph.edges) ? graph.edges : [];
  for (const e of edges) {
    const a = nodeMap[e.from];
    const b = nodeMap[e.to];
    if (!a || !b) continue;
    if (String(a.building || 'C') !== bCode || String(b.building || 'C') !== bCode) continue;
    if (Number(a.floor) !== floorNum || Number(b.floor) !== floorNum) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((rawX - a.x) * dx + (rawY - a.y) * dy) / lenSq));
    const projX = a.x + t * dx;
    const projY = a.y + t * dy;
    const d = Math.hypot(projX - rawX, projY - rawY);
    if (d < bestDist) {
      bestDist = d;
      bestX = Math.round(projX);
      bestY = Math.round(projY);
      const dA = Math.hypot(a.x - projX, a.y - projY);
      const dB = Math.hypot(b.x - projX, b.y - projY);
      nearestNodeId = dA <= dB ? a.id : b.id;
    }
  }

  if (bestDist <= maxSnapDist) {
    return {
      x: Math.round(bestX),
      y: Math.round(bestY),
      nearestNodeId,
      dist: Math.round(bestDist),
      snapped: true
    };
  }

  return {
    x: Math.round(rawX),
    y: Math.round(rawY),
    nearestNodeId,
    dist: Math.round(bestDist),
    snapped: false
  };
}

/**
 * Normalizes a room query like "ауд. 50", "кабинет 050", "116a" into canonical lookup variants.
 */
function normalizeRoomCodeQuery(rawQuery) {
  let clean = String(rawQuery || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(?:^|\s)(?:аудитория|ауд\.?|кабинет|каб\.?|комната|ком\.?|номер|№)(?=\s|\d|$)/gi, ' ')
    .replace(/[?!.,;:()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Map Latin lookalike suffixes used in room codes (a/b/v/g -> а/б/в/г)
  clean = clean.replace(/(\d)([abcekmoptx])/gi, (_, d, ch) => {
    const map = { a: 'а', b: 'в', c: 'с', e: 'е', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х' };
    return `${d}${map[ch.toLowerCase()] || ch}`;
  });

  const variants = [];
  if (clean) variants.push(clean);

  // If pure 1-2 digits or digits + letter (e.g., "50", "50а", "050"), generate zero-padded & stripped variants
  const numMatch = clean.match(/^(0*)(\d{1,3})([а-я]?)$/i);
  if (numMatch) {
    const [, zeros, digits, suffix] = numMatch;
    const bare = `${digits}${suffix}`;
    if (!variants.includes(bare)) variants.push(bare);
    if (digits.length <= 2) {
      const padded3 = `${digits.padStart(3, '0')}${suffix}`;
      if (!variants.includes(padded3)) variants.push(padded3);
    }
    if (zeros && !variants.includes(`${zeros}${digits}${suffix}`)) {
      variants.push(`${zeros}${digits}${suffix}`);
    }
  }

  return { clean, variants };
}

/**
 * Smart room disambiguator: distinguishes exact normalized room hits from ambiguous partial matches.
 */
function smartFindRooms(roomsMeta, query, limit = 8) {
  const { clean, variants } = normalizeRoomCodeQuery(query);
  if (!clean || !roomsMeta) return { exact: [], candidates: [], ambiguous: false };

  const exact = [];
  const exactIds = new Set();

  for (const [id, meta] of Object.entries(roomsMeta)) {
    if (!meta || meta.type === 'stairs') continue;
    const shortRaw = String(meta.shortName || '').toLowerCase().replace(/ё/g, 'е').trim();
    const shortNoZero = shortRaw.replace(/^0+(?=\d)/, '');
    const nameLower = String(meta.name || '').toLowerCase().replace(/ё/g, 'е').trim();

    if (variants.some(v => v === shortRaw || v === shortNoZero || v === nameLower)) {
      exact.push({ id, meta, score: 300 });
      exactIds.add(id);
    }
  }

  const baseSearch = searchRoomsInMeta(roomsMeta, clean, limit + 4);
  const candidates = [...exact];
  for (const hit of baseSearch) {
    if (!exactIds.has(hit.id) && candidates.length < limit) {
      candidates.push(hit);
    }
  }

  // If query is short digits with no exact match and hits multiple classrooms, OR matches >1 distinct rooms equally -> ambiguous
  const isBareNumber = /^\d{1,3}[а-я]?$/i.test(clean);
  const classroomHits = candidates.filter(c => c.meta && (c.meta.classroom || c.meta.type === 'room'));
  const ambiguous = exact.length > 1 || (exact.length === 0 && isBareNumber && classroomHits.length >= 2);

  return {
    exact,
    candidates: candidates.slice(0, limit),
    ambiguous
  };
}

/**
 * Searches customFacts + siteGuide markdown sections from the Admin Knowledge Base.
 */
function searchKnowledgeBase(kb, query, limit = 4) {
  if (!kb || typeof kb !== 'object') return [];
  const stopWords = new Set(['как', 'что', 'где', 'когда', 'почему', 'зачем', 'можно', 'ли', 'есть', 'на', 'в', 'по', 'для', 'от', 'до', 'и', 'или', 'на', 'сайте', 'тут', 'здесь', 'мне', 'расскажи', 'подскажи']);
  const tokens = tokenizeText(query).filter(t => t.length >= 2 && !stopWords.has(t));
  if (tokens.length === 0) return [];

  const results = [];

  // 1. Custom Admin Facts (higher priority when matched)
  const facts = Array.isArray(kb.customFacts) ? kb.customFacts : [];
  for (const fact of facts) {
    const rawAns = fact ? (fact.answer ?? fact.content ?? '') : '';
    if (!fact || (!fact.title && !rawAns)) continue;
    const kwList = Array.isArray(fact.keywords)
      ? fact.keywords
      : String(fact.keywords || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
    const hayTitle = String(fact.title || '').toLowerCase().replace(/ё/g, 'е');
    const hayKw = kwList.join(' ').toLowerCase().replace(/ё/g, 'е');
    const hayAns = String(rawAns).toLowerCase().replace(/ё/g, 'е');
    const hayWords = tokenizeText(`${hayTitle} ${hayKw} ${hayAns}`);

    let score = 0;
    for (const t of tokens) {
      const stem = t.length > 4 ? t.slice(0, -1) : t;
      if (kwList.some(k => k.toLowerCase().replace(/ё/g, 'е') === t)) score += 90;
      else if (hayKw.includes(t) || (stem.length >= 3 && hayKw.includes(stem))) score += 60;
      else if (hayTitle.includes(t) || (stem.length >= 3 && hayTitle.includes(stem))) score += 50;
      else if (hayWords.some(w => w === t || (stem.length >= 4 && w.startsWith(stem)))) score += 25;
    }

    if (score >= 45) {
      results.push({
        source: 'custom_fact',
        id: fact.id || fact.title,
        title: fact.title || 'Справка',
        excerpt: String(rawAns).trim(),
        score
      });
    }
  }

  // 2. Site Guide Sections (split by ## or ### headings)
  const guideText = String(kb.siteGuide || '').trim();
  if (guideText) {
    const sections = guideText.split(/\n(?=#{2,3}\s+)/g).map(s => s.trim()).filter(Boolean);
    for (const sec of sections) {
      const lines = sec.split('\n');
      const heading = lines[0].replace(/^#{1,4}\s+/, '').trim();
      const body = lines.slice(1).join('\n').trim();
      if (!body) continue;

      const headNorm = heading.toLowerCase().replace(/ё/g, 'е');
      const bodyNorm = body.toLowerCase().replace(/ё/g, 'е');
      const words = tokenizeText(`${headNorm} ${bodyNorm}`);

      let score = 0;
      for (const t of tokens) {
        const stem = t.length > 4 ? t.slice(0, -1) : t;
        if (headNorm.includes(t) || (stem.length >= 3 && headNorm.includes(stem))) score += 55;
        else if (words.some(w => w === t || (stem.length >= 4 && w.startsWith(stem)))) score += 22;
      }

      if (score >= 40) {
        results.push({
          source: 'site_guide',
          id: heading,
          title: heading,
          excerpt: body.slice(0, 700),
          score
        });
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

/**
 * Finds common free bell slots (windows) between two entities across days of the week.
 */
function computeCommonWindowsFromDays(daysA = [], daysB = [], bellSlots = [], dayFilter = null) {
  const slots = Array.isArray(bellSlots) && bellSlots.length > 0
    ? bellSlots.slice(0, 6) // standard daytime pairs 1..6 (08:10..18:40)
    : [
        { num: 1, start: '08:10', end: '09:45' },
        { num: 2, start: '09:55', end: '11:30' },
        { num: 3, start: '11:40', end: '13:15' },
        { num: 4, start: '13:35', end: '15:10' },
        { num: 5, start: '15:20', end: '16:55' },
        { num: 6, start: '17:05', end: '18:40' }
      ];

  const byDayNameB = new Map();
  for (const d of (daysB || [])) {
    if (!d) continue;
    const k = String(d.dayName || d.date || '').toLowerCase();
    if (k) byDayNameB.set(k, d);
  }

  const slotKeyOf = (timeStr) => {
    const m = String(timeStr || '').match(/^(\d{1,2}:\d{2})/);
    return m ? m[1].padStart(5, '0') : '';
  };

  const results = [];
  for (const dA of (daysA || [])) {
    if (!dA) continue;
    const dayName = String(dA.dayName || '');
    if (dayFilter && dayName.toLowerCase() !== String(dayFilter).toLowerCase()) continue;
    if (dayName.toLowerCase() === 'воскресенье') continue;

    const dB = byDayNameB.get(dayName.toLowerCase()) || { lessons: [] };
    const lessonsA = Array.isArray(dA.lessons) ? dA.lessons : [];
    const lessonsB = Array.isArray(dB.lessons) ? dB.lessons : [];

    // Consider campus window between min/max active campus day if at least one has classes that day
    if (lessonsA.length === 0 && lessonsB.length === 0) continue;

    const busyA = new Set(lessonsA.map(l => slotKeyOf(l.time)).filter(Boolean));
    const busyB = new Set(lessonsB.map(l => slotKeyOf(l.time)).filter(Boolean));

    // Only consider windows during the span when people are actually on campus or all standard pairs if needed
    const occupiedNums = slots
      .filter(s => busyA.has(s.start) || busyB.has(s.start))
      .map(s => s.num);
    const minNum = occupiedNums.length ? Math.max(1, Math.min(...occupiedNums)) : 1;
    const maxNum = occupiedNums.length ? Math.min(6, Math.max(...occupiedNums)) : 5;

    const commonSlots = [];
    for (const s of slots) {
      if (s.num < minNum || s.num > maxNum) continue;
      if (!busyA.has(s.start) && !busyB.has(s.start)) {
        commonSlots.push({
          pairNum: s.num,
          time: `${s.start}–${s.end}`
        });
      }
    }

    // Also detect shared end/after-classes time if both end earlier than pair 6
    const maxA = Math.max(0, ...slots.filter(s => busyA.has(s.start)).map(s => s.num));
    const maxB = Math.max(0, ...slots.filter(s => busyB.has(s.start)).map(s => s.num));
    const bothFreeAfterNum = Math.max(maxA, maxB);
    const bothFreeAfterTime = bothFreeAfterNum > 0 && bothFreeAfterNum < 6
      ? (slots.find(s => s.num === bothFreeAfterNum)?.end || '')
      : '';

    results.push({
      date: dA.date || '',
      dayName,
      lessonsCountA: lessonsA.length,
      lessonsCountB: lessonsB.length,
      commonSlots,
      bothFreeAfterTime
    });
  }

  return results;
}

/**
 * Evaluates whether a student can grab food at a buffet during the remaining break.
 */
function evaluateMealFeasibility({
  breakRemainingMin = 0,
  roundTripWalkMin = 4,
  queueBufferMin = 8,
  targetCanteenName = 'Буфет'
}) {
  const remaining = Math.max(0, Math.round(Number(breakRemainingMin) || 0));
  const walkMin = Math.max(1, Math.round(Number(roundTripWalkMin) || 1));
  const neededMin = walkMin + Math.max(4, Math.round(Number(queueBufferMin) || 8));
  const marginMin = remaining - neededMin;

  let verdict = 'unlikely';
  let verdictLabel = 'Не успеть';
  if (marginMin >= 4) {
    verdict = 'fits';
    verdictLabel = 'Успеешь спокойно';
  } else if (marginMin >= -2) {
    verdict = 'tight';
    verdictLabel = 'Впритык';
  }

  return {
    verdict,
    verdictLabel,
    breakRemainingMin: remaining,
    roundTripWalkMin: walkMin,
    queueBufferMin,
    neededMin,
    marginMin,
    targetCanteenName
  };
}

module.exports = {
  generateNextNodeId,
  dijkstra,
  distanceBetween,
  computeRouteLength,
  computeRouteMetrics,
  computeTurn,
  searchRoomsInMeta,
  findBestRooms,
  normalizeRoomCodeQuery,
  smartFindRooms,
  searchKnowledgeBase,
  computeCommonWindowsFromDays,
  evaluateMealFeasibility,
  levenshtein,
  extractGroupTokens,
  formatWeekTriggerLabel,
  normalizeLessonType,
  normalizeScheduleTimeSlot,
  normalizeSubjectNameForCheatSheet,
  parseScheduleCellHtml,
  parseRaspSchedulePageHtml,
  buildGroupCheatSheet,
  computeCameraPivotRotationOffset,
  consolidateSameSlotLessons,
  resolveUserNotificationFlags,
  findUpcomingLessonRemindersForUser,
  findNextDayScheduleReminderForUser,
  detectUserTone,
  snapPointToGraphCorridor
};
