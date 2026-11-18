// ================ КОНФИГ ================

const BUILDINGS = {
  C: {
    name: 'Главный корпус',
    floors: {
      0: 'data/floor0.svg?v=1.5.6',
      1: 'data/floor1.svg?v=1.5.6',
      2: 'data/floor2.svg?v=1.5.6',
      3: 'data/floor3.svg?v=1.5.6',
      4: 'data/floor4.svg?v=1.5.6'
    }
  }
};

const BREAKS = {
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

const LESSON_TYPES = {
  'Лек.':  { cls: 'lec',  icon: 'mdi-book-open-page-variant' },
  'Лаб.':  { cls: 'lab',  icon: 'mdi-microscope' },
  'Упр.':  { cls: 'pr',   icon: 'mdi-function-variant' },
  'Конс.': { cls: 'cons', icon: 'mdi-comment-question-outline' },
  'Зач.':  { cls: 'zach', icon: 'mdi-check-decagram-outline' },
  'Экз.':  { cls: 'exam', icon: 'mdi-school-outline' }
};

function normalizeClientLessonType(rawType) {
  const s = String(rawType || '').trim();
  if (!s) return '';
  if (/^конс/i.test(s)) return 'Конс.';
  if (/^зач/i.test(s)) return 'Зач.';
  if (/^экз/i.test(s)) return 'Экз.';
  if (/^лек/i.test(s)) return 'Лек.';
  if (/^(?:упр|прак|сем)/i.test(s)) return 'Упр.';
  if (/^лаб/i.test(s)) return 'Лаб.';
  return s;
}

const MONTH_NAMES = ['января','февраля','марта','апреля','мая','июня',
                     'июля','августа','сентября','октября','ноября','декабря'];

const DAY_GENITIVE = {
  'Понедельник': 'понедельника',
  'Вторник':     'вторника',
  'Среда':       'среды',
  'Четверг':     'четверга',
  'Пятница':     'пятницы',
  'Суббота':     'субботы',
  'Воскресенье': 'воскресенья'
};

const FACULTY_FULL_NAMES = {
  'ФРТ': 'Факультет радиотехники и телекоммуникаций',
  'ФЭ': 'Факультет электроники',
  'ФАИТУ': 'Факультет автоматики и информационных технологий в управлении',
  'ФВТ': 'Факультет вычислительной техники',
  'ИЭФ': 'Инженерно-экономический факультет',
  'ОА': 'Отдел аспирантуры',
  'ИДО': 'Институт дополнительного образования'
};

function formatFacultyFullName(fac) {
  const raw = String(fac || '').trim();
  if (!raw) return '';
  return FACULTY_FULL_NAMES[raw] || FACULTY_FULL_NAMES[raw.toUpperCase()] || raw;
}

const SEARCH_CATEGORY_RULES = [
  {
    triggers: ['столовая', 'столовка', 'буфет', 'поесть', 'еда', 'перекус', 'обед', 'кафе', 'кофе', 'кофейня', 'питание'],
    types: ['buffet'],
    keywords: ['буфет', 'столовая', 'кофейня', 'кофе-поинт']
  },
  {
    triggers: ['спорт', 'спортзал', 'спортивный', 'стадион', 'физра', 'физкультура', 'самбо', 'атлетика', 'тренажерный'],
    types: ['gym'],
    keywords: ['спортзал', 'спортивный', 'самбо', 'атлетик', 'стадион']
  },
  {
    triggers: ['туалет', 'wc', 'санузел', 'уборная', 'тубзик'],
    types: ['wc'],
    keywords: ['туалет', 'санузел']
  },
  {
    triggers: ['гардероб', 'раздевалка', 'вешалка', 'куртка', 'одежда'],
    types: ['wardrobe'],
    keywords: ['гардероб']
  },
  {
    triggers: ['медпункт', 'врач', 'медик', 'здравпункт', 'аптечка'],
    types: ['medical'],
    keywords: ['медпункт', 'медицинск']
  },
  {
    triggers: ['деканат', 'деконат', 'деканаты'],
    types: [],
    keywords: ['деканат']
  },
  {
    triggers: ['вход', 'выход', 'вахта', 'турникет', 'главный вход'],
    types: ['entrance'],
    keywords: ['вход', 'выход']
  },
  {
    triggers: ['музей'],
    types: ['museum'],
    keywords: ['музей']
  }
];

const QUICK_TAGS = [
  { label: '📅 Группы и преподаватели', action: 'directory' },
  { label: '🍽 Столовая и буфет', query: 'столовая' },
  { label: '🏃 Спортзал',         query: 'спорт' },
  { label: '🚻 Туалет',           query: 'туалет' },
  { label: '🎓 Деканаты',         query: 'деканат' },
  { label: '🧥 Гардероб',         query: 'гардероб' },
  { label: '⚕️ Медпункт',         query: 'медпункт' }
];

const AI_QUICK_PROMPT_GROUPS = [
  {
    title: 'Пары и время',
    items: [
      'Какие пары у меня сегодня?',
      'Сколько времени до конца пары?',
      'Успею ли я поесть до следующей пары?',
      'Расписание звонков'
    ]
  },
  {
    title: 'Аудитории и корпус',
    items: [
      'Какие аудитории сейчас свободны?',
      'Где аудитории с розетками и Wi-Fi?',
      'Выдели деканаты на карте',
      'Выдели кафедры на карте'
    ]
  },
  {
    title: 'Еда и сервисы рядом',
    items: [
      'Где ближайшая столовая?',
      'Туалеты на этом этаже',
      'Где находится гардероб?',
      'Где медпункт?'
    ]
  },
  {
    title: 'Преподаватели и справка',
    items: [
      'Где сейчас Скворцов?',
      'Расписание группы 445 на этой неделе',
      'Как пользоваться сайтом?',
      'Как работает 2.5D маршрут?'
    ]
  }
];

const AI_QUICK_PROMPTS = [
  'Какие аудитории сейчас свободны?',
  'Успею ли я поесть до следующей пары?',
  'Где сейчас Скворцов?',
  'Расписание группы 445 на этой неделе',
  'Где аудитории с розетками и Wi-Fi?',
  'Туалеты на этом этаже',
  'Как пользоваться сайтом?',
  ...AI_QUICK_PROMPT_GROUPS.flatMap(g => g.items)
].filter((item, idx, arr) => arr.indexOf(item) === idx);

// ================ TELEGRAM ================

const tg = window.Telegram?.WebApp;
let telegramUser = null;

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

function initTelegram() {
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
    telegramUser = tg.initDataUnsafe?.user || null;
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

function haptic(type = 'light') {
  if (!tg || !tg.initData || typeof tg.isVersionAtLeast !== 'function' || !tg.isVersionAtLeast('6.1')) return;
  if (tg.HapticFeedback) {
    try {
      if (type === 'light') tg.HapticFeedback.impactOccurred('light');
      else if (type === 'success') tg.HapticFeedback.notificationOccurred('success');
      else if (type === 'error') tg.HapticFeedback.notificationOccurred('error');
    } catch (e) { /* no-op */ }
  }
}

// ================ УТИЛИТЫ ================

function formatRoomName(name) {
  if (!name) return '';
  return name.replace(/^Аудитория\s+(Спортзал|Зал|Стадион|Бассейн|Буфет|Столовая|Гардероб|Деканат|Библиотека)/i, '$1');
}

function naturalRoomSort(a, b) {
  const nameA = formatRoomName(a.meta?.name || '').toLowerCase();
  const nameB = formatRoomName(b.meta?.name || '').toLowerCase();
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return collator.compare(nameA, nameB);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMultiline(s) {
  return escapeHtml(s).replace(/\n/g, '<br>');
}

// ================ СОСТОЯНИЕ ================

let currentBuilding = 'C';
let currentFloor = 1;
let currentOverlay = null;
let currentLabels = null;
let labelTimer = null;
let roomsMeta = {};
let roomShapes = {};
let roomSvgCentroids = {};
let pendingHighlight = null;
let selectedRoomId = null;
let selectedShapes = [];
let hoveredRoomId = null;

let currentSvgViewBox = { W: 1000, H: 1000 };
let mapBearingDeg = 0;

let panelMode = null; // 'room' | 'free' | 'route' | 'ai' | null
let currentRoomPanelId = null;

let freeModeOn = false;
let freePanelCollapsed = false;
let freeRoomIds = new Set();
let busyRoomIds = new Set();
let freeRoomData = new Map();
let busyRoomData = new Map();

let isPoppingState = false;
let roomRequestToken = 0;

// Маршруты
let graph = { nodes: {}, edges: [] };
let routeLayer = null;
let routePickLayer = null;
let routeState = {
  fromRoomId: null,
  toRoomId: null,
  path: null
};
let routePickSide = 'from';
let routeIncludeOutdoor = true;

// ИИ-навигатор (v1.5)
let aiMessages = [];
let aiLoading = false;
let aiFreeFloorFilter = 'all'; // 'all' | 0 | 1 | 2 | 3 | 4
let aiPendingScrollToBottom = false;
let aiPromptsMenuOpen = false;
let aiPromptsSettleTimer = null;
let aiHighlightState = {
  freeModeFromAi: false,
  categoryRoomIds: [],
  categoryBuilding: null,
  categoryFloor: null,
  categoryLabel: '',
  category: ''
};
let aiLastContextMeta = null;
let siteGuideCache = null;

// Слои категорий карты
let mapCategoryLayers = {
  wc: false,
  buffet: false,
  dekanat: false,
  kafedra: false,
  rectorate: false
};
try {
  const savedLayers = JSON.parse(localStorage.getItem('radikmap_cat_layers') || '{}');
  if (savedLayers && typeof savedLayers === 'object') {
    mapCategoryLayers.wc = Boolean(savedLayers.wc);
    mapCategoryLayers.buffet = Boolean(savedLayers.buffet);
    mapCategoryLayers.dekanat = Boolean(savedLayers.dekanat);
    mapCategoryLayers.kafedra = Boolean(savedLayers.kafedra);
    mapCategoryLayers.rectorate = Boolean(savedLayers.rectorate);
  }
} catch (e) {}

function saveMapCategoryLayers() {
  try {
    localStorage.setItem('radikmap_cat_layers', JSON.stringify(mapCategoryLayers));
  } catch (e) {}
}

const SVG_ROOM_ID_ALIASES = {
  C_kafedra_TPM: 'C_auditori_265',
  C_kafedra_VM: 'C_auditori_435',
  'C_kafedra_GМКУ': 'C_auditori_313a',
  C_auditori_157a_sapr: 'C_auditori_157a',
  C_auditori_157_sapr: 'C_auditori_157',
  C_auditori_155_sapr: 'C_auditori_155',
  C_auditori_155a_sapr: 'C_auditori_155a',
  C_auditori_128_sapr: 'C_auditori_128',
  C_spec_134a_aho: 'C_auditori_134a',
  C_auditori_102l: 'C_spec_iibmt_lab_102l',
  C_auditori_102k: 'C_spec_iibmt_lab_102k',
  C_auditori_103: 'C_spec_iibmt_lab_103'
};

function resolveRoomShapesInMap(id) {
  if (!id) return [];
  if (roomShapes[id] && roomShapes[id].length > 0) return roomShapes[id];
  const alias = SVG_ROOM_ID_ALIASES[id];
  if (alias && roomShapes[alias] && roomShapes[alias].length > 0) return roomShapes[alias];
  return [];
}

function getCurrentlyHighlightedRoomIdsAndLabel() {
  const idSet = new Set();
  const labels = [];

  if (Array.isArray(aiHighlightState.categoryRoomIds) && aiHighlightState.categoryRoomIds.length > 0) {
    aiHighlightState.categoryRoomIds.forEach(id => {
      if (roomsMeta[id]) idSet.add(id);
    });
    if (aiHighlightState.categoryLabel) {
      labels.push(aiHighlightState.categoryLabel);
    }
  }

  const catLabelsMap = {
    dekanat: 'Деканаты',
    kafedra: 'Кафедры',
    wc: 'Туалеты',
    buffet: 'Буфеты и столовые',
    rectorate: 'Ректорские помещения'
  };
  const activeLayerCats = ['dekanat', 'kafedra', 'wc', 'buffet', 'rectorate'].filter(c => mapCategoryLayers[c]);
  if (activeLayerCats.length > 0) {
    for (const [id, meta] of Object.entries(roomsMeta)) {
      if (!meta || meta.building !== currentBuilding) continue;
      for (const cat of activeLayerCats) {
        if (roomMatchesCategoryLayer(meta, cat)) {
          idSet.add(id);
        }
      }
    }
    activeLayerCats.forEach(c => {
      if (catLabelsMap[c] && !labels.includes(catLabelsMap[c])) labels.push(catLabelsMap[c]);
    });
  }

  if (freeModeOn && ((freeRoomIds && freeRoomIds.size > 0) || (busyRoomIds && busyRoomIds.size > 0))) {
    if (freeRoomIds) {
      freeRoomIds.forEach(id => {
        if (roomsMeta[id]) idSet.add(id);
      });
    }
    if (busyRoomIds) {
      busyRoomIds.forEach(id => {
        if (roomsMeta[id]) idSet.add(id);
      });
    }
    if (!labels.includes('Свободные аудитории')) labels.push('Свободные аудитории');
  }

  let fallbackCategory = '';
  if (idSet.size === 0 && Array.isArray(aiMessages)) {
    for (let i = aiMessages.length - 1; i >= 0; i--) {
      const m = aiMessages[i];
      if (m && m.role === 'assistant') {
        if (m.mapAction && Array.isArray(m.mapAction.roomIds) && m.mapAction.roomIds.length > 0) {
          m.mapAction.roomIds.forEach(id => { if (roomsMeta[id]) idSet.add(id); });
          if (m.mapAction.label) labels.push(m.mapAction.label);
          if (m.mapAction.category) fallbackCategory = m.mapAction.category;
          break;
        }
        if (Array.isArray(m.rooms) && m.rooms.length > 0) {
          m.rooms.forEach(r => { if (r && r.id && roomsMeta[r.id]) idSet.add(r.id); });
          labels.push('Найденные объекты');
          break;
        }
      }
    }
  }

  const resolvedCategory = aiHighlightState.category
    || fallbackCategory
    || (activeLayerCats.length === 1 ? activeLayerCats[0] : '');

  return {
    roomIds: [...idSet],
    label: labels.join(' · ') || 'Обзор корпуса',
    category: resolvedCategory
  };
}

function roomMatchesCategoryLayer(meta, cat) {
  if (!meta) return false;
  if (cat === 'wc') return meta.type === 'wc';
  if (cat === 'buffet') return meta.type === 'buffet';
  if (cat === 'dekanat') return meta.type === 'dekanat' || /деканат/i.test(meta.name || '');
  if (cat === 'kafedra') return meta.type === 'kafedra' || /^кафедр[аы](?=$|[^а-яёa-z0-9])/i.test(meta.name || '');
  if (cat === 'rectorate') return /^(?:ректор|проректор)(?=$|[^а-яёa-z0-9])/i.test(String(meta.name || '').trim());
  return false;
}

// Справочник расписания (Группы, Преподаватели и Аудитории)
let scheduleDirectory = { ready: false, groups: [], lecturers: [], classrooms: [] };
let directoryActiveTab = 'groups'; // 'groups' | 'lecturers' | 'classrooms'
let directoryFilterQuery = '';
let currentEntitySchedule = null; // { type: 'group'|'lecturer'|'classroom', name: string }
let scheduleViewOpen = false;
let scheduleSidebarCollapsed = false;
let scheduleMobileStep = 'list'; // 'list' | 'detail'
let scheduleDayFilter = 'all';   // 'all' | date string
let currentEntityData = null;
let entityLoading = false;
let entityError = null;
let selectedScheduleWeekDate = '';
let scheduleWeekDropdownOpen = false;
let availableScheduleWeeks = [];

// Пользовательский профиль и Telegram-авторизация
let currentUserId = localStorage.getItem('rsreu_user_id') || '';
let userProfile = {
  role: localStorage.getItem('rsreu_user_role') || 'student',
  targetName: localStorage.getItem('rsreu_user_target') || '',
  notificationsEnabled: localStorage.getItem('rsreu_user_notif') !== 'false',
  telegramLinked: localStorage.getItem('rsreu_user_linked') === 'true',
  firstName: localStorage.getItem('rsreu_user_first_name') || '',
  username: localStorage.getItem('rsreu_user_username') || '',
  favorites: (() => { try { return JSON.parse(localStorage.getItem('rsreu_user_favorites') || '[]'); } catch (e) { return []; } })(),
  recentViews: (() => { try { return JSON.parse(localStorage.getItem('rsreu_user_recent') || '{}'); } catch (e) { return {}; } })(),
  lessonNotes: (() => { try { return JSON.parse(localStorage.getItem('rsreu_user_notes') || '{}'); } catch (e) { return {}; } })(),
  localMarkers: [],
  theme: localStorage.getItem('theme') || 'system',
  networkMode: localStorage.getItem('radikmap_network_mode') === 'offline' ? 'offline' : 'normal'
};
let networkWeakSignalUntil = 0;
let botUsername = 'rsreu_map_bot';
let authPollTimer = null;
let activeAuthSessionToken = '';
const currentWeekStatusByEntityKey = new Map();

// Двухрежимная визуализация многоэтажных маршрутов
let routeViewMode = 'stages'; // 'stages' | 'stack3d'
let activeRouteStageIdx = 0;
let routeStackState = {
  open: false,
  rotX: 54,
  rotZ: -18,
  zoom: 1,
  spacing: 112,
  focusFloor: null
};

// Сообщество (POI метки, личные локальные метки, отзывы о буфетах) и гибридный GPS
let poiLayerVisible = (() => {
  try {
    const saved = localStorage.getItem('radikmap_poi_layer');
    return saved === null ? true : saved !== 'false';
  } catch (e) {
    return true;
  }
})();
let localMarkersVisible = (() => {
  try {
    const saved = localStorage.getItem('radikmap_local_layer');
    return saved === null ? true : saved !== 'false';
  } catch (e) {
    return true;
  }
})();
const CAMPUS_CHAT_ENABLED = false;
let chatBubblesVisible = (() => {
  try {
    const saved = localStorage.getItem('radikmap_chat_bubbles');
    return saved === null ? true : saved !== 'false';
  } catch (e) {
    return true;
  }
})();
let communityState = {
  markers: [],
  reviews: [],
  userReviews: [],
  gpsConfig: null
};
let poiLayer = null;
let localMarkersLayer = null;
let gpsLayer = null;
let chatBubblesLayer = null;
let addingPoiMode = false;
let pickingChatPinMode = false;
let chatState = {
  messages: [],
  open: false,
  unread: 0,
  ws: null,
  reconnectTimer: null,
  reconnectAttempt: 0,
  pendingPin: null,
  highlightId: null,
  pendingEchoes: [],
  ownIds: (() => {
    try {
      const raw = JSON.parse(localStorage.getItem('radikmap_my_chat_msgs') || '[]');
      return new Set(Array.isArray(raw) ? raw.slice(-60) : []);
    } catch (e) {
      return new Set();
    }
  })()
};
let gpsState = {
  active: false,
  watchId: null,
  pickMode: false,
  pickingPoiMode: false,
  x: null,
  y: null,
  floor: 1,
  building: 'C',
  nearestNodeId: null,
  accuracyMeters: null,
  headingDeg: 0,
  lastStepAt: 0
};

// Стек истории действий для Ctrl+Z / Ctrl+Y и кнопок мыши Назад/Вперёд
const navHistoryStack = [];
let navHistoryIndex = -1;
let isApplyingNavHistory = false;

// Кэш для SVG документов при кросс-этажных запросах
const svgCache = {};

// ================ КАРТА ================

const map = L.map('map', {
  crs: L.CRS.Simple,
  renderer: L.svg({ padding: 2.0 }),
  minZoom: -3,
  maxZoom: 3,
  zoomSnap: 0.25,
  zoomDelta: 0.25,
  wheelPxPerZoomLevel: 200,
  wheelDebounceTime: 20,
  zoomAnimation: true,
  zoomControl: false,
  attributionControl: false
});

map.createPane('routePane');
map.getPane('routePane').style.zIndex = 450;
map.createPane('poiPane');
map.getPane('poiPane').style.zIndex = 460;
map.createPane('gpsPane');
map.getPane('gpsPane').style.zIndex = 470;
map.createPane('chatBubblesPane');
map.getPane('chatBubblesPane').style.zIndex = 475;

routeLayer = L.layerGroup().addTo(map);
routePickLayer = L.layerGroup().addTo(map);
poiLayer = L.layerGroup().addTo(map);
localMarkersLayer = L.layerGroup().addTo(map);
gpsLayer = L.layerGroup().addTo(map);
chatBubblesLayer = L.layerGroup().addTo(map);

function syncMapRotationTransform() {
  if (!map) return;
  const { W, H } = currentSvgViewBox;
  const centerLayerPt = map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
  const originStr = `${Math.round(centerLayerPt.x)}px ${Math.round(centerLayerPt.y)}px`;
  const rotStr = mapBearingDeg ? `rotate(${mapBearingDeg}deg)` : '';
  ['overlayPane', 'routePane', 'poiPane', 'gpsPane', 'chatBubblesPane', 'markerPane', 'shadowPane', 'tooltipPane', 'popupPane'].forEach(paneName => {
    const p = map.getPane(paneName);
    if (p) {
      p.style.transformOrigin = originStr;
      p.style.transform = rotStr;
    }
  });
}

function screenLatLngToSvgCoords(latlng) {
  const { W, H } = currentSvgViewBox;
  if (!latlng || !H) return null;
  let unrot = latlng;
  if (map && mapBearingDeg) {
    const cLayer = map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = map.latLngToLayerPoint(latlng);
    const rad = (-mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const ux = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const uy = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    unrot = map.layerPointToLatLng(L.point(ux, uy));
  }
  return { x: unrot.lng, y: H - unrot.lat };
}

function svgCoordsToScreenLatLng(svgX, svgY) {
  const { W, H } = currentSvgViewBox;
  let targetLatLng = L.latLng((H || 1000) - Number(svgY || 0), Number(svgX || 0));
  if (map && mapBearingDeg) {
    const cLayer = map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = map.latLngToLayerPoint(targetLatLng);
    const rad = (mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const rx = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const ry = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    targetLatLng = map.layerPointToLatLng(L.point(rx, ry));
  }
  return targetLatLng;
}

function syncMapLabelScale() {
  if (!map) return;
  const z = typeof map.getZoom === 'function' ? map.getZoom() : 0;
  const scale = z < 0 ? Math.max(0.54, Math.pow(2, z * 0.42)) : 1;
  document.documentElement.style.setProperty('--map-label-scale', scale.toFixed(3));
}

map.on('zoom zoomend viewreset moveend resize', () => {
  syncMapRotationTransform();
  syncMapLabelScale();
});

// На мобильных при перетаскивании карты в режиме маршрута панель автоматически прижимается вниз
map.on('dragstart', () => {
  if (window.innerWidth <= 768 && panelMode === 'route') {
    const panel = document.getElementById('panel');
    if (panel && panel.classList.contains('open')) {
      panel.classList.remove('mobile-expanded');
      panel.classList.add('mobile-minimized');
    }
  }
});

// ================ СИНХРОНИЗАЦИЯ КНОПОК РЕЖИМОВ ================

function closeUserDropdown() {
  const backdrop = document.getElementById('user-profile-backdrop');
  const btn = document.getElementById('user-menu-btn');
  const suggestions = document.getElementById('user-target-suggestions');
  if (backdrop) backdrop.classList.add('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('open-active');
  }
  if (suggestions) suggestions.classList.add('hidden');
  document.body.classList.remove('mobile-profile-open');
}

function closeSearchDropdown() {
  const wrap = document.getElementById('search-wrap');
  if (wrap) wrap.classList.remove('open');
  document.body.classList.remove('mobile-search-open');
}

function isMobileAiBarMode() {
  const panel = document.getElementById('panel');
  return Boolean(window.innerWidth <= 768 && panelMode === 'ai' && panel && panel.classList.contains('open'));
}

function syncModeUI() {
  const omniAiBtn = document.getElementById('omni-ai-btn');
  const omniRouteBtn = document.getElementById('omni-route-btn');
  const omniAiSendBtn = document.getElementById('omni-ai-send');
  const searchInput = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear');
  const cornerTab = document.getElementById('schedule-corner-tab');
  const cornerTabLabel = document.getElementById('schedule-corner-label');
  const panel = document.getElementById('panel');

  const isRoute = panelMode === 'route';
  if (omniRouteBtn) omniRouteBtn.classList.toggle('active', isRoute);

  const isPanelOpen = Boolean(panel && panel.classList.contains('open'));
  const isAiActive = Boolean(panelMode === 'ai' && isPanelOpen);
  if (omniAiBtn) omniAiBtn.classList.toggle('active', isAiActive);

  if (cornerTab) {
    cornerTab.classList.toggle('active', scheduleViewOpen);
    cornerTab.setAttribute('aria-label', scheduleViewOpen ? 'На карту' : 'Расписание');
  }
  if (cornerTabLabel) {
    cornerTabLabel.textContent = scheduleViewOpen ? 'На карту' : 'Расписание';
  }

  document.body.classList.toggle('panel-is-open', isPanelOpen);
  document.body.classList.toggle('route-mode-active', Boolean(isRoute && isPanelOpen));
  document.body.classList.toggle('ai-mode-active', isAiActive);
  document.body.classList.toggle('schedule-is-open', scheduleViewOpen);

  const mobileAi = isMobileAiBarMode();
  if (omniAiSendBtn) {
    omniAiSendBtn.classList.toggle('hidden', !mobileAi);
    omniAiSendBtn.disabled = Boolean(aiLoading);
    omniAiSendBtn.classList.toggle('has-text', Boolean(searchInput && searchInput.value.trim().length > 0));
  }
  if (searchInput) {
    searchInput.placeholder = mobileAi ? "Сообщение ИИ'шке..." : 'Поиск и выбор мест';
    const hasText = Boolean(searchInput.value.length > 0);
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasText);
    if (omniRouteBtn) omniRouteBtn.classList.toggle('hidden', hasText || mobileAi);
  }
}

// ================ ПАНЕЛЬ ================

function syncMobileMapViewportWithSheet() {
  if (window.innerWidth > 768) {
    document.documentElement.style.setProperty('--mobile-sheet-offset', '0px');
    return;
  }
  const panel = document.getElementById('panel');
  const isSheetActive = Boolean(
    panel &&
    panel.classList.contains('open') &&
    !scheduleViewOpen
  );
  if (!isSheetActive) {
    document.documentElement.style.setProperty('--mobile-sheet-offset', '0px');
    return;
  }
  const rect = panel.getBoundingClientRect();
  const visibleH = Math.max(0, Math.min(window.innerHeight - 68, window.innerHeight - rect.top));
  document.documentElement.style.setProperty('--mobile-sheet-offset', `${Math.round(visibleH)}px`);
}

function applyMobileSheetSnapMeasurement(panel, { preserveHeight = false } = {}) {
  if (!panel || window.innerWidth > 768 || panelMode === 'ai') {
    if (panel) {
      panel.classList.remove('mobile-no-expand');
      panel.style.removeProperty('--mobile-base-snap');
      if (window.innerWidth > 768 || panelMode === 'ai') panel.style.height = '';
    }
    return;
  }

  requestAnimationFrame(() => {
    if (!panel.classList.contains('open')) return;
    const dragBarEl = panel.querySelector('.panel-drag-bar');
    const fixedEl = panel.querySelector('.panel-fixed');
    const scrollEl = panel.querySelector('.panel-scroll');

    const dragH = dragBarEl ? dragBarEl.offsetHeight : 20;
    let fixedH = fixedEl ? fixedEl.offsetHeight : 0;
    if (fixedH === 0 && scrollEl) {
      const hdrEl = scrollEl.querySelector('.panel-header');
      const stEl = scrollEl.querySelector('.now-status');
      fixedH = (hdrEl ? hdrEl.offsetHeight + 14 : 72) + (stEl ? stEl.offsetHeight + 10 : 54);
    }
    const hasScrollContent = Boolean(
      scrollEl &&
      scrollEl.children.length > 0 &&
      scrollEl.textContent.trim().length > 0 &&
      !scrollEl.querySelector('.no-schedule-msg')
    );

    panel.classList.toggle('mobile-no-expand', !hasScrollContent);
    if (!hasScrollContent) {
      panel.classList.remove('mobile-expanded');
    }

    const extraPad = panelMode === 'route' ? 24 : 14;
    const exactSnap = Math.min(
      Math.round(window.innerHeight * 0.68),
      Math.max(124, dragH + fixedH + extraPad)
    );
    panel.dataset.baseSnapPx = String(exactSnap);
    panel.style.setProperty('--mobile-base-snap', `${exactSnap}px`);
    if (!preserveHeight && !panel.classList.contains('mobile-expanded') && !panel.classList.contains('mobile-minimized')) {
      panel.style.height = '';
    }
    syncMobileMapViewportWithSheet();
  });
}

function smoothInvalidateSize(duration = 260) {
  const start = performance.now();
  (function tick() {
    syncMobileMapViewportWithSheet();
    map.invalidateSize({ animate: false });
    if (performance.now() - start < duration) {
      requestAnimationFrame(tick);
    } else {
      syncMobileMapViewportWithSheet();
      scheduleLabelRefresh();
    }
  })();
}

let aiClosingTimer = null;

function triggerAiModeClosingTransition() {
  if (aiClosingTimer) {
    clearTimeout(aiClosingTimer);
    aiClosingTimer = null;
  }
  document.body.classList.add('ai-mode-closing');
  aiClosingTimer = setTimeout(() => {
    document.body.classList.remove('ai-mode-closing');
    aiClosingTimer = null;
  }, 280);
}

function openPanel() {
  if (aiClosingTimer) {
    clearTimeout(aiClosingTimer);
    aiClosingTimer = null;
  }
  document.body.classList.remove('ai-mode-closing');
  closeUserDropdown();
  closeSearchDropdown();
  const panel = document.getElementById('panel');
  panel.classList.add('open');
  panel.classList.remove('mobile-minimized');
  document.body.classList.add('panel-is-open');
  updatePanelHandle();
  smoothInvalidateSize(260);
  syncModeUI();
}

function clearAiHighlights({ disableFreeIfAi = true, syncMessages = false } = {}) {
  if (aiHighlightState.activatedLayer && Object.prototype.hasOwnProperty.call(mapCategoryLayers, aiHighlightState.activatedLayer)) {
    const cat = aiHighlightState.activatedLayer;
    mapCategoryLayers[cat] = false;
    saveMapCategoryLayers();
    const cb = document.querySelector(`#community-modal-backdrop input[data-layer-cat="${cat}"]`);
    if (cb) cb.checked = false;
    aiHighlightState.activatedLayer = null;
  }
  aiHighlightState.categoryRoomIds = [];
  aiHighlightState.categoryBuilding = null;
  aiHighlightState.categoryFloor = null;
  aiHighlightState.categoryLabel = '';
  aiHighlightState.category = '';
  if (disableFreeIfAi && aiHighlightState.freeModeFromAi) {
    aiHighlightState.freeModeFromAi = false;
    freeModeOn = false;
    freePanelCollapsed = false;
    try { localStorage.setItem('free_mode', '0'); } catch (e) {}
  }
  if (syncMessages && Array.isArray(aiMessages)) {
    aiMessages.forEach(m => { m.highlightActive = false; });
  }
  if (routeStackState && routeStackState.open && routeStackState.mode === 'highlight' && typeof closeRouteStack3d === 'function') {
    closeRouteStack3d();
  }
  applyFreeHighlight();
}

function closePanel() {
  if (typeof closeRouteStack3d === 'function') {
    closeRouteStack3d();
  }
  if (panelMode === 'ai') {
    if (window.innerWidth <= 768) {
      triggerAiModeClosingTransition();
    }
    clearAiHighlights({ disableFreeIfAi: true, syncMessages: true });
  }
  const panel = document.getElementById('panel');
  panel.classList.remove('open', 'mobile-compact', 'mobile-expanded', 'mobile-minimized', 'mobile-no-expand');
  panel.style.height = '';
  panel.style.removeProperty('--mobile-base-snap');
  document.body.classList.remove('panel-is-open', 'route-mode-active', 'ai-mode-active');
  clearSelectedRoom();
  updateURL(null, { push: false });
  panelMode = null;
  currentRoomPanelId = null;
  smoothInvalidateSize(260);
  updatePanelHandle();
  syncModeUI();
  recordNavState();
}

function closeRoomPanel() {
  clearSelectedRoom();
  updateURL(null, { push: false });
  currentRoomPanelId = null;
  closePanel();
}

function collapseFreePanel() {
  const panel = document.getElementById('panel');
  if (panelMode === 'ai' && window.innerWidth <= 768) {
    triggerAiModeClosingTransition();
  }
  panel.classList.remove('open');
  document.body.classList.remove('panel-is-open', 'route-mode-active', 'ai-mode-active', 'stack-3d-with-panel');
  smoothInvalidateSize(260);
  updatePanelHandle();
  syncModeUI();
}

function expandFreePanel() {
  if (panelMode === 'room' || panelMode === 'directory' || panelMode === 'entity') {
    openPanel();
  } else if (panelMode === 'route') {
    openPanel();
    renderRoutePanel();
  } else if (panelMode === 'ai') {
    openPanel();
    renderAiPanel();
  }
  if (routeStackState && routeStackState.open && routeStackState.mode === 'highlight') {
    const isDesktopWithPanel = Boolean(document.getElementById('panel')?.classList.contains('open')) && window.innerWidth > 1050;
    document.body.classList.toggle('stack-3d-with-panel', isDesktopWithPanel);
  }
  updatePanelHandle();
  syncModeUI();
}

function disableFreeMode() {
  freeModeOn = false;
  freePanelCollapsed = false;
  aiHighlightState.freeModeFromAi = false;
  try { localStorage.setItem('free_mode', '0'); } catch (e) {}
  applyFreeHighlight();
  if (panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
    renderAiPanel();
  }
  updatePanelHandle();
  syncModeUI();
}

async function toggleFreeMode(options = {}) {
  const fromAi = Boolean(options && options.fromAi);
  if (!freeModeOn) {
    freeModeOn = true;
    freePanelCollapsed = false;
    aiHighlightState.freeModeFromAi = fromAi;
    try { localStorage.setItem('free_mode', '1'); } catch (e) {}
    await fetchFreeRooms();
    applyFreeHighlight();
    if (panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
    syncModeUI();
  } else {
    disableFreeMode();
  }
}

function isAnyCollapsiblePanelMode() {
  if (scheduleViewOpen) return false;
  return (
    panelMode === 'room' ||
    panelMode === 'route' ||
    panelMode === 'ai'
  );
}

function updatePanelHandle() {
  const h = document.getElementById('panel-handle');
  if (!h) return;

  if (!isAnyCollapsiblePanelMode()) {
    h.classList.add('hidden');
    h.classList.remove('open-panel');
    return;
  }

  const panel = document.getElementById('panel');
  const isOpen = panel.classList.contains('open');

  if (isOpen) {
    h.classList.remove('hidden');
    h.classList.add('open-panel');
    h.innerHTML = '<i class="mdi mdi-chevron-right"></i>';
    h.title = 'Свернуть панель';
  } else {
    h.classList.remove('hidden');
    h.classList.remove('open-panel');
    h.innerHTML = '<i class="mdi mdi-chevron-left"></i>';
    h.title = 'Развернуть панель';
  }
}

function getMobileDragBarHtml() {
  return `
    <div class="panel-drag-bar" data-panel-drag="true" title="Потяните, чтобы изменить высоту панели">
      <div class="panel-drag-pill"></div>
    </div>
  `;
}

function buildPanelLayout(fixedHtml, scrollHtml) {
  return `${getMobileDragBarHtml()}<div class="panel-fixed">${fixedHtml}</div><div class="panel-scroll">${scrollHtml}</div>`;
}

function setupMobilePanelSheet() {
  const panel = document.getElementById('panel');
  if (!panel) return;

  let startY = 0;
  let startHeight = 0;
  let currentDeltaY = 0;
  let dragging = false;
  let activePointerId = null;

  const toggleMobileSheetState = () => {
    const noExpand = panel.classList.contains('mobile-no-expand');
    if (panel.classList.contains('mobile-minimized')) {
      panel.classList.remove('mobile-minimized');
    } else if (noExpand) {
      panel.classList.add('mobile-minimized');
    } else if (panel.classList.contains('mobile-expanded')) {
      panel.classList.remove('mobile-expanded');
      panel.classList.add('mobile-minimized');
    } else {
      panel.classList.add('mobile-minimized');
    }
    smoothInvalidateSize(260);
  };

  panel.addEventListener('click', (e) => {
    const dragBar = e.target.closest('[data-panel-drag]');
    if (dragBar && window.innerWidth <= 768 && Math.abs(currentDeltaY) < 6) {
      toggleMobileSheetState();
    }
  });

  const beginDrag = (clientY) => {
    dragging = true;
    startY = clientY;
    startHeight = panel.getBoundingClientRect().height || Number(panel.dataset.baseSnapPx) || Math.round(window.innerHeight * 0.45);
    currentDeltaY = 0;
    panel.classList.add('dragging');
  };

  const moveDrag = (clientY) => {
    if (!dragging) return;
    currentDeltaY = clientY - startY;
    const noExpand = panel.classList.contains('mobile-no-expand');
    const baseSnap = Number(panel.dataset.baseSnapPx) || startHeight;
    const maxH = noExpand
      ? Math.max(baseSnap, 140)
      : Math.max(240, window.innerHeight - 54);
    const minH = 54;
    const nextH = Math.max(minH, Math.min(maxH, startHeight - currentDeltaY));
    panel.style.height = `${nextH}px`;
    syncMobileMapViewportWithSheet();
  };

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    activePointerId = null;
    panel.classList.remove('dragging');
    const finalHeight = panel.getBoundingClientRect().height;
    panel.style.height = '';

    const vh = window.innerHeight || 800;
    const noExpand = panel.classList.contains('mobile-no-expand');
    const baseSnap = Number(panel.dataset.baseSnapPx) || Math.round(vh * 0.4);

    if (currentDeltaY > 36) {
      if (panel.classList.contains('mobile-expanded') && finalHeight > baseSnap * 0.85) {
        panel.classList.remove('mobile-expanded');
      } else {
        panel.classList.remove('mobile-expanded');
        panel.classList.add('mobile-minimized');
      }
    } else if (currentDeltaY < -36) {
      if (panel.classList.contains('mobile-minimized')) {
        panel.classList.remove('mobile-minimized');
      } else if (!noExpand) {
        panel.classList.add('mobile-expanded');
      }
    } else if (Math.abs(currentDeltaY) >= 6) {
      panel.classList.remove('mobile-expanded', 'mobile-minimized');
      if (!noExpand && finalHeight >= vh * 0.72) {
        panel.classList.add('mobile-expanded');
      } else if (finalHeight <= Math.min(130, baseSnap * 0.65)) {
        panel.classList.add('mobile-minimized');
      }
    }

    smoothInvalidateSize(260);
    setTimeout(() => { currentDeltaY = 0; }, 50);
  };

  panel.addEventListener('pointerdown', (e) => {
    if (window.innerWidth > 768) return;
    const dragHeader = e.target.closest('[data-panel-drag], .panel-header, .ai-panel-header');
    if (!dragHeader || e.target.closest('button, input, a, .share-icon')) return;
    if (dragHeader.classList.contains('panel-header')) {
      const scrollEl = panel.querySelector('.panel-scroll');
      if (scrollEl && scrollEl.contains(dragHeader) && scrollEl.scrollTop > 2) return;
    }
    activePointerId = e.pointerId;
    try { dragHeader.setPointerCapture(e.pointerId); } catch (err) {}
    beginDrag(e.clientY);
  });

  panel.addEventListener('pointermove', (e) => {
    if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    moveDrag(e.clientY);
  });

  panel.addEventListener('pointerup', finishDrag);
  panel.addEventListener('pointercancel', finishDrag);

  panel.addEventListener('touchstart', (e) => {
    if (window.innerWidth > 768 || dragging) return;
    const dragHeader = e.target.closest('[data-panel-drag], .panel-header, .ai-panel-header');
    if (!dragHeader || e.target.closest('button, input, a, .share-icon')) return;
    beginDrag(e.touches[0].clientY);
  }, { passive: true });

  panel.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    moveDrag(e.touches[0].clientY);
  }, { passive: true });

  panel.addEventListener('touchend', finishDrag);
  panel.addEventListener('touchcancel', finishDrag);
}

// ================ ВЫДЕЛЕНИЕ ================

function clearSelectedRoom() {
  selectedShapes.forEach(s => s.classList.remove('room-selected'));
  selectedShapes = [];
  selectedRoomId = null;
}

function selectRoom(id) {
  clearSelectedRoom();
  const shapes = roomShapes[id] || [];
  shapes.forEach(s => s.classList.add('room-selected'));
  selectedShapes = shapes;
  selectedRoomId = id;
}

// ================ ПОДСВЕТКА ТОЧЕК МАРШРУТА ================

function refreshRoutePickHighlight() {
  Object.values(roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.classList.remove('room-route-from');
      s.classList.remove('room-route-to');
    });
  });

  if (panelMode !== 'route') return;

  if (routeState.fromRoomId && roomShapes[routeState.fromRoomId]) {
    roomShapes[routeState.fromRoomId].forEach(s => s.classList.add('room-route-from'));
  }
  if (routeState.toRoomId && roomShapes[routeState.toRoomId]) {
    roomShapes[routeState.toRoomId].forEach(s => s.classList.add('room-route-to'));
  }
}

// ================ СВОБОДНЫЕ / ЗАНЯТЫЕ ================

function roomMatchesCurrentView(id) {
  const meta = roomsMeta[id];
  if (!meta) return false;
  if (meta.building !== currentBuilding) return false;
  if (meta.floor != null && meta.floor !== currentFloor) return false;
  return true;
}

function applyFreeHighlight() {
  Object.values(roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.classList.remove(
        'room-free',
        'room-busy',
        'room-ai-highlight',
        'room-layer-wc',
        'room-layer-buffet',
        'room-layer-dekanat',
        'room-layer-kafedra',
        'room-layer-rectorate'
      );
    });
  });

  const activeLayerCats = ['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].filter(c => mapCategoryLayers[c]);
  if (activeLayerCats.length > 0) {
    for (const [id, meta] of Object.entries(roomsMeta)) {
      if (!roomMatchesCurrentView(id)) continue;
      for (const cat of activeLayerCats) {
        if (roomMatchesCategoryLayer(meta, cat)) {
          resolveRoomShapesInMap(id).forEach(s => s.classList.add(`room-layer-${cat}`));
        }
      }
    }
  }

  if (Array.isArray(aiHighlightState.categoryRoomIds) && aiHighlightState.categoryRoomIds.length > 0) {
    const cat = String(aiHighlightState.category || '').toLowerCase();
    const aiCls = ['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].includes(cat)
      ? `room-layer-${cat}`
      : 'room-ai-highlight';
    for (const id of aiHighlightState.categoryRoomIds) {
      if (!roomMatchesCurrentView(id)) continue;
      resolveRoomShapesInMap(id).forEach(s => s.classList.add(aiCls));
    }
  }

  if (!freeModeOn) return;

  for (const id of freeRoomIds) {
    if (!roomMatchesCurrentView(id)) continue;
    resolveRoomShapesInMap(id).forEach(s => s.classList.add('room-free'));
  }
  for (const id of busyRoomIds) {
    if (!roomMatchesCurrentView(id)) continue;
    resolveRoomShapesInMap(id).forEach(s => s.classList.add('room-busy'));
  }
}

async function fetchFreeRooms() {
  try {
    const res = await fetch('/api/free-now');
    if (res.status === 503) {
      const data = await res.json();
      return { warming: true, progress: data.progress };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    freeRoomIds = new Set();
    freeRoomData = new Map();
    busyRoomIds = new Set();
    busyRoomData = new Map();

    data.free.forEach(r => {
      freeRoomIds.add(r.id);
      freeRoomData.set(r.id, { untilText: r.untilText, noSchedule: r.noSchedule });
    });
    (data.busy || []).forEach(r => {
      busyRoomIds.add(r.id);
      busyRoomData.set(r.id, { untilText: r.untilText, subject: r.subject });
    });

    return { ok: true, updatedAt: data.updatedAt };
  } catch (e) {
    console.error('[free-now]', e);
    return { error: e.message };
  }
}

async function refreshFreeMode() {
  const result = await fetchFreeRooms();
  if (!freeModeOn) return;
  if (result.warming) {
    pollCacheStatus();
  } else if (result.ok) {
    applyFreeHighlight();
    if (panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
  }
}

let warmingPollInterval = null;

function pollCacheStatus() {
  if (warmingPollInterval) return;
  warmingPollInterval = setInterval(async () => {
    try {
      const res = await fetch('/api/cache-status');
      const st = await res.json();
      if (st.ready) {
        clearInterval(warmingPollInterval);
        warmingPollInterval = null;
        refreshFreeMode();
      }
    } catch (e) { console.error('[cache-status]', e); }
  }, 1500);
}

function setupPanelHandle() {
  const h = document.getElementById('panel-handle');
  if (!h) return;
  h.addEventListener('click', () => {
    if (!isAnyCollapsiblePanelMode()) return;
    const panel = document.getElementById('panel');
    if (panel.classList.contains('open')) {
      collapseFreePanel();
    } else {
      expandFreePanel();
    }
  });
}

// ================ URL / HISTORY & UNDO/REDO ================

function getNavSnapshot() {
  return {
    scheduleViewOpen: Boolean(scheduleViewOpen),
    entity: currentEntitySchedule ? { ...currentEntitySchedule } : null,
    weekDate: selectedScheduleWeekDate || '',
    building: currentBuilding || 'C',
    floor: currentFloor ?? 1,
    panelMode: panelMode || null,
    roomId: currentRoomPanelId || null,
    routeFrom: routeState.fromRoomId || null,
    routeTo: routeState.toRoomId || null
  };
}

function snapshotsEqual(a, b) {
  if (!a || !b) return false;
  return (
    a.scheduleViewOpen === b.scheduleViewOpen &&
    (a.entity?.type || '') === (b.entity?.type || '') &&
    (a.entity?.name || '') === (b.entity?.name || '') &&
    a.weekDate === b.weekDate &&
    a.building === b.building &&
    a.floor === b.floor &&
    a.panelMode === b.panelMode &&
    a.roomId === b.roomId &&
    a.routeFrom === b.routeFrom &&
    a.routeTo === b.routeTo
  );
}

function recordNavState() {
  if (isPoppingState || isApplyingNavHistory) return;
  const snap = getNavSnapshot();
  if (navHistoryIndex >= 0 && snapshotsEqual(navHistoryStack[navHistoryIndex], snap)) {
    return;
  }
  navHistoryStack.splice(navHistoryIndex + 1);
  navHistoryStack.push(snap);
  if (navHistoryStack.length > 50) {
    navHistoryStack.shift();
  }
  navHistoryIndex = navHistoryStack.length - 1;
}

async function applyNavSnapshot(snap) {
  if (!snap) return;
  isApplyingNavHistory = true;
  try {
    if (snap.building && snap.floor != null && (snap.building !== currentBuilding || snap.floor !== currentFloor)) {
      await showFloor(snap.building, snap.floor);
    }
    if (snap.scheduleViewOpen) {
      if (snap.entity && snap.entity.type && snap.entity.name) {
        selectedScheduleWeekDate = snap.weekDate || '';
        await openEntitySchedule(snap.entity.type, snap.entity.name);
      } else {
        await openScheduleDirectory();
      }
      return;
    } else if (scheduleViewOpen) {
      closeScheduleView({ updateHistory: false });
    }

    if (snap.panelMode === 'room' && snap.roomId && roomsMeta[snap.roomId]) {
      await onRoomClick(snap.roomId, { pushHistory: false });
      panToRoom(snap.roomId);
    } else if (snap.panelMode === 'route') {
      routeState.fromRoomId = snap.routeFrom;
      routeState.toRoomId = snap.routeTo;
      openRoutePanel();
      if (snap.routeFrom && snap.routeTo) {
        await onBuildRouteClick();
      }
    } else {
      if (panelMode === 'room') closeRoomPanel();
      else if (panelMode === 'route') closeRoutePanel();
      else if (panelMode === 'ai') closeAiPanel();
      else if (document.getElementById('panel')?.classList.contains('open')) closePanel();
    }
  } finally {
    isApplyingNavHistory = false;
  }
}

async function undoNavHistory() {
  if (navHistoryIndex <= 0) return;
  navHistoryIndex--;
  await applyNavSnapshot(navHistoryStack[navHistoryIndex]);
}

async function redoNavHistory() {
  if (navHistoryIndex >= navHistoryStack.length - 1) return;
  navHistoryIndex++;
  await applyNavSnapshot(navHistoryStack[navHistoryIndex]);
}

function updateURL(id, { push = true } = {}) {
  if (isPoppingState) return;
  const url = new URL(location);
  if (!id) {
    url.searchParams.delete('room');
    url.searchParams.delete('building');
    url.searchParams.delete('floor');
  } else {
    const meta = roomsMeta[id];
    if (meta) {
      url.searchParams.set('building', meta.building);
      if (meta.floor != null) url.searchParams.set('floor', meta.floor);
      url.searchParams.set('room', id);
    }
  }
  const currentUrl = location.pathname + location.search;
  const newUrl = url.pathname + url.search;
  if (currentUrl === newUrl) return;

  const state = { roomId: id || null };
  if (push) history.pushState(state, '', url);
  else history.replaceState(state, '', url);
}

window.addEventListener('popstate', async () => {
  isPoppingState = true;
  try {
    const params = new URLSearchParams(location.search);
    const viewParam = params.get('view');
    const typeParam = params.get('type');
    const nameParam = params.get('name');
    const roomId = params.get('room');
    if (viewParam === 'schedule') {
      if (typeParam && nameParam) {
        await openEntitySchedule(typeParam, nameParam);
      } else {
        await openScheduleDirectory();
      }
    } else {
      if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
      if (roomId && roomsMeta[roomId]) {
        await navigateToRoom(roomId);
      } else {
        if (panelMode === 'room') closeRoomPanel();
        else if (panelMode === 'route') closeRoutePanel();
        else closePanel();
      }
    }
  } finally {
    isPoppingState = false;
  }
});

// ================ UI: ЗДАНИЯ ================

function buildBuildingsUI() {
  const container = document.getElementById('buildings');
  if (!container) return;
  container.innerHTML = `
    <div class="building-context" title="Главный учебный корпус РГРТУ">
      <i class="mdi mdi-domain"></i>
      <span>Главный корпус</span>
    </div>
  `;
}

function updateTabActive() {
  // Единственный активный корпус — Главный корпус
}

// ================ ПЕРЕКЛЮЧАТЕЛЬ ЭТАЖЕЙ ================

function createFloorSwitcher() {
  const FloorSwitcher = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const wrap = L.DomUtil.create('div', 'floor-switcher-wrap');
      L.DomEvent.disableClickPropagation(wrap);
      return wrap;
    }
  });
  return new FloorSwitcher();
}

function updateFloorSwitcher() {
  const wrap = document.querySelector('.floor-switcher-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  const b = BUILDINGS[currentBuilding];
  if (!b) return;
  const floors = Object.keys(b.floors).map(Number).sort((a, b) => b - a);
  if (floors.length < 2) return;
  const sw = document.createElement('div');
  sw.className = 'floor-switcher';

  const is3dHighlightOpen = Boolean(routeStackState && routeStackState.open && routeStackState.mode === 'highlight');

  floors.forEach(f => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = f;
    if (!is3dHighlightOpen && f === currentFloor) btn.classList.add('active');
    btn.addEventListener('click', async () => {
      if (routeStackState && routeStackState.open && routeStackState.mode === 'highlight') {
        closeRouteStack3d();
      }
      await showFloor(currentBuilding, f);
      if (panelMode === 'ai') renderAiPanel();
    });
    sw.appendChild(btn);
  });
  wrap.appendChild(sw);
}

// ================ УМНЫЙ ПОИСК БЕЗ ЛОЖНЫХ СРАБАТЫВАНИЙ ================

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

function tokenizeWords(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9]+/i)
    .filter(Boolean);
}

function wordMatchesToken(words, queryToken) {
  for (const w of words) {
    if (w === queryToken) return true;
    // Защита: слово «кафе» не должно совпадать с «кафедра» / «кафедры»
    if (queryToken === 'кафе' && w.startsWith('кафедр')) continue;
    if (w.startsWith(queryToken)) return true;
  }
  return false;
}

function searchRooms(query, limit = 30) {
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
    for (const [id, meta] of Object.entries(roomsMeta)) {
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

  for (const [id, meta] of Object.entries(roomsMeta)) {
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
  if (!q || !scheduleDirectory.ready) return { lecturers: [], groups: [] };

  const lecturers = scheduleDirectory.lecturers
    .filter(l => {
      const hay = `${l.name} ${l.shortName} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е');
      return hay.includes(q);
    })
    .slice(0, limit);

  const cleanGroupQ = q.replace(/^(?:гр\.?|группа)\s*/i, '').trim();
  const groups = cleanGroupQ
    ? scheduleDirectory.groups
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

function setupSearch() {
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

    if (panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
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
      if (!raw || aiLoading) {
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

// ================ ИИ-НАВИГАТОР РГРТУ ================

function formatAiInlineMarkdown(rawText) {
  let s = escapeHtml(rawText || '');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s.replace(/\n/g, '<br>');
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
    innerHtml = `<div class="ai-sched-table-host">${buildWeeklyScheduleTableHtml(normalizedDays, { mode: tableMode })}</div>`;
  } else {
    innerHtml = `<div class="ai-card-empty">Пар по расписанию нет.</div>`;
  }

  return `
    <div class="ai-card ai-card-schedule" data-sched-days="${nonEmptyDays.length}">
      ${innerHtml}
    </div>
  `;
}

function buildRoomListCardHtml(card) {
  const list = Array.isArray(card.rooms) ? card.rooms.filter(r => r && roomsMeta[r.id]) : [];
  if (!list.length) return '';
  const itemsHtml = list.map(r => {
    const meta = roomsMeta[r.id];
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
      const toMeta = roomsMeta[msg.route.toRoomId];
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
  const filterFloor = aiFreeFloorFilter;
  const relevantFree = [...freeRoomIds]
    .map(id => ({ id, meta: roomsMeta[id], data: freeRoomData.get(id) || {} }))
    .filter(x => x.meta && x.meta.building === currentBuilding)
    .filter(x => filterFloor === 'all' ? true : x.meta.floor === Number(filterFloor))
    .sort(naturalRoomSort);

  const relevantBusy = [...busyRoomIds]
    .map(id => ({ id, meta: roomsMeta[id], data: busyRoomData.get(id) || {} }))
    .filter(x => x.meta && x.meta.building === currentBuilding)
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
  if (!userProfile.telegramLinked && typeof startBrowserDeepLinkSession === 'function') {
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
  const kb = siteGuideCache || { siteGuide: '', customFacts: [] };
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

function closeSiteGuideModal() {
  const backdrop = document.getElementById('site-guide-backdrop');
  if (backdrop) backdrop.classList.add('hidden');
}

async function openSiteGuideModal(initialFilter = '') {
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

  if (!siteGuideCache) {
    try {
      const cached = localStorage.getItem('radikmap_kb_cache');
      if (cached) siteGuideCache = JSON.parse(cached);
    } catch (e) {}
  }

  if (siteGuideCache) {
    renderSiteGuideBody(initialFilter);
  } else {
    bodyEl.innerHTML = `<div class="site-guide-empty">Загружаю инструкцию…</div>`;
  }

  try {
    const res = await fetch('/api/knowledge-base');
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok) {
        siteGuideCache = {
          siteGuide: data.siteGuide || '',
          customFacts: Array.isArray(data.customFacts) ? data.customFacts : []
        };
        try { localStorage.setItem('radikmap_kb_cache', JSON.stringify(siteGuideCache)); } catch (e) {}
        renderSiteGuideBody(searchEl ? searchEl.value : initialFilter);
      }
    }
  } catch (e) {}
}

function openAiPanel(initialQuery = null) {
  if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
  const panel = document.getElementById('panel');
  if (!panel) return;

  if (panelMode === 'ai' && panel.classList.contains('open') && !initialQuery) {
    closeAiPanel();
    return;
  }

  if (panelMode === 'route') clearRoute();

  panelMode = 'ai';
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

function closeAiPanel() {
  if (panelMode === 'ai') {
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

function setAiPromptsMenuOpen(nextOpen, { instant = false } = {}) {
  const open = Boolean(nextOpen);
  aiPromptsMenuOpen = open;

  if (aiPromptsSettleTimer) {
    clearTimeout(aiPromptsSettleTimer);
    aiPromptsSettleTimer = null;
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
      if (!aiPromptsMenuOpen) return;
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
      if (aiPromptsSettleTimer) {
        clearTimeout(aiPromptsSettleTimer);
        aiPromptsSettleTimer = null;
      }
      finishOpen();
    };
    curtain.addEventListener('transitionend', onEnd);
    aiPromptsSettleTimer = setTimeout(() => {
      curtain.removeEventListener('transitionend', onEnd);
      aiPromptsSettleTimer = null;
      finishOpen();
    }, 360);
  } else {
    curtain.classList.remove('is-settled', 'open');
  }
}

function renderAiPanel() {
  const panel = document.getElementById('panel');
  if (!panel) return;

  const prevScrollEl = document.getElementById('ai-chat-scroll');
  const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
  const prevTableScrolls = [...panel.querySelectorAll('.ai-card-schedule .weekly-table-wrap')].map(el => el.scrollLeft);

  let feedHtml = '';
  if (aiMessages.length === 0 && !aiLoading) {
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
    for (let i = aiMessages.length - 1; i >= 0; i--) {
      if (aiMessages[i].role === 'assistant') {
        lastAssistantIdx = i;
        break;
      }
    }

    const messagesInner = aiMessages.map((msg, idx) => {
      if (msg.role === 'user') {
        return `<div class="ai-user-msg">${escapeHtml(msg.text)}</div>`;
      }

      const cardsHtml = buildAiUiCardsHtml(msg);
      const actionsHtml = buildAiActionButtonsHtml(msg);
      const chips = (idx === lastAssistantIdx && !aiLoading && Array.isArray(msg.followUpChips) && msg.followUpChips.length > 0)
        ? `<div class="ai-followups">${msg.followUpChips.map(c => `<button type="button" class="ai-followup-btn" data-prompt="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`
        : '';

      const hasHighlight = Boolean(msg.mapAction && msg.mapAction.type && msg.mapAction.type !== 'none');
      const is3dActive = Boolean(hasHighlight && msg.highlightActive && routeStackState && routeStackState.open && routeStackState.mode === 'highlight');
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

    const loadingHtml = aiLoading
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
      <div class="ai-prompts-curtain ${aiPromptsMenuOpen ? 'open is-settled' : ''}" id="ai-prompts-curtain" aria-hidden="${aiPromptsMenuOpen ? 'false' : 'true'}">
        <div class="ai-prompts-sheet" id="ai-prompts-sheet" role="menu" aria-label="Быстрые вопросы">
          <div class="ai-prompts-scroll" id="ai-prompts-scroll">${promptsGroupsHtml}</div>
        </div>
        <div class="ai-prompts-tongue-dock">
          <button type="button" class="ai-prompts-tongue ${aiPromptsMenuOpen ? 'active' : ''}" id="ai-prompts-btn" title="${aiPromptsMenuOpen ? 'Свернуть быстрые вопросы' : 'Быстрые вопросы'}" aria-label="Быстрые вопросы" aria-expanded="${aiPromptsMenuOpen ? 'true' : 'false'}">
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
            <input type="text" class="ai-input" id="ai-panel-input" placeholder="Спросите про пары, аудиторию или еду…" autocomplete="off" ${aiLoading ? 'disabled' : ''}>
            <button type="button" class="input-clear-btn hidden" id="ai-input-clear" title="Очистить" aria-label="Очистить">
              <i class="mdi mdi-close"></i>
            </button>
          </div>
          <button type="submit" class="ai-send-btn" id="ai-panel-send" ${aiLoading ? 'disabled' : ''} title="Отправить сообщение">
            ${AI_PAPER_PLANE_SVG}
          </button>
        </form>
      </div>
    `;

    panel.innerHTML = `${headerHtml}<div class="ai-chat-stage ${aiPromptsMenuOpen ? 'prompts-open' : ''}" id="ai-chat-stage"><div class="ai-chat-scroll" id="ai-chat-scroll">${feedHtml}</div>${curtainHtml}</div>${dockHtml}`;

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
      setAiPromptsMenuOpen(!aiPromptsMenuOpen);
    });

    document.getElementById('ai-prompts-scroll')?.addEventListener('scroll', syncAiPromptsScrollHints, { passive: true });

    panel.querySelectorAll('.ai-prompt-menu-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (aiLoading) return;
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
        if (!q || aiLoading) return;
        input.value = '';
        syncAiClear();
        submitAiQuery(q);
      });
    }
  } else {
    existingScroll.innerHTML = feedHtml;
    const input = document.getElementById('ai-panel-input');
    const aiPanelSendBtn = document.getElementById('ai-panel-send');
    if (input) input.disabled = aiLoading;
    if (aiPanelSendBtn) aiPanelSendBtn.disabled = aiLoading;
  }

  const scrollContainer = document.getElementById('ai-chat-scroll');
  const feedScope = scrollContainer || panel;

  feedScope.querySelectorAll('.ai-followup-btn, .ai-starter-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (aiLoading) return;
      setAiPromptsMenuOpen(false);
      submitAiQuery(btn.dataset.prompt);
    });
  });

  const resolveMsgHighlightIds = (msg) => {
    if (!msg || !msg.mapAction) return [];
    if (msg.mapAction.type === 'open_free_mode') {
      const liveIds = [...(freeRoomIds || []), ...(busyRoomIds || [])].filter(id => roomsMeta[id]);
      if (liveIds.length > 0) return [...new Set(liveIds)];
      if (Array.isArray(msg.rooms) && msg.rooms.length > 0) {
        return msg.rooms.map(r => r.id).filter(id => roomsMeta[id]);
      }
      return [];
    }
    if (Array.isArray(msg.mapAction.roomIds) && msg.mapAction.roomIds.length > 0) {
      return msg.mapAction.roomIds.filter(id => roomsMeta[id]);
    }
    if (Array.isArray(msg.rooms) && msg.rooms.length > 0) {
      return msg.rooms.map(r => r.id).filter(id => roomsMeta[id]);
    }
    return [];
  };

  feedScope.querySelectorAll('[data-toggle-msg-highlight]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      setAiPromptsMenuOpen(false);
      const idx = Number(btn.getAttribute('data-toggle-msg-highlight'));
      if (!Number.isInteger(idx) || idx < 0) return;
      const msg = aiMessages[idx];
      if (!msg || !msg.mapAction) return;
      if (msg.highlightActive) {
        msg.highlightActive = false;
        if (msg.mapAction.type === 'open_free_mode' && freeModeOn) {
          freeModeOn = false;
          aiHighlightState.freeModeFromAi = false;
          try { localStorage.setItem('free_mode', '0'); } catch (err) {}
        }
        clearAiHighlights({ disableFreeIfAi: true });
        renderAiPanel();
      } else {
        aiMessages.forEach((m, i) => { m.highlightActive = i === idx; });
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
      const msg = aiMessages[idx];
      if (!msg || !msg.mapAction) return;

      const alreadyOpenForMsg = msg.highlightActive && routeStackState && routeStackState.open && routeStackState.mode === 'highlight';
      if (alreadyOpenForMsg) {
        closeRouteStack3d({ restorePanel: window.innerWidth <= 1050 });
        renderAiPanel();
        return;
      }

      try {
        if (!msg.highlightActive) {
          aiMessages.forEach((m, i) => { m.highlightActive = i === idx; });
          clearAiHighlights({ disableFreeIfAi: true });
          await applyAiMapAction({
            map_action: msg.mapAction,
            openFreePanel: msg.openFreePanel,
            roomIds: (msg.rooms || []).map(r => r.id)
          });
        } else if (msg.mapAction.type === 'open_free_mode' && (!freeRoomIds || freeRoomIds.size === 0)) {
          await fetchFreeRooms();
        }

        const hlIds = resolveMsgHighlightIds(msg);
        const hlLabel = msg.mapAction.label || (msg.mapAction.type === 'open_free_mode' ? 'Свободные аудитории' : 'Выделенные объекты');
        const hlCategory = msg.mapAction.category || '';
        if (window.innerWidth <= 1050) {
          routeStackState.reopenPanelAfterClose = true;
          collapseFreePanel();
        } else {
          routeStackState.reopenPanelAfterClose = false;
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
      aiFreeFloorFilter = f === 'all' ? 'all' : Number(f);
      if (f !== 'all' && Number(f) !== currentFloor) {
        showFloor(currentBuilding, Number(f));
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
    if (aiPendingScrollToBottom) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      scrollScheduleTableToToday(panel);
      aiPendingScrollToBottom = false;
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

function panToRoom(roomId) {
  const centroid = getShapeCentroidSvg(roomId);
  if (!centroid) return;
  syncMobileMapViewportWithSheet();
  const { W, H } = currentSvgViewBox;
  let targetLatLng = L.latLng(H - centroid.y, centroid.x);
  if (mapBearingDeg) {
    const cLayer = map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const pLayer = map.latLngToLayerPoint(targetLatLng);
    const rad = (mapBearingDeg * Math.PI) / 180;
    const vx = pLayer.x - cLayer.x;
    const vy = pLayer.y - cLayer.y;
    const rx = cLayer.x + vx * Math.cos(rad) - vy * Math.sin(rad);
    const ry = cLayer.y + vx * Math.sin(rad) + vy * Math.cos(rad);
    targetLatLng = map.layerPointToLatLng(L.point(rx, ry));
  }
  const targetZoom = Math.max(map.getZoom(), 0.25);
  map.flyTo(targetLatLng, targetZoom, { animate: true, duration: 0.42 });
  scheduleLabelRefresh();
}

async function focusRoomFromAi(roomId) {
  if (scheduleViewOpen) {
    closeScheduleView({ updateHistory: false });
  }
  const meta = roomsMeta[roomId];
  if (!meta) return;
  const b = BUILDINGS[meta.building];
  if (!b) return;
  const availableFloors = Object.keys(b.floors).map(Number);
  const targetFloor = (meta.floor != null && availableFloors.includes(meta.floor)) ? meta.floor : availableFloors[0];

  if (currentBuilding !== meta.building || currentFloor !== targetFloor) {
    await showFloor(meta.building, targetFloor);
  }
  selectRoom(roomId);
  panToRoom(roomId);
  const shapes = roomShapes[roomId];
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
    if (!freeModeOn) {
      freeModeOn = true;
      aiHighlightState.freeModeFromAi = true;
    }
    if (act && act.floor !== null && act.floor !== undefined && act.floor !== 'all') {
      const targetFl = Number(act.floor);
      aiFreeFloorFilter = targetFl;
      if (Number.isFinite(targetFl) && targetFl !== currentFloor && BUILDINGS[currentBuilding]?.floors[targetFl]) {
        await showFloor(currentBuilding, targetFl);
      }
    }
    applyFreeHighlight();
    if (wants3d) {
      if (window.innerWidth <= 768) collapseFreePanel();
      await openHighlightStack3d([...new Set([...freeRoomIds, ...busyRoomIds])], 'Свободные аудитории', { category: 'free' });
    }
    return;
  }

  if (act && act.type === 'highlight_category_floor' && Array.isArray(act.roomIds) && act.roomIds.length > 0) {
    const cat = String(act.category || '').toLowerCase();
    aiHighlightState.categoryRoomIds = act.roomIds.filter(id => roomsMeta[id]);
    aiHighlightState.categoryFloor = act.floor != null ? Number(act.floor) : currentFloor;
    aiHighlightState.categoryLabel = act.label || '';
    aiHighlightState.category = cat;
    if (['wc', 'buffet', 'dekanat', 'kafedra', 'rectorate'].includes(cat)) {
      mapCategoryLayers[cat] = true;
      aiHighlightState.activatedLayer = cat;
      saveMapCategoryLayers();
      const cb = document.querySelector(`#community-modal-backdrop input[data-layer-cat="${cat}"]`);
      if (cb) cb.checked = true;
    }
    if (act.floor != null && Number(act.floor) !== currentFloor && BUILDINGS[currentBuilding]?.floors[Number(act.floor)]) {
      await showFloor(currentBuilding, Number(act.floor));
    }
    applyFreeHighlight();
    if (wants3d) {
      if (window.innerWidth <= 1050) {
        routeStackState.reopenPanelAfterClose = true;
        collapseFreePanel();
      }
      await openHighlightStack3d(aiHighlightState.categoryRoomIds, aiHighlightState.categoryLabel || 'Выделенные объекты', { category: cat });
    }
    return;
  }

  if (act && act.type === 'highlight_rooms' && Array.isArray(act.roomIds) && act.roomIds.length > 0 && !scheduleViewOpen) {
    const validIds = act.roomIds.filter(id => roomsMeta[id]);
    if (validIds.length === 1 && !wants3d) {
      await focusRoomFromAi(validIds[0]);
    } else if (validIds.length >= 1) {
      aiHighlightState.categoryRoomIds = validIds;
      aiHighlightState.categoryFloor = act.floor != null ? Number(act.floor) : (roomsMeta[validIds[0]]?.floor ?? currentFloor);
      aiHighlightState.categoryLabel = act.label || '';
      aiHighlightState.category = act.category || '';
      if (aiHighlightState.categoryFloor !== currentFloor && BUILDINGS[currentBuilding]?.floors[aiHighlightState.categoryFloor]) {
        await showFloor(currentBuilding, aiHighlightState.categoryFloor);
      }
      applyFreeHighlight();
      if (wants3d) {
        if (window.innerWidth <= 1050) {
          routeStackState.reopenPanelAfterClose = true;
          collapseFreePanel();
        }
        await openHighlightStack3d(validIds, aiHighlightState.categoryLabel || 'Выделенные объекты', { category: act.category || '' });
      }
    }
    return;
  }

  const fallbackRooms = Array.isArray(data.roomIds) ? data.roomIds.filter(id => roomsMeta[id]) : [];
  if (fallbackRooms.length === 1 && !data.route && !scheduleViewOpen) {
    focusRoomFromAi(fallbackRooms[0]);
  }
}

async function submitAiQuery(query) {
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

  const historyPayload = aiMessages.slice(-8).map(m => ({
    role: m.role,
    text: m.role === 'user' ? (m.text || '') : (m.answer || ''),
    roomIds: Array.isArray(m.rooms) ? m.rooms.map(r => r.id).filter(Boolean) : [],
    entitySchedule: m.entitySchedule || null
  }));

  aiMessages.push({ role: 'user', text: query });
  aiLoading = true;
  aiPendingScrollToBottom = true;
  renderAiPanel();

  try {
    const requestPayload = {
      query,
      currentBuilding,
      currentFloor,
      userId: ensureUserId(),
      clientProfile: {
        role: userProfile.role || 'student',
        targetName: userProfile.targetName || '',
        firstName: userProfile.firstName || '',
        telegramLinked: Boolean(userProfile.telegramLinked)
      },
      gps: {
        active: Boolean(gpsState && gpsState.active && gpsState.snapped),
        building: gpsState?.building || currentBuilding,
        floor: gpsState?.floor ?? currentFloor,
        x: gpsState?.snapped?.x ?? null,
        y: gpsState?.snapped?.y ?? null,
        nearestRoomId: gpsState?.nearestRoom?.id || null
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
      aiLastContextMeta = data.context_meta;
    }

    const queryWants3d = /\b(?:2[.,]5\s*d|25d|3\s*d|в\s+объ[её]ме|объ[её]мн\w+\s+режим)/i.test(query);
    await applyAiMapAction({ ...data, wants3d: queryWants3d });

    const roomStatusMap = new Map((data.rooms || []).map(r => [r.id, r]));
    const validRooms = (data.roomIds || [])
      .filter(id => roomsMeta[id])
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
      normalizedMapAction = { type: 'open_free_mode', floor: aiFreeFloorFilter === 'all' ? null : aiFreeFloorFilter };
    }
    if (!normalizedMapAction && validRooms.length === 1 && !data.route) {
      normalizedMapAction = {
        type: 'highlight_rooms',
        roomIds: [validRooms[0].id],
        floor: roomsMeta[validRooms[0].id]?.floor ?? currentFloor
      };
    }

    aiMessages.push({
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
    aiMessages.push({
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
    aiLoading = false;
    aiPendingScrollToBottom = true;
    if (panelMode === 'ai' && document.getElementById('panel')?.classList.contains('open')) {
      renderAiPanel();
    }
  }
}

// ================ ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ, ТЕМА И TELEGRAM ================

function ensureUserId() {
  if (!currentUserId) {
    currentUserId = 'web_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
    try { localStorage.setItem('rsreu_user_id', currentUserId); } catch (e) {}
  }
  return currentUserId;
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
  userProfile.theme = pref;
  try { localStorage.setItem('theme', pref); } catch (e) {}
  document.querySelectorAll('[data-theme-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeVal === pref);
  });
}

function getBrowserConnectionInfo() {
  if (typeof navigator === 'undefined') return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

function isWeakNetworkSignal() {
  if (Date.now() < networkWeakSignalUntil) return true;
  const conn = getBrowserConnectionInfo();
  if (!conn) return false;
  const eff = String(conn.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g') return true;
  if (typeof conn.rtt === 'number' && conn.rtt >= 900) return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink <= 0.45) return true;
  if (conn.saveData === true) return true;
  return false;
}

function isManualOfflineMode() {
  return userProfile.networkMode === 'offline';
}

function isOfflineModeActive() {
  if (userProfile.networkMode === 'offline') return true;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (isWeakNetworkSignal()) return true;
  return false;
}

function markWeakNetworkSignal(durationMs = 90000) {
  const wasOffline = isOfflineModeActive();
  networkWeakSignalUntil = Math.max(networkWeakSignalUntil, Date.now() + durationMs);
  syncOfflineModeUIState();
  if (!wasOffline && isOfflineModeActive()) {
    showToast('Слабый сигнал сети — включён офлайн-режим');
  }
}

function clearWeakNetworkSignal() {
  if (networkWeakSignalUntil > 0) {
    networkWeakSignalUntil = 0;
    syncOfflineModeUIState();
  }
}

function syncOfflineModeUIState() {
  const active = isOfflineModeActive();
  document.documentElement.dataset.offlineMode = active ? 'true' : 'false';
  document.querySelectorAll('[data-netmode-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.netmodeVal === (userProfile.networkMode === 'offline' ? 'offline' : 'normal'));
  });
  refreshOfflineBadgesInPlace();
}

function applyNetworkMode(modePref, { notify = false } = {}) {
  const pref = modePref === 'offline' ? 'offline' : 'normal';
  userProfile.networkMode = pref;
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

function saveUserProfileLocalCache() {
  try {
    localStorage.setItem('rsreu_user_role', userProfile.role || 'student');
    localStorage.setItem('rsreu_user_target', userProfile.targetName || '');
    localStorage.setItem('rsreu_user_notif', userProfile.notificationsEnabled === false ? 'false' : 'true');
    localStorage.setItem('rsreu_user_linked', userProfile.telegramLinked ? 'true' : 'false');
    localStorage.setItem('rsreu_user_first_name', userProfile.firstName || '');
    localStorage.setItem('rsreu_user_username', userProfile.username || '');
    if (Array.isArray(userProfile.favorites)) {
      localStorage.setItem('rsreu_user_favorites', JSON.stringify(userProfile.favorites));
    }
    if (userProfile.recentViews && typeof userProfile.recentViews === 'object') {
      localStorage.setItem('rsreu_user_recent', JSON.stringify(userProfile.recentViews));
    }
    if (userProfile.lessonNotes && typeof userProfile.lessonNotes === 'object') {
      localStorage.setItem('rsreu_user_notes', JSON.stringify(userProfile.lessonNotes));
    }
  } catch (e) {}
}

function mergeServerUserIntoProfile(srvUser) {
  if (!srvUser) return;
  const localFavs = Array.isArray(userProfile.favorites) ? [...userProfile.favorites] : [];
  const localRecent = (userProfile.recentViews && typeof userProfile.recentViews === 'object') ? { ...userProfile.recentViews } : {};
  const localNotes = (userProfile.lessonNotes && typeof userProfile.lessonNotes === 'object') ? { ...userProfile.lessonNotes } : {};
  const localTarget = userProfile.targetName || '';
  const localRole = userProfile.role || 'student';
  let localTargetTs = 0;
  try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
  const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
  const keepLocalTarget = (localTargetTs > srvUpdatedAt) || (!srvUser.targetName && Boolean(localTarget));

  Object.assign(userProfile, srvUser);
  userProfile.telegramLinked = Boolean(srvUser.isTelegramLinked || srvUser.telegramLinked || srvUser.telegramId || srvUser.username);
  if (keepLocalTarget) {
    userProfile.targetName = localTarget;
    userProfile.role = localRole;
  }
  if ((!Array.isArray(userProfile.favorites) || userProfile.favorites.length === 0) && localFavs.length > 0) {
    userProfile.favorites = localFavs;
  }
  if ((!userProfile.recentViews || Object.keys(userProfile.recentViews).length === 0) && Object.keys(localRecent).length > 0) {
    userProfile.recentViews = localRecent;
  }
  if (!userProfile.lessonNotes || typeof userProfile.lessonNotes !== 'object') {
    userProfile.lessonNotes = localNotes;
  } else {
    userProfile.lessonNotes = { ...localNotes, ...userProfile.lessonNotes };
  }
  if (Array.isArray(srvUser.localMarkers)) {
    userProfile.localMarkers = srvUser.localMarkers;
  } else if (!Array.isArray(userProfile.localMarkers)) {
    userProfile.localMarkers = [];
  }
  saveUserProfileLocalCache();
  try { renderLocalMarkers(); } catch (e) {}
}

async function syncUserProfileToServer(patch = {}) {
  if (patch.targetName !== undefined || patch.role !== undefined) {
    try { localStorage.setItem('rsreu_user_target_ts', String(Date.now())); } catch (e) {}
    setTimeout(precacheUserScheduleInBackground, 300);
  }
  Object.assign(userProfile, patch);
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
      currentUserId = srvUser.id || uid;
      try { localStorage.setItem('rsreu_user_id', currentUserId); } catch (e) {}
      mergeServerUserIntoProfile(srvUser);
      updateUserMenuUI();
      updateSmartNextClassPill();
      aiLastContextMeta = null;
    }
  } catch (e) {
    console.warn('[profile] sync failed', e.message);
  }
}

function updateUserMenuUI() {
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
  const notifyCheck = document.getElementById('user-notif-checkbox');
  const logoutBtn = document.getElementById('user-logout-btn');

  const isLinked = Boolean(userProfile.telegramLinked || userProfile.isTelegramLinked || userProfile.telegramId);
  userProfile.telegramLinked = isLinked;

  const hasProfile = Boolean(isLinked);
  if (menuBtn) menuBtn.classList.toggle('active', hasProfile);
  if (menuIcon && menuInitial) {
    if (isLinked) {
      const rawName = String(userProfile.firstName || userProfile.username || 'П').trim().replace(/^@+/, '');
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
    if (!isLinked && addingPoiMode) {
      addingPoiMode = false;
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
      nameEl.textContent = userProfile.firstName || (userProfile.username ? `@${userProfile.username}` : 'Telegram-профиль');
    } else {
      nameEl.textContent = 'Гость';
    }
  }
  if (subEl) {
    if (isLinked && userProfile.targetName) {
      const displayLec = scheduleDirectory.lecturers.find(l => l.name === userProfile.targetName);
      subEl.textContent = userProfile.role === 'lecturer'
        ? `Преподаватель · ${displayLec ? (displayLec.fullName || displayLec.name) : userProfile.targetName}`
        : `Студент · Группа ${userProfile.targetName}`;
    } else if (isLinked) {
      subEl.textContent = 'Укажите свою учебную группу или ФИО преподавателя';
    } else {
      subEl.textContent = 'Войдите через Telegram для наиболее удобного взаимодействия!';
    }
  }
  if (targetInput) {
    if (document.activeElement !== targetInput) {
      if (userProfile.role === 'lecturer' && userProfile.targetName) {
        const displayLec = scheduleDirectory.lecturers.find(l => l.name === userProfile.targetName);
        targetInput.value = displayLec ? (displayLec.fullName || displayLec.name) : userProfile.targetName;
      } else {
        targetInput.value = userProfile.targetName || '';
      }
    }
  }
  if (targetClear) {
    targetClear.classList.toggle('hidden', !(targetInput && targetInput.value));
  }
  const canShowSched = Boolean(isLinked && userProfile.targetName);
  const canShowCheatsheet = Boolean(isLinked && userProfile.role === 'student' && userProfile.targetName);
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
  if (notifyCheck) {
    notifyCheck.checked = userProfile.notificationsEnabled !== false;
  }
  const chatBubblesCheck = document.getElementById('user-chat-bubbles-checkbox');
  if (chatBubblesCheck) {
    chatBubblesCheck.checked = Boolean(chatBubblesVisible);
  }
  const activeThemePref = userProfile.theme || document.documentElement.dataset.themePref || localStorage.getItem('theme') || 'system';
  document.querySelectorAll('[data-theme-val]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeVal === activeThemePref);
  });
}

function setupUserProfileAndTheme() {
  const wrap = document.getElementById('user-menu-wrap');
  const btn = document.getElementById('user-menu-btn');
  const dropdown = document.getElementById('user-dropdown');
  const targetInput = document.getElementById('user-target-input');
  const targetClear = document.getElementById('user-target-clear');
  const suggestions = document.getElementById('user-target-suggestions');
  const openSchedBtn = document.getElementById('user-open-schedule-btn');
  const botLink = document.getElementById('user-tg-deeplink');
  const feedbackEl = document.getElementById('user-tg-feedback');
  const notifyCheck = document.getElementById('user-notif-checkbox');
  const logoutBtn = document.getElementById('user-logout-btn');

  applyTheme(localStorage.getItem('theme') || 'system');
  applyNetworkMode(localStorage.getItem('radikmap_network_mode') || 'normal', { notify: false });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      if ((userProfile.theme || localStorage.getItem('theme') || 'system') === 'system') {
        applyTheme('system');
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemThemeChange);
    else if (mq.addListener) mq.addListener(onSystemThemeChange);
  }

  if (!wrap || !btn || !dropdown) return;

  const stopAuthSessionPolling = () => {
    if (authPollTimer) {
      clearInterval(authPollTimer);
      authPollTimer = null;
    }
  };

  const checkPendingAuthSessionOnce = async () => {
    if (!activeAuthSessionToken || userProfile.telegramLinked) {
      stopAuthSessionPolling();
      return;
    }
    try {
      const res = await fetch('/api/user/auth-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'session-check',
          sessionToken: activeAuthSessionToken,
          role: userProfile.role,
          targetName: userProfile.targetName,
          theme: userProfile.theme
        })
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === 'expired') {
        stopAuthSessionPolling();
        activeAuthSessionToken = '';
        return;
      }
      if (data.status === 'verified' && data.user) {
        stopAuthSessionPolling();
        activeAuthSessionToken = '';
        currentUserId = data.user.id;
        try { localStorage.setItem('rsreu_user_id', currentUserId); } catch (e) {}
        mergeServerUserIntoProfile(data.user);
        userProfile.telegramLinked = true;
        if (feedbackEl) feedbackEl.classList.add('hidden');
        updateUserMenuUI();
        renderLocalMarkers();
        if (scheduleViewOpen) {
          const view = document.getElementById('schedule-view');
          if (view) updateScheduleSidebarListInPlace(view);
        }
        showToast('Telegram успешно подключён!');
        haptic('success');
      }
    } catch (e) {}
  };

  const startAuthSessionPolling = () => {
    stopAuthSessionPolling();
    if (!activeAuthSessionToken || userProfile.telegramLinked) return;
    authPollTimer = setInterval(checkPendingAuthSessionOnce, 2000);
  };

  window.addEventListener('focus', () => {
    if (activeAuthSessionToken && !userProfile.telegramLinked) {
      checkPendingAuthSessionOnce();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && activeAuthSessionToken && !userProfile.telegramLinked) {
      checkPendingAuthSessionOnce();
    }
  });

  const startBrowserDeepLinkSession = async () => {
    try {
      const res = await fetch('/api/user/auth-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'session-start' })
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.botUsername) botUsername = data.botUsername;
      if (data.sessionToken) {
        activeAuthSessionToken = data.sessionToken;
        startAuthSessionPolling();
      }
      if (botLink && data.botLink) {
        botLink.href = data.botLink;
        botLink.classList.remove('hidden');
      }
      return data;
    } catch (e) {
      return null;
    }
  };

  if (botLink) {
    botLink.addEventListener('click', async (e) => {
      if (userProfile.telegramLinked) return;
      if (feedbackEl) {
        feedbackEl.textContent = 'Нажмите «Запустить / Start» в открывшемся боте Telegram — вход выполнится автоматически…';
        feedbackEl.classList.remove('error', 'hidden');
      }
      if (activeAuthSessionToken && botLink.href && botLink.href.includes('start=login_')) {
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
      closeSearchDropdown();
      const panel = document.getElementById('panel');
      if (panel && panel.classList.contains('open')) {
        if (panelMode === 'room') closeRoomPanel();
        else if (panelMode === 'ai') closeAiPanel();
        else collapseFreePanel();
      }
      dropdown.classList.remove('hidden');
      if (backdrop) backdrop.classList.remove('hidden');
      btn.setAttribute('aria-expanded', 'true');
      btn.classList.add('open-active');
      document.body.classList.add('mobile-profile-open');
      updateUserMenuUI();
      if (!userProfile.telegramLinked) {
        startBrowserDeepLinkSession();
      }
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

    const groupMatches = (scheduleDirectory.groups || [])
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

    const lecMatches = (scheduleDirectory.lecturers || [])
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
      <button type="button" class="user-target-option ${userProfile.targetName === item.name ? 'active' : ''}" data-target-role="${escapeHtml(item.role)}" data-target-val="${escapeHtml(item.name)}" data-target-display="${escapeHtml(item.display)}">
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
        userProfile.role = nextRole;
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
      if (userProfile.targetName) {
        syncUserProfileToServer({ targetName: '' });
        updateUserMenuUI();
      }
      return;
    }
    const norm = rawVal.toLowerCase().replace(/ё/g, 'е').replace(/^группа\s+/i, '').trim();
    const exactGroup = (scheduleDirectory.groups || []).find(
      g => String(g.name || '').toLowerCase().replace(/ё/g, 'е') === norm
    );
    if (exactGroup) {
      if (userProfile.targetName !== exactGroup.name || userProfile.role !== 'student') {
        userProfile.role = 'student';
        targetInput.value = exactGroup.name;
        syncUserProfileToServer({ role: 'student', targetName: exactGroup.name });
        updateUserMenuUI();
        if (showFeedback) showToast(`Выбрана группа ${exactGroup.name}`);
      }
      return;
    }
    const exactLec = (scheduleDirectory.lecturers || []).find(
      l => String(l.name || '').toLowerCase().replace(/ё/g, 'е') === norm ||
           String(l.fullName || '').toLowerCase().replace(/ё/g, 'е') === norm
    );
    if (exactLec) {
      const disp = exactLec.fullName || exactLec.name;
      if (userProfile.targetName !== exactLec.name || userProfile.role !== 'lecturer') {
        userProfile.role = 'lecturer';
        targetInput.value = disp;
        syncUserProfileToServer({ role: 'lecturer', targetName: exactLec.name });
        updateUserMenuUI();
        if (showFeedback) showToast(`Выбран преподаватель: ${disp}`);
      }
      return;
    }
    // Если пользователь ввёл номер группы вручную (даже если справочник ещё грузится)
    const cleanedGroup = rawVal.replace(/^группа\s+/i, '').trim();
    if (cleanedGroup && cleanedGroup !== userProfile.targetName) {
      const nextRole = /\s/.test(cleanedGroup) && !/\d/.test(cleanedGroup) ? 'lecturer' : 'student';
      userProfile.role = nextRole;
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
      if (!userProfile.targetName) return;
      closeUserDropdown();
      const entityType = userProfile.role === 'lecturer' ? 'lecturer' : 'group';
      openEntitySchedule(entityType, userProfile.targetName);
    });
  }

  const openCheatsheetBtn = document.getElementById('user-open-cheatsheet-btn');
  if (openCheatsheetBtn) {
    openCheatsheetBtn.addEventListener('click', async () => {
      if (!userProfile.targetName) return;
      closeUserDropdown();
      await openEntitySchedule('group', userProfile.targetName);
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

  if (notifyCheck) {
    notifyCheck.addEventListener('change', () => {
      syncUserProfileToServer({ notificationsEnabled: notifyCheck.checked });
      showToast(notifyCheck.checked ? 'Уведомления о парах включены' : 'Уведомления о парах отключены');
    });
  }

  const chatBubblesCheck = document.getElementById('user-chat-bubbles-checkbox');
  if (chatBubblesCheck) {
    chatBubblesCheck.checked = Boolean(chatBubblesVisible);
    chatBubblesCheck.addEventListener('change', () => {
      toggleChatBubblesLayer(chatBubblesCheck.checked);
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      currentUserId = '';
      userProfile = {
        role: 'student',
        targetName: '',
        notificationsEnabled: true,
        telegramLinked: false,
        firstName: '',
        username: '',
        favorites: [],
        recentViews: {},
        lessonNotes: {},
        localMarkers: [],
        theme: userProfile.theme || 'system'
      };
      try {
        localStorage.removeItem('rsreu_user_id');
        localStorage.removeItem('rsreu_user_role');
        localStorage.removeItem('rsreu_user_target');
        localStorage.removeItem('rsreu_user_notif');
        localStorage.removeItem('rsreu_user_linked');
        localStorage.removeItem('rsreu_user_first_name');
        localStorage.removeItem('rsreu_user_username');
        localStorage.removeItem('rsreu_user_favorites');
        localStorage.removeItem('rsreu_user_recent');
        localStorage.removeItem('rsreu_user_notes');
      } catch (e) {}
      updateUserMenuUI();
      renderLocalMarkers();
      if (scheduleViewOpen) {
        const view = document.getElementById('schedule-view');
        if (view) updateScheduleSidebarListInPlace(view);
      }
      showToast('Вы вышли из аккаунта');
    });
  }

  (async () => {
    try {
      if (tg && tg.initData && telegramUser) {
        let localTargetTs = 0;
        try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
        const res = await fetch('/api/user/auth-telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'webapp',
            initData: tg.initData,
            unsafeUser: telegramUser,
            role: userProfile.role,
            targetName: userProfile.targetName,
            theme: userProfile.theme,
            targetUpdatedAt: localTargetTs
          })
        });
        if (res.ok) {
          const data = await res.json();
          const srvUser = data.user || data.profile;
          if (data.ok && srvUser) {
            currentUserId = srvUser.id;
            try { localStorage.setItem('rsreu_user_id', currentUserId); } catch (e) {}
            const prevLocalFavs = Array.isArray(userProfile.favorites) ? [...userProfile.favorites] : [];
            const prevLocalTarget = userProfile.targetName || '';
            const prevLocalRole = userProfile.role || 'student';
            const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
            mergeServerUserIntoProfile(srvUser);
            userProfile.telegramLinked = true;
            saveUserProfileLocalCache();
            const restorePatch = {};
            if ((!Array.isArray(srvUser.favorites) || srvUser.favorites.length === 0) && prevLocalFavs.length > 0) {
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
            if (scheduleViewOpen) {
              const view = document.getElementById('schedule-view');
              if (view) updateScheduleSidebarListInPlace(view);
            }
            return;
          }
        }
      }

      if (currentUserId) {
        let localTargetTs = 0;
        try { localTargetTs = Number(localStorage.getItem('rsreu_user_target_ts')) || 0; } catch (e) {}
        const res = await fetch(`/api/user/profile?userId=${encodeURIComponent(currentUserId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.botUsername) botUsername = data.botUsername;
          const srvUser = data.user || data.profile;
          if (srvUser) {
            const localTheme = localStorage.getItem('theme');
            const prevLocalFavs = Array.isArray(userProfile.favorites) ? [...userProfile.favorites] : [];
            const prevLocalTarget = userProfile.targetName || '';
            const prevLocalRole = userProfile.role || 'student';
            const srvUpdatedAt = Number(srvUser.updatedAt) || 0;
            mergeServerUserIntoProfile(srvUser);
            if (!localTheme) {
              userProfile.theme = 'system';
            }
            applyTheme(userProfile.theme);
            const restorePatch = {};
            if ((!Array.isArray(srvUser.favorites) || srvUser.favorites.length === 0) && prevLocalFavs.length > 0) {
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
            if (scheduleViewOpen) {
              const view = document.getElementById('schedule-view');
              if (view) updateScheduleSidebarListInPlace(view);
            }
          } else if (userProfile.telegramLinked || userProfile.targetName || userProfile.firstName || userProfile.username) {
            await syncUserProfileToServer({
              role: userProfile.role || 'student',
              targetName: userProfile.targetName || '',
              notificationsEnabled: userProfile.notificationsEnabled !== false,
              firstName: userProfile.firstName || '',
              username: userProfile.username || '',
              favorites: Array.isArray(userProfile.favorites) ? userProfile.favorites : [],
              recentViews: userProfile.recentViews && typeof userProfile.recentViews === 'object' ? userProfile.recentViews : {},
              theme: userProfile.theme || 'system'
            });
          }
        }
      }
    } catch (e) {}
    updateUserMenuUI();
  })();
}

// ================ СБРОС ВИДА ================

function setupResetControl() {
  const ResetControl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const wrap = L.DomUtil.create('div', 'leaflet-control-reset');
      const btn = L.DomUtil.create('button', 'reset-view-btn', wrap);
      btn.title = 'Сбросить вид';
      btn.innerHTML = '<i class="mdi mdi-image-filter-center-focus"></i>';
      L.DomEvent.disableClickPropagation(wrap);
      btn.addEventListener('click', resetView);
      return wrap;
    }
  });
  return new ResetControl();
}

function fitMapToBuildingBounds(bounds) {
  const { W, H } = currentSvgViewBox;
  if (window.innerWidth <= 768 && W > 0 && H > 0) {
    const mapSize = map.getSize();
    const availH = Math.max(240, (mapSize.y || window.innerHeight) - 124);
    const zoomByHeight = Math.log2(availH / H);
    const snappedZoom = Math.max(-2.5, Math.min(2, Math.floor(zoomByHeight * 4) / 4));
    map.setView([H / 2, W / 2], snappedZoom, { animate: false });
  } else {
    map.fitBounds(bounds);
  }
}

function resetView() {
  if (currentOverlay) {
    setMapBearing(0);
    const bounds = currentOverlay.getBounds();
    fitMapToBuildingBounds(bounds);
    scheduleLabelRefresh();
  }
}

// ================ НАВИГАЦИЯ ================

async function navigateToRoom(roomId) {
  if (scheduleViewOpen) {
    closeScheduleView({ updateHistory: false });
  }
  const meta = roomsMeta[roomId];
  if (!meta) return;
  const b = BUILDINGS[meta.building];
  if (!b) return;

  const availableFloors = Object.keys(b.floors).map(Number);
  let targetFloor = meta.floor;

  if (targetFloor == null || !availableFloors.includes(targetFloor)) {
    if (!availableFloors.length) {
      showToast(`Этажи корпуса «${b.name}» ещё не добавлены на карту`);
      return;
    }
    targetFloor = availableFloors[0];
  }

  pendingHighlight = roomId;
  currentBuilding = meta.building;
  await showFloor(meta.building, targetFloor);
  onRoomClick(roomId);
  setTimeout(() => panToRoom(roomId), 270);
}

// ================ ОТРИСОВКА ЭТАЖА ================

function computeShapeBBoxSvg(shape) {
  try {
    if (typeof shape.getBBox === 'function') {
      const bb = shape.getBBox();
      if (bb && (bb.width > 0 || bb.height > 0)) {
        return { minX: bb.x, minY: bb.y, maxX: bb.x + bb.width, maxY: bb.y + bb.height };
      }
    }
  } catch (e) {}
  const tag = (shape.tagName || '').toLowerCase();
  if (tag === 'rect') {
    const x = parseFloat(shape.getAttribute('x') || '0');
    const y = parseFloat(shape.getAttribute('y') || '0');
    const w = parseFloat(shape.getAttribute('width') || '0');
    const h = parseFloat(shape.getAttribute('height') || '0');
    if (w > 0 || h > 0) return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  }
  const coordsText = tag === 'path' ? shape.getAttribute('d') : shape.getAttribute('points');
  if (coordsText) {
    const nums = coordsText.match(/-?\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 4) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = Number(nums[i]), y = Number(nums[i + 1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (isFinite(minX) && (maxX > minX || maxY > minY)) {
        return { minX, minY, maxX, maxY };
      }
    }
  }
  return null;
}

async function showFloor(buildingCode, floorNum) {
  const b = BUILDINGS[buildingCode];
  const svgUrl = b?.floors?.[floorNum];
  if (!svgUrl) return;

  currentBuilding = buildingCode;
  currentFloor = floorNum;
  clearSelectedRoom();
  hoveredRoomId = null;

  const svgText = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
  svgCache[svgUrl] = svgText;
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return;

  const vb = svgEl.getAttribute('viewBox').split(/\s+/).map(Number);
  const W = vb[2], H = vb[3];
  currentSvgViewBox = { W, H };

  if (currentOverlay) map.removeLayer(currentOverlay);
  if (currentLabels) map.removeLayer(currentLabels);
  currentLabels = null;

  const bounds = [[0, 0], [H, W]];
  svgEl.setAttribute('preserveAspectRatio', 'none');
  currentOverlay = L.svgOverlay(svgEl, bounds).addTo(map);
  try { map.invalidateSize({ pan: false, animate: false }); } catch (e) {}
  fitMapToBuildingBounds(bounds);
  syncMapRotationTransform();
  syncMapLabelScale();

  setTimeout(() => {
    if (currentBuilding === buildingCode && currentFloor === floorNum && currentOverlay) {
      try { map.invalidateSize({ pan: false, animate: false }); } catch (e) {}
      syncMapRotationTransform();
      syncMapLabelScale();
    }
  }, 120);

  svgEl.style.pointerEvents = 'none';

  roomShapes = {};
  roomSvgCentroids = {};

  svgEl.querySelectorAll('rect[id], path[id], polygon[id], circle[id], ellipse[id]').forEach(shape => {
    const id = shape.getAttribute('id');
    if (!roomsMeta[id]) return;
    if (!roomShapes[id]) roomShapes[id] = [];
    roomShapes[id].push(shape);
  });

  svgEl.querySelectorAll('g[id]').forEach(g => {
    const id = g.getAttribute('id');
    if (!roomsMeta[id]) return;
    if (!roomShapes[id]) roomShapes[id] = [];
    g.querySelectorAll('rect, path, polygon, circle, ellipse').forEach(shape => {
      const ownId = shape.getAttribute('id');
      if (ownId && roomsMeta[ownId]) return;
      roomShapes[id].push(shape);
    });
  });

  // Очищаем кэш центров аудиторий для текущего этажа — он заполнится в placeLabels() напрямую в SVG-координатах
  roomSvgCentroids = {};

  Object.values(roomShapes).forEach(shapes => {
    shapes.forEach(s => {
      s.style.pointerEvents = 'auto';
      s.style.cursor = 'pointer';
      s.style.transition = 'filter 0.15s ease';
    });
  });

  const findRoomIdForShape = (el) => {
    let cur = el;
    while (cur && cur !== svgEl) {
      if (cur.nodeType === 1 && cur.hasAttribute && cur.hasAttribute('id')) {
        const id = cur.getAttribute('id');
        if (roomsMeta[id] && roomShapes[id]) return id;
      }
      cur = cur.parentNode;
    }
    return null;
  };

  svgEl.addEventListener('mouseover', (e) => {
    const id = findRoomIdForShape(e.target);
    if (!id || id === hoveredRoomId) return;
    if (hoveredRoomId) {
      (roomShapes[hoveredRoomId] || []).forEach(s => { s.style.filter = ''; });
    }
    hoveredRoomId = id;
    (roomShapes[id] || []).forEach(s => {
      s.style.filter = 'brightness(0.78) saturate(1.35)';
    });
  });

  svgEl.addEventListener('mouseout', (e) => {
    const nextEl = e.relatedTarget;
    const nextId = nextEl ? findRoomIdForShape(nextEl) : null;
    if (nextId === hoveredRoomId) return;
    if (hoveredRoomId) {
      (roomShapes[hoveredRoomId] || []).forEach(s => { s.style.filter = ''; });
      hoveredRoomId = null;
    }
  });

  svgEl.addEventListener('click', (e) => {
    if (addingPoiMode || pickingChatPinMode || (gpsState.active && gpsState.calibratingClick)) return;
    const id = findRoomIdForShape(e.target);
    if (!id) return;
    e.stopPropagation();
    haptic('light');

    if (panelMode === 'route') {
      handleRouteMapPick(id);
    } else {
      onRoomClick(id);
    }
  });

  updateTabActive();
  updateFloorSwitcher();
  applyFreeHighlight();
  refreshRoutePickHighlight();
  placeLabels();
  try { renderCommunityPoiMarkers(); } catch (e) {}
  try { renderLocalMarkers(); } catch (e) {}
  try { renderGpsPositionOnMap(); } catch (e) {}
  try { renderChatMapBubbles(); } catch (e) {}

  if (selectedRoomId && roomShapes[selectedRoomId]) selectRoom(selectedRoomId);
  if (pendingHighlight && roomShapes[pendingHighlight]) {
    const shapes = roomShapes[pendingHighlight];
    shapes.forEach(s => s.style.opacity = '0.65');
    setTimeout(() => shapes.forEach(s => s.style.opacity = ''), 1500);
    pendingHighlight = null;
  }

  if (routeState.path) redrawRoute();
}

// ================ ПОДПИСИ ================

function computeRoomCentroidInSvg(svgEl, shapes) {
  if (!shapes || !shapes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let anyValid = false;

  let invSvgCtm = null;
  try {
    const svgCtm = svgEl && typeof svgEl.getScreenCTM === 'function' ? svgEl.getScreenCTM() : null;
    if (svgCtm) invSvgCtm = svgCtm.inverse();
  } catch (e) {}

  for (const shape of shapes) {
    const bb = computeShapeBBoxSvg(shape);
    if (!bb) continue;
    let corners = [
      { x: bb.minX, y: bb.minY },
      { x: bb.maxX, y: bb.minY },
      { x: bb.minX, y: bb.maxY },
      { x: bb.maxX, y: bb.maxY }
    ];
    if (invSvgCtm && svgEl && typeof svgEl.createSVGPoint === 'function' && typeof shape.getScreenCTM === 'function') {
      try {
        const shapeCtm = shape.getScreenCTM();
        if (shapeCtm) {
          const relMat = invSvgCtm.multiply(shapeCtm);
          corners = corners.map(pt => {
            const svgPt = svgEl.createSVGPoint();
            svgPt.x = pt.x;
            svgPt.y = pt.y;
            const tr = svgPt.matrixTransform(relMat);
            return { x: tr.x, y: tr.y };
          });
        }
      } catch (e) {}
    }
    for (const c of corners) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
      anyValid = true;
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
  }

  if (!anyValid) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

function scheduleLabelRefresh() {
  if (labelTimer) clearTimeout(labelTimer);
  labelTimer = setTimeout(() => {
    labelTimer = null;
    syncMapRotationTransform();
    syncMapLabelScale();
    if (!currentLabels) placeLabels();
  }, 120);
}

function placeLabels() {
  if (currentLabels) map.removeLayer(currentLabels);
  currentLabels = L.layerGroup().addTo(map);

  const { H } = currentSvgViewBox;
  const svgEl = currentOverlay ? currentOverlay.getElement() : null;

  for (const [id, shapes] of Object.entries(roomShapes)) {
    const meta = roomsMeta[id];
    const labelText = meta?.shortName;
    if (!labelText) continue;

    let centroid = roomSvgCentroids[id];
    if (!centroid) {
      centroid = computeRoomCentroidInSvg(svgEl, shapes);
      if (!centroid) continue;
      roomSvgCentroids[id] = centroid;
    }

    const latlng = L.latLng(H - centroid.y, centroid.x);
    const labelHtml = renderMultiline(labelText);

    const icon = L.divIcon({
      className: 'room-label-wrap',
      html: `<span class="room-label">${labelHtml}</span>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    L.marker(latlng, { icon, interactive: false, keyboard: false }).addTo(currentLabels);
  }
  syncMapRotationTransform();
  syncMapLabelScale();
}

window.addEventListener('resize', scheduleLabelRefresh);

// ================ «СЕЙЧАС В АУДИТОРИИ» ================

function computeNowStatus(data) {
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

function resolveLessonBuildingCode(lesson) {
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
  if (lesson.roomId && typeof roomsMeta === 'object' && roomsMeta && roomsMeta[lesson.roomId]?.building) {
    return String(roomsMeta[lesson.roomId].building).toUpperCase().replace(/С/g, 'C');
  }
  return rawBld || 'C';
}

function formatRoomWithBuildingSuffix(cleanRoomShort, bldCode) {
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

function computeClientEntityNowStatus(data) {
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
    : (currentWeekStatusByEntityKey.get(entityKey) || data.days || []);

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
  if (todayIdx === -1 && data.isCurrentWeek !== false && !selectedScheduleWeekDate) {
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

function renderNowStatus(status) {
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
  const reviews = (communityState.reviews || []).filter(r => r.roomId === roomId);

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

    const existingUserReview = currentUserId
      ? ((communityState.userReviews || []).find(r => r && r.roomId === roomId) ||
         reviews.find(r => r && r.authorId === currentUserId))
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

function attachRoomActionListeners(panel, id) {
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

async function onRoomClick(id, { pushHistory = true, forceReload = false } = {}) {
  const meta = roomsMeta[id];
  const panel = document.getElementById('panel');

  if (currentRoomPanelId === id && panelMode === 'room' && !forceReload) {
    closeRoomPanel();
    return;
  }

  const token = ++roomRequestToken;

  // Если у помещения нет расписания (гардероб, буфет, туалет и т.д.), на мобилке открываем компактную панель,
  // а для аудитории с расписанием — разворачиваем панель полностью
  const isCompactRoom = !meta || !meta.building || !meta.classroom;
  panel.classList.toggle('mobile-compact', isCompactRoom);
  panel.classList.remove('mobile-minimized');
  panel.classList.toggle('mobile-expanded', !isCompactRoom && window.innerWidth <= 768);

  openPanel();
  panelMode = 'room';
  currentRoomPanelId = id;

  selectRoom(id);
  updateURL(id, { push: pushHistory });
  updatePanelHandle();
  syncModeUI();

  const title = formatRoomName(meta?.name || id);
  const b = meta ? BUILDINGS[meta.building] : null;

  const crumbs = b ? `${b.name}${meta.floor != null ? ' · ' + meta.floor + ' этаж' : ''}` : '';
  const shareIcon = `<i class="mdi mdi-share share-icon" title="Поделиться ссылкой"></i>`;
  const closeBtn = `<button class="close" onclick="closeRoomPanel()">✕</button>`;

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
  const shift = today.getDay() === 0 ? 1 : 1 - today.getDay();
  monday.setDate(today.getDate() + shift);
  const yyyy = monday.getFullYear();
  const mm = String(monday.getMonth() + 1).padStart(2, '0');
  const dd = String(monday.getDate()).padStart(2, '0');
  let isoDate = `${yyyy}-${mm}-${dd}`;
  if (selectedRoomWeekDate) {
    if (selectedRoomWeekDate.includes('-')) {
      isoDate = selectedRoomWeekDate;
    } else if (selectedRoomWeekDate.includes('.')) {
      isoDate = selectedRoomWeekDate.split('.').reverse().join('-');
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
        attachRoomActionListeners(panel, id);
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
        attachRoomActionListeners(panel, id);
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
        availableWeeks: availableScheduleWeeks
      },
      header,
      `${descriptionBlock}${communityBlock}`,
      id,
      isoDate
    );
    attachRoomActionListeners(panel, id);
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
    if (token !== roomRequestToken) return;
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

    if (token !== roomRequestToken) return;
    if (currentRoomPanelId !== id || panelMode !== 'room') return;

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
    attachRoomActionListeners(panel, id);
    applyMobileSheetSnapMeasurement(panel);
    haptic('success');
  } catch (err) {
    if (token !== roomRequestToken) return;
    if (currentRoomPanelId !== id || panelMode !== 'room') return;

    markWeakNetworkSignal();
    const shownOffline = await renderCachedRoomOffline(true);
    if (shownOffline) return;

    renderMissingRoomOfflinePlaceholder();
  }
}

// ================ ПОДЕЛИТЬСЯ (ЧИСТЫЕ ССЫЛКИ + ШТОРКА НА МОБИЛЬНЫХ) ================

function buildCleanShareUrl(paramsObj = {}) {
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

async function triggerSmartShare(cleanUrl, shareTitle = 'Карта и расписание РГРТУ') {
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

function attachShareListener(panel, id) {
  const icon = panel.querySelector('.share-icon');
  if (!icon) return;
  icon.addEventListener('click', async (e) => {
    e.stopPropagation();
    const meta = roomsMeta[id];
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

function showToast(text) {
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

function splitGroupAndLecturerClient(rawTail) {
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

function parseSchedule(html) {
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

  const availableWeeks = dateOptions.map(o => {
    const raw = o.textContent.trim();
    const isCurrent = /текущ/i.test(raw);
    return {
      value: o.value,
      rawLabel: raw,
      label: stripCurrentWeekTag(raw) || raw,
      isCurrent,
      selected: o.selected
    };
  });

  return { empty: false, days, weekType, availableWeeks };
}

function formatSubgroupDisplay(sg) {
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

function attachEntityInlineLinks(container) {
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

function normalizeLessonTimeSlot(rawTime) {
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

const STANDARD_TIME_SLOTS = [
  '08:10–09:45',
  '09:55–11:30',
  '11:40–13:15',
  '13:35–15:10',
  '15:20–16:55',
  '17:05–18:40',
  '18:45–20:10',
  '20:25–21:50'
];

function buildWeeklyScheduleTableHtml(days = [], { mode = 'group', nowDate = null } = {}) {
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
    const pairLabel = `${slotIdx + 1} пара`;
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

        const noteKey = `${day.dayName || ''}|${slot}|${(entry.subject || '').trim()}`;
        const rawNoteVal = (userProfile.lessonNotes && userProfile.lessonNotes[noteKey]);
        const savedNote = rawNoteVal
          ? (typeof rawNoteVal === 'object' ? String(rawNoteVal.text || '') : String(rawNoteVal))
          : '';
        const noteLabelStr = `${day.dayName || ''} · ${slot} · ${entry.subject || ''}`;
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

function scrollScheduleTableToToday(rootEl) {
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

let selectedRoomWeekDate = '';
let roomWeekDropdownOpen = false;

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

function stripCurrentWeekTag(str) {
  return String(str || '')
    .replace(/\s*\([^)]*текущ[^)]*\)/gi, '')
    .replace(/\s*\bтекущ(?:ая|ий|ее|ей)\b/gi, '')
    .trim();
}

function getRoomWeekTriggerLabel(data) {
  const dataWeeks = (data && Array.isArray(data.availableWeeks)) ? data.availableWeeks : [];
  const sourceWeeks = dataWeeks.length > 0 ? dataWeeks : availableScheduleWeeks;
  if (sourceWeeks.length > 0) {
    const found = selectedRoomWeekDate
      ? sourceWeeks.find(w => w.value === selectedRoomWeekDate || String(w.label || '').startsWith(selectedRoomWeekDate))
      : (sourceWeeks.find(w => w.selected) || sourceWeeks.find(w => w.isCurrent || w.isDefault));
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

function isRoomScheduleCachedOffline(roomId, isoDate = '') {
  try {
    if (!roomId) return false;
    if (isoDate && (offlineRoomKeysSet.has(`${roomId}:${isoDate}`) || localStorage.getItem(`radikmap_room_html_${roomId}_${isoDate}`))) {
      return true;
    }
    if (offlineRoomKeysSet.has(`${roomId}:latest`) || localStorage.getItem(`radikmap_room_html_${roomId}_latest`)) {
      return true;
    }
    const meta = roomsMeta[roomId];
    if (meta) {
      const shortName = getRoomScheduleShortName(meta) || meta.classroom || '';
      if (shortName && isEntityScheduleDownloadedOffline('classroom', shortName, selectedRoomWeekDate || isoDate)) {
        return true;
      }
    }
    return false;
  } catch (e) {
    return false;
  }
}

function renderSchedule(panel, title, data, header, descriptionBlock = '', roomId = null, isoDate = '') {
  const targetId = roomId || currentRoomPanelId;
  const nowStatus = computeNowStatus(data);

  const roomWeekTriggerLabel = getRoomWeekTriggerLabel(data);
  const weeks = (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0)
    ? data.availableWeeks
    : (availableScheduleWeeks.length > 0 ? availableScheduleWeeks : [{ value: '', label: roomWeekTriggerLabel, selected: true }]);

  const roomWeekOptionsHtml = weeks.map(w => {
    const isSelected = selectedRoomWeekDate
      ? w.value === selectedRoomWeekDate
      : Boolean(w.selected);
    const rawText = String(w.rawLabel || w.label || '');
    const isCurrentWeek = Boolean(w.isCurrent || w.isDefault) || /текущ/i.test(rawText);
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
        <button type="button" class="schedule-week-trigger borderless ${roomWeekDropdownOpen ? 'open' : ''}" id="room-week-trigger" title="Выбрать учебную неделю">
          <span>${escapeHtml(roomWeekTriggerLabel)}</span>
          <i class="mdi mdi-chevron-down"></i>
        </button>
        <div class="schedule-week-dropdown ${roomWeekDropdownOpen ? '' : 'hidden'}" id="room-week-dropdown">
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
      roomWeekDropdownOpen = !roomWeekDropdownOpen;
      roomWeekTrig.classList.toggle('open', roomWeekDropdownOpen);
      roomWeekDd.classList.toggle('hidden', !roomWeekDropdownOpen);
    });
    panel.querySelectorAll('[data-room-week-val]').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextWeek = opt.dataset.roomWeekVal || '';
        selectedRoomWeekDate = nextWeek;
        roomWeekDropdownOpen = false;
        roomWeekTrig.classList.remove('open');
        roomWeekDd.classList.add('hidden');
        if (currentRoomPanelId) {
          onRoomClick(currentRoomPanelId, { pushHistory: false, forceReload: true });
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

// ================ ПОЛНОЭКРАННЫЙ РАЗДЕЛ РАСПИСАНИЯ (ГРУППЫ И ПРЕПОДАВАТЕЛИ) ================

async function loadScheduleDirectory() {
  try {
    const res = await fetch('/api/schedule-directory');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    scheduleDirectory = {
      ready: Boolean(data.ready),
      groups: data.groups || [],
      lecturers: data.lecturers || [],
      classrooms: data.classrooms || []
    };
    try {
      localStorage.setItem('radikmap_offline_directory', JSON.stringify(scheduleDirectory));
    } catch (e) {}
    if (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0 && availableScheduleWeeks.length === 0) {
      availableScheduleWeeks = data.availableWeeks;
    }
  } catch (e) {
    try {
      const saved = localStorage.getItem('radikmap_offline_directory');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.groups)) {
          scheduleDirectory = parsed;
        }
      }
    } catch (err) {}
    console.warn('[schedule-directory offline fallback]', e.message);
  }
}

function updateScheduleURL({ push = false } = {}) {
  if (isPoppingState) return;
  const url = new URL(location);
  if (scheduleViewOpen) {
    url.searchParams.set('view', 'schedule');
    url.searchParams.delete('room');
    if (currentEntitySchedule && currentEntitySchedule.type && currentEntitySchedule.name) {
      url.searchParams.set('type', currentEntitySchedule.type);
      url.searchParams.set('name', currentEntitySchedule.name);
    } else {
      url.searchParams.delete('type');
      url.searchParams.delete('name');
    }
  } else {
    url.searchParams.delete('view');
    url.searchParams.delete('type');
    url.searchParams.delete('name');
  }
  const currentUrl = location.pathname + location.search;
  const newUrl = url.pathname + url.search;
  if (currentUrl === newUrl) return;
  if (push) history.pushState({}, '', url);
  else history.replaceState({}, '', url);
}

function closeScheduleView({ updateHistory = true } = {}) {
  const view = document.getElementById('schedule-view');
  if (!view) return;
  scheduleViewOpen = false;
  view.classList.remove('open');
  document.body.classList.remove('schedule-view-active', 'schedule-is-open');
  if (updateHistory) updateScheduleURL({ push: false });
  updatePanelHandle();
  syncModeUI();
  recordNavState();
  setTimeout(() => {
    if (!scheduleViewOpen) view.classList.add('hidden');
    syncMobileMapViewportWithSheet();
    map.invalidateSize({ animate: false });
    scheduleLabelRefresh();
  }, 380);
}

async function openScheduleDirectory(tab = null) {
  if (scheduleViewOpen && !tab) {
    closeScheduleView();
    return;
  }

  closeUserDropdown();
  closeSearchDropdown();
  if (panelMode === 'room') closeRoomPanel();
  else if (panelMode === 'route') closeRoutePanel();

  if (tab) directoryActiveTab = tab;
  scheduleViewOpen = true;
  scheduleMobileStep = 'list';
  document.body.classList.add('schedule-view-active', 'schedule-is-open');

  const view = document.getElementById('schedule-view');
  if (view) {
    view.classList.remove('hidden');
    requestAnimationFrame(() => view.classList.add('open'));
  }

  updatePanelHandle();
  syncModeUI();
  recordNavState();

  if (!scheduleDirectory.ready || (scheduleDirectory.groups.length === 0 && scheduleDirectory.lecturers.length === 0)) {
    renderScheduleWorkspace();
    await loadScheduleDirectory();
  }

  if (!currentEntitySchedule) {
    if (userProfile.telegramLinked && userProfile.targetName) {
      const entityType = userProfile.role === 'lecturer' ? 'lecturer' : 'group';
      await selectScheduleEntity(entityType, userProfile.targetName, { switchMobileToDetail: false });
      return;
    }
    if (window.innerWidth > 768) {
      const favFirst = userProfile.telegramLinked && Array.isArray(userProfile.favorites) ? userProfile.favorites[0] : '';
      if (favFirst && favFirst.includes(':')) {
        const [fType, ...fRest] = favFirst.split(':');
        const fName = fRest.join(':');
        if ((fType === 'group' || fType === 'lecturer') && fName) {
          await selectScheduleEntity(fType, fName, { switchMobileToDetail: false });
          return;
        }
      }
      if (scheduleDirectory.groups.length > 0) {
        const preferred = scheduleDirectory.groups.find(g => g.name === '546')
          || scheduleDirectory.groups.find(g => g.name === '445')
          || scheduleDirectory.groups[0];
        await selectScheduleEntity('group', preferred.name, { switchMobileToDetail: false });
        return;
      }
    }
  }

  updateScheduleURL({ push: false });
  renderScheduleWorkspace();
}

async function openEntitySchedule(type, name) {
  closeUserDropdown();
  closeSearchDropdown();
  if (panelMode === 'room') closeRoomPanel();
  else if (panelMode === 'route') closeRoutePanel();

  scheduleViewOpen = true;
  scheduleMobileStep = 'detail';
  directoryActiveTab = type === 'group' ? 'groups' : 'lecturers';
  document.body.classList.add('schedule-view-active', 'schedule-is-open');

  const view = document.getElementById('schedule-view');
  if (view) {
    view.classList.remove('hidden');
    requestAnimationFrame(() => view.classList.add('open'));
  }

  updatePanelHandle();
  syncModeUI();

  if (!scheduleDirectory.ready || (scheduleDirectory.groups.length === 0 && scheduleDirectory.lecturers.length === 0)) {
    await loadScheduleDirectory();
  }

  await selectScheduleEntity(type, name, { switchMobileToDetail: true });
}

function getDefaultAcademicWeekDisplay() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diffToMonday);
  const dd = String(mon.getDate()).padStart(2, '0');
  const mm = String(mon.getMonth() + 1).padStart(2, '0');
  const yyyy = mon.getFullYear();
  return `${dd}.${mm}.${yyyy} · знаменатель`;
}

function getCurrentWeekTriggerLabel() {
  let mondayDDMMYYYY = '';
  if (currentEntityData && Array.isArray(currentEntityData.days) && currentEntityData.days[0]?.date) {
    const [yyyy, mm, dd] = String(currentEntityData.days[0].date).split('-');
    if (yyyy && mm && dd) mondayDDMMYYYY = `${dd}.${mm}.${yyyy}`;
  }

  if (availableScheduleWeeks.length > 0) {
    const targetDate = selectedScheduleWeekDate || mondayDDMMYYYY;
    const found = (targetDate && availableScheduleWeeks.find(w => w.value === targetDate || String(w.label || '').startsWith(targetDate))) ||
                  availableScheduleWeeks.find(w => w.selected || String(w.label || '').toLowerCase().includes('текущ'));
    if (found) {
      const raw = String(found.label || found.value || '').trim();
      const m = raw.match(/(\d{2}\.\d{2}\.\d{4})/);
      const datePart = m ? m[1] : raw;
      const lower = raw.toLowerCase();
      let kind = '';
      if (lower.includes('знам')) kind = 'знаменатель';
      else if (lower.includes('числ')) kind = 'числитель';
      return kind ? `${datePart} · ${kind}` : datePart;
    }
  }

  if (mondayDDMMYYYY) {
    return `${mondayDDMMYYYY} · знаменатель`;
  }
  return getDefaultAcademicWeekDisplay();
}

let campusScheduleCache = null;

const DAY_NAME_TO_INDEX = {
  'понедельник': 0,
  'вторник': 1,
  'среда': 2,
  'четверг': 3,
  'пятница': 4,
  'суббота': 5,
  'воскресенье': 6
};

const RU_MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

function adaptScheduleDaysToTargetMonday(days, targetMondayISO) {
  if (!Array.isArray(days) || days.length === 0 || !targetMondayISO) return days;
  const parts = String(targetMondayISO).split('-').map(Number);
  if (parts.length !== 3 || isNaN(parts[0])) return days;
  const mondayDate = new Date(parts[0], parts[1] - 1, parts[2]);

  return days.map(d => {
    const dayNorm = String(d.dayName || '').toLowerCase().trim();
    const offset = DAY_NAME_TO_INDEX[dayNorm] !== undefined ? DAY_NAME_TO_INDEX[dayNorm] : 0;
    const curDate = new Date(mondayDate);
    curDate.setDate(mondayDate.getDate() + offset);

    const y = curDate.getFullYear();
    const m = String(curDate.getMonth() + 1).padStart(2, '0');
    const dayNum = String(curDate.getDate()).padStart(2, '0');
    const newIso = `${y}-${m}-${dayNum}`;
    const newDateLabel = `${curDate.getDate()} ${RU_MONTHS_GENITIVE[curDate.getMonth()]}`;

    return {
      ...d,
      date: newIso,
      dateLabel: newDateLabel,
      lessons: (d.lessons || []).map(l => ({ ...l, date: newIso }))
    };
  });
}

function resolveWeekParity(weekDate, availableWeeksList = availableScheduleWeeks) {
  if (!weekDate) return 'chisl';
  const item = Array.isArray(availableWeeksList) ? availableWeeksList.find(w => w.value === weekDate) : null;
  if (item) {
    const str = `${item.label || ''} ${item.rawLabel || ''}`.toLowerCase();
    if (str.includes('знам')) return 'znam';
    if (str.includes('числ')) return 'chisl';
  }
  const semStart = new Date(2026, 7, 31); // 31 августа 2026 = числитель
  const parts = String(weekDate).split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0])) {
    const cur = new Date(parts[0], parts[1] - 1, parts[2]);
    const diffWeeks = Math.floor((cur - semStart) / (7 * 24 * 3600 * 1000));
    return (diffWeeks % 2 === 0) ? 'chisl' : 'znam';
  }
  return 'chisl';
}

async function loadCampusFullScheduleCache() {
  if (campusScheduleCache) return campusScheduleCache;
  try {
    const res = await fetch('data/cache.json');
    if (!res.ok) return null;
    const json = await res.json();
    campusScheduleCache = json.cache || {};
    return campusScheduleCache;
  } catch (e) {
    return null;
  }
}

function getRoomScheduleShortName(meta) {
  if (!meta) return '';
  const type = String(meta.type || '').toLowerCase();
  const rawName = String(meta.name || meta.shortName || '').trim();
  if (type === 'gym' || /спортзал|спортивный зал|бассейн|стадион/i.test(rawName)) {
    return 'Спортзал';
  }
  const numMatch = rawName.match(/(?:^|\b)(?:ауд\.?|аудитория|каб\.?)?\s*(\d{2,4}[а-яa-z0-9/-]*)/i);
  if (numMatch && numMatch[1]) {
    return numMatch[1].replace(/\s+/g, '');
  }
  return rawName.replace(/^(аудитория|ауд\.?)\s*/i, '').trim() || String(meta.classroom || '');
}

function buildEntityScheduleFromCampusCache(type, name, weekDate = selectedScheduleWeekDate) {
  if (!campusScheduleCache) return null;
  try {
    const targetNorm = String(name || '').toLowerCase().replace(/ё/g, 'е').trim();
    const daysMap = new Map();

    for (const [roomId, roomEntry] of Object.entries(campusScheduleCache)) {
      if (!roomEntry || !Array.isArray(roomEntry.days)) continue;
      const meta = (typeof roomsMeta === 'object' && roomsMeta && roomsMeta[roomId]) || {};
      const shortName = getRoomScheduleShortName(meta) || meta.classroom || roomId;
      const bldCode = String(meta.building || 'C').toUpperCase().replace(/С/g, 'C');

      for (const d of roomEntry.days) {
        if (!daysMap.has(d.date)) {
          daysMap.set(d.date, { date: d.date, dayName: d.dayName, lessons: [] });
        }
        const dayObj = daysMap.get(d.date);

        for (const l of (d.lessons || [])) {
          let matches = false;
          if (type === 'group') {
            if (Array.isArray(l.groups) && l.groups.some(g => String(g).toLowerCase().trim() === targetNorm)) {
              matches = true;
            } else if (String(l.group || '').toLowerCase().includes(targetNorm)) {
              matches = true;
            }
          } else if (type === 'lecturer') {
            const lecStr = String(l.lecturer || '').toLowerCase().replace(/ё/g, 'е');
            if (lecStr.includes(targetNorm)) {
              matches = true;
            }
          } else if (type === 'classroom') {
            if (roomId === name || String(meta.classroom) === targetNorm || String(shortName).toLowerCase() === targetNorm) {
              matches = true;
            }
          }

          if (matches) {
            dayObj.lessons.push({
              ...l,
              roomId,
              roomShort: shortName,
              floor: meta.floor,
              building: l.building || bldCode,
              buildingName: l.buildingName || BUILDINGS[bldCode]?.name || 'Главный корпус'
            });
          }
        }
      }
    }

    let days = [...daysMap.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(d => {
        d.lessons.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
        return d;
      });

    const hasAnyLessons = days.some(d => d.lessons.length > 0);
    if (!hasAnyLessons) return null;

    if (weekDate) {
      days = adaptScheduleDaysToTargetMonday(days, weekDate);
    }

    return {
      entityType: type,
      name,
      fullName: type === 'group' ? `Группа ${name}` : name,
      days,
      availableWeeks: availableScheduleWeeks.length > 0 ? availableScheduleWeeks : undefined,
      selectedWeekDate: weekDate,
      isOfflineCopy: true
    };
  } catch (err) {
    return null;
  }
}

const OFFLINE_SCHEDULE_CACHE_PREFIX = 'radikmap_offline_schedule_v2_';
const OFFLINE_IDB_NAME = 'radikmap_offline_v1';
const OFFLINE_IDB_VERSION = 1;

let offlineIdbPromise = null;
const offlineEntityKeysSet = new Set();
const offlineRoomKeysSet = new Set();
const offlineEntityMemMap = new Map();
const offlineRoomMemMap = new Map();

function openOfflineScheduleIDB() {
  if (offlineIdbPromise) return offlineIdbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  offlineIdbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_IDB_NAME, OFFLINE_IDB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('entities')) {
          db.createObjectStore('entities');
        }
        if (!db.objectStoreNames.contains('rooms')) {
          db.createObjectStore('rooms');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return offlineIdbPromise;
}

async function initOfflineScheduleDB() {
  const db = await openOfflineScheduleIDB();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(['entities', 'rooms'], 'readonly');
      const entReq = tx.objectStore('entities').getAllKeys();
      const roomReq = tx.objectStore('rooms').getAllKeys();
      entReq.onsuccess = () => {
        for (const k of (entReq.result || [])) offlineEntityKeysSet.add(String(k));
      };
      roomReq.onsuccess = () => {
        for (const k of (roomReq.result || [])) offlineRoomKeysSet.add(String(k));
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (e) {}
}

function idbPutBatch(storeName, entries) {
  if (!entries || entries.length === 0) return Promise.resolve();
  return openOfflineScheduleIDB().then(db => {
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const [k, v] of entries) {
          store.put(v, k);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    });
  });
}

function idbGetOne(storeName, key) {
  return openOfflineScheduleIDB().then(db => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  });
}

function buildRoomScheduleDataFromDaysEntry(entry, isoDate = '') {
  if (!entry) return null;
  const parity = resolveWeekParity(isoDate);
  const weekType = parity === 'znam' ? 'Знаменатель' : 'числитель';
  const adaptedDays = (isoDate && Array.isArray(entry.days) && entry.days.length > 0 && entry.days[0]?.date !== isoDate)
    ? adaptScheduleDaysToTargetMonday(entry.days, isoDate)
    : (entry.days || []);
  const formattedWeeks = availableScheduleWeeks.map(w => ({
    ...w,
    selected: isoDate ? w.value === isoDate : Boolean(w.isDefault || w.isCurrent)
  }));
  return {
    empty: Boolean(entry.empty),
    days: adaptedDays,
    weekType: weekType.charAt(0).toUpperCase() + weekType.slice(1),
    availableWeeks: formattedWeeks
  };
}

function saveRoomScheduleToOfflineStorage(roomId, isoDate, html = '', parsedData = null) {
  if (!roomId) return;
  const now = Date.now();
  const specificKey = `${roomId}:${isoDate || 'default'}`;
  const latestKey = `${roomId}:latest`;
  const payload = { html: html || '', data: parsedData || null, isoDate, savedAt: now };

  offlineRoomKeysSet.add(specificKey);
  offlineRoomKeysSet.add(latestKey);
  offlineRoomMemMap.set(specificKey, payload);
  offlineRoomMemMap.set(latestKey, payload);

  idbPutBatch('rooms', [
    [specificKey, payload],
    [latestKey, payload]
  ]);

  if (html) {
    try {
      if (isoDate) localStorage.setItem(`radikmap_room_html_${roomId}_${isoDate}`, html);
      localStorage.setItem(`radikmap_room_html_${roomId}_latest`, html);
    } catch (e) {}
  }
}

async function getRoomScheduleFromOfflineStorageAsync(roomId, isoDate = '', meta = null) {
  if (!roomId) return null;
  const keysToTry = [];
  if (isoDate) keysToTry.push(`${roomId}:${isoDate}`);
  keysToTry.push(`${roomId}:latest`);

  for (const k of keysToTry) {
    let payload = offlineRoomMemMap.get(k);
    if (!payload) {
      payload = await idbGetOne('rooms', k);
      if (payload) offlineRoomMemMap.set(k, payload);
    }
    if (payload) {
      if (payload.html) return parseSchedule(payload.html);
      if (payload.data) return payload.data;
      if (Array.isArray(payload.days)) return buildRoomScheduleDataFromDaysEntry(payload, isoDate);
    }
  }

  if (meta) {
    const shortName = getRoomScheduleShortName(meta) || meta.classroom || '';
    if (shortName) {
      const entityData = await getEntityScheduleFromOfflineStorageAsync('classroom', shortName, selectedRoomWeekDate || isoDate);
      if (entityData && Array.isArray(entityData.days)) {
        return buildRoomScheduleDataFromDaysEntry(entityData, isoDate);
      }
    }
  }

  if (campusScheduleCache && campusScheduleCache[roomId]) {
    return buildRoomScheduleDataFromDaysEntry(campusScheduleCache[roomId], isoDate);
  }
  return null;
}

function saveEntityScheduleToOfflineStorage(type, name, weekDate, data) {
  if (!type || !name || !data) return;
  const key = `${type}:${name}`;
  const specificKey = `${key}:${weekDate || 'default'}`;
  const latestKey = `${key}:latest`;
  const curWeekVal = weekDate || data.selectedWeekDate || (data.selectedWeek && data.selectedWeek.value) || '';
  const parity = resolveWeekParity(curWeekVal, data.availableWeeks);
  const parityKey = `${key}:parity:${parity}`;
  const record = { data, savedAt: Date.now() };

  offlineEntityKeysSet.add(specificKey);
  offlineEntityKeysSet.add(latestKey);
  offlineEntityKeysSet.add(parityKey);
  offlineEntityMemMap.set(specificKey, record);
  offlineEntityMemMap.set(latestKey, record);
  offlineEntityMemMap.set(parityKey, record);

  idbPutBatch('entities', [
    [specificKey, record],
    [latestKey, record],
    [parityKey, record]
  ]);

  try {
    const serialized = JSON.stringify(record);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`, serialized);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`, serialized);
    localStorage.setItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`, serialized);
  } catch (e) {
    // Превышение квоты localStorage безопасно игнорируется — полные данные сохранены в IndexedDB
  }
}

function processAndStoreSemesterBundle(type, name, bundleData) {
  if (!bundleData) return;
  const weeksMap = bundleData.weeks;
  const idbBatch = [];
  const key = `${type}:${name}`;
  const now = Date.now();

  if (weeksMap && typeof weeksMap === 'object') {
    for (const [wVal, wData] of Object.entries(weeksMap)) {
      if (!wData || !Array.isArray(wData.days)) continue;
      const singleWeekPayload = {
        entityType: bundleData.entityType || type,
        name: bundleData.name || name,
        shortName: bundleData.shortName || name,
        fullName: bundleData.fullName || name,
        regalia: bundleData.regalia || '',
        department: bundleData.department || '',
        faculty: bundleData.faculty || '',
        facultyCode: bundleData.facultyCode || '',
        rooms: bundleData.rooms || [],
        lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
        nowStatus: bundleData.nowStatus,
        days: wData.days,
        empty: Boolean(wData.empty),
        isCurrentWeek: Boolean(wData.isCurrentWeek),
        availableWeeks: bundleData.availableWeeks,
        selectedWeek: wData.selectedWeek,
        selectedWeekDate: wVal,
        isGenuineRealWeek: true,
        isOfflineCopy: true,
        cheatSheet: bundleData.cheatSheet
      };
      const record = { data: singleWeekPayload, savedAt: now };
      const specificKey = `${key}:${wVal || 'default'}`;
      const parity = resolveWeekParity(wVal, bundleData.availableWeeks);
      const parityKey = `${key}:parity:${parity}`;

      offlineEntityKeysSet.add(specificKey);
      offlineEntityKeysSet.add(parityKey);
      offlineEntityKeysSet.add(`${key}:latest`);
      offlineEntityMemMap.set(specificKey, record);
      offlineEntityMemMap.set(parityKey, record);
      offlineEntityMemMap.set(`${key}:latest`, record);

      idbBatch.push([specificKey, record], [parityKey, record]);
      if (wData.isCurrentWeek) {
        idbBatch.push([`${key}:latest`, record]);
      }
    }

    if (idbBatch.length > 0) {
      idbPutBatch('entities', idbBatch);
    }

    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.open('rgrtu-map-v1.5.6').then(cache => {
        for (const [wVal, wData] of Object.entries(weeksMap)) {
          if (!wData || !Array.isArray(wData.days)) continue;
          const targetUrl = `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(wVal)}`;
          const singleWeekPayload = {
            entityType: bundleData.entityType || type,
            name: bundleData.name || name,
            shortName: bundleData.shortName || name,
            fullName: bundleData.fullName || name,
            regalia: bundleData.regalia || '',
            department: bundleData.department || '',
            faculty: bundleData.faculty || '',
            facultyCode: bundleData.facultyCode || '',
            rooms: bundleData.rooms || [],
            lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
            nowStatus: bundleData.nowStatus,
            days: wData.days,
            isCurrentWeek: Boolean(wData.isCurrentWeek),
            availableWeeks: bundleData.availableWeeks,
            selectedWeek: wData.selectedWeek,
            selectedWeekDate: wVal,
            isGenuineRealWeek: true,
            cheatSheet: bundleData.cheatSheet
          };
          const fakeResp = new Response(JSON.stringify(singleWeekPayload), {
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
          cache.put(targetUrl, fakeResp).catch(() => {});
        }
      }).catch(() => {});
    }
  }

  saveEntityScheduleToOfflineStorage(type, name, '', bundleData);
}

function hydrateOfflinePayloadForWeek(parsed, weekDate, isExact) {
  if (!parsed || !parsed.data) return null;
  if (isExact) {
    return {
      ...parsed.data,
      isOfflineCopy: !navigator.onLine,
      isGenuineRealWeek: true
    };
  }
  const adaptedDays = adaptScheduleDaysToTargetMonday(parsed.data.days, weekDate);
  return {
    ...parsed.data,
    days: adaptedDays,
    selectedWeekDate: weekDate,
    isOfflineCopy: true,
    isParityAdapted: true
  };
}

function getEntityScheduleFromOfflineStorage(type, name, weekDate) {
  try {
    const key = `${type}:${name}`;
    const specificKey = `${key}:${weekDate || 'default'}`;
    const targetParity = resolveWeekParity(weekDate);
    const parityKey = `${key}:parity:${targetParity}`;
    const latestKey = `${key}:latest`;

    const memExact = offlineEntityMemMap.get(specificKey);
    if (memExact) return hydrateOfflinePayloadForWeek(memExact, weekDate, true);
    const exactRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`);
    if (exactRaw) {
      const parsed = JSON.parse(exactRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, true);
    }

    const memParity = offlineEntityMemMap.get(parityKey);
    if (memParity) return hydrateOfflinePayloadForWeek(memParity, weekDate, false);
    const parityRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`);
    if (parityRaw) {
      const parsed = JSON.parse(parityRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, false);
    }

    const memLatest = offlineEntityMemMap.get(latestKey);
    if (memLatest) return hydrateOfflinePayloadForWeek(memLatest, weekDate, false);
    const latestRaw = localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`);
    if (latestRaw) {
      const parsed = JSON.parse(latestRaw);
      if (parsed && parsed.data) return hydrateOfflinePayloadForWeek(parsed, weekDate, false);
    }
    return null;
  } catch (e) {
    return null;
  }
}

async function getEntityScheduleFromOfflineStorageAsync(type, name, weekDate) {
  const syncRes = getEntityScheduleFromOfflineStorage(type, name, weekDate);
  if (syncRes) return syncRes;

  const key = `${type}:${name}`;
  const specificKey = `${key}:${weekDate || 'default'}`;
  const targetParity = resolveWeekParity(weekDate);
  const parityKey = `${key}:parity:${targetParity}`;
  const latestKey = `${key}:latest`;

  const exact = await idbGetOne('entities', specificKey);
  if (exact && exact.data) {
    offlineEntityMemMap.set(specificKey, exact);
    return hydrateOfflinePayloadForWeek(exact, weekDate, true);
  }
  const parity = await idbGetOne('entities', parityKey);
  if (parity && parity.data) {
    offlineEntityMemMap.set(parityKey, parity);
    return hydrateOfflinePayloadForWeek(parity, weekDate, false);
  }
  const latest = await idbGetOne('entities', latestKey);
  if (latest && latest.data) {
    offlineEntityMemMap.set(latestKey, latest);
    return hydrateOfflinePayloadForWeek(latest, weekDate, false);
  }
  return null;
}

function isEntityScheduleDownloadedOffline(type, name, weekDate) {
  try {
    if (!type || !name) return false;
    const key = `${type}:${name}`;
    const specificKey = `${key}:${weekDate || 'default'}`;
    const targetParity = resolveWeekParity(weekDate);
    const parityKey = `${key}:parity:${targetParity}`;
    const latestKey = `${key}:latest`;
    if (
      offlineEntityKeysSet.has(specificKey) ||
      offlineEntityKeysSet.has(parityKey) ||
      offlineEntityKeysSet.has(latestKey)
    ) {
      return true;
    }
    return Boolean(
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${specificKey}`) ||
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${parityKey}`) ||
      localStorage.getItem(`${OFFLINE_SCHEDULE_CACHE_PREFIX}${latestKey}`)
    );
  } catch (e) {
    return false;
  }
}

function refreshOfflineBadgesInPlace() {
  const showChip = isOfflineModeActive();

  const schedToolbarActions = document.querySelector('#schedule-view .schedule-table-toolbar .schedule-toolbar-actions');
  let schedChip = document.getElementById('schedule-offline-chip');
  if (!showChip) {
    if (schedChip) schedChip.remove();
  } else if (schedToolbarActions && currentEntityData) {
    const t = currentEntityData.entityType || currentEntitySchedule?.type || '';
    const n = currentEntityData.name || currentEntitySchedule?.name || '';
    const saved = isEntityScheduleDownloadedOffline(t, n, selectedScheduleWeekDate);
    if (!schedChip) {
      schedChip = document.createElement('button');
      schedChip.type = 'button';
      schedChip.id = 'schedule-offline-chip';
      schedChip.className = `schedule-offline-chip ${saved ? 'synced' : 'not-saved'}`;
      schedChip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (schedChip.classList.contains('not-saved') && !schedChip.classList.contains('syncing')) {
          const curT = currentEntityData?.entityType || currentEntitySchedule?.type || '';
          const curN = currentEntityData?.name || currentEntitySchedule?.name || '';
          handleOfflineChipClickForEntity(schedChip, curT, curN, selectedScheduleWeekDate);
        }
      });
      schedToolbarActions.insertBefore(schedChip, schedToolbarActions.firstChild);
    }
    if (!schedChip.classList.contains('syncing')) {
      schedChip.classList.toggle('synced', saved);
      schedChip.classList.toggle('not-saved', !saved);
      schedChip.title = saved ? 'Расписание сохранено офлайн' : 'Не сохранено офлайн — нажмите, чтобы скачать';
      schedChip.setAttribute('aria-label', schedChip.title);
      schedChip.innerHTML = `<i class="mdi ${saved ? 'mdi-cloud-outline' : 'mdi-cloud-off-outline'}"></i>`;
    }
  }

  const roomToolbarActions = document.querySelector('#panel .room-schedule-toolbar .schedule-toolbar-actions');
  let roomChip = document.getElementById('room-offline-chip');
  if (!showChip) {
    if (roomChip) roomChip.remove();
  } else if (roomToolbarActions && currentRoomPanelId && panelMode === 'room') {
    const saved = isRoomScheduleCachedOffline(currentRoomPanelId, selectedRoomWeekDate);
    if (!roomChip) {
      roomChip = document.createElement('button');
      roomChip.type = 'button';
      roomChip.id = 'room-offline-chip';
      roomChip.className = `schedule-offline-chip ${saved ? 'synced' : 'not-saved'}`;
      roomChip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (roomChip.classList.contains('not-saved') && !roomChip.classList.contains('syncing') && currentRoomPanelId) {
          onRoomClick(currentRoomPanelId, { pushHistory: false, forceReload: true });
        }
      });
      roomToolbarActions.insertBefore(roomChip, roomToolbarActions.firstChild);
    }
    if (!roomChip.classList.contains('syncing')) {
      roomChip.classList.toggle('synced', saved);
      roomChip.classList.toggle('not-saved', !saved);
      roomChip.title = saved ? 'Расписание сохранено офлайн' : 'Не сохранено офлайн — нажмите, чтобы скачать';
      roomChip.setAttribute('aria-label', roomChip.title);
      roomChip.innerHTML = `<i class="mdi ${saved ? 'mdi-cloud-outline' : 'mdi-cloud-off-outline'}"></i>`;
    }
  }
}

function buildMissingEntitySchedulePlaceholder(type, name, weekDate = '') {
  let meta = {
    entityType: type,
    name,
    shortName: name,
    fullName: type === 'group' ? `Группа ${name}` : (type === 'classroom' ? `Аудитория ${name}` : name),
    regalia: '',
    department: '',
    faculty: '',
    facultyCode: ''
  };
  if (type === 'group') {
    const g = (scheduleDirectory.groups || []).find(x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase());
    if (g) {
      meta.name = g.name;
      meta.faculty = g.faculty || '';
      meta.facultyCode = g.facultyCode || '';
    }
  } else if (type === 'lecturer') {
    const l = (scheduleDirectory.lecturers || []).find(
      x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase() ||
           String(x.fullName || '').toLowerCase() === String(name || '').toLowerCase()
    );
    if (l) {
      meta.name = l.name;
      meta.shortName = l.shortName || l.name;
      meta.fullName = l.fullName || l.name;
      meta.regalia = l.regalia || '';
      meta.department = l.department || '';
    }
  } else if (type === 'classroom') {
    const c = (scheduleDirectory.classrooms || []).find(
      x => String(x.name || '').toLowerCase() === String(name || '').toLowerCase() ||
           String(x.shortName || '').toLowerCase() === String(name || '').toLowerCase()
    );
    if (c) {
      meta.name = c.name;
      meta.shortName = c.shortName || c.name;
      meta.fullName = c.fullName || `Аудитория ${c.name}`;
      meta.regalia = `${c.floor != null ? c.floor + ' этаж · ' : ''}${c.buildingName || 'Главный корпус'}`;
    }
  }
  return {
    ...meta,
    rooms: [],
    lessonsCount: 0,
    days: [],
    empty: true,
    missingOffline: isOfflineModeActive(),
    availableWeeks: availableScheduleWeeks.length > 0 ? availableScheduleWeeks : undefined,
    selectedWeekDate: weekDate,
    isOfflineCopy: true
  };
}

async function handleOfflineChipClickForEntity(btn, type, name, weekDate) {
  if (!btn || !type || !name) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Нет подключения к сети для скачивания расписания');
    return;
  }
  btn.classList.add('syncing');
  btn.innerHTML = '<i class="mdi mdi-loading mdi-spin"></i>';
  try {
    const bundleUrl = `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&bundle=1`;
    const res = await fetch(bundleUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data.weeks && typeof data.weeks === 'object') {
      processAndStoreSemesterBundle(type, name, data);
    } else {
      saveEntityScheduleToOfflineStorage(type, name, weekDate, data);
    }

    if (weekDate) {
      try {
        const wRes = await fetch(`/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(weekDate)}`);
        if (wRes.ok) {
          const wData = await wRes.json();
          saveEntityScheduleToOfflineStorage(type, name, weekDate, wData);
          if (currentEntitySchedule && currentEntitySchedule.type === type && currentEntitySchedule.name === name) {
            currentEntityData = wData;
          }
        }
      } catch (err) {}
    } else if (currentEntitySchedule && currentEntitySchedule.type === type && currentEntitySchedule.name === name) {
      currentEntityData = data;
    }

    renderScheduleWorkspace();
    showToast('Расписание сохранено для офлайн-доступа');
    haptic('success');
  } catch (e) {
    btn.classList.remove('syncing');
    btn.innerHTML = '<i class="mdi mdi-cloud-off-outline"></i>';
    showToast('Не удалось скачать расписание — проверьте подключение');
    haptic('error');
  }
}

async function handleOfflineChipClickForRoom(btn, roomId, isoDate, title, header, descriptionBlock) {
  const meta = roomsMeta[roomId];
  if (!btn || !meta || !meta.building || !meta.classroom) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Нет подключения к сети для скачивания расписания');
    return;
  }
  btn.classList.add('syncing');
  btn.innerHTML = '<i class="mdi mdi-loading mdi-spin"></i>';
  try {
    const targetIso = isoDate || getDefaultWeekMondayISO();
    const url = `/api/schedule?building=${encodeURIComponent(meta.building)}&classroom=${encodeURIComponent(meta.classroom)}&date=${encodeURIComponent(targetIso)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const data = parseSchedule(html);
    saveRoomScheduleToOfflineStorage(roomId, targetIso, html, data);

    const shortName = getRoomScheduleShortName(meta) || meta.classroom;
    if (shortName) {
      try {
        const bRes = await fetch(`/api/entity-schedule?type=classroom&name=${encodeURIComponent(shortName)}&bundle=1`);
        if (bRes.ok) {
          const bData = await bRes.json();
          processAndStoreSemesterBundle('classroom', shortName, bData);
        }
      } catch (err) {}
    }

    const panel = document.getElementById('panel');
    if (panel && currentRoomPanelId === roomId && panelMode === 'room') {
      renderSchedule(panel, title, data, header, descriptionBlock, roomId, targetIso);
    } else {
      refreshOfflineBadgesInPlace();
    }
    showToast('Расписание аудитории сохранено офлайн');
    haptic('success');
  } catch (e) {
    btn.classList.remove('syncing');
    btn.innerHTML = '<i class="mdi mdi-cloud-off-outline"></i>';
    showToast('Не удалось скачать расписание аудитории');
    haptic('error');
  }
}

function getDefaultWeekMondayISO() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const shift = today.getDay() === 0 ? 1 : 1 - today.getDay();
  monday.setDate(today.getDate() + shift);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

async function storeUniversityOfflineBundleInIDB(bundle) {
  if (!bundle || typeof bundle !== 'object') return;
  const weeksList = Array.isArray(bundle.availableWeeks) && bundle.availableWeeks.length > 0
    ? bundle.availableWeeks
    : availableScheduleWeeks;
  if (weeksList.length > 0 && availableScheduleWeeks.length === 0) {
    availableScheduleWeeks = weeksList;
  }

  const now = Date.now();
  const roomEntries = [];
  if (bundle.rooms && typeof bundle.rooms === 'object') {
    for (const [roomId, rEntry] of Object.entries(bundle.rooms)) {
      if (!rEntry || !Array.isArray(rEntry.days)) continue;
      const iso = rEntry.isoDate || bundle.defaultWeek || '';
      const payload = { days: rEntry.days, empty: Boolean(rEntry.empty), isoDate: iso, savedAt: now };
      const k1 = `${roomId}:${iso || 'default'}`;
      const k2 = `${roomId}:latest`;
      offlineRoomKeysSet.add(k1);
      offlineRoomKeysSet.add(k2);
      offlineRoomMemMap.set(k1, payload);
      offlineRoomMemMap.set(k2, payload);
      roomEntries.push([k1, payload], [k2, payload]);
    }
  }

  const entityEntries = [];
  if (bundle.entities && typeof bundle.entities === 'object') {
    for (const [eKey, eBucket] of Object.entries(bundle.entities)) {
      if (!eBucket || !eBucket.weeks) continue;
      const meta = eBucket.meta || {};
      const firstColon = eKey.indexOf(':');
      const eType = meta.entityType || (firstColon > 0 ? eKey.slice(0, firstColon) : '');
      const eName = meta.name || (firstColon > 0 ? eKey.slice(firstColon + 1) : '');
      if (!eType || !eName) continue;

      for (const [wVal, wData] of Object.entries(eBucket.weeks)) {
        if (!wData || !Array.isArray(wData.days)) continue;
        const singleWeekPayload = {
          entityType: eType,
          name: eName,
          shortName: meta.shortName || eName,
          fullName: meta.fullName || eName,
          regalia: meta.regalia || '',
          department: meta.department || '',
          faculty: meta.faculty || '',
          facultyCode: meta.facultyCode || '',
          rooms: meta.rooms || [],
          lessonsCount: wData.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0),
          days: wData.days,
          empty: Boolean(wData.empty),
          isCurrentWeek: Boolean(wData.isCurrentWeek),
          availableWeeks: weeksList,
          selectedWeekDate: wVal,
          isGenuineRealWeek: true,
          isOfflineCopy: true
        };
        const record = { data: singleWeekPayload, savedAt: now };
        const specificKey = `${eType}:${eName}:${wVal}`;
        const parity = resolveWeekParity(wVal, weeksList);
        const parityKey = `${eType}:${eName}:parity:${parity}`;
        const latestKey = `${eType}:${eName}:latest`;

        offlineEntityKeysSet.add(specificKey);
        offlineEntityKeysSet.add(parityKey);
        offlineEntityKeysSet.add(latestKey);
        offlineEntityMemMap.set(specificKey, record);
        offlineEntityMemMap.set(parityKey, record);

        entityEntries.push([specificKey, record], [parityKey, record]);
        if (wData.isCurrentWeek || !offlineEntityMemMap.has(latestKey)) {
          offlineEntityMemMap.set(latestKey, record);
          entityEntries.push([latestKey, record]);
        }
      }
    }
  }

  // Записываем батчами в IndexedDB (быстро и без перегрузки UI)
  const CHUNK = 400;
  for (let i = 0; i < roomEntries.length; i += CHUNK) {
    await idbPutBatch('rooms', roomEntries.slice(i, i + CHUNK));
  }
  for (let i = 0; i < entityEntries.length; i += CHUNK) {
    await idbPutBatch('entities', entityEntries.slice(i, i + CHUNK));
  }
  refreshOfflineBadgesInPlace();
}

let isSchedulePrecacheRunning = false;
let universitySyncFollowupTimer = null;

async function precacheUserScheduleInBackground() {
  if (isSchedulePrecacheRunning) return;
  if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  isSchedulePrecacheRunning = true;

  try {
    await initOfflineScheduleDB();

    // 1. Приоритетные расписания пользователя (полный семестр 17 недель)
    const priorityTargets = [];
    const targetName = (userProfile.targetName || '').trim();
    const role = userProfile.role || 'student';
    if (targetName) {
      priorityTargets.push({ type: role === 'lecturer' ? 'lecturer' : 'group', name: targetName });
    }
    if (Array.isArray(userProfile.favorites)) {
      for (const fav of userProfile.favorites.slice(0, 4)) {
        const [fType, fName] = String(fav).split(':');
        if (fType && fName && !priorityTargets.some(t => t.type === fType && t.name === fName)) {
          priorityTargets.push({ type: fType, name: fName });
        }
      }
    }

    for (const target of priorityTargets) {
      try {
        const res = await fetch(`/api/entity-schedule?type=${encodeURIComponent(target.type)}&name=${encodeURIComponent(target.name)}&bundle=1`, { priority: 'low' });
        if (res.ok) {
          const data = await res.json();
          processAndStoreSemesterBundle(target.type, target.name, data);
        }
      } catch (e) {}
    }

    // 2. Загрузка полного сжатого пакета расписаний ВСЕГО вуза (группы, преподаватели, аудитории)
    try {
      const bundleRes = await fetch('/api/offline-university-bundle', { priority: 'low' });
      if (bundleRes.ok) {
        const bundle = await bundleRes.json();
        await storeUniversityOfflineBundleInIDB(bundle);

        if (bundle.serverSync && !bundle.serverSync.complete && !isManualOfflineMode() && typeof navigator !== 'undefined' && navigator.onLine) {
          if (universitySyncFollowupTimer) clearTimeout(universitySyncFollowupTimer);
          universitySyncFollowupTimer = setTimeout(() => {
            precacheUserScheduleInBackground();
          }, 22000);
        } else {
          await syncRemainingDirectoryEntitiesInBackground();
        }
      }
    } catch (e) {}
  } catch (e) {
    // ignore
  } finally {
    isSchedulePrecacheRunning = false;
  }
}

async function syncRemainingDirectoryEntitiesInBackground() {
  if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const missing = [];
  for (const g of (scheduleDirectory.groups || [])) {
    if (g?.name && !isEntityScheduleDownloadedOffline('group', g.name, '')) {
      missing.push({ type: 'group', name: g.name });
    }
  }
  for (const l of (scheduleDirectory.lecturers || [])) {
    if (l?.name && !isEntityScheduleDownloadedOffline('lecturer', l.name, '')) {
      missing.push({ type: 'lecturer', name: l.name });
    }
  }
  for (const c of (scheduleDirectory.classrooms || [])) {
    const cName = c?.name || c?.shortName;
    if (cName && !isEntityScheduleDownloadedOffline('classroom', cName, '')) {
      missing.push({ type: 'classroom', name: cName });
    }
  }
  if (missing.length === 0) return;

  const BATCH = 4;
  for (let i = 0; i < missing.length; i += BATCH) {
    if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) break;
    const chunk = missing.slice(i, i + BATCH);
    await Promise.all(chunk.map(async (item) => {
      try {
        const res = await fetch(`/api/entity-schedule?type=${encodeURIComponent(item.type)}&name=${encodeURIComponent(item.name)}&bundle=1`, { priority: 'low' });
        if (res.ok) {
          const data = await res.json();
          if (data.weeks && typeof data.weeks === 'object') {
            processAndStoreSemesterBundle(item.type, item.name, data);
          } else {
            saveEntityScheduleToOfflineStorage(item.type, item.name, '', data);
          }
        }
      } catch (e) {}
    }));
    refreshOfflineBadgesInPlace();
    if (i + BATCH < missing.length) {
      await new Promise(r => setTimeout(r, 150));
    }
  }
}

async function selectScheduleEntity(type, name, { switchMobileToDetail = true, weekDate = selectedScheduleWeekDate } = {}) {
  currentEntitySchedule = { type, name };
  scheduleDayFilter = 'all';
  if (switchMobileToDetail) scheduleMobileStep = 'detail';
  entityError = null;

  // 1. Моментальная подача из локального хранилища (память / localStorage / IndexedDB) или кэша кампуса
  const cachedOffline = getEntityScheduleFromOfflineStorage(type, name, weekDate) ||
                         (await getEntityScheduleFromOfflineStorageAsync(type, name, weekDate)) ||
                         buildEntityScheduleFromCampusCache(type, name, weekDate);
  if (cachedOffline) {
    currentEntityData = { ...cachedOffline, isOfflineCopy: isOfflineModeActive() };
    entityLoading = false;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
    // Если включён офлайн-режим (вручную, без интернета или при слабом сигнале), сразу выходим с готовым расписанием
    if (isOfflineModeActive()) {
      return;
    }
  } else if (isManualOfflineMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    currentEntityData = buildMissingEntitySchedulePlaceholder(type, name, weekDate);
    entityLoading = false;
    entityError = null;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
    return;
  } else {
    entityLoading = true;
    updateScheduleURL({ push: false });
    renderScheduleWorkspace();
  }

  try {
    const isExplicitWeek = Boolean(weekDate);
    const apiUrl = isExplicitWeek
      ? `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&date=${encodeURIComponent(weekDate)}`
      : `/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&bundle=1`;

    const reqStart = Date.now();
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error('Расписание не найдено');
    const data = await res.json();
    const elapsed = Date.now() - reqStart;
    if (elapsed > 2600) {
      markWeakNetworkSignal();
    } else if (elapsed < 1200) {
      clearWeakNetworkSignal();
    }

    currentEntityData = data;
    currentEntitySchedule = { type: data.entityType || type, name: data.name || name };
    const entityKey = `${currentEntitySchedule.type}:${currentEntitySchedule.name}`;

    if (Array.isArray(data.currentWeekDays) && data.currentWeekDays.length > 0) {
      currentWeekStatusByEntityKey.set(entityKey, data.currentWeekDays);
    } else if (data.isCurrentWeek !== false && Array.isArray(data.days) && data.days.length > 0) {
      currentWeekStatusByEntityKey.set(entityKey, data.days);
    }
    if (Array.isArray(data.availableWeeks) && data.availableWeeks.length > 0) {
      availableScheduleWeeks = data.availableWeeks;
    }
    if (data.selectedWeek && data.selectedWeek.value) {
      selectedScheduleWeekDate = data.selectedWeek.value;
    } else if (data.selectedWeekDate) {
      selectedScheduleWeekDate = data.selectedWeekDate;
    }

    const effectiveWeekForSave = weekDate || selectedScheduleWeekDate;
    if (data.weeks && typeof data.weeks === 'object') {
      processAndStoreSemesterBundle(currentEntitySchedule.type, currentEntitySchedule.name, data);
      if (type !== currentEntitySchedule.type || name !== currentEntitySchedule.name) {
        processAndStoreSemesterBundle(type, name, data);
      }
    } else {
      saveEntityScheduleToOfflineStorage(currentEntitySchedule.type, currentEntitySchedule.name, effectiveWeekForSave, data);
      if (type !== currentEntitySchedule.type || name !== currentEntitySchedule.name) {
        saveEntityScheduleToOfflineStorage(type, name, effectiveWeekForSave, data);
      }
      fetch(`/api/entity-schedule?type=${encodeURIComponent(currentEntitySchedule.type)}&name=${encodeURIComponent(currentEntitySchedule.name)}&bundle=1`, { priority: 'low' })
        .then(r => r.ok ? r.json() : null)
        .then(bData => {
          if (bData) {
            processAndStoreSemesterBundle(currentEntitySchedule.type, currentEntitySchedule.name, bData);
            refreshOfflineBadgesInPlace();
          }
        })
        .catch(() => {});
    }

    if (!userProfile.recentViews || typeof userProfile.recentViews !== 'object') {
      userProfile.recentViews = {};
    }
    const prevEntry = userProfile.recentViews[entityKey];
    const prevCount = (prevEntry && typeof prevEntry === 'object') ? (Number(prevEntry.count) || 0) : (Number(prevEntry) ? 1 : 0);
    userProfile.recentViews[entityKey] = {
      count: prevCount + 1,
      lastViewedAt: Date.now()
    };
    syncUserProfileToServer({ recentViews: userProfile.recentViews });
    entityLoading = false;
    entityError = null;
    renderScheduleWorkspace();
    haptic('success');
  } catch (e) {
    markWeakNetworkSignal();
    const fallback = getEntityScheduleFromOfflineStorage(type, name, weekDate) ||
                     (await getEntityScheduleFromOfflineStorageAsync(type, name, weekDate)) ||
                     buildEntityScheduleFromCampusCache(type, name, weekDate);
    if (fallback) {
      currentEntityData = { ...fallback, isOfflineCopy: true };
      entityLoading = false;
      entityError = null;
      renderScheduleWorkspace();
      showToast('Загружено из офлайн-базы расписания РГРТУ');
    } else {
      currentEntityData = buildMissingEntitySchedulePlaceholder(type, name, weekDate);
      entityLoading = false;
      entityError = null;
      renderScheduleWorkspace();
    }
  }
}

function toggleScheduleFavorite(entityType, entityName) {
  const key = `${entityType}:${entityName}`;
  const favs = Array.isArray(userProfile.favorites) ? [...userProfile.favorites] : [];
  const idx = favs.indexOf(key);
  if (idx >= 0) {
    favs.splice(idx, 1);
  } else {
    favs.unshift(key);
  }
  userProfile.favorites = favs;
  syncUserProfileToServer({ favorites: favs });
  const view = document.getElementById('schedule-view');
  if (view) updateScheduleSidebarListInPlace(view);
}

function buildScheduleSidebarData() {
  const q = directoryFilterQuery.toLowerCase().replace(/ё/g, 'е').trim();
  const favSet = new Set(Array.isArray(userProfile.favorites) ? userProfile.favorites : []);
  const recentMap = (userProfile.recentViews && typeof userProfile.recentViews === 'object')
    ? userProfile.recentViews
    : {};

  const getRecentScore = (key) => {
    const val = recentMap[key];
    if (!val) return { count: 0, lastViewedAt: 0 };
    if (typeof val === 'number') return { count: 1, lastViewedAt: val };
    return {
      count: Number(val.count) || 0,
      lastViewedAt: Number(val.lastViewedAt) || 0
    };
  };

  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  const matchedGroups = scheduleDirectory.groups
    .filter(g => !q || `${g.name} группа ${g.faculty || ''} ${g.facultyCode || ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(g => ({ ...g, itemType: 'group' }));

  const matchedLecturers = scheduleDirectory.lecturers
    .filter(l => !q || `${l.name} ${l.shortName || ''} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(l => ({ ...l, itemType: 'lecturer' }));

  const matchedClassrooms = (scheduleDirectory.classrooms || [])
    .filter(c => !q || `${c.name} ауд аудитория ${c.fullName || ''} ${c.buildingName || ''} ${c.floor != null ? c.floor + ' этаж' : ''}`.toLowerCase().replace(/ё/g, 'е').includes(q))
    .map(c => ({ ...c, itemType: 'classroom' }));

  const typeOrder = { group: 0, lecturer: 1, classroom: 2 };
  const getItemLabel = (it) => {
    if (it.itemType === 'group') return it.name;
    if (it.itemType === 'classroom') return it.fullName || `Аудитория ${it.name}`;
    return it.fullName || it.name;
  };

  const unifiedItems = [...matchedGroups, ...matchedLecturers, ...matchedClassrooms].sort((a, b) => {
    const kA = `${a.itemType}:${a.name}`;
    const kB = `${b.itemType}:${b.name}`;

    const fA = favSet.has(kA) ? 1 : 0;
    const fB = favSet.has(kB) ? 1 : 0;
    if (fA !== fB) return fB - fA;

    const rA = getRecentScore(kA);
    const rB = getRecentScore(kB);
    if (rA.count !== rB.count) return rB.count - rA.count;
    if (rA.lastViewedAt !== rB.lastViewedAt) return rB.lastViewedAt - rA.lastViewedAt;

    if (q) {
      const aLabel = getItemLabel(a).toLowerCase().replace(/ё/g, 'е');
      const bLabel = getItemLabel(b).toLowerCase().replace(/ё/g, 'е');
      const aStarts = (aLabel.startsWith(q) || String(a.name || '').toLowerCase().startsWith(q)) ? 1 : 0;
      const bStarts = (bLabel.startsWith(q) || String(b.name || '').toLowerCase().startsWith(q)) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
    }

    if (a.itemType !== b.itemType) {
      return (typeOrder[a.itemType] ?? 9) - (typeOrder[b.itemType] ?? 9);
    }

    return collator.compare(getItemLabel(a), getItemLabel(b));
  });

  let sidebarListHtml = '';

  if (!scheduleDirectory.ready) {
    sidebarListHtml = `<div class="free-warming"><div class="spinner"></div><div>Загружаем справочник расписания…</div></div>`;
  } else if (unifiedItems.length === 0) {
    sidebarListHtml = `<div class="free-panel-empty">Ничего не найдено по запросу «${escapeHtml(directoryFilterQuery)}»</div>`;
  } else {
    sidebarListHtml = unifiedItems.map(item => {
      const itemType = item.itemType;
      const entityKey = `${itemType}:${item.name}`;
      const isFav = favSet.has(entityKey);
      const isActive = currentEntitySchedule &&
        currentEntitySchedule.type === itemType &&
        currentEntitySchedule.name === item.name;
      let titleText = '';
      let subText = '';
      if (itemType === 'group') {
        titleText = `Группа ${item.name}`;
        subText = formatFacultyFullName(item.faculty || item.facultyCode || '');
      } else if (itemType === 'classroom') {
        titleText = item.fullName || `Аудитория ${item.name}`;
        subText = `${item.buildingName || 'Главный корпус'}${item.floor != null ? ' · ' + item.floor + ' этаж' : ''}`;
      } else {
        titleText = item.fullName || item.shortName || item.name;
        subText = item.regalia || '';
      }
      return `
        <div class="sched-dir-item ${isActive ? 'active' : ''}" role="button" tabindex="0" data-entity-type="${itemType}" data-entity-name="${escapeHtml(item.name)}">
          <div class="sched-dir-main">
            <div class="sched-dir-title">${escapeHtml(titleText)}</div>
            ${subText ? `<div class="sched-dir-sub">${escapeHtml(subText)}</div>` : ''}
          </div>
          <div class="sched-dir-right">
            <button type="button" class="sched-fav-btn ${isFav ? 'active' : ''}" data-fav-type="${itemType}" data-fav-name="${escapeHtml(item.name)}" title="${isFav ? 'Убрать из избранного' : 'В избранное'}" aria-label="Избранное">
              <i class="mdi ${isFav ? 'mdi-star' : 'mdi-star-outline'}"></i>
            </button>
            <i class="mdi mdi-chevron-right sched-dir-arrow"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  return { filteredGroups: matchedGroups, filteredLecturers: matchedLecturers, filteredClassrooms: matchedClassrooms, sidebarListHtml };
}

function attachScheduleSidebarItemListeners(container) {
  if (!container) return;
  container.querySelectorAll('.sched-fav-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleScheduleFavorite(btn.dataset.favType, btn.dataset.favName);
    });
  });
  container.querySelectorAll('.sched-dir-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.sched-fav-btn')) return;
      selectScheduleEntity(item.dataset.entityType, item.dataset.entityName, { switchMobileToDetail: true });
    });
  });
}

// Обновление списка без пересоздания <input id="sched-view-search"> (исправляет сброс цифровой клавиатуры на iOS/iPhone)
function updateScheduleSidebarListInPlace(view) {
  const { sidebarListHtml } = buildScheduleSidebarData();
  const listEl = view.querySelector('#schedule-sidebar-list');
  if (listEl) {
    listEl.innerHTML = sidebarListHtml;
    attachScheduleSidebarItemListeners(listEl);
  }
  const clearBtn = view.querySelector('#sched-view-clear');
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !directoryFilterQuery);
  }
}

const DOWNLOAD_SVG_ICON = `<svg class="action-icon-download" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11.5"/><path d="m7.75 11.25 4.25 4.25 4.25-4.25"/><path d="M5 19.5h14"/></svg>`;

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
      const tgId = telegramUser?.id || userProfile?.telegramId || null;
      const inTgWebApp = Boolean(tg && tg.initData);
      const res = await fetch('/api/export-png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          filename,
          title: '',
          sendToTelegram: Boolean(inTgWebApp && tgId),
          telegramId: tgId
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

function renderScheduleWorkspace() {
  const view = document.getElementById('schedule-view');
  if (!view) return;

  view.dataset.mobileStep = scheduleMobileStep;

  const { sidebarListHtml } = buildScheduleSidebarData();
  const mainHtml = renderScheduleMainPane();

  view.innerHTML = `
    <div class="schedule-workspace ${scheduleSidebarCollapsed ? 'sidebar-collapsed' : ''}">
      <div class="schedule-sidebar-wrap">
        <aside class="schedule-sidebar ${scheduleSidebarCollapsed ? 'collapsed' : ''}" id="schedule-sidebar">
          <div class="schedule-sidebar-top">
            <div class="schedule-sidebar-title-row">
              <h2 class="schedule-sidebar-heading">Расписание</h2>
            </div>

            <div class="sched-filter-caption">Можно вводить номер группы, фамилию преподавателя или номер аудитории</div>
            <div class="sched-filter-wrap">
              <i class="mdi mdi-magnify sched-filter-icon"></i>
              <input type="text" class="sched-filter-input" id="sched-view-search"
                     placeholder="Например: 546, Скворцов или 337…"
                     value="${escapeHtml(directoryFilterQuery)}" autocomplete="off">
              <button type="button" class="input-clear-btn ${directoryFilterQuery ? '' : 'hidden'}" id="sched-view-clear" title="Очистить поиск" aria-label="Очистить поиск">
                <i class="mdi mdi-close"></i>
              </button>
            </div>
          </div>

          <div class="schedule-sidebar-list" id="schedule-sidebar-list">
            ${sidebarListHtml}
          </div>
        </aside>
        <button type="button" class="schedule-sidebar-handle" id="schedule-sidebar-handle" title="${scheduleSidebarCollapsed ? 'Развернуть список групп, преподавателей и аудиторий' : 'Свернуть список групп, преподавателей и аудиторий'}">
          <i class="mdi ${scheduleSidebarCollapsed ? 'mdi-chevron-right' : 'mdi-chevron-left'}"></i>
        </button>
      </div>

      <main class="schedule-main" id="schedule-main">
        ${mainHtml}
      </main>
    </div>
  `;

  attachScheduleWorkspaceListeners(view);
  scrollScheduleTableToToday(view);
}

function renderScheduleMainPane() {
  if (entityLoading) {
    return `
      <div class="schedule-main-empty">
        <div class="spinner"></div>
        <div class="schedule-empty-title">Загружаем расписание…</div>
      </div>
    `;
  }

  if (entityError) {
    return `
      <div class="schedule-main-empty">
        <button type="button" class="schedule-back-arrow-btn" id="sched-mobile-back" title="К списку" aria-label="К списку">
          <i class="mdi mdi-chevron-left"></i>
        </button>
        <div class="schedule-empty-title">Не удалось загрузить расписание</div>
        <div class="schedule-empty-sub">${escapeHtml(entityError)}</div>
      </div>
    `;
  }

  if (!currentEntityData) {
    return `
      <div class="schedule-main-empty">
        <div class="schedule-empty-icon"><i class="mdi mdi-calendar-clock-outline"></i></div>
        <div class="schedule-empty-title">Выберите группу, преподавателя или аудиторию</div>
        <div class="schedule-empty-sub">В списке слева доступно расписание всех учебных групп, преподавателей и аудиторий Главного корпуса с быстрым переходом к любой аудитории на карте.</div>
      </div>
    `;
  }

  const data = currentEntityData;
  const isGroup = data.entityType === 'group';
  const isClassroom = data.entityType === 'classroom';
  const title = isGroup
    ? `Группа ${data.name}`
    : (isClassroom ? (data.fullName || `Аудитория ${data.name}`) : (data.fullName || data.shortName || data.name));
  const kickerText = isGroup
    ? formatFacultyFullName(data.faculty || data.facultyCode || '')
    : (data.regalia || '');

  const weekTriggerLabel = getCurrentWeekTriggerLabel();
  const weekOptionsHtml = (availableScheduleWeeks.length > 0 ? availableScheduleWeeks : [
    { value: '', label: weekTriggerLabel, selected: true }
  ]).map(w => {
    const isSelected = selectedScheduleWeekDate
      ? w.value === selectedScheduleWeekDate
      : Boolean(w.selected);
    const rawText = String(w.rawLabel || w.label || '');
    const isCurrentWeek = Boolean(w.isCurrent || w.isDefault) || /текущ/i.test(rawText);
    const cleanLabel = stripCurrentWeekTag(w.label || w.value) || String(w.value || '');
    return `
      <button type="button" class="schedule-week-option ${isSelected ? 'active' : ''}" data-week-val="${escapeHtml(w.value || '')}">
        <span>${escapeHtml(cleanLabel)}</span>
        ${isCurrentWeek ? '<span class="schedule-week-option-tag">текущая</span>' : ''}
      </button>
    `;
  }).join('');

  const days = data.days || [];
  const hasEntityLessons = Array.isArray(days) && days.length > 0 && days.some(d => Array.isArray(d.lessons) && d.lessons.length > 0);
  const isMissingOrEmpty = Boolean(data.missingOffline || data.empty || !hasEntityLessons);

  const st = computeClientEntityNowStatus(data);
  const statusCardHtml = isMissingOrEmpty ? '' : `
    <div class="now-status ${st.type === 'busy' ? 'busy' : 'free'} schedule-hero-status">
      <div class="now-body">
        <div class="now-top-row">
          <div class="now-title">${escapeHtml(st.title)}</div>
        </div>
        <div class="now-bottom-row">
          ${st.details ? `<div class="now-details">${escapeHtml(st.details)}</div>` : '<div class="now-details"></div>'}
          ${st.roomId ? `
            <button type="button" class="now-locate-btn" data-room-id="${escapeHtml(st.roomId)}" title="Показать аудиторию на карте" aria-label="Показать аудиторию на карте">
              <i class="mdi mdi-map-marker-radius-outline"></i>
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  const entityTypeForCache = data.entityType || currentEntitySchedule?.type || '';
  const entityNameForCache = data.name || currentEntitySchedule?.name || '';
  const showOfflineChip = isOfflineModeActive();
  const isSavedOffline = isEntityScheduleDownloadedOffline(entityTypeForCache, entityNameForCache, selectedScheduleWeekDate);
  const offlineBadgeHtml = !showOfflineChip
    ? ''
    : (isSavedOffline
        ? `<button type="button" class="schedule-offline-chip synced" id="schedule-offline-chip" title="Расписание сохранено офлайн" aria-label="Расписание сохранено офлайн"><i class="mdi mdi-cloud-outline"></i></button>`
        : `<button type="button" class="schedule-offline-chip not-saved" id="schedule-offline-chip" title="Не сохранено офлайн — нажмите, чтобы скачать" aria-label="Не сохранено офлайн — нажмите, чтобы скачать"><i class="mdi mdi-cloud-off-outline"></i></button>`);

  const tableMode = isClassroom ? 'room' : (isGroup ? 'group' : 'lecturer');
  const emptyScheduleMsg = (data.missingOffline || (showOfflineChip && !isSavedOffline && !hasEntityLessons))
    ? 'Расписание не сохранено в памяти устройства для работы офлайн'
    : 'Расписание занятий для выбранного объекта отсутствует';
  const tableHtml = isMissingOrEmpty
    ? `<div class="no-schedule-msg">${escapeHtml(emptyScheduleMsg)}</div>`
    : buildWeeklyScheduleTableHtml(days, { mode: tableMode });

  const toolbarHtml = `
    <div class="schedule-table-toolbar">
      <div class="schedule-week-picker-row borderless-picker">
        <button type="button" class="schedule-week-trigger borderless ${scheduleWeekDropdownOpen ? 'open' : ''}" id="schedule-week-trigger" title="Выбрать учебную неделю">
          <span>${escapeHtml(weekTriggerLabel)}</span>
          <i class="mdi mdi-chevron-down"></i>
        </button>
        <div class="schedule-week-dropdown ${scheduleWeekDropdownOpen ? '' : 'hidden'}" id="schedule-week-dropdown">
          ${weekOptionsHtml}
        </div>
      </div>
      <div class="schedule-toolbar-actions">
        ${offlineBadgeHtml}
        ${!isMissingOrEmpty ? `
          <button type="button" class="schedule-icon-btn-borderless schedule-export-right" id="schedule-export-png-btn" title="Скачать расписание в PNG" aria-label="Скачать расписание в PNG">
            ${DOWNLOAD_SVG_ICON}
          </button>
        ` : ''}
      </div>
    </div>
  `;

  return `
    <div class="schedule-main-header">
      <div class="schedule-hero-top">
        <button type="button" class="schedule-detail-close-btn" id="sched-detail-close" title="Закрыть" aria-label="Закрыть">✕</button>
        <div class="schedule-hero-title-block">
          ${kickerText ? `<div class="schedule-entity-kicker">${escapeHtml(kickerText)}</div>` : ''}
          <h1 class="schedule-entity-title">
            <span class="schedule-entity-title-text">${escapeHtml(title)}</span><button type="button" class="share-icon schedule-share-icon" id="schedule-share-btn" title="Скопировать прямую ссылку на расписание" aria-label="Скопировать прямую ссылку на расписание"><i class="mdi mdi-share"></i></button>
          </h1>
        </div>
      </div>

      ${statusCardHtml}
    </div>

    ${toolbarHtml}

    ${tableHtml}
  `;
}

function renderLessonTypeBadgeHtml(typeStr) {
  const t = LESSON_TYPES[typeStr];
  if (t) {
    return `<span class="badge ${t.cls}"><i class="mdi ${t.icon}"></i>${escapeHtml(typeStr)}</span>`;
  }
  return `<span class="badge pr">${escapeHtml(typeStr || 'Занятие')}</span>`;
}

function openCheatSheetModal() {
  const modal = document.getElementById('cheatsheet-modal-backdrop');
  if (!modal || !currentEntityData) return;
  const list = Array.isArray(currentEntityData.cheatSheet) ? currentEntityData.cheatSheet : [];

  const renderLecturerInteractive = (lec) => {
    const display = lec.displayTitle || lec.display || lec.fullFio || lec.fullName || lec.shortName || '';
    const lookup = lec.shortName || lec.fullFio || lec.fullName || '';
    if (!lookup) return escapeHtml(display);
    return `<button type="button" class="cheatsheet-lecturer-inline" data-cs-lecturer="${escapeHtml(lookup)}">${escapeHtml(display)}</button>`;
  };

  let bodyHtml = '';
  if (list.length === 0) {
    bodyHtml = `<div class="free-panel-empty">На выбранной неделе дисциплины и преподаватели не указаны</div>`;
  } else {
    const trsHtml = list.map((item) => {
      const subjectFull = String(item.subject || item.headerLabel || 'Дисциплина').replace(/:+$/, '');
      const rows = Array.isArray(item.rows) ? item.rows : [];
      const rowsHtml = rows.map(row => {
        const badgesHtml = (row.types || []).map(renderLessonTypeBadgeHtml).join(' ');
        const lecsHtml = Array.isArray(row.lecturers) && row.lecturers.length > 0
          ? row.lecturers.map(renderLecturerInteractive).join(' и ')
          : escapeHtml(row.text || 'преподаватель не указан');
        return `
          <div class="cheatsheet-table-row-item">
            <div class="cheatsheet-table-badges">${badgesHtml}</div>
            <div class="cheatsheet-table-lecturers">${lecsHtml}</div>
          </div>
        `;
      }).join('');

      return `
        <tr>
          <td class="cs-col-subject">${escapeHtml(subjectFull)}</td>
          <td class="cs-col-details">${rowsHtml}</td>
        </tr>
      `;
    }).join('');

    bodyHtml = `
      <div class="cheatsheet-table-wrap">
        <table class="cheatsheet-table">
          <thead>
            <tr>
              <th class="cs-col-subject">Дисциплина</th>
              <th class="cs-col-details">Вид занятий и преподаватели</th>
            </tr>
          </thead>
          <tbody>
            ${trsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  modal.innerHTML = `
    <div class="cheatsheet-modal-card">
      <div class="cheatsheet-modal-header">
        <div class="cheatsheet-modal-title">
          <i class="mdi mdi-notebook-outline"></i>
          <span>Группа ${escapeHtml(currentEntityData.name)}</span>
        </div>
        <div class="cheatsheet-modal-header-actions">
          ${list.length > 0 ? `
            <button type="button" class="schedule-icon-btn-borderless" id="cheatsheet-export-png-btn" title="Скачать шпаргалку в PNG" aria-label="Скачать шпаргалку в PNG">
              ${DOWNLOAD_SVG_ICON}
            </button>
          ` : ''}
          <button type="button" class="cheatsheet-modal-close" id="cheatsheet-modal-close" aria-label="Закрыть">✕</button>
        </div>
      </div>
      <div class="cheatsheet-modal-body">${bodyHtml}</div>
    </div>
  `;
  modal.classList.remove('hidden');

  modal.querySelector('#cheatsheet-modal-close')?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });
  modal.querySelector('#cheatsheet-export-png-btn')?.addEventListener('click', () => {
    exportCheatSheetToPng();
  });
  modal.onclick = (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  };
  modal.querySelectorAll('[data-cs-lecturer]').forEach(btn => {
    btn.addEventListener('click', () => {
      const lec = btn.dataset.csLecturer;
      modal.classList.add('hidden');
      if (lec) selectScheduleEntity('lecturer', lec, { switchMobileToDetail: true });
    });
  });
}

function exportCheatSheetToPng() {
  if (!currentEntityData) return;
  const list = Array.isArray(currentEntityData.cheatSheet) ? currentEntityData.cheatSheet : [];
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
  ctx.fillText(`Группа ${currentEntityData.name}`, padX, 36);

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

  saveCanvasPng(canvas, `cheatsheet-${currentEntityData.name}.png`, `Шпаргалка группы ${currentEntityData.name}`);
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
      if (l.group) {
        pushComma();
        segments.push({ text: `гр. ${l.group}`, color: palette.textAccent, weight: '500' });
      }
      if (lecturerRaw) {
        pushComma();
        segments.push({ text: lecturerRaw, color: palette.textAccent, weight: '500' });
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

        const noteKey = `${day.dayName || ''}|${slot}|${(entry.subject || '').trim()}`;
        const rawNoteVal = (userProfile && userProfile.lessonNotes && userProfile.lessonNotes[noteKey]);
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

function exportScheduleToPng() {
  if (!currentEntityData) return;
  const title = currentEntityData.entityType === 'group'
    ? `Группа ${currentEntityData.name}`
    : (currentEntityData.entityType === 'classroom'
      ? (currentEntityData.fullName || `Аудитория ${currentEntityData.name}`)
      : (currentEntityData.fullName || currentEntityData.name));
  const subtitle = formatSchedulePngSubtitle(getCurrentWeekTriggerLabel());
  const mode = currentEntityData.entityType === 'lecturer'
    ? 'lecturer'
    : (currentEntityData.entityType === 'classroom' ? 'room' : 'group');

  renderScheduleTableToPng({
    title,
    subtitle,
    rawDays: currentEntityData.days || [],
    mode,
    filename: `schedule-${currentEntityData.name}.png`
  });
}

function exportRoomScheduleToPng(title, data) {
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

function attachScheduleWorkspaceListeners(view) {
  const weekTrigger = view.querySelector('#schedule-week-trigger');
  const weekDropdown = view.querySelector('#schedule-week-dropdown');
  if (weekTrigger && weekDropdown) {
    weekTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      scheduleWeekDropdownOpen = !scheduleWeekDropdownOpen;
      weekTrigger.classList.toggle('open', scheduleWeekDropdownOpen);
      weekDropdown.classList.toggle('hidden', !scheduleWeekDropdownOpen);
    });
    view.querySelectorAll('.schedule-week-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextWeek = opt.dataset.weekVal || '';
        selectedScheduleWeekDate = nextWeek;
        scheduleWeekDropdownOpen = false;
        weekTrigger.classList.remove('open');
        weekDropdown.classList.add('hidden');
        if (currentEntitySchedule) {
          selectScheduleEntity(currentEntitySchedule.type, currentEntitySchedule.name, {
            switchMobileToDetail: false,
            weekDate: nextWeek
          });
        } else {
          renderScheduleWorkspace();
        }
      });
    });
  }

  const csBtn = view.querySelector('#schedule-cheatsheet-btn');
  if (csBtn) {
    csBtn.addEventListener('click', openCheatSheetModal);
  }

  const offlineChipBtn = view.querySelector('#schedule-offline-chip');
  if (offlineChipBtn && currentEntityData) {
    offlineChipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (offlineChipBtn.classList.contains('not-saved') && !offlineChipBtn.classList.contains('syncing')) {
        const t = currentEntityData.entityType || currentEntitySchedule?.type || '';
        const n = currentEntityData.name || currentEntitySchedule?.name || '';
        handleOfflineChipClickForEntity(offlineChipBtn, t, n, selectedScheduleWeekDate);
      }
    });
  }

  const pngBtn = view.querySelector('#schedule-export-png-btn');
  if (pngBtn) {
    pngBtn.addEventListener('click', exportScheduleToPng);
  }

  const sidebarHandle = view.querySelector('#schedule-sidebar-handle');
  if (sidebarHandle) {
    sidebarHandle.addEventListener('click', () => {
      scheduleSidebarCollapsed = !scheduleSidebarCollapsed;
      const sidebar = view.querySelector('#schedule-sidebar');
      const workspace = view.querySelector('.schedule-workspace');
      if (sidebar) sidebar.classList.toggle('collapsed', scheduleSidebarCollapsed);
      if (workspace) workspace.classList.toggle('sidebar-collapsed', scheduleSidebarCollapsed);
      sidebarHandle.title = scheduleSidebarCollapsed
        ? 'Развернуть список групп и преподавателей'
        : 'Свернуть список групп и преподавателей';
      const icon = sidebarHandle.querySelector('i');
      if (icon) {
        icon.className = `mdi ${scheduleSidebarCollapsed ? 'mdi-chevron-right' : 'mdi-chevron-left'}`;
      }
    });
  }

  const detailCloseBtn = view.querySelector('#sched-detail-close');
  if (detailCloseBtn) {
    detailCloseBtn.addEventListener('click', () => {
      scheduleWeekDropdownOpen = false;
      if (window.innerWidth <= 768) {
        scheduleMobileStep = 'list';
        view.dataset.mobileStep = 'list';
      } else {
        currentEntitySchedule = null;
        currentEntityData = null;
        scheduleSidebarCollapsed = false;
        updateScheduleURL({ push: false });
        renderScheduleWorkspace();
      }
    });
  }

  const mobileBackBtn = view.querySelector('#sched-mobile-back');
  if (mobileBackBtn) {
    mobileBackBtn.addEventListener('click', () => {
      if (window.innerWidth <= 768) {
        scheduleMobileStep = 'list';
        view.dataset.mobileStep = 'list';
      } else {
        currentEntitySchedule = null;
        currentEntityData = null;
        scheduleSidebarCollapsed = false;
        updateScheduleURL({ push: false });
        renderScheduleWorkspace();
      }
    });
  }

  const shareBtn = view.querySelector('#schedule-share-btn');
  if (shareBtn && currentEntitySchedule) {
    shareBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cleanUrl = buildCleanShareUrl({
        view: 'schedule',
        type: currentEntitySchedule.type,
        name: currentEntitySchedule.name
      });
      const shareTitle = currentEntitySchedule.type === 'group'
        ? `Расписание группы ${currentEntitySchedule.name} · РГРТУ`
        : (currentEntitySchedule.type === 'classroom'
          ? `Расписание ауд. ${currentEntitySchedule.name} · РГРТУ`
          : `Расписание ${currentEntitySchedule.name} · РГРТУ`);
      await triggerSmartShare(cleanUrl, shareTitle);
    });
  }

  const searchInput = view.querySelector('#sched-view-search');
  const clearBtn = view.querySelector('#sched-view-clear');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      directoryFilterQuery = searchInput.value;
      updateScheduleSidebarListInPlace(view);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      directoryFilterQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      updateScheduleSidebarListInPlace(view);
    });
  }

  attachScheduleSidebarItemListeners(view);

  view.querySelectorAll('[data-room-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.entity-inline-link')) return;
      e.stopPropagation();
      const roomId = el.dataset.roomId;
      if (roomId) {
        navigateToRoom(roomId);
      }
    });
  });

  attachEntityInlineLinks(view);
  attachLessonNoteListeners(view);
}

// ================ ГРАФ И МАРШРУТЫ ================

async function loadGraph() {
  try {
    const res = await fetch('data/graph.json?v=1.5.9', { cache: 'no-cache' });
    if (!res.ok) throw new Error('graph.json не найден');
    const data = await res.json();
    graph = {
      nodes: data.nodes || {},
      edges: data.edges || []
    };
    console.log(`[route] graph загружен: ${Object.keys(graph.nodes).length} узлов, ${graph.edges.length} рёбер`);
  } catch (e) {
    console.warn('[route] не удалось загрузить граф:', e.message);
    graph = { nodes: {}, edges: [] };
  }
}

function isOutdoorNode(node) {
  if (!node) return false;
  return Boolean(
    node.type === 'outdoor' ||
    node.isOutdoor === true ||
    node.outdoor === true ||
    node.building === 'outdoor' ||
    node.floor === 'outdoor' ||
    (typeof node.name === 'string' && /улиц|двор|outdoor/i.test(node.name)) ||
    (typeof node.id === 'string' && /outdoor|street|yard|двор/i.test(node.id))
  );
}

function isOutdoorEdge(edge) {
  if (!edge) return false;
  if (edge.type === 'outdoor' || edge.isOutdoor === true || edge.outdoor === true) return true;
  const fromNode = graph.nodes[edge.from];
  const toNode = graph.nodes[edge.to];
  if (isOutdoorNode(fromNode) || isOutdoorNode(toNode)) return true;
  return false;
}

function dijkstra(startId, endId) {
  if (!graph.nodes[startId] || !graph.nodes[endId]) return null;
  if (startId === endId) return [startId];

  const isAllowed = (id) => {
    const n = graph.nodes[id];
    if (!n) return false;
    if (!routeIncludeOutdoor && isOutdoorNode(n)) {
      if (id !== startId && id !== endId) return false;
    }
    return true;
  };

  const adj = {};
  for (const id of Object.keys(graph.nodes)) {
    if (isAllowed(id)) adj[id] = [];
  }
  for (const e of graph.edges) {
    if (!routeIncludeOutdoor && isOutdoorEdge(e)) continue;
    if (adj[e.from] && adj[e.to]) {
      const weight = Number(e.weight) || 1;
      adj[e.from].push({ to: e.to, weight });
      adj[e.to].push({ to: e.from, weight });
    }
  }

  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const id of Object.keys(adj)) dist[id] = Infinity;
  dist[startId] = 0;

  while (true) {
    let u = null, minD = Infinity;
    for (const id of Object.keys(adj)) {
      if (!visited.has(id) && dist[id] < minD) {
        minD = dist[id];
        u = id;
      }
    }
    if (u === null) break;
    if (u === endId) break;
    visited.add(u);

    for (const { to, weight } of adj[u]) {
      if (visited.has(to)) continue;
      const nd = dist[u] + weight;
      if (nd < dist[to]) {
        dist[to] = nd;
        prev[to] = u;
      }
    }
  }

  if (dist[endId] === Infinity) return null;

  const path = [];
  let cur = endId;
  while (cur !== undefined) {
    path.unshift(cur);
    cur = prev[cur];
  }
  return path;
}

function getShapeCentroidSvg(id) {
  if (roomSvgCentroids[id]) return roomSvgCentroids[id];
  const shapes = roomShapes[id];
  if (!shapes || !shapes.length) return null;
  const svgEl = currentOverlay ? currentOverlay.getElement() : null;
  const centroid = computeRoomCentroidInSvg(svgEl, shapes);
  if (centroid) {
    roomSvgCentroids[id] = centroid;
  }
  return centroid;
}

async function fetchSvgCentroid(building, floor, roomId) {
  const b = BUILDINGS[building];
  const svgUrl = b?.floors?.[floor];
  if (!svgUrl) return null;

  try {
    if (!svgCache[svgUrl]) {
      const svgText = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
      svgCache[svgUrl] = svgText;
    }

    const svgText = svgCache[svgUrl];
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return null;

    const vb = svgEl.getAttribute('viewBox').split(/\s+/).map(Number);
    const W = vb[2], H = vb[3];

    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.top = '-9999px';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = W + 'px';
    tempDiv.style.height = H + 'px';
    tempDiv.innerHTML = svgText;

    const svgNode = tempDiv.querySelector('svg');
    svgNode.style.width = '100%';
    svgNode.style.height = '100%';

    document.body.appendChild(tempDiv);

    const el = tempDiv.querySelector(`[id="${roomId}"]`);
    if (!el) {
      document.body.removeChild(tempDiv);
      return null;
    }

    const rect = el.getBoundingClientRect();
    const divRect = tempDiv.getBoundingClientRect();

    const cX = (rect.left + rect.right) / 2 - divRect.left;
    const cY = (rect.top + rect.bottom) / 2 - divRect.top;

    document.body.removeChild(tempDiv);

    return { x: cX, y: cY };
  } catch (e) {
    console.error('Error fetching SVG:', e);
    return null;
  }
}

async function getRoomNode(roomId) {
  if (roomId === '__GPS__') {
    if (gpsState.snapped && gpsState.snapped.nearestNodeId && graph.nodes[gpsState.snapped.nearestNodeId]) {
      return gpsState.snapped.nearestNodeId;
    }
    if (gpsState.lastSvgPos) {
      return findNearestNode(gpsState.lastSvgPos, gpsState.building || currentBuilding, gpsState.floor ?? currentFloor);
    }
    return null;
  }
  const meta = roomsMeta[roomId];
  if (!meta) return null;

  let centroid = null;

  if (meta.building === currentBuilding && meta.floor === currentFloor) {
    centroid = getShapeCentroidSvg(roomId);
  }

  if (!centroid) {
    centroid = await fetchSvgCentroid(meta.building, meta.floor, roomId);
  }

  if (!centroid) return null;

  if (meta.type !== 'stairs') {
    const corridorNode = findNearestNode(centroid, meta.building, meta.floor, { allowStairs: false });
    if (corridorNode) return corridorNode;
  }

  return findNearestNode(centroid, meta.building, meta.floor);
}

function findNearestNode(point, building, floor, options = {}) {
  const allowStairs = options.allowStairs !== false;
  let best = null, bestDist = Infinity;
  for (const [id, node] of Object.entries(graph.nodes)) {
    if (node.building !== building) continue;
    if (node.floor !== floor) continue;
    if (!routeIncludeOutdoor && isOutdoorNode(node)) continue;
    if (!allowStairs && node.type === 'stairs') continue;
    const d = Math.hypot(node.x - point.x, node.y - point.y);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

function computeRouteLength(path) {
  if (!path || path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const edge = graph.edges.find(e =>
      (e.from === a && e.to === b) || (e.from === b && e.to === a)
    );
    if (edge) total += (Number(edge.weight) || 1);
  }
  return Math.round(total);
}

function smoothPath(latlngs, iterations = 2) {
  if (!latlngs || latlngs.length < 3) return latlngs;
  let pts = latlngs.map(p => ({ lat: p[0], lng: p[1] }));
  for (let it = 0; it < iterations; it++) {
    const newPts = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      newPts.push(
        { lat: a.lat + 0.25 * (b.lat - a.lat), lng: a.lng + 0.25 * (b.lng - a.lng) },
        { lat: a.lat + 0.75 * (b.lat - a.lat), lng: a.lng + 0.75 * (b.lng - a.lng) }
      );
    }
    newPts.push(pts[pts.length - 1]);
    pts = newPts;
  }
  return pts.map(p => [p.lat, p.lng]);
}

function computeRouteStages(path) {
  if (!path || path.length === 0) return [];
  const rawGroups = [];
  for (let i = 0; i < path.length; i++) {
    const nodeId = path[i];
    const n = graph.nodes[nodeId];
    if (!n) continue;
    const prevG = rawGroups[rawGroups.length - 1];
    if (prevG && prevG.building === n.building && prevG.floor === n.floor) {
      prevG.nodeIds.push(nodeId);
    } else {
      rawGroups.push({ building: n.building, floor: n.floor, nodeIds: [nodeId] });
    }
  }
  if (!rawGroups.length) return [];

  const isGpsFrom = routeState.fromRoomId === '__GPS__';
  const fromMeta = isGpsFrom ? null : roomsMeta[routeState.fromRoomId];
  const toMeta = roomsMeta[routeState.toRoomId];
  const fromTitle = isGpsFrom ? 'Моё местоположение (GPS)' : (fromMeta ? formatRoomName(fromMeta.name) : 'Начальная точка');
  const toTitle = toMeta ? formatRoomName(toMeta.name) : 'Пункт назначения';

  const meaningfulGroups = [];
  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    const isPassThroughStair =
      i > 0 &&
      i < rawGroups.length - 1 &&
      g.nodeIds.length <= 2 &&
      g.nodeIds.every(nid => graph.nodes[nid]?.type === 'stairs');
    if (!isPassThroughStair) {
      meaningfulGroups.push(g);
    }
  }
  if (!meaningfulGroups.length) meaningfulGroups.push(rawGroups[0]);

  const stages = [];
  for (let i = 0; i < meaningfulGroups.length; i++) {
    const g = meaningfulGroups[i];
    const bName = BUILDINGS[g.building]?.name || '';
    let title = '';
    let meta = '';
    if (meaningfulGroups.length === 1) {
      title = `${fromTitle} → ${toTitle}`;
      meta = `${g.floor} этаж · весь путь на одном этаже`;
    } else if (i === 0) {
      const nextG = meaningfulGroups[i + 1];
      title = `От «${fromTitle}» к лестнице`;
      meta = `${g.floor} этаж${bName ? ' · ' + bName : ''} → на ${nextG.floor} эт.`;
    } else if (i === meaningfulGroups.length - 1) {
      title = `До «${toTitle}»`;
      meta = `${g.floor} этаж · финальный участок`;
    } else {
      title = `Переход по ${g.floor} этажу`;
      meta = `${g.floor} этаж · участок между лестницами`;
    }

    stages.push({
      kind: 'walk',
      building: g.building,
      floor: g.floor,
      nodeIds: g.nodeIds,
      title,
      meta
    });

    if (i < meaningfulGroups.length - 1) {
      const nextG = meaningfulGroups[i + 1];
      const delta = nextG.floor - g.floor;
      const dirWord = delta > 0 ? 'Поднимитесь по лестнице' : (delta < 0 ? 'Спуститесь по лестнице' : 'Перейдите');
      const spans = Math.abs(delta);
      const fromNodeId = g.nodeIds[g.nodeIds.length - 1];
      const toNodeId = nextG.nodeIds[0];
      stages.push({
        kind: 'stairs',
        building: nextG.building,
        floor: nextG.floor,
        fromBuilding: g.building,
        fromFloor: g.floor,
        toBuilding: nextG.building,
        toFloor: nextG.floor,
        fromNodeId,
        toNodeId,
        title: `${dirWord} на ${nextG.floor} этаж`,
        meta: spans > 1
          ? `с ${g.floor} на ${nextG.floor} этаж (${spans} марша без остановок)`
          : `переход с ${g.floor} на ${nextG.floor} этаж`
      });
    }
  }
  return stages;
}

function collectPortalsForCurrentFloor(path) {
  const portals = [];
  const seen = new Set();
  const stages = computeRouteStages(path);

  stages.forEach((st, idx) => {
    if (st.kind !== 'stairs') return;
    if (st.fromBuilding === currentBuilding && Number(st.fromFloor) === Number(currentFloor) && st.fromNodeId && !seen.has(st.fromNodeId)) {
      seen.add(st.fromNodeId);
      portals.push({
        nodeId: st.fromNodeId,
        targetBuilding: st.toBuilding,
        targetFloor: st.toFloor,
        isForward: true,
        dirUp: st.toFloor > st.fromFloor,
        targetStageIdx: Math.min(stages.length - 1, idx + 1)
      });
    } else if (st.toBuilding === currentBuilding && Number(st.toFloor) === Number(currentFloor) && st.toNodeId && !seen.has(st.toNodeId)) {
      seen.add(st.toNodeId);
      portals.push({
        nodeId: st.toNodeId,
        targetBuilding: st.fromBuilding,
        targetFloor: st.fromFloor,
        isForward: false,
        dirUp: st.fromFloor > st.toFloor,
        targetStageIdx: Math.max(0, idx - 1)
      });
    }
  });

  // Если пользователь сам открыл транзитный этаж с одной точкой лестницы — показываем, куда ведёт лестница
  for (let i = 0; i < path.length; i++) {
    const nid = path[i];
    const n = graph.nodes[nid];
    if (!n || n.building !== currentBuilding || Number(n.floor) !== Number(currentFloor)) continue;
    if (seen.has(nid)) continue;
    if (n.type === 'stairs') {
      const forwardStage = stages.find(st =>
        st.kind === 'stairs' &&
        ((n.floor >= st.fromFloor && n.floor <= st.toFloor) || (n.floor <= st.fromFloor && n.floor >= st.toFloor))
      );
      if (forwardStage) {
        seen.add(nid);
        portals.push({
          nodeId: nid,
          targetBuilding: forwardStage.toBuilding,
          targetFloor: forwardStage.toFloor,
          isForward: true,
          dirUp: forwardStage.toFloor > currentFloor,
          targetStageIdx: Math.min(stages.length - 1, stages.indexOf(forwardStage) + 1)
        });
      }
    }
  }
  return portals;
}

function drawRoute(path) {
  if (!routeLayer) return;
  routeLayer.clearLayers();
  if (!path || path.length === 0) return;

  const { H } = currentSvgViewBox;
  const routeColor = getComputedStyle(document.documentElement).getPropertyValue('--route-color').trim() || '#22c55e';
  const startColor = getComputedStyle(document.documentElement).getPropertyValue('--route-start').trim() || '#22c55e';
  const endColor = getComputedStyle(document.documentElement).getPropertyValue('--route-end').trim() || '#ef4444';
  const stairColor = '#7c3aed';

  let currentSegment = [];
  const allSegments = [];

  for (let i = 0; i < path.length; i++) {
    const nodeId = path[i];
    const n = graph.nodes[nodeId];
    if (!n) continue;

    if (n.building === currentBuilding && Number(n.floor) === Number(currentFloor)) {
      currentSegment.push({ id: nodeId, latlng: [H - n.y, n.x], node: n });
    } else {
      if (currentSegment.length > 0) {
        allSegments.push(currentSegment);
        currentSegment = [];
      }
    }
  }
  if (currentSegment.length > 0) allSegments.push(currentSegment);

  allSegments.forEach(seg => {
    if (seg.length < 2) return;
    const latlngs = seg.map(p => p.latlng);
    const smooth = smoothPath(latlngs, 2);
    L.polyline(smooth, {
      pane: 'routePane',
      color: routeColor, weight: 4.5, opacity: 0.92, lineCap: 'round', lineJoin: 'round'
    }).addTo(routeLayer);
    L.polyline(smooth, {
      pane: 'routePane',
      color: '#ffffff', weight: 2, opacity: 0.72, dashArray: '6, 12', className: 'route-flow-anim', lineCap: 'round'
    }).addTo(routeLayer);
  });

  const fromMeta = routeState.fromRoomId === '__GPS__'
    ? { building: gpsState.building || currentBuilding, floor: gpsState.floor ?? currentFloor, isGps: true }
    : roomsMeta[routeState.fromRoomId];
  const toMeta = roomsMeta[routeState.toRoomId];

  if (fromMeta && fromMeta.building === currentBuilding && Number(fromMeta.floor) === Number(currentFloor)) {
    const startNode = graph.nodes[path[0]];
    if (startNode && startNode.building === currentBuilding && Number(startNode.floor) === Number(currentFloor)) {
      const centroid = fromMeta.isGps
        ? (gpsState.snapped || gpsState.lastSvgPos)
        : getShapeCentroidSvg(routeState.fromRoomId);
      if (centroid) {
        L.polyline([[H - centroid.y, centroid.x], [H - startNode.y, startNode.x]], {
          pane: 'routePane', color: startColor, weight: 2.5, dashArray: '4, 4', opacity: 0.85
        }).addTo(routeLayer);

        L.circleMarker([H - centroid.y, centroid.x], {
          pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: startColor, fillOpacity: 1
        }).addTo(routeLayer);
      }
    }
  }

  if (toMeta && toMeta.building === currentBuilding && Number(toMeta.floor) === Number(currentFloor)) {
    const endNode = graph.nodes[path[path.length - 1]];
    if (endNode && endNode.building === currentBuilding && Number(endNode.floor) === Number(currentFloor)) {
      const centroid = getShapeCentroidSvg(routeState.toRoomId);
      if (centroid) {
        L.polyline([[H - centroid.y, centroid.x], [H - endNode.y, endNode.x]], {
          pane: 'routePane', color: endColor, weight: 2.5, dashArray: '4, 4', opacity: 0.85
        }).addTo(routeLayer);

        L.circleMarker([H - centroid.y, centroid.x], {
          pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: endColor, fillOpacity: 1
        }).addTo(routeLayer);
      }
    }
  }

  // Интерактивные порталы лестниц (вместо непонятной фиолетовой точки)
  const portals = collectPortalsForCurrentFloor(path);
  portals.forEach(portal => {
    const node = graph.nodes[portal.nodeId];
    if (!node) return;
    const latlng = [H - node.y, node.x];

    L.circleMarker(latlng, {
      pane: 'routePane', radius: 6.5, color: '#ffffff', weight: 2.5, fillColor: stairColor, fillOpacity: 1
    }).addTo(routeLayer);

    const arrowIcon = portal.dirUp ? 'mdi-arrow-up-bold' : 'mdi-arrow-down-bold';
    const badgeLabel = portal.isForward
      ? `На ${portal.targetFloor} эт.`
      : `Обратно: ${portal.targetFloor} эт.`;

    const portalMarker = L.marker(latlng, {
      pane: 'poiPane',
      icon: L.divIcon({
        className: 'route-portal-wrap',
        html: `<button type="button" class="route-portal-badge" title="Переключиться на ${portal.targetFloor} этаж"><i class="mdi ${arrowIcon}"></i><span>${escapeHtml(badgeLabel)}</span></button>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      })
    });

    portalMarker.on('click', async (e) => {
      L.DomEvent.stopPropagation(e);
      activeRouteStageIdx = portal.targetStageIdx;
      await showFloor(portal.targetBuilding, portal.targetFloor);
      if (panelMode === 'route' && routeState.path) {
        renderRoutePanel();
      }
    });
    portalMarker.addTo(routeLayer);
  });
}

function redrawRoute() {
  if (routeState.path) drawRoute(routeState.path);
}

function clearRoute() {
  routeState = { fromRoomId: null, toRoomId: null, path: null };
  activeRouteStageIdx = 0;
  routeViewMode = 'stages';
  if (routeLayer) routeLayer.clearLayers();
  if (typeof closeRouteStack3d === 'function') closeRouteStack3d();
  refreshRoutePickHighlight();
}

// ================ ПАНЕЛЬ МАРШРУТА ================

function openRoutePanel() {
  if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
  const panel = document.getElementById('panel');
  if (panelMode === 'route') {
    if (panel && !panel.classList.contains('open')) {
      openPanel();
      renderRoutePanel();
      syncModeUI();
    } else {
      closeRoutePanel();
    }
    return;
  }

  panelMode = 'route';
  routePickSide = routeState.fromRoomId && !routeState.toRoomId ? 'to' : 'from';
  clearSelectedRoom();
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();
}

function closeRoutePanel() {
  panelMode = null;
  closePanel();
  clearRoute();
  syncModeUI();
}

function resolveDefaultRouteOriginRoomId(toRoomId = null) {
  if (gpsState && gpsState.active && gpsState.snapped) {
    return '__GPS__';
  }
  const activeLessonRoomId = aiLastContextMeta && aiLastContextMeta.currentLessonRoomId;
  if (activeLessonRoomId && roomsMeta[activeLessonRoomId] && activeLessonRoomId !== toRoomId) {
    return activeLessonRoomId;
  }
  const entranceIds = ['C_entrance_c', 'C_entrance_l', 'C_entrance_r']
    .filter(id => roomsMeta[id] && id !== toRoomId);
  if (entranceIds.length > 0) {
    const destC = toRoomId ? getShapeCentroidSvg(toRoomId) : null;
    if (destC) {
      let bestId = entranceIds[0];
      let bestDist = Infinity;
      for (const eid of entranceIds) {
        const ec = getShapeCentroidSvg(eid);
        if (!ec) continue;
        const d = Math.hypot(ec.x - destC.x, ec.y - destC.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = eid;
        }
      }
      return bestId;
    }
    return entranceIds[0];
  }
  const anyOther = Object.keys(roomsMeta).find(id => roomsMeta[id] && roomsMeta[id].type === 'entrance' && id !== toRoomId);
  return anyOther || 'C_entrance_c';
}

function startRouteToRoom(toRoomId) {
  if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true, syncMessages: true });
  const originId = (!routeState.fromRoomId || routeState.fromRoomId === toRoomId)
    ? resolveDefaultRouteOriginRoomId(toRoomId)
    : routeState.fromRoomId;
  executeRouteBetween(originId, toRoomId);
}

function startRouteFromRoom(fromRoomId) {
  if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true });
  const panel = document.getElementById('panel');
  panelMode = 'route';
  clearSelectedRoom();
  routeState.fromRoomId = fromRoomId;
  routeState.path = null;
  if (routeLayer) routeLayer.clearLayers();
  routePickSide = 'to';
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();
  if (routeState.fromRoomId && routeState.toRoomId) {
    onBuildRouteClick();
  }
}

async function executeRouteBetween(fromRoomId, toRoomId) {
  if (scheduleViewOpen) closeScheduleView({ updateHistory: false });
  if (panelMode === 'ai') clearAiHighlights({ disableFreeIfAi: true });
  const panel = document.getElementById('panel');
  panelMode = 'route';
  clearSelectedRoom();
  routeState.fromRoomId = fromRoomId;
  routeState.toRoomId = toRoomId;
  routeState.path = null;
  if (panel) panel.classList.add('mobile-compact');
  openPanel();
  renderRoutePanel();
  refreshRoutePickHighlight();
  syncModeUI();

  if (fromRoomId === '__GPS__' && gpsState && gpsState.active) {
    const gBld = gpsState.building || currentBuilding;
    const gFl = gpsState.floor ?? currentFloor;
    if ((gBld !== currentBuilding || gFl !== currentFloor) && BUILDINGS[gBld]?.floors[gFl]) {
      await showFloor(gBld, gFl);
    }
  } else {
    const fromMeta = roomsMeta[fromRoomId];
    if (fromMeta && (fromMeta.building !== currentBuilding || fromMeta.floor !== currentFloor)) {
      const b = BUILDINGS[fromMeta.building];
      if (b && b.floors[fromMeta.floor]) {
        await showFloor(fromMeta.building, fromMeta.floor);
      }
    }
  }
  await onBuildRouteClick();
}

function handleRouteMapPick(id) {
  const meta = roomsMeta[id];
  if (!meta) return;
  const panel = document.getElementById('panel');
  if (panel) panel.classList.remove('mobile-minimized');
  setRoutePoint(routePickSide, id, formatRoomName(meta.name));
  routePickSide = routePickSide === 'from' ? 'to' : 'from';
}

function renderRoutePanel() {
  const panel = document.getElementById('panel');

  const isGpsFrom = routeState.fromRoomId === '__GPS__';
  const fromMeta = (!isGpsFrom && routeState.fromRoomId) ? roomsMeta[routeState.fromRoomId] : null;
  const toMeta = routeState.toRoomId ? roomsMeta[routeState.toRoomId] : null;

  const fromValue = isGpsFrom ? '📍 Моё местоположение (GPS)' : (fromMeta ? formatRoomName(fromMeta.name) : '');
  const toValue = toMeta ? formatRoomName(toMeta.name) : '';

  const shareIconHtml = `<i class="mdi mdi-share share-icon" id="route-share-btn" title="Поделиться ссылкой на маршрут"></i>`;
  const switcherHtml = routeState.path ? `
    <div class="route-view-switcher" role="tablist" aria-label="Перспектива маршрута">
      <button type="button" class="route-view-btn ${routeViewMode === 'stages' ? 'active' : ''}" data-route-view="stages">2D</button>
      <button type="button" class="route-view-btn ${routeViewMode === 'stack3d' ? 'active' : ''}" data-route-view="stack3d">2.5D</button>
    </div>
  ` : '';
  const header = `
    <div class="panel-header route-panel-header">
      <h2>Маршрут${shareIconHtml}</h2>
      <div class="route-header-actions">
        ${switcherHtml}
        <button class="close" onclick="closeRoutePanel()" title="Закрыть и сбросить маршрут">✕</button>
      </div>
    </div>
  `;

  const fixed = `
    ${header}
    <div class="route-field">
      <label for="route-from">Откуда</label>
      <div class="route-input-wrap">
        <input class="route-input has-clear ${fromValue ? 'filled' : ''}" id="route-from" placeholder="Аудитория, вход или GPS…" value="${escapeHtml(fromValue)}" autocomplete="off">
        <button type="button" class="input-clear-btn ${fromValue ? '' : 'hidden'}" id="route-from-clear" title="Очистить" aria-label="Очистить поле Откуда">
          <i class="mdi mdi-close"></i>
        </button>
        <ul class="route-results" id="route-from-results"></ul>
      </div>
    </div>
    <div class="route-field">
      <label for="route-to">Куда</label>
      <div class="route-input-wrap">
        <input class="route-input has-clear ${toValue ? 'filled' : ''}" id="route-to" placeholder="Аудитория, вход…" value="${escapeHtml(toValue)}" autocomplete="off">
        <button type="button" class="input-clear-btn ${toValue ? '' : 'hidden'}" id="route-to-clear" title="Очистить" aria-label="Очистить поле Куда">
          <i class="mdi mdi-close"></i>
        </button>
        <ul class="route-results" id="route-to-results"></ul>
      </div>
    </div>
    <div class="route-options-row">
      <label class="route-outdoor-toggle" title="Разрешить построение маршрута через уличные переходы">
        <input type="checkbox" id="route-outdoor-check" ${routeIncludeOutdoor ? 'checked' : ''}>
        <span class="route-outdoor-check-ui" aria-hidden="true"><i class="mdi mdi-check"></i></span>
        <span class="route-outdoor-label-text">Также через улицу</span>
      </label>
    </div>
  `;

  const scroll = routeState.path ? renderRouteResult(routeState.path) : '';

  if (panel) {
    panel.classList.toggle('mobile-compact', !routeState.path);
  }
  panel.innerHTML = buildPanelLayout(fixed, scroll);

  setupRouteInput('from');
  setupRouteInput('to');

  const outdoorCheck = panel.querySelector('#route-outdoor-check');
  if (outdoorCheck) {
    outdoorCheck.addEventListener('change', () => {
      routeIncludeOutdoor = outdoorCheck.checked;
      if (routeState.fromRoomId && routeState.toRoomId) {
        onBuildRouteClick();
      }
    });
  }

  const shareRouteBtn = panel.querySelector('#route-share-btn');
  if (shareRouteBtn) {
    shareRouteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cleanUrl = buildCleanShareUrl({
        from: routeState.fromRoomId && routeState.fromRoomId !== '__GPS__' ? routeState.fromRoomId : undefined,
        to: routeState.toRoomId || undefined,
        outdoor: routeIncludeOutdoor ? '1' : undefined
      });
      await triggerSmartShare(cleanUrl, 'Маршрут по корпусу РГРТУ');
    });
  }

  panel.querySelectorAll('.step-floor-link').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.currentTarget;
      const b = target.dataset.building;
      const f = parseInt(target.dataset.floor, 10);
      if (b && !isNaN(f)) {
        closeRouteStack3d();
        showFloor(b, f);
      }
    });
  });

  panel.querySelectorAll('.route-view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.routeView;
      if (!mode || mode === routeViewMode) return;
      routeViewMode = mode;
      if (mode === 'stack3d' && routeState.path) {
        openRouteStack3d(routeState.path);
      } else {
        closeRouteStack3d();
      }
      renderRoutePanel();
    });
  });

  panel.querySelectorAll('.route-step.is-stage[data-stage-idx]').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.step-floor-link')) return;
      const idx = parseInt(item.dataset.stageIdx, 10);
      if (!isNaN(idx)) {
        goToRouteStage(idx);
      }
    });
  });

  applyMobileSheetSnapMeasurement(panel);
  updatePanelHandle();
}

function setupRouteInput(side) {
  const inputId = side === 'from' ? 'route-from' : 'route-to';
  const clearId = side === 'from' ? 'route-from-clear' : 'route-to-clear';
  const resultsId = side === 'from' ? 'route-from-results' : 'route-to-results';
  const input = document.getElementById(inputId);
  const clearBtn = document.getElementById(clearId);
  const results = document.getElementById(resultsId);
  if (!input || !results) return;

  const syncClearVisibility = () => {
    if (clearBtn) clearBtn.classList.toggle('hidden', !input.value);
  };

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      input.value = '';
      input.classList.remove('filled');
      syncClearVisibility();
      if (side === 'from') routeState.fromRoomId = null;
      else routeState.toRoomId = null;
      routeState.path = null;
      if (routeLayer) routeLayer.clearLayers();
      results.classList.remove('open');
      results.innerHTML = '';
      refreshRoutePickHighlight();
      renderRoutePanel();
      const nextInput = document.getElementById(inputId);
      if (nextInput) nextInput.focus();
    });
  }

  const renderSuggestionsList = (q) => {
    results.innerHTML = '';
    if (side === 'from' && (!q || 'мое местоположение gps геопозиция'.includes(q.toLowerCase()))) {
      const gpsLi = document.createElement('li');
      gpsLi.innerHTML = `
        <div class="res-name" style="color:#2563eb;font-weight:700"><i class="mdi mdi-crosshairs-gps"></i> Моё местоположение (GPS)</div>
        <div class="res-meta">${gpsState.active && gpsState.snapped ? `Активно · ${gpsState.floor ?? currentFloor} этаж` : 'Включить отслеживание по коридорам'}</div>
      `;
      gpsLi.addEventListener('click', async () => {
        if (!gpsState.active || !gpsState.snapped) {
          await startGpsTracking({ useForRoute: true });
        }
        setRoutePoint('from', '__GPS__', '📍 Моё местоположение (GPS)');
      });
      results.appendChild(gpsLi);
    }

    if (!q) {
      if (results.children.length > 0) results.classList.add('open');
      else results.classList.remove('open');
      return;
    }

    const found = searchRooms(q, 40);
    if (!found.length && results.children.length === 0) {
      const li = document.createElement('li');
      li.className = 'res-empty';
      li.textContent = 'ничего не найдено';
      results.appendChild(li);
    } else {
      found.forEach(({ id, meta }) => {
        const bName = BUILDINGS[meta.building]?.name || meta.building || '?';
        const li = document.createElement('li');
        li.innerHTML = `
          <div class="res-name">${escapeHtml(formatRoomName(meta.name))}</div>
          <div class="res-meta">${escapeHtml(bName)}${meta.floor != null ? ' · ' + meta.floor + ' этаж' : ''}</div>
        `;
        li.addEventListener('click', () => {
          setRoutePoint(side, id, formatRoomName(meta.name));
        });
        results.appendChild(li);
      });
    }
    results.classList.add('open');
  };

  input.addEventListener('focus', () => {
    routePickSide = side;
    const panel = document.getElementById('panel');
    if (panel) panel.classList.remove('mobile-minimized');
    const labelFrom = document.querySelector('#route-from')?.closest('.route-field')?.querySelector('.label-hint');
    const labelTo = document.querySelector('#route-to')?.closest('.route-field')?.querySelector('.label-hint');
    if (labelFrom) labelFrom.classList.toggle('active', side === 'from');
    if (labelTo) labelTo.classList.toggle('active', side === 'to');
    if (side === 'from' && !input.value.trim()) {
      renderSuggestionsList('');
    }
  });

  input.addEventListener('input', () => {
    syncClearVisibility();
    const q = input.value.trim();
    if (!q) {
      if (side === 'from') routeState.fromRoomId = null;
      else routeState.toRoomId = null;
      routeState.path = null;
      if (routeLayer) routeLayer.clearLayers();
      input.classList.remove('filled');
      refreshRoutePickHighlight();
      renderSuggestionsList('');
      return;
    }
    renderSuggestionsList(q);
  });

  input.addEventListener('blur', () => {
    setTimeout(() => results.classList.remove('open'), 150);
  });
}

function setRoutePoint(side, roomId, name) {
  if (side === 'from') {
    routeState.fromRoomId = roomId;
  } else {
    routeState.toRoomId = roomId;
  }
  routeState.path = null;
  if (routeLayer) routeLayer.clearLayers();

  const inputId = side === 'from' ? 'route-from' : 'route-to';
  const clearId = side === 'from' ? 'route-from-clear' : 'route-to-clear';
  const input = document.getElementById(inputId);
  const clearBtn = document.getElementById(clearId);
  if (input) {
    input.value = name;
    input.classList.add('filled');
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !name);
  }

  const resultsId = side === 'from' ? 'route-from-results' : 'route-to-results';
  const results = document.getElementById(resultsId);
  if (results) results.classList.remove('open');

  refreshRoutePickHighlight();

  // Автоматическое построение маршрута при выборе обеих точек
  if (routeState.fromRoomId && routeState.toRoomId) {
    onBuildRouteClick();
  }
}

async function onBuildRouteClick() {
  const panel = document.getElementById('panel');

  // Сразу очищаем предыдущий маршрут на карте, чтобы он не оставался при ошибке построения нового
  routeState.path = null;
  if (routeLayer) routeLayer.clearLayers();

  if (!routeState.fromRoomId || !routeState.toRoomId) {
    showToast('Выберите обе точки маршрута');
    return;
  }

  const scrollEl = panel.querySelector('.panel-scroll');
  if (scrollEl) scrollEl.innerHTML = '<p class="muted-text">Строим маршрут…</p>';

  const fromNode = await getRoomNode(routeState.fromRoomId);
  const toNode = await getRoomNode(routeState.toRoomId);

  if (!fromNode || !toNode) {
    routeState.path = null;
    if (routeLayer) routeLayer.clearLayers();
    if (scrollEl) {
      scrollEl.innerHTML = `
        <div class="route-warning">Не удалось определить положение выбранных помещений на графе этого этажа (сейчас граф проложен по 0 и 1 этажам Главного корпуса).</div>
      `;
    }
    return;
  }

  const path = dijkstra(fromNode, toNode);

  if (!path) {
    routeState.path = null;
    if (routeLayer) routeLayer.clearLayers();
    if (scrollEl) {
      scrollEl.innerHTML = `
        <div class="route-warning">Между этими точками пока нет связанного пути по графу.</div>
      `;
    }
    return;
  }

  const visitedFloorKeys = new Set();
  for (const nid of path) {
    const n = graph.nodes[nid];
    if (n) visitedFloorKeys.add(`${n.building}:${n.floor}`);
  }
  const isMultiFloorRoute = visitedFloorKeys.size > 1;

  routeState.path = path;
  activeRouteStageIdx = 0;
  routeViewMode = isMultiFloorRoute ? 'stack3d' : 'stages';
  drawRoute(path);
  if (routeViewMode === 'stack3d') {
    openRouteStack3d(path);
  } else {
    closeRouteStack3d();
  }
  renderRoutePanel();
  if (window.innerWidth <= 768) {
    panel.classList.remove('mobile-expanded');
    panel.classList.add('mobile-minimized');
    smoothInvalidateSize(260);
  } else {
    collapseFreePanel();
  }
  haptic('success');
}

function calculateRouteMetricsClient(path) {
  if (!path || path.length < 2) {
    return { meters: 0, seconds: 0, timeText: '< 1 мин', stairsCount: 0, floorsVisited: [], calories: 0, calorieJoke: '' };
  }
  let rawPixels = 0;
  let stairsTransitions = 0;
  const floorsVisited = [];

  for (let i = 0; i < path.length; i++) {
    const n = graph.nodes[path[i]];
    if (n && typeof n.floor === 'number' && floorsVisited[floorsVisited.length - 1] !== n.floor) {
      floorsVisited.push(n.floor);
    }
    if (i < path.length - 1) {
      const a = path[i], b = path[i + 1];
      const na = graph.nodes[a], nb = graph.nodes[b];
      if (na && nb && na.floor !== nb.floor) {
        stairsTransitions += Math.abs((nb.floor || 0) - (na.floor || 0)) || 1;
      } else {
        const edge = graph.edges.find(e =>
          (e.from === a && e.to === b) || (e.from === b && e.to === a)
        );
        if (edge) rawPixels += (Number(edge.weight) || 1);
      }
    }
  }

  // 10 пикселей на плане этажа ≈ 1 метр + ~8 м на каждый межэтажный лестничный марш
  const meters = Math.max(5, Math.round(rawPixels / 10 + stairsTransitions * 8));
  // Средняя скорость ходьбы ~1.25 м/с + ~22 сек на подъём/спуск по лестнице между этажами
  const walkSeconds = (rawPixels / 10) / 1.25;
  const stairSeconds = stairsTransitions * 22;
  const seconds = Math.max(10, Math.round(walkSeconds + stairSeconds));
  const minutes = Math.round(seconds / 60);
  const timeText = seconds < 45 ? '< 1 мин' : `~${Math.max(1, minutes)} мин`;

  // Примерный расчёт сожжённых калорий: ~0.045 ккал на метр шага + ~3.5 ккал за межэтажный лестничный марш
  const calories = Math.max(1, Math.round((meters * 0.045) + (stairsTransitions * 3.5)));
  const seed = path.reduce((acc, id, idx) => acc + String(id).charCodeAt(0) * (idx + 1), calories + meters);
  const pickJoke = (arr) => arr[Math.abs(seed) % arr.length];

  let calorieJoke = 'лёгкая разминка перед парой';
  if (calories >= 45) {
    calorieJoke = pickJoke([
      'целая сосиска в тесте из буфета!',
      'почти комплексный обед в столовой!',
      'большой сырный хачапури из буфета!',
      'полторы булочки с корицей и чай!'
    ]);
  } else if (calories >= 32) {
    calorieJoke = pickJoke([
      'целый пирожок с вишней из столовой!',
      'румяный пирожок с картошкой!',
      'честный кусок студенческой мини-пиццы!',
      'батончик мюсли и полчашки капучино!'
    ]);
  } else if (calories >= 20) {
    calorieJoke = pickJoke([
      'половина сосиски в тесте)',
      'полбулочки с маком из буфета)',
      'треть шоколадного батончика)',
      'половинка ватрушки с творогом)'
    ]);
  } else if (calories >= 12) {
    calorieJoke = pickJoke([
      'пол-пирожка с картошкой)',
      'три пельменя из студенческого обеда)',
      'пара долек шоколадки на лекции)',
      'одно овсяное печенье из буфета)'
    ]);
  } else if (calories >= 6) {
    calorieJoke = pickJoke([
      'пара глотков сладкого чая)',
      'одна карамелька на скучной лекции)',
      'кубик сахара в столовском компоте)',
      'глоток латте перед первой парой)'
    ]);
  } else {
    calorieJoke = pickJoke([
      'одна мятная жвачка по пути на пару)',
      'глоток бодрящего эспрессо)',
      'пара вздохов перед заходом в деканат)',
      'лёгкая прогулка за зачёткой)'
    ]);
  }

  return { meters, seconds, timeText, stairsCount: stairsTransitions, floorsVisited, calories, calorieJoke };
}

async function goToRouteStage(targetIdx) {
  if (!routeState.path) return;
  const stages = computeRouteStages(routeState.path);
  if (!stages.length) return;
  const clamped = Math.max(0, Math.min(stages.length - 1, targetIdx));
  activeRouteStageIdx = clamped;
  const stage = stages[clamped];

  closeRouteStack3d();

  if (stage.building !== currentBuilding || Number(stage.floor) !== Number(currentFloor)) {
    await showFloor(stage.building, stage.floor);
  }

  const { H } = currentSvgViewBox;
  if (map && H) {
    if (stage.kind === 'walk' && Array.isArray(stage.nodeIds) && stage.nodeIds.length > 0) {
      const pts = stage.nodeIds
        .map(nid => graph.nodes[nid])
        .filter(Boolean)
        .map(n => L.latLng(H - n.y, n.x));
      if (pts.length > 1) {
        map.flyToBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 1.5, duration: 0.45 });
      } else if (pts.length === 1) {
        map.flyTo(pts[0], Math.max(map.getZoom(), 0.5), { duration: 0.45 });
      }
    } else if (stage.kind === 'stairs') {
      const targetNode = graph.nodes[stage.toNodeId] || graph.nodes[stage.fromNodeId];
      if (targetNode) {
        map.flyTo(L.latLng(H - targetNode.y, targetNode.x), Math.max(map.getZoom(), 0.75), { duration: 0.45 });
      }
    }
  }

  renderRoutePanel();
}

function closeRouteStack3d({ restorePanel = false } = {}) {
  routeStackState.open = false;
  routeStackState.mode = null;
  const shouldRestore = Boolean(restorePanel && routeStackState.reopenPanelAfterClose);
  routeStackState.reopenPanelAfterClose = false;
  document.body.classList.remove('route-3d-active', 'highlight-3d-active', 'stack-3d-with-panel');
  if (typeof routeStackState._cleanupPointers === 'function') {
    try { routeStackState._cleanupPointers(); } catch (e) {}
    routeStackState._cleanupPointers = null;
  }
  const overlay = document.getElementById('route-stack-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  updateFloorSwitcher();
  if (shouldRestore && panelMode === 'ai') {
    expandFreePanel();
  }
}

async function openRouteStack3d(path) {
  const overlay = document.getElementById('route-stack-overlay');
  if (!overlay || !path || !path.length) return;

  if (typeof routeStackState._cleanupPointers === 'function') {
    try { routeStackState._cleanupPointers(); } catch (e) {}
    routeStackState._cleanupPointers = null;
  }

  routeStackState.open = true;
  routeStackState.mode = 'route';
  document.body.classList.add('route-3d-active');
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.innerHTML = `<div style="margin:auto;color:var(--text-muted);font-weight:600;font-size:13px">Собираем 2.5D-стек этажей…</div>`;

  // Собираем все посещённые этажи маршрута и сортируем снизу вверх
  const floorMap = new Map();
  for (let i = 0; i < path.length; i++) {
    const n = graph.nodes[path[i]];
    if (!n) continue;
    const key = `${n.building}:${n.floor}`;
    if (!floorMap.has(key)) {
      floorMap.set(key, { building: n.building, floor: Number(n.floor), segments: [], allNodes: [] });
    }
    floorMap.get(key).allNodes.push(n);
  }

  let curSeg = null;
  for (let i = 0; i < path.length; i++) {
    const n = graph.nodes[path[i]];
    if (!n) continue;
    const key = `${n.building}:${n.floor}`;
    if (!curSeg || curSeg.key !== key) {
      curSeg = { key, nodes: [n] };
      floorMap.get(key).segments.push(curSeg.nodes);
    } else {
      curSeg.nodes.push(n);
    }
  }

  const floorEntries = Array.from(floorMap.values()).sort((a, b) => a.floor - b.floor);
  if (!floorEntries.length) {
    closeRouteStack3d();
    return;
  }

  // Загружаем SVG для каждого посещённого этажа
  const svgEntries = await Promise.all(floorEntries.map(async (entry) => {
    const svgUrl = BUILDINGS[entry.building]?.floors?.[entry.floor];
    let svgText = '';
    let W = 2374;
    let H = 790;
    if (svgUrl) {
      try {
        if (!svgCache[svgUrl]) {
          svgCache[svgUrl] = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
        }
        svgText = svgCache[svgUrl];
        const mVb = svgText.match(/viewBox=["']([^"']+)["']/i);
        if (mVb) {
          const parts = mVb[1].trim().split(/\s+/).map(Number);
          if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
            W = parts[2];
            H = parts[3];
          }
        }
      } catch (e) {}
    }
    const sanitizedSvg = svgText
      ? svgText.replace(/\bid="([^"]+)"/g, `data-stack-id="${entry.building}_${entry.floor}_$1"`)
      : '';
    return { ...entry, svgUrl, sanitizedSvg, W, H };
  }));

  if (!routeStackState.open) return;

  const baseW = window.innerWidth <= 768 ? 330 : 620;
  const maxRatio = Math.max(...svgEntries.map(e => e.H / e.W));
  const planeH = Math.max(150, Math.round(baseW * maxRatio));
  const spacing = window.innerWidth <= 768 ? 78 : 108;
  routeStackState.spacing = spacing;

  const stages = computeRouteStages(path);
  const startNode = graph.nodes[path[0]];
  const endNode = graph.nodes[path[path.length - 1]];

  const nFloors = svgEntries.length;
  const floorZByKey = new Map();
  svgEntries.forEach((e, idx) => {
    floorZByKey.set(`${e.building}:${e.floor}`, (idx - (nFloors - 1) / 2) * spacing);
  });

  const minRouteFloor = Math.min(
    Number(startNode?.floor ?? floorEntries[0].floor),
    Number(endNode?.floor ?? floorEntries[floorEntries.length - 1].floor)
  );
  const maxRouteFloor = Math.max(
    Number(startNode?.floor ?? floorEntries[0].floor),
    Number(endNode?.floor ?? floorEntries[floorEntries.length - 1].floor)
  );

  const planesHtml = svgEntries.map((entry, idx) => {
    const key = `${entry.building}:${entry.floor}`;
    const zOff = floorZByKey.get(key) || 0;
    const isIntermediate = Number(entry.floor) > minRouteFloor && Number(entry.floor) < maxRouteFloor;

    const segPathsHtml = entry.segments
      .filter(seg => seg.length >= 2)
      .map(seg => {
        const pts = seg.map(n => `${n.x},${n.y}`).join(' ');
        return `
          <polyline points="${pts}" fill="none" stroke="#22c55e" stroke-width="4.2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>
          <polyline points="${pts}" fill="none" stroke="#ffffff" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-dasharray="7 7" stroke-linecap="round" class="route-flow-anim"/>
        `;
      }).join('');

    const stairDotsHtml = entry.allNodes
      .filter(n => n.type === 'stairs')
      .map(n => `<circle cx="${n.x}" cy="${n.y}" r="12" fill="#7c3aed" stroke="#ffffff" stroke-width="3.5"/>`)
      .join('');

    const svgScale = Math.min(baseW / entry.W, planeH / entry.H);
    const svgOx = (baseW - entry.W * svgScale) / 2;
    const svgOy = (planeH - entry.H * svgScale) / 2;

    let endMarkersHtml = '';
    let pins3dHtml = '';
    if (startNode && startNode.building === entry.building && Number(startNode.floor) === Number(entry.floor)) {
      endMarkersHtml += `<circle cx="${startNode.x}" cy="${startNode.y}" r="18" fill="#16a34a" stroke="#ffffff" stroke-width="5"/>`;
      const sx = svgOx + startNode.x * svgScale;
      const sy = svgOy + startNode.y * svgScale;
      pins3dHtml += `
        <div class="route-stack-pin" style="left:${sx.toFixed(1)}px;top:${sy.toFixed(1)}px;transform:translateZ(2px);">
          <div class="route-stack-pin-stem is-start" style="transform:translateZ(10px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg);"></div>
          <div class="route-stack-pin-billboard is-start" style="transform:translateZ(20px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(-50%, -100%);">Отсюда</div>
        </div>
      `;
    }
    if (endNode && endNode.building === entry.building && Number(endNode.floor) === Number(entry.floor)) {
      endMarkersHtml += `<circle cx="${endNode.x}" cy="${endNode.y}" r="18" fill="#dc2626" stroke="#ffffff" stroke-width="5"/>`;
      const ex = svgOx + endNode.x * svgScale;
      const ey = svgOy + endNode.y * svgScale;
      pins3dHtml += `
        <div class="route-stack-pin" style="left:${ex.toFixed(1)}px;top:${ey.toFixed(1)}px;transform:translateZ(2px);">
          <div class="route-stack-pin-stem is-end" style="transform:translateZ(10px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg);"></div>
          <div class="route-stack-pin-billboard is-end" style="transform:translateZ(20px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(-50%, -100%);">Сюда</div>
        </div>
      `;
    }

    return `
      <div class="route-stack-plane${isIntermediate ? ' is-intermediate' : ''}"
           data-stack-building="${escapeHtml(entry.building)}"
           data-stack-floor="${entry.floor}"
           style="width:${baseW}px;height:${planeH}px;transform:translateZ(${zOff}px);"
           title="Нажмите, чтобы открыть ${entry.floor} этаж в 2D">
        <div class="route-stack-floor-tag" style="transform:translateZ(0px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(0, -50%);">
          ${entry.floor} этаж
        </div>
        <div class="route-stack-plane-svg">${entry.sanitizedSvg}</div>
        <svg class="route-stack-route-svg" viewBox="0 0 ${entry.W} ${entry.H}" preserveAspectRatio="xMidYMid meet">
          ${segPathsHtml}
          ${stairDotsHtml}
          ${endMarkersHtml}
        </svg>
        ${pins3dHtml}
      </div>
    `;
  }).join('');

  // Вертикальные 3D-шахты лестничных переходов между этажами
  const shaftsHtml = stages
    .filter(st => st.kind === 'stairs')
    .map(st => {
      const fromN = graph.nodes[st.fromNodeId];
      const toN = graph.nodes[st.toNodeId];
      if (!fromN || !toN) return '';
      const entryA = svgEntries.find(e => e.building === st.fromBuilding && e.floor === st.fromFloor);
      const entryB = svgEntries.find(e => e.building === st.toBuilding && e.floor === st.toFloor);
      if (!entryA || !entryB) return '';
      const zA = floorZByKey.get(`${st.fromBuilding}:${st.fromFloor}`) ?? 0;
      const zB = floorZByKey.get(`${st.toBuilding}:${st.toFloor}`) ?? 0;
      const dz = Math.abs(zB - zA);
      if (dz < 2) return '';
      const zMid = (zA + zB) / 2;
      const px = ((fromN.x + toN.x) / 2 / entryA.W) * baseW;
      const py = ((fromN.y + toN.y) / 2 / entryA.H) * planeH;
      const dirClass = Number(st.toFloor) < Number(st.fromFloor) ? 'is-down' : 'is-up';
      return `
        <div class="route-stack-shaft-bar ${dirClass}"
             data-px="${px.toFixed(1)}" data-py="${py.toFixed(1)}" data-zmid="${zMid.toFixed(1)}" data-dz="${dz.toFixed(1)}"
             style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;height:${dz.toFixed(1)}px;margin-top:${(-dz / 2).toFixed(1)}px;transform:translateZ(${zMid.toFixed(1)}px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg);">
        </div>
      `;
    }).join('');

  overlay.innerHTML = `
    <div class="route-stack-viewport" id="route-stack-viewport">
      <div class="route-stack-stage" id="route-stack-stage" style="width:${baseW}px;height:${planeH}px;">
        ${planesHtml}
        ${shaftsHtml}
      </div>
    </div>
  `;

  const stageEl = overlay.querySelector('#route-stack-stage');
  const viewportEl = overlay.querySelector('#route-stack-viewport');
  const applyStageTransform = () => {
    if (!stageEl) return;
    stageEl.style.transform = `scale(${routeStackState.zoom}) rotateX(${routeStackState.rotX}deg) rotateZ(${routeStackState.rotZ}deg)`;
    stageEl.querySelectorAll('.route-stack-shaft-bar').forEach(bar => {
      const zMid = bar.dataset.zmid || '0';
      bar.style.transform = `translateZ(${zMid}px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-stem').forEach(stem => {
      stem.style.transform = `translateZ(10px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-billboard').forEach(bb => {
      bb.style.transform = `translateZ(20px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(-50%, -100%)`;
    });
    stageEl.querySelectorAll('.route-stack-floor-tag').forEach(tag => {
      tag.style.transform = `translateZ(0px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(0, -50%)`;
    });
  };
  applyStageTransform();

  const openStackPlane = async (plane) => {
    if (!plane || !routeStackState.open) return;
    const b = plane.dataset.stackBuilding;
    const f = parseInt(plane.dataset.stackFloor, 10);
    if (!b || isNaN(f)) return;
    routeViewMode = 'stages';
    const walkStageIdx = stages.findIndex(s => s.kind === 'walk' && s.building === b && Number(s.floor) === f);
    if (walkStageIdx !== -1) activeRouteStageIdx = walkStageIdx;
    closeRouteStack3d();
    await showFloor(b, f);
    renderRoutePanel();
  };

  const activePointers = new Map();
  const capturedPointers = new Set();
  let dragMoved = false;
  let wasPinch = false;
  let downPlane = null;
  let startX = 0;
  let startY = 0;
  let baseRotX = routeStackState.rotX;
  let baseRotZ = routeStackState.rotZ;
  let pinchStartDist = 0;
  let pinchBaseZoom = routeStackState.zoom;

  const getTwoPointerDistance = () => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  if (viewportEl) {
    const stopTgTouchStart = (e) => {
      if (!routeStackState.open) return;
      e.stopPropagation();
    };
    const preventTgSwipe = (e) => {
      if (!routeStackState.open) return;
      e.preventDefault();
      e.stopPropagation();
    };
    viewportEl.addEventListener('touchstart', stopTgTouchStart, { passive: true });
    viewportEl.addEventListener('touchmove', preventTgSwipe, { passive: false });

    const onPointerDown = (e) => {
      if (!routeStackState.open) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragMoved = false;
        wasPinch = false;
        downPlane = e.target?.closest?.('.route-stack-plane') || null;
        startX = e.clientX;
        startY = e.clientY;
        baseRotX = routeStackState.rotX;
        baseRotZ = routeStackState.rotZ;
      } else if (activePointers.size >= 2) {
        dragMoved = true;
        wasPinch = true;
        downPlane = null;
        stageEl?.classList.add('is-interacting');
        for (const pid of activePointers.keys()) {
          if (!capturedPointers.has(pid)) {
            try {
              viewportEl.setPointerCapture?.(pid);
              capturedPointers.add(pid);
            } catch (err) {}
          }
        }
        pinchStartDist = Math.max(10, getTwoPointerDistance());
        pinchBaseZoom = routeStackState.zoom;
      }
    };

    const onPointerMove = (e) => {
      if (!routeStackState.open || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const curDist = getTwoPointerDistance();
        if (pinchStartDist > 0 && curDist > 0) {
          dragMoved = true;
          routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((pinchBaseZoom * (curDist / pinchStartDist)).toFixed(3))));
          applyStageTransform();
        }
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved) {
        if (Math.hypot(dx, dy) <= 8) return;
        dragMoved = true;
        stageEl?.classList.add('is-interacting');
        if (!capturedPointers.has(e.pointerId)) {
          try {
            viewportEl.setPointerCapture?.(e.pointerId);
            capturedPointers.add(e.pointerId);
          } catch (err) {}
        }
      }
      routeStackState.rotZ = Math.round(baseRotZ - dx * 0.35);
      routeStackState.rotX = Math.max(20, Math.min(78, Math.round(baseRotX - dy * 0.28)));
      applyStageTransform();
    };

    const onPointerUp = (e) => {
      const wasTracked = activePointers.has(e.pointerId);
      const isCleanTap = wasTracked && activePointers.size === 1 && !dragMoved && !wasPinch;
      const tappedPlane = isCleanTap
        ? (e.target?.closest?.('.route-stack-plane') || downPlane)
        : null;

      activePointers.delete(e.pointerId);
      if (capturedPointers.has(e.pointerId)) {
        capturedPointers.delete(e.pointerId);
        try { viewportEl.releasePointerCapture?.(e.pointerId); } catch (err) {}
      }

      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        startX = rem.x;
        startY = rem.y;
        baseRotX = routeStackState.rotX;
        baseRotZ = routeStackState.rotZ;
      } else if (activePointers.size === 0) {
        downPlane = null;
        stageEl?.classList.remove('is-interacting');
      }

      if (tappedPlane && routeStackState.open) {
        openStackPlane(tappedPlane);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((routeStackState.zoom + delta).toFixed(2))));
      applyStageTransform();
    };

    viewportEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    viewportEl.addEventListener('wheel', onWheel, { passive: false });

    routeStackState._cleanupPointers = () => {
      viewportEl.removeEventListener('touchstart', stopTgTouchStart);
      viewportEl.removeEventListener('touchmove', preventTgSwipe);
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      viewportEl.removeEventListener('wheel', onWheel);
    };
  }

  overlay.querySelectorAll('.route-stack-plane').forEach(plane => {
    plane.addEventListener('click', () => {
      if (!routeStackState.open || dragMoved) return;
      openStackPlane(plane);
    });
  });
}

let highlight3dRequestToken = 0;

const STACK_LAYER_PALETTE = {
  wc:        { fill: 'rgba(14, 165, 233, 0.56)', stroke: '#0284c7', pin: '#0ea5e9', badge: '#0284c7' },
  buffet:    { fill: 'rgba(245, 158, 11, 0.56)', stroke: '#d97706', pin: '#f59e0b', badge: '#d97706' },
  dekanat:   { fill: 'rgba(139, 92, 246, 0.56)', stroke: '#7c3aed', pin: '#8b5cf6', badge: '#7c3aed' },
  kafedra:   { fill: 'rgba(99, 102, 241, 0.56)', stroke: '#4f46e5', pin: '#6366f1', badge: '#4f46e5' },
  rectorate: { fill: 'rgba(249, 115, 22, 0.65)', stroke: '#c2410c', pin: '#f97316', badge: '#ea580c' },
  free:      { fill: 'rgba(34, 197, 94, 0.55)',  stroke: '#15803d', pin: '#16a34a', badge: '#16a34a' },
  busy:      { fill: 'rgba(239, 68, 68, 0.56)',  stroke: '#b91c1c', pin: '#ef4444', badge: '#dc2626' },
  ai:        { fill: 'rgba(6, 182, 212, 0.52)',  stroke: '#0891b2', pin: '#06b6d4', badge: '#0891b2' }
};

function resolveStackRoomPalette(roomId, explicitCategory = '') {
  const meta = roomsMeta[roomId];
  const cat = String(explicitCategory || '').toLowerCase();
  if (cat === 'free' || (!cat && freeModeOn)) {
    if (busyRoomIds && busyRoomIds.has(roomId)) {
      return STACK_LAYER_PALETTE.busy;
    }
    if (freeRoomIds && freeRoomIds.has(roomId)) {
      return STACK_LAYER_PALETTE.free;
    }
  }
  if (cat && STACK_LAYER_PALETTE[cat]) {
    return STACK_LAYER_PALETTE[cat];
  }
  const activeLayerCats = ['rectorate', 'wc', 'buffet', 'dekanat', 'kafedra'].filter(c => mapCategoryLayers[c]);
  if (meta && activeLayerCats.length > 0) {
    for (const c of activeLayerCats) {
      if (roomMatchesCategoryLayer(meta, c)) {
        return STACK_LAYER_PALETTE[c];
      }
    }
  }
  if (freeModeOn && busyRoomIds && busyRoomIds.has(roomId)) {
    return STACK_LAYER_PALETTE.busy;
  }
  if (freeModeOn && freeRoomIds && freeRoomIds.has(roomId)) {
    return STACK_LAYER_PALETTE.free;
  }
  if (meta) {
    for (const c of ['rectorate', 'wc', 'buffet', 'dekanat', 'kafedra']) {
      if (roomMatchesCategoryLayer(meta, c)) {
        return STACK_LAYER_PALETTE[c];
      }
    }
  }
  return STACK_LAYER_PALETTE.ai;
}

async function openHighlightStack3d(roomIds = [], label = '', options = {}) {
  const overlay = document.getElementById('route-stack-overlay');
  if (!overlay) return;
  const reqToken = ++highlight3dRequestToken;

  const validRoomIds = (Array.isArray(roomIds) ? roomIds : []).filter(id => roomsMeta[id]);
  const rawCategory = String((options && options.category) || '').toLowerCase();
  const hlCategory = (rawCategory && STACK_LAYER_PALETTE[rawCategory])
    ? rawCategory
    : (/^ректор/i.test(String(label || '').trim()) ? 'rectorate' : rawCategory);

  if (typeof routeStackState._cleanupPointers === 'function') {
    try { routeStackState._cleanupPointers(); } catch (e) {}
    routeStackState._cleanupPointers = null;
  }

  routeStackState.open = true;
  routeStackState.mode = 'highlight';
  const panelOpenOnDesktop = Boolean(document.getElementById('panel')?.classList.contains('open')) && window.innerWidth > 1050;
  document.body.classList.remove('route-3d-active');
  document.body.classList.add('highlight-3d-active');
  document.body.classList.toggle('stack-3d-with-panel', panelOpenOnDesktop);
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.innerHTML = `<div style="margin:auto;color:var(--text-muted);font-weight:600;font-size:13px">Собираем 2.5D-обзор корпуса…</div>`;
  updateFloorSwitcher();

  const bCode = BUILDINGS[currentBuilding] ? currentBuilding : 'C';
  const floorsObj = BUILDINGS[bCode]?.floors || {};
  const floorNums = Object.keys(floorsObj).map(Number).sort((a, b) => a - b);
  if (!floorNums.length) {
    closeRouteStack3d();
    return;
  }

  const roomIdsByFloor = new Map();
  floorNums.forEach(f => roomIdsByFloor.set(f, []));
  for (const id of validRoomIds) {
    const m = roomsMeta[id];
    if (!m || (m.building && m.building !== bCode)) continue;
    const fl = Number(m.floor);
    if (!roomIdsByFloor.has(fl)) roomIdsByFloor.set(fl, []);
    roomIdsByFloor.get(fl).push(id);
  }

  const svgEntries = await Promise.all(floorNums.map(async (floorNum) => {
    const svgUrl = floorsObj[floorNum];
    let svgText = '';
    let W = 2374;
    let H = 790;
    if (svgUrl) {
      try {
        if (!svgCache[svgUrl]) {
          svgCache[svgUrl] = await fetch(svgUrl, { cache: 'no-cache' }).then(r => r.text());
        }
        svgText = svgCache[svgUrl];
        const mVb = svgText.match(/viewBox=["']([^"']+)["']/i);
        if (mVb) {
          const parts = mVb[1].trim().split(/\s+/).map(Number);
          if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
            W = parts[2];
            H = parts[3];
          }
        }
      } catch (e) {}
    }
    const sanitizedSvg = svgText
      ? svgText.replace(/\bid="([^"]+)"/g, `data-stack-room-id="$1" data-stack-id="${bCode}_${floorNum}_$1"`)
      : '';
    return {
      building: bCode,
      floor: floorNum,
      roomIds: roomIdsByFloor.get(floorNum) || [],
      sanitizedSvg,
      W,
      H
    };
  }));

  if (reqToken !== highlight3dRequestToken || !routeStackState.open || routeStackState.mode !== 'highlight') return;

  const availW = Math.max(280, (overlay.clientWidth || window.innerWidth) - (panelOpenOnDesktop ? 380 : 0));
  const baseW = window.innerWidth <= 768
    ? Math.min(310, Math.max(220, availW - 110))
    : Math.min(560, Math.max(290, availW - 170));
  const maxRatio = Math.max(...svgEntries.map(e => e.H / e.W));
  const planeH = Math.max(145, Math.round(baseW * maxRatio));
  const spacing = window.innerWidth <= 768 ? 78 : 108;
  routeStackState.spacing = spacing;

  const totalHighlightedCount = validRoomIds.length;
  const nFloors = svgEntries.length;
  const planesHtml = svgEntries.map((entry, idx) => {
    const zOff = (idx - (nFloors - 1) / 2) * spacing;
    const countOnFloor = entry.roomIds.length;
    const isDim = totalHighlightedCount > 0 && countOnFloor === 0;
    let badgesHtml = '';
    if (countOnFloor > 0) {
      if (hlCategory === 'free' || (!hlCategory && freeModeOn)) {
        const freeCnt = entry.roomIds.filter(rid => freeRoomIds && freeRoomIds.has(rid)).length;
        const busyCnt = entry.roomIds.filter(rid => busyRoomIds && busyRoomIds.has(rid)).length;
        if (freeCnt > 0) {
          badgesHtml += `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.free.badge};" title="Свободно">${freeCnt}</span>`;
        }
        if (busyCnt > 0) {
          badgesHtml += `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.busy.badge};" title="Занято">${busyCnt}</span>`;
        }
        if (!badgesHtml) {
          badgesHtml = `<span class="stack-hl-count-badge" style="background:${STACK_LAYER_PALETTE.free.badge};">${countOnFloor}</span>`;
        }
      } else {
        const floorBadgeColor = resolveStackRoomPalette(entry.roomIds[0], hlCategory).badge;
        badgesHtml = `<span class="stack-hl-count-badge" style="background:${floorBadgeColor};">${countOnFloor}</span>`;
      }
    }

    return `
      <div class="route-stack-plane${isDim ? ' is-intermediate' : ' has-hl-objects'}"
           data-stack-building="${escapeHtml(entry.building)}"
           data-stack-floor="${entry.floor}"
           style="width:${baseW}px;height:${planeH}px;transform:translateZ(${zOff}px);"
           title="Нажмите, чтобы перейти на ${entry.floor} этаж в 2D">
        <div class="route-stack-floor-tag" style="transform:translateZ(0px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(0, -50%);">
          <span>${entry.floor} этаж</span>
          ${badgesHtml}
        </div>
        <div class="route-stack-plane-svg">${entry.sanitizedSvg}</div>
        <svg class="route-stack-route-svg" viewBox="0 0 ${entry.W} ${entry.H}" preserveAspectRatio="xMidYMid meet"></svg>
        <div class="route-stack-pins-host"></div>
      </div>
    `;
  }).join('');

  overlay.innerHTML = `
    <div class="route-stack-viewport" id="route-stack-viewport">
      <div class="route-stack-stage" id="route-stack-stage" style="width:${baseW}px;height:${planeH}px;">
        ${planesHtml}
      </div>
    </div>
  `;

  // Подсвечиваем SVG-контуры выбранных комнат на каждом этаже стека цветами 2D-слоёв
  const showPinLabels = totalHighlightedCount > 0 && hlCategory !== 'free' && !(freeModeOn && !hlCategory && totalHighlightedCount > 35);
  svgEntries.forEach((entry) => {
    if (!entry.roomIds.length) return;
    const planeEl = overlay.querySelector(`.route-stack-plane[data-stack-floor="${entry.floor}"]`);
    if (!planeEl) return;
    const routeSvgEl = planeEl.querySelector('.route-stack-route-svg');
    const pinsHostEl = planeEl.querySelector('.route-stack-pins-host');
    const svgScale = Math.min(baseW / entry.W, planeH / entry.H);
    const svgOx = (baseW - entry.W * svgScale) / 2;
    const svgOy = (planeH - entry.H * svgScale) / 2;

    const dotMarkup = [];
    const pinMarkup = [];

    entry.roomIds.forEach(rid => {
      const palette = resolveStackRoomPalette(rid, hlCategory);
      const svgTargetId = SVG_ROOM_ID_ALIASES[rid] || rid;
      const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(svgTargetId) : svgTargetId;
      const matchedEls = [...planeEl.querySelectorAll(`[data-stack-room-id="${safeId}"]`)];
      if (rid !== svgTargetId) {
        const origSafe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(rid) : rid;
        matchedEls.push(...planeEl.querySelectorAll(`[data-stack-room-id="${origSafe}"]`));
      }

      let cx = null;
      let cy = null;

      matchedEls.forEach(el => {
        const shapes = (el.tagName && el.tagName.toLowerCase() === 'g')
          ? [...el.querySelectorAll('rect, path, polygon, circle, ellipse')]
          : [el];
        shapes.forEach(sh => {
          sh.classList.add('stack-hl-room');
          sh.style.setProperty('fill', palette.fill, 'important');
          sh.style.setProperty('stroke', palette.stroke, 'important');
          sh.style.setProperty('stroke-width', '3.5px', 'important');
          if (cx === null) {
            const bb = computeShapeBBoxSvg(sh);
            if (bb) {
              cx = (bb.minX + bb.maxX) / 2;
              cy = (bb.minY + bb.maxY) / 2;
            }
          }
        });
      });

      if (cx !== null && cy !== null) {
        dotMarkup.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="${palette.pin}" stroke="#ffffff" stroke-width="4"/>`);
        if (showPinLabels) {
          const meta = roomsMeta[rid];
          const rawShort = String(meta?.shortName || '').replace(/\s+/g, ' ').trim();
          let pinText = rawShort || formatRoomName(meta?.name || rid);
          if (pinText.length > 22) {
            pinText = `${pinText.slice(0, 20).trim()}…`;
          }
          const px = svgOx + cx * svgScale;
          const py = svgOy + cy * svgScale;
          pinMarkup.push(`
            <div class="route-stack-pin" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;transform:translateZ(2px);">
              <div class="route-stack-pin-stem is-hl" style="background:${palette.pin};box-shadow:0 0 8px ${palette.fill};transform:translateZ(9px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg);"></div>
              <div class="route-stack-pin-billboard is-hl" style="background:${palette.badge};transform:translateZ(18px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(-50%, -100%);">${escapeHtml(pinText)}</div>
            </div>
          `);
        }
      }
    });

    if (routeSvgEl && dotMarkup.length) {
      routeSvgEl.innerHTML = dotMarkup.join('');
    }
    if (pinsHostEl && pinMarkup.length) {
      pinsHostEl.innerHTML = pinMarkup.join('');
    }
  });

  const stageEl = overlay.querySelector('#route-stack-stage');
  const viewportEl = overlay.querySelector('#route-stack-viewport');
  const applyStageTransform = () => {
    if (!stageEl) return;
    stageEl.style.transform = `scale(${routeStackState.zoom}) rotateX(${routeStackState.rotX}deg) rotateZ(${routeStackState.rotZ}deg)`;
    stageEl.querySelectorAll('.route-stack-pin-stem').forEach(stem => {
      stem.style.transform = `translateZ(9px) rotateX(90deg) rotateY(${-routeStackState.rotZ}deg)`;
    });
    stageEl.querySelectorAll('.route-stack-pin-billboard').forEach(bb => {
      bb.style.transform = `translateZ(18px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(-50%, -100%)`;
    });
    stageEl.querySelectorAll('.route-stack-floor-tag').forEach(tag => {
      tag.style.transform = `translateZ(0px) rotateZ(${-routeStackState.rotZ}deg) rotateX(${-routeStackState.rotX}deg) translate(0, -50%)`;
    });
  };
  applyStageTransform();

  const openStackPlane = async (plane) => {
    if (!plane || !routeStackState.open) return;
    const b = plane.dataset.stackBuilding;
    const f = parseInt(plane.dataset.stackFloor, 10);
    if (!b || isNaN(f)) return;
    closeRouteStack3d();
    await showFloor(b, f);
    if (panelMode === 'ai') renderAiPanel();
  };

  const activePointers = new Map();
  const capturedPointers = new Set();
  let dragMoved = false;
  let wasPinch = false;
  let downPlane = null;
  let startX = 0;
  let startY = 0;
  let baseRotX = routeStackState.rotX;
  let baseRotZ = routeStackState.rotZ;
  let pinchStartDist = 0;
  let pinchBaseZoom = routeStackState.zoom;

  const getTwoPointerDistance = () => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  if (viewportEl) {
    const stopTgTouchStart = (e) => {
      if (!routeStackState.open) return;
      e.stopPropagation();
    };
    const preventTgSwipe = (e) => {
      if (!routeStackState.open) return;
      e.preventDefault();
      e.stopPropagation();
    };
    viewportEl.addEventListener('touchstart', stopTgTouchStart, { passive: true });
    viewportEl.addEventListener('touchmove', preventTgSwipe, { passive: false });

    const onPointerDown = (e) => {
      if (!routeStackState.open) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragMoved = false;
        wasPinch = false;
        downPlane = e.target?.closest?.('.route-stack-plane') || null;
        startX = e.clientX;
        startY = e.clientY;
        baseRotX = routeStackState.rotX;
        baseRotZ = routeStackState.rotZ;
      } else if (activePointers.size >= 2) {
        dragMoved = true;
        wasPinch = true;
        downPlane = null;
        stageEl?.classList.add('is-interacting');
        for (const pid of activePointers.keys()) {
          if (!capturedPointers.has(pid)) {
            try {
              viewportEl.setPointerCapture?.(pid);
              capturedPointers.add(pid);
            } catch (err) {}
          }
        }
        pinchStartDist = Math.max(10, getTwoPointerDistance());
        pinchBaseZoom = routeStackState.zoom;
      }
    };

    const onPointerMove = (e) => {
      if (!routeStackState.open || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const curDist = getTwoPointerDistance();
        if (pinchStartDist > 0 && curDist > 0) {
          dragMoved = true;
          routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((pinchBaseZoom * (curDist / pinchStartDist)).toFixed(3))));
          applyStageTransform();
        }
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved) {
        if (Math.hypot(dx, dy) <= 8) return;
        dragMoved = true;
        stageEl?.classList.add('is-interacting');
        if (!capturedPointers.has(e.pointerId)) {
          try {
            viewportEl.setPointerCapture?.(e.pointerId);
            capturedPointers.add(e.pointerId);
          } catch (err) {}
        }
      }
      routeStackState.rotZ = Math.round(baseRotZ - dx * 0.35);
      routeStackState.rotX = Math.max(20, Math.min(78, Math.round(baseRotX - dy * 0.28)));
      applyStageTransform();
    };

    const onPointerUp = (e) => {
      const wasTracked = activePointers.has(e.pointerId);
      const isCleanTap = wasTracked && activePointers.size === 1 && !dragMoved && !wasPinch;
      const tappedPlane = isCleanTap
        ? (e.target?.closest?.('.route-stack-plane') || downPlane)
        : null;

      activePointers.delete(e.pointerId);
      if (capturedPointers.has(e.pointerId)) {
        capturedPointers.delete(e.pointerId);
        try { viewportEl.releasePointerCapture?.(e.pointerId); } catch (err) {}
      }

      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        startX = rem.x;
        startY = rem.y;
        baseRotX = routeStackState.rotX;
        baseRotZ = routeStackState.rotZ;
      } else if (activePointers.size === 0) {
        downPlane = null;
        stageEl?.classList.remove('is-interacting');
      }

      if (tappedPlane && routeStackState.open) {
        openStackPlane(tappedPlane);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      routeStackState.zoom = Math.max(0.5, Math.min(2.4, Number((routeStackState.zoom + delta).toFixed(2))));
      applyStageTransform();
    };

    viewportEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    viewportEl.addEventListener('wheel', onWheel, { passive: false });

    routeStackState._cleanupPointers = () => {
      viewportEl.removeEventListener('touchstart', stopTgTouchStart);
      viewportEl.removeEventListener('touchmove', preventTgSwipe);
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      viewportEl.removeEventListener('wheel', onWheel);
    };
  }

  overlay.querySelectorAll('.route-stack-plane').forEach(plane => {
    plane.addEventListener('click', () => {
      if (!routeStackState.open || dragMoved) return;
      openStackPlane(plane);
    });
  });
}

function renderRouteResult(path) {
  const metrics = calculateRouteMetricsClient(path);
  const stages = computeRouteStages(path);
  if (activeRouteStageIdx >= stages.length) activeRouteStageIdx = 0;

  const stepsHtml = stages.map((st, idx) => {
    const isActive = routeViewMode === 'stages' && idx === activeRouteStageIdx;
    const isStart = idx === 0 && st.kind === 'walk';
    const isFinish = idx === stages.length - 1 && st.kind === 'walk';

    if (st.kind === 'stairs') {
      return `
        <li class="route-step route-milestone stairs is-stage is-stair-stage ${isActive ? 'active-stage' : ''}" data-stage-idx="${idx}">
          <span class="step-num stairs-dot">${st.toFloor > st.fromFloor ? '↑' : '↓'}</span>
          <div class="step-body">
            <div class="step-title">${escapeHtml(st.title)}</div>
            <div class="step-meta">${escapeHtml(st.meta)}</div>
          </div>
          <button type="button" class="step-floor-link" data-building="${escapeHtml(st.toBuilding)}" data-floor="${st.toFloor}">
            ${st.toFloor} эт.
          </button>
        </li>
      `;
    }

    const dotClass = isFinish && !isStart ? 'finish-dot' : (isStart ? 'start-dot' : '');
    const dotText = isFinish && !isStart ? 'B' : (isStart ? 'A' : String(idx + 1));
    const itemClass = isFinish && !isStart ? 'route-milestone finish' : (isStart ? 'route-milestone start' : '');
    const needFloorBtn = Number(st.floor) !== Number(currentFloor) || st.building !== currentBuilding;

    return `
      <li class="route-step ${itemClass} is-stage ${isActive ? 'active-stage' : ''}" data-stage-idx="${idx}">
        <span class="step-num ${dotClass}">${dotText}</span>
        <div class="step-body">
          <div class="step-title">${escapeHtml(st.title)}</div>
          <div class="step-meta">${escapeHtml(st.meta)}</div>
        </div>
        ${needFloorBtn ? `
          <button type="button" class="step-floor-link" data-building="${escapeHtml(st.building)}" data-floor="${st.floor}">
            ${st.floor} эт.
          </button>
        ` : ''}
      </li>
    `;
  }).join('');

  const compactTime = String(metrics.timeText || '').replace(/\s+/g, '');

  return `
    <div class="route-summary-block">
      <div class="route-summary">
        <div class="metric">
          <span class="metric-value">~${metrics.meters}м</span>
        </div>
        <span class="route-summary-sep" aria-hidden="true"></span>
        <div class="metric">
          <span class="metric-value is-time">${compactTime}</span>
        </div>
        <span class="route-summary-sep" aria-hidden="true"></span>
        <div class="metric" title="${escapeHtml(metrics.calorieJoke)}">
          <span class="metric-value is-cal">~${metrics.calories}ккал</span>
        </div>
      </div>
      ${metrics.calorieJoke ? `
        <div class="route-calorie-joke">
          <i class="mdi mdi-fire" aria-hidden="true"></i>
          <span>Энергозатраты: ≈ ${escapeHtml(metrics.calorieJoke)}</span>
        </div>
      ` : ''}
    </div>
    <ol class="route-steps">${stepsHtml}</ol>
  `;
}

// ================ ГОРЯЧИЕ КЛАВИШИ ================

function setupHotkeys() {
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea';

    if (e.key === 'Escape') {
      const siteGuideModal = document.getElementById('site-guide-backdrop');
      if (siteGuideModal && !siteGuideModal.classList.contains('hidden')) {
        closeSiteGuideModal();
        return;
      }
      const communityModal = document.getElementById('community-modal-backdrop');
      if (communityModal && !communityModal.classList.contains('hidden')) {
        communityModal.classList.add('hidden');
        return;
      }
      const profileBackdrop = document.getElementById('user-profile-backdrop');
      if (profileBackdrop && !profileBackdrop.classList.contains('hidden')) {
        closeUserDropdown();
        return;
      }
      const wrap = document.getElementById('search-wrap');
      if (wrap && wrap.classList.contains('open')) {
        closeSearchDropdown();
        if (isInput) e.target.blur();
        return;
      }
      if (scheduleViewOpen) {
        closeScheduleView();
        return;
      }
      if (aiPromptsMenuOpen) {
        setAiPromptsMenuOpen(false);
        return;
      }
      if (document.getElementById('panel').classList.contains('open')) {
        if (panelMode === 'room') closeRoomPanel();
        else if (panelMode === 'route') closeRoutePanel();
        else closePanel();
      }
      return;
    }
    if (isInput) return;
    if (e.key === '/') {
      e.preventDefault();
      const wrap = document.getElementById('search-wrap');
      const input = document.getElementById('search-input');
      if (wrap && input) {
        wrap.classList.add('open');
        input.focus();
      }
      return;
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); map.zoomIn(); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); map.zoomOut(); return; }
  });
}

// ================ ВРАЩЕНИЕ КАРТЫ И УМНАЯ ПОДСКАЗКА ================

function setMapBearing(deg, pivotContainerPt = null) {
  const oldBearing = mapBearingDeg;
  let nextBearing = ((deg % 360) + 360) % 360;
  if (nextBearing > 180) nextBearing -= 360;
  if (Math.abs(nextBearing) < 1.5) nextBearing = 0;

  if (map && nextBearing !== oldBearing) {
    const { W, H } = currentSvgViewBox;
    const cLayer = map.latLngToLayerPoint(L.latLng((H || 1000) / 2, (W || 1000) / 2));
    const size = map.getSize();
    const camContainer = pivotContainerPt || L.point(size.x / 2, size.y / 2);
    const sLayer = map.containerPointToLayerPoint(camContainer);
    const vx = sLayer.x - cLayer.x;
    const vy = sLayer.y - cLayer.y;
    const dRad = ((nextBearing - oldBearing) * Math.PI) / 180;
    const rvx = vx * Math.cos(dRad) - vy * Math.sin(dRad);
    const rvy = vx * Math.sin(dRad) + vy * Math.cos(dRad);
    const shiftX = rvx - vx;
    const shiftY = rvy - vy;
    mapBearingDeg = nextBearing;
    if (Math.abs(shiftX) > 0.05 || Math.abs(shiftY) > 0.05) {
      map.panBy([shiftX, shiftY], { animate: false, noMoveStart: true });
    }
  } else {
    mapBearingDeg = nextBearing;
  }

  syncMapRotationTransform();
  document.documentElement.style.setProperty('--map-counter-rotation', `${-mapBearingDeg}deg`);

  const compassBtn = document.getElementById('map-compass-btn');
  if (compassBtn) {
    compassBtn.classList.toggle('hidden', mapBearingDeg === 0);
  }
}

function setupMapRotation() {
  const mapEl = document.getElementById('map');
  const compassBtn = document.getElementById('map-compass-btn');
  if (!mapEl) return;

  if (compassBtn) {
    compassBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMapBearing(0);
    });
  }

  // Десктоп: Ctrl + зажатая кнопка мыши (вращение вокруг центра камеры)
  let ctrlDrag = false;
  let startX = 0;
  let startBearing = 0;
  mapEl.addEventListener('mousedown', (e) => {
    if (!e.ctrlKey) return;
    ctrlDrag = true;
    startX = e.clientX;
    startBearing = mapBearingDeg;
    map.dragging.disable();
  });
  window.addEventListener('mousemove', (e) => {
    if (!ctrlDrag) return;
    const dx = e.clientX - startX;
    const size = map.getSize();
    setMapBearing(startBearing + dx * 0.45, L.point(size.x / 2, size.y / 2));
  });
  window.addEventListener('mouseup', () => {
    if (!ctrlDrag) return;
    ctrlDrag = false;
    map.dragging.enable();
  });

  // Мобильные: поворот двумя пальцами вокруг средней точки между пальцами (камеры)
  let touchStartAngle = null;
  let touchStartBearing = 0;
  mapEl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      touchStartAngle = Math.atan2(dy, dx) * (180 / Math.PI);
      touchStartBearing = mapBearingDeg;
    }
  }, { passive: true });
  mapEl.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && touchStartAngle !== null) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const delta = angle - touchStartAngle;
      if (Math.abs(delta) > 3) {
        const rect = mapEl.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
        setMapBearing(touchStartBearing + delta, L.point(midX, midY));
      }
    }
  }, { passive: true });
  mapEl.addEventListener('touchend', () => {
    touchStartAngle = null;
  });
}

async function updateSmartNextClassPill() {
  const pill = document.getElementById('smart-next-class-pill');
  if (pill) pill.classList.add('hidden');
}

// ================ СООБЩЕСТВО, ЗАМЕТКИ К ПАРАМ, БУФЕТЫ, POI И ГИБРИДНЫЙ GPS ================

const POI_CATEGORY_META = {
  socket: { emoji: '🔌', label: 'Розетка / зарядка' },
  coffee: { emoji: '☕', label: 'Кофемашина / снэки' },
  wifi:   { emoji: '📶', label: 'Точка Wi-Fi' },
  blocked:{ emoji: '🚧', label: 'Перекрытый проход' },
  info:   { emoji: 'ℹ️', label: 'Полезное место' }
};

const LOCAL_MARKER_ICONS = [
  { icon: 'mdi-map-marker-outline',   category: 'info',    label: 'Ориентир' },
  { icon: 'mdi-power-plug-outline',   category: 'socket',  label: 'Розетка / зарядка' },
  { icon: 'mdi-coffee-outline',       category: 'coffee',  label: 'Кофе / перекус' },
  { icon: 'mdi-wifi',                 category: 'wifi',    label: 'Точка Wi-Fi' },
  { icon: 'mdi-sofa-outline',         category: 'info',    label: 'Зона отдыха' },
  { icon: 'mdi-printer-outline',      category: 'info',    label: 'Принтер / печать' },
  { icon: 'mdi-book-open-variant',    category: 'info',    label: 'Учебное место' },
  { icon: 'mdi-star-outline',         category: 'info',    label: 'Избранное место' },
  { icon: 'mdi-lock-outline',         category: 'info',    label: 'Шкафчик / камера' },
  { icon: 'mdi-alert-circle-outline', category: 'blocked', label: 'Предупреждение' }
];
const ALLOWED_LOCAL_ICON_SET = new Set(LOCAL_MARKER_ICONS.map(i => i.icon));

function getPoiIconHtml(markerObj) {
  const ico = markerObj && typeof markerObj.icon === 'string' ? markerObj.icon.trim() : '';
  if (ico && ALLOWED_LOCAL_ICON_SET.has(ico)) {
    return `<i class="mdi ${escapeHtml(ico)}"></i>`;
  }
  const cat = POI_CATEGORY_META[markerObj?.category] || POI_CATEGORY_META.info;
  return cat.emoji;
}

async function loadCommunityState() {
  try {
    const uid = currentUserId || (typeof ensureUserId === 'function' ? ensureUserId() : '');
    const url = uid ? `/api/community/state?userId=${encodeURIComponent(uid)}` : '/api/community/state';
    const res = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;
    communityState.markers = Array.isArray(data.markers) ? data.markers : [];
    communityState.reviews = Array.isArray(data.reviews) ? data.reviews : [];
    communityState.userReviews = Array.isArray(data.userReviews) ? data.userReviews : [];
    if (data.gpsConfig && typeof data.gpsConfig === 'object') {
      communityState.gpsConfig = data.gpsConfig;
    }
    renderCommunityPoiMarkers();
    updatePoiToggleBtnUI();
  } catch (e) {
    console.warn('[community] failed to load state:', e.message);
  }
}

function updatePoiToggleBtnUI() {
  const poiLayerCheck = document.getElementById('modal-layer-toggle-poi');
  if (poiLayerCheck) {
    poiLayerCheck.checked = Boolean(poiLayerVisible);
  }
  const localLayerCheck = document.getElementById('modal-layer-toggle-local');
  if (localLayerCheck) {
    localLayerCheck.checked = Boolean(localMarkersVisible);
  }
  const chatModalCheck = document.getElementById('modal-layer-toggle-chat');
  if (chatModalCheck) {
    chatModalCheck.checked = Boolean(chatBubblesVisible);
  }
  const chatProfileCheck = document.getElementById('user-chat-bubbles-checkbox');
  if (chatProfileCheck) {
    chatProfileCheck.checked = Boolean(chatBubblesVisible);
  }
}

function openMapLayersModal() {
  const isLinked = Boolean(userProfile.telegramLinked || userProfile.isTelegramLinked || userProfile.telegramId);
  const is3dOpenNow = Boolean(routeStackState && routeStackState.open);
  openCommunityModal(
    `<span>Слои карты</span>`,
    `
      <div class="layers-modal-list">
        <label class="layers-modal-row" for="modal-layer-toggle-free">
          <span class="user-layer-switch-text">Свободные и занятые аудитории</span>
          <input type="checkbox" id="modal-layer-toggle-free" class="user-layer-checkbox" ${freeModeOn ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-wc">
          <span class="user-layer-switch-text">Туалеты</span>
          <input type="checkbox" id="modal-layer-toggle-wc" class="user-layer-checkbox" ${mapCategoryLayers.wc ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-buffet">
          <span class="user-layer-switch-text">Буфеты и столовые</span>
          <input type="checkbox" id="modal-layer-toggle-buffet" class="user-layer-checkbox" ${mapCategoryLayers.buffet ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-dekanat">
          <span class="user-layer-switch-text">Деканаты</span>
          <input type="checkbox" id="modal-layer-toggle-dekanat" class="user-layer-checkbox" ${mapCategoryLayers.dekanat ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-kafedra">
          <span class="user-layer-switch-text">Кафедры</span>
          <input type="checkbox" id="modal-layer-toggle-kafedra" class="user-layer-checkbox" ${mapCategoryLayers.kafedra ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-rectorate">
          <span class="user-layer-switch-text">Ректорские помещения</span>
          <input type="checkbox" id="modal-layer-toggle-rectorate" class="user-layer-checkbox" ${mapCategoryLayers.rectorate ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <div class="layers-modal-divider"></div>
        <label class="layers-modal-row" for="modal-layer-toggle-poi">
          <span class="user-layer-switch-text">Полезные метки (POI)</span>
          <input type="checkbox" id="modal-layer-toggle-poi" class="user-layer-checkbox" ${poiLayerVisible ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row ${isLinked ? '' : 'hidden'}" id="modal-layer-toggle-local-row" for="modal-layer-toggle-local">
          <span class="user-layer-switch-text">Мои локальные метки</span>
          <input type="checkbox" id="modal-layer-toggle-local" class="user-layer-checkbox" ${localMarkersVisible ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        ${CAMPUS_CHAT_ENABLED ? `
        <label class="layers-modal-row" for="modal-layer-toggle-chat">
          <span class="user-layer-switch-text">Сообщения чата на карте</span>
          <input type="checkbox" id="modal-layer-toggle-chat" class="user-layer-checkbox" ${chatBubblesVisible ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        ` : ''}
        <div class="layers-modal-divider"></div>
        <button type="button" class="community-btn primary" id="modal-open-25d-btn" style="width:100%;justify-content:center;gap:6px;margin:4px 0;">
          <i class="mdi ${is3dOpenNow ? 'mdi-map-outline' : 'mdi-layers-triple-outline'}"></i>
          <span>${is3dOpenNow ? 'Вернуться в 2D' : 'Включить 2.5D'}</span>
        </button>
      </div>
      ${isLinked ? '' : '<div style="font-size:11.5px;color:var(--text-muted)">Войдите через Telegram в профиле, чтобы создавать и отображать личные метки.</div>'}
    `,
    (bodyEl, close) => {
      const freeCheck = bodyEl.querySelector('#modal-layer-toggle-free');
      const wcCheck = bodyEl.querySelector('#modal-layer-toggle-wc');
      const buffetCheck = bodyEl.querySelector('#modal-layer-toggle-buffet');
      const dekanatCheck = bodyEl.querySelector('#modal-layer-toggle-dekanat');
      const kafedraCheck = bodyEl.querySelector('#modal-layer-toggle-kafedra');
      const rectorateCheck = bodyEl.querySelector('#modal-layer-toggle-rectorate');
      const poiCheck = bodyEl.querySelector('#modal-layer-toggle-poi');
      const localCheck = bodyEl.querySelector('#modal-layer-toggle-local');
      const chatCheck = bodyEl.querySelector('#modal-layer-toggle-chat');
      const open25dBtn = bodyEl.querySelector('#modal-open-25d-btn');

      const refreshActiveHighlight3dIfOpen = async () => {
        if (routeStackState && routeStackState.open && routeStackState.mode === 'highlight') {
          const { roomIds, label, category } = getCurrentlyHighlightedRoomIdsAndLabel();
          await openHighlightStack3d(roomIds, label, { category });
        }
      };

      if (open25dBtn) {
        open25dBtn.addEventListener('click', async () => {
          close();
          if (routeStackState && routeStackState.open) {
            closeRouteStack3d({ restorePanel: window.innerWidth <= 1050 });
            updateFloorSwitcher();
            if (panelMode === 'ai') renderAiPanel();
            return;
          }
          if (window.innerWidth <= 1050 && document.getElementById('panel')?.classList.contains('open')) {
            routeStackState.reopenPanelAfterClose = true;
            collapseFreePanel();
          }
          const { roomIds, label, category } = getCurrentlyHighlightedRoomIdsAndLabel();
          await openHighlightStack3d(roomIds, label, { category });
          updateFloorSwitcher();
          if (panelMode === 'ai') renderAiPanel();
        });
      }

      if (freeCheck) {
        freeCheck.addEventListener('change', async () => {
          if (freeCheck.checked && !freeModeOn) {
            await toggleFreeMode({ fromAi: false });
          } else if (!freeCheck.checked && freeModeOn) {
            disableFreeMode();
          }
          await refreshActiveHighlight3dIfOpen();
        });
      }
      const bindCatLayer = (el, catKey) => {
        if (!el) return;
        el.addEventListener('change', async () => {
          mapCategoryLayers[catKey] = el.checked;
          saveMapCategoryLayers();
          applyFreeHighlight();
          await refreshActiveHighlight3dIfOpen();
        });
      };
      bindCatLayer(wcCheck, 'wc');
      bindCatLayer(buffetCheck, 'buffet');
      bindCatLayer(dekanatCheck, 'dekanat');
      bindCatLayer(kafedraCheck, 'kafedra');
      bindCatLayer(rectorateCheck, 'rectorate');

      if (poiCheck) {
        poiCheck.addEventListener('change', () => {
          togglePoiLayer(poiCheck.checked);
        });
      }
      if (localCheck) {
        localCheck.addEventListener('change', () => {
          toggleLocalMarkersLayer(localCheck.checked);
        });
      }
      if (chatCheck && CAMPUS_CHAT_ENABLED) {
        chatCheck.addEventListener('change', () => {
          toggleChatBubblesLayer(chatCheck.checked);
        });
      }
    }
  );
}

function togglePoiLayer(forcedState = null) {
  poiLayerVisible = forcedState !== null ? Boolean(forcedState) : !poiLayerVisible;
  try {
    localStorage.setItem('radikmap_poi_layer', poiLayerVisible ? 'true' : 'false');
  } catch (e) {}
  updatePoiToggleBtnUI();
  renderCommunityPoiMarkers();
  showToast(poiLayerVisible ? 'Слой полезных меток включён' : 'Слой полезных меток скрыт');
}

function toggleLocalMarkersLayer(forcedState = null) {
  localMarkersVisible = forcedState !== null ? Boolean(forcedState) : !localMarkersVisible;
  try {
    localStorage.setItem('radikmap_local_layer', localMarkersVisible ? 'true' : 'false');
  } catch (e) {}
  updatePoiToggleBtnUI();
  renderLocalMarkers();
  showToast(localMarkersVisible ? 'Слой локальных меток включён' : 'Слой локальных меток скрыт');
}

function toggleChatBubblesLayer(forcedState = null) {
  if (!CAMPUS_CHAT_ENABLED) return;
  chatBubblesVisible = forcedState !== null ? Boolean(forcedState) : !chatBubblesVisible;
  try {
    localStorage.setItem('radikmap_chat_bubbles', chatBubblesVisible ? 'true' : 'false');
  } catch (e) {}
  updatePoiToggleBtnUI();
  renderChatMapBubbles();
  showToast(chatBubblesVisible ? 'Сообщения чата видны на карте' : 'Сообщения чата скрыты на карте');
}

function renderCommunityPoiMarkers() {
  if (!poiLayer) return;
  poiLayer.clearLayers();
  if (!poiLayerVisible) return;

  const { H } = currentSvgViewBox;
  if (!H) return;

  const markers = (communityState.markers || []).filter(m =>
    m && m.building === currentBuilding && Number(m.floor) === Number(currentFloor)
  );

  markers.forEach(m => {
    const cat = POI_CATEGORY_META[m.category] || POI_CATEGORY_META.info;
    const latlng = L.latLng(H - Number(m.y || 0), Number(m.x || 0));
    const titleText = m.title || cat.label;
    const icon = L.divIcon({
      className: 'poi-marker-wrap',
      html: `<div class="poi-marker-badge" data-cat="${escapeHtml(m.category || 'info')}" title="${escapeHtml(titleText)}">${getPoiIconHtml(m)}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    const marker = L.marker(latlng, { pane: 'poiPane', icon });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      showToast(`${titleText}${m.description ? ' — ' + m.description : ''}`);
    });
    marker.addTo(poiLayer);
  });
}

function renderLocalMarkers() {
  if (!localMarkersLayer) return;
  localMarkersLayer.clearLayers();
  if (!localMarkersVisible || !userProfile.telegramLinked) return;

  const { H } = currentSvgViewBox;
  if (!H) return;

  const markers = (Array.isArray(userProfile.localMarkers) ? userProfile.localMarkers : []).filter(m =>
    m && m.building === currentBuilding && Number(m.floor) === Number(currentFloor)
  );

  markers.forEach(m => {
    const cat = POI_CATEGORY_META[m.category] || POI_CATEGORY_META.info;
    const latlng = L.latLng(H - Number(m.y || 0), Number(m.x || 0));
    const titleText = m.title || cat.label;
    const icon = L.divIcon({
      className: 'poi-marker-wrap',
      html: `<div class="poi-marker-badge is-local" data-cat="${escapeHtml(m.category || 'info')}" title="Личная метка: ${escapeHtml(titleText)}">${getPoiIconHtml(m)}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    const marker = L.marker(latlng, { pane: 'poiPane', icon });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      openLocalMarkerDetailModal(m);
    });
    marker.addTo(localMarkersLayer);
  });
}

function openLocalMarkerDetailModal(markerObj) {
  if (!markerObj) return;
  const cat = POI_CATEGORY_META[markerObj.category] || POI_CATEGORY_META.info;
  const status = markerObj.moderationStatus || 'none';
  const statusLabelMap = {
    none: 'Личная метка (видна только вам)',
    local: 'Личная метка (видна только вам)',
    pending: 'Отправлена на модерацию',
    approved: 'Одобрена модератором (видна всем)',
    rejected: 'Отклонена модератором'
  };
  const statusText = statusLabelMap[status] || statusLabelMap.none;
  const canSubmitModeration = status === 'none' || status === 'local' || status === 'rejected';
  const bName = BUILDINGS[markerObj.building]?.name || markerObj.building || 'Корпус';
  const descText = String(markerObj.description || '').trim();

  openCommunityModal(
    `<span>${getPoiIconHtml(markerObj)}</span><span>${escapeHtml(markerObj.title || cat.label)}</span>`,
    `
      <div class="local-marker-desc-text ${descText ? '' : 'is-empty'}">
        ${descText ? escapeHtml(descText) : 'Описание отсутствует'}
      </div>
      <div class="community-modal-actions is-local-detail">
        <button type="button" class="community-icon-btn danger" id="local-marker-delete-btn" title="Удалить метку" aria-label="Удалить метку">
          <i class="mdi mdi-trash-can-outline"></i>
        </button>
        ${canSubmitModeration ? `<button type="button" class="community-btn primary" id="local-marker-mod-btn">Отправить на модерацию</button>` : ''}
      </div>
    `,
    (bodyEl, close) => {
      bodyEl.querySelector('#local-marker-delete-btn')?.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUserId, action: 'delete', markerId: markerObj.id })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось удалить метку');
            return;
          }
          userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          renderLocalMarkers();
          close();
          showToast('Личная метка удалена');
        } catch (e) {
          showToast('Ошибка удаления метки');
        }
      });

      bodyEl.querySelector('#local-marker-mod-btn')?.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUserId, action: 'submit-moderation', markerId: markerObj.id })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось отправить метку на модерацию');
            return;
          }
          userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          renderLocalMarkers();
          close();
          showToast('Метка отправлена на модерацию!');
        } catch (e) {
          showToast('Ошибка отправки на модерацию');
        }
      });
    },
    {
      eyebrow: `${bName} · ${markerObj.floor} этаж`,
      subtitleHtml: escapeHtml(statusText)
    }
  );
}

function openCommunityModal(titleHtml, bodyHtml, onReady, options = {}) {
  const backdrop = document.getElementById('community-modal-backdrop');
  if (!backdrop) return;
  let titleEl = document.getElementById('community-modal-title');
  let bodyEl = document.getElementById('community-modal-body');
  if (!titleEl || !bodyEl) {
    backdrop.innerHTML = `
      <div class="cheatsheet-modal-card community-modal-card">
        <div class="cheatsheet-modal-header">
          <div class="community-modal-title-group">
            <div class="modal-eyebrow hidden" id="community-modal-eyebrow"></div>
            <div class="cheatsheet-modal-title" id="community-modal-title"></div>
            <div class="modal-subtitle hidden" id="community-modal-subtitle"></div>
          </div>
          <div class="cheatsheet-modal-header-actions">
            <span class="modal-header-extra hidden" id="community-modal-extra"></span>
            <button type="button" class="cheatsheet-modal-close" id="community-modal-close" aria-label="Закрыть">✕</button>
          </div>
        </div>
        <div class="cheatsheet-modal-body community-modal-body" id="community-modal-body"></div>
      </div>
    `;
    titleEl = document.getElementById('community-modal-title');
    bodyEl = document.getElementById('community-modal-body');
  }
  const eyebrowEl = document.getElementById('community-modal-eyebrow');
  const subtitleEl = document.getElementById('community-modal-subtitle');
  const extraEl = document.getElementById('community-modal-extra');
  if (eyebrowEl) {
    if (options.eyebrow) {
      eyebrowEl.textContent = options.eyebrow;
      eyebrowEl.classList.remove('hidden');
    } else {
      eyebrowEl.textContent = '';
      eyebrowEl.classList.add('hidden');
    }
  }
  if (subtitleEl) {
    if (options.subtitleHtml) {
      subtitleEl.innerHTML = options.subtitleHtml;
      subtitleEl.classList.remove('hidden');
    } else {
      subtitleEl.innerHTML = '';
      subtitleEl.classList.add('hidden');
    }
  }
  if (extraEl) {
    if (options.headerExtraHtml) {
      extraEl.innerHTML = options.headerExtraHtml;
      extraEl.classList.remove('hidden');
    } else {
      extraEl.innerHTML = '';
      extraEl.classList.add('hidden');
    }
  }

  titleEl.innerHTML = titleHtml;
  bodyEl.innerHTML = bodyHtml;
  backdrop.classList.remove('hidden');

  const close = () => backdrop.classList.add('hidden');
  const closeBtn = document.getElementById('community-modal-close');
  if (closeBtn) closeBtn.onclick = close;
  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };
  if (typeof onReady === 'function') onReady(bodyEl, close);
}

function requireTelegramAuthPrompt(featureName = 'этой функции') {
  if (userProfile.telegramLinked && currentUserId) return true;
  showToast(`Войдите через Telegram в профиле (справа сверху) для использования ${featureName}`);
  const btn = document.getElementById('user-menu-btn');
  if (btn) btn.click();
  return false;
}

function openLessonNoteModal(noteKey, noteLabel) {
  if (!requireTelegramAuthPrompt('личных заметок к парам')) return;
  const rawVal = userProfile.lessonNotes && userProfile.lessonNotes[noteKey];
  const currentText = rawVal ? (typeof rawVal === 'object' ? String(rawVal.text || '') : String(rawVal)) : '';
  openCommunityModal(
    `<i class="mdi mdi-note-edit-outline"></i><span>Личная заметка к паре</span>`,
    `
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">${escapeHtml(noteLabel)}</div>
      <div class="community-form-field">
        <label class="community-form-label">Текст заметки (виден только вам)</label>
        <textarea class="community-textarea" id="lesson-note-textarea" maxlength="400" placeholder="Например: Сдать лабу №3, принести зачётку, ссылка на задание…">${escapeHtml(currentText)}</textarea>
      </div>
      <div class="community-modal-actions">
        ${currentText ? `<button type="button" class="community-btn danger" id="lesson-note-delete-btn">Удалить</button>` : ''}
        <button type="button" class="community-btn" id="lesson-note-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="lesson-note-save-btn">Сохранить</button>
      </div>
    `,
    (bodyEl, close) => {
      const ta = bodyEl.querySelector('#lesson-note-textarea');
      if (ta) setTimeout(() => ta.focus(), 40);

      const saveNote = async (textVal) => {
        try {
          const res = await fetch('/api/user/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: currentUserId,
              lessonKey: noteKey,
              noteKey,
              noteText: textVal,
              text: textVal
            })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить заметку');
            return;
          }
          userProfile.lessonNotes = data.lessonNotes || {};
          saveUserProfileLocalCache();
          close();
          if (scheduleViewOpen) renderScheduleWorkspace();
          if (panelMode === 'ai') renderAiPanel();
          if (panelMode === 'room' && currentRoomPanelId) {
            const rid = currentRoomPanelId;
            currentRoomPanelId = null;
            onRoomClick(rid, { pushHistory: false });
          }
          showToast(textVal ? 'Заметка сохранена' : 'Заметка удалена');
        } catch (e) {
          showToast('Ошибка сохранения заметки');
        }
      };

      bodyEl.querySelector('#lesson-note-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#lesson-note-delete-btn')?.addEventListener('click', () => saveNote(''));
      bodyEl.querySelector('#lesson-note-save-btn')?.addEventListener('click', () => {
        saveNote(ta ? ta.value.trim() : '');
      });
    }
  );
}

function attachLessonNoteListeners(container) {
  if (!container) return;
  container.querySelectorAll('[data-note-key]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = el.dataset.noteKey;
      const label = el.dataset.noteLabel || '';
      if (key) openLessonNoteModal(key, label);
    });
  });
}

function openBuffetReviewModal(roomId) {
  if (!requireTelegramAuthPrompt('оценки буфетов и столовых')) return;
  const meta = roomsMeta[roomId];
  const roomName = formatRoomName(meta?.name || roomId);
  const bName = BUILDINGS[meta?.building]?.name || meta?.building || 'Корпус';
  const floorPart = meta?.floor != null ? ` · ${meta.floor} этаж` : '';
  const eyebrow = `${bName}${floorPart} · ${roomName}`;

  // Ищем существующий отзыв пользователя к этому буфету
  const existingReview = (communityState.userReviews || []).find(r => r && r.roomId === roomId) ||
    (communityState.reviews || []).find(r => r && r.roomId === roomId && r.authorId === currentUserId);

  const initialRating = existingReview ? (Number(existingReview.rating) || 5) : 5;
  const initialText = existingReview ? (existingReview.text || '') : '';
  const isEditing = Boolean(existingReview);

  openCommunityModal(
    `<span>${isEditing ? 'Редактировать отзыв' : 'Оставить отзыв'}</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Ваша оценка</label>
        <div class="star-picker-row" id="review-star-picker" role="radiogroup" aria-label="Оценка">
          ${[1, 2, 3, 4, 5].map(n => `
            <button type="button" class="star-picker-btn ${n <= initialRating ? 'active' : ''}" data-star="${n}" title="${n} из 5" aria-label="${n} звёзд">
              <svg viewBox="0 0 24 24" class="star-picker-svg">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
            </button>
          `).join('')}
        </div>
      </div>
      <div class="community-form-field">
        <label class="community-form-label">Отзыв (меню, цены, очереди)</label>
        <textarea class="community-textarea" id="review-text-input" maxlength="500" placeholder="Поделитесь впечатлением о буфете или столовой…">${escapeHtml(initialText)}</textarea>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">Отзыв появится в карточке буфета после быстрой проверки модератором.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="review-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="review-submit-btn">${isEditing ? 'Сохранить' : 'Отправить'}</button>
      </div>
    `,
    (bodyEl, close) => {
      let rating = initialRating;
      const starBtns = bodyEl.querySelectorAll('[data-star]');
      const updateStarDisplay = (val) => {
        starBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.star) <= val));
      };
      starBtns.forEach(btn => {
        btn.addEventListener('mouseenter', () => {
          updateStarDisplay(Number(btn.dataset.star) || 5);
        });
        btn.addEventListener('mouseleave', () => {
          updateStarDisplay(rating);
        });
        btn.addEventListener('click', () => {
          rating = Number(btn.dataset.star) || 5;
          updateStarDisplay(rating);
        });
      });
      bodyEl.querySelector('#review-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#review-submit-btn')?.addEventListener('click', async () => {
        const text = bodyEl.querySelector('#review-text-input')?.value.trim() || '';
        try {
          const res = await fetch('/api/community/review', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUserId, roomId, rating, text })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить отзыв');
            return;
          }
          if (data.review) {
            // Обновляем локальный список отзывов пользователя
            if (!Array.isArray(communityState.userReviews)) communityState.userReviews = [];
            const idx = communityState.userReviews.findIndex(r => r && r.roomId === roomId);
            if (idx !== -1) {
              communityState.userReviews[idx] = data.review;
            } else {
              communityState.userReviews.unshift(data.review);
            }
          }
          close();
          // Перезагружаем карточку помещения, чтобы отобразить обновлённый статус
          if (panelMode === 'room' && currentRoomPanelId === roomId) {
            currentRoomPanelId = null;
            onRoomClick(roomId, { pushHistory: false });
          }
          showToast(isEditing ? 'Отзыв обновлён!' : 'Спасибо! Отзыв отправлен на модерацию');
        } catch (e) {
          showToast('Ошибка отправки отзыва');
        }
      });
    },
    { eyebrow }
  );
}

function openRoomDescriptionSuggestModal(roomId) {
  if (!requireTelegramAuthPrompt('предложения описаний кабинетов')) return;
  const meta = roomsMeta[roomId];
  const roomName = formatRoomName(meta?.name || roomId);
  openCommunityModal(
    `<i class="mdi mdi-pencil-plus-outline"></i><span>Описание: ${escapeHtml(roomName)}</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Предложите описание или ориентир для кабинета</label>
        <textarea class="community-textarea" id="desc-suggest-input" maxlength="600" placeholder="Например: Кафедра ЭВМ, вход через 336а, есть проектор и розетки у окна…">${escapeHtml(meta?.description || '')}</textarea>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">После проверки в админ-панели описание обновится на карте для всех студентов.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="desc-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="desc-submit-btn">Отправить</button>
      </div>
    `,
    (bodyEl, close) => {
      bodyEl.querySelector('#desc-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#desc-submit-btn')?.addEventListener('click', async () => {
        const description = bodyEl.querySelector('#desc-suggest-input')?.value.trim() || '';
        if (!description) {
          showToast('Введите текст описания');
          return;
        }
        try {
          const res = await fetch('/api/community/description', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUserId, roomId, description })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось отправить предложение');
            return;
          }
          close();
          showToast('Описание отправлено на модерацию!');
        } catch (e) {
          showToast('Ошибка соединения с сервером');
        }
      });
    }
  );
}

function openAddLocalMarkerModal(svgX, svgY) {
  if (!requireTelegramAuthPrompt('добавления личных меток на карту')) return;
  const currentList = Array.isArray(userProfile.localMarkers) ? userProfile.localMarkers : [];
  if (currentList.length >= 10) {
    showToast('Достигнут лимит: не более 10 личных меток. Удалите старую метку, чтобы добавить новую.');
    return;
  }
  const bName = BUILDINGS[currentBuilding]?.name || '';
  const defaultIconItem = LOCAL_MARKER_ICONS[0];
  const iconsStripHtml = LOCAL_MARKER_ICONS.map((item, idx) => `
    <button type="button" class="local-icon-chip ${idx === 0 ? 'active' : ''}" data-icon="${escapeHtml(item.icon)}" data-cat="${escapeHtml(item.category)}" title="${escapeHtml(item.label)}" aria-label="${escapeHtml(item.label)}">
      <i class="mdi ${escapeHtml(item.icon)}"></i>
    </button>
  `).join('');

  openCommunityModal(
    `<span>Новая личная метка</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Иконка</label>
        <div class="local-icon-strip" id="local-icon-strip">${iconsStripHtml}</div>
      </div>
      <div class="community-form-field">
        <label class="community-form-label" for="poi-title-input">Название</label>
        <input type="text" class="community-input" id="poi-title-input" maxlength="60" placeholder="Любимое место с розеткой">
      </div>
      <div class="community-form-field">
        <label class="community-form-label" for="poi-desc-input">Описание</label>
        <input type="text" class="community-input" id="poi-desc-input" maxlength="200" placeholder="У окна слева, всегда свободно">
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">Метка видна только вам. Нажмите на неё на карте, чтобы удалить или отправить на модерацию.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="poi-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="poi-submit-btn">Сохранить метку</button>
      </div>
    `,
    (bodyEl, close) => {
      let selectedIcon = defaultIconItem.icon;
      let selectedCat = defaultIconItem.category;
      let selectedLabel = defaultIconItem.label;

      const stripEl = bodyEl.querySelector('#local-icon-strip');
      if (stripEl) {
        stripEl.addEventListener('wheel', (e) => {
          if (e.deltaY !== 0) {
            e.preventDefault();
            stripEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
        stripEl.querySelectorAll('.local-icon-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            stripEl.querySelectorAll('.local-icon-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            selectedIcon = chip.dataset.icon || defaultIconItem.icon;
            selectedCat = chip.dataset.cat || 'info';
            selectedLabel = chip.title || 'Метка';
          });
        });
      }

      bodyEl.querySelector('#poi-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#poi-submit-btn')?.addEventListener('click', async () => {
        const title = bodyEl.querySelector('#poi-title-input')?.value.trim() || selectedLabel;
        const description = bodyEl.querySelector('#poi-desc-input')?.value.trim() || '';
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: currentUserId,
              action: 'create',
              building: currentBuilding,
              floor: currentFloor,
              x: Math.round(svgX),
              y: Math.round(svgY),
              category: selectedCat,
              icon: selectedIcon,
              title,
              description
            })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить личную метку');
            return;
          }
          userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          if (!localMarkersVisible) {
            localMarkersVisible = true;
            updatePoiToggleBtnUI();
          }
          renderLocalMarkers();
          close();
          showToast(`Личная метка сохранена (${userProfile.localMarkers.length}/10)`);
        } catch (e) {
          showToast('Ошибка сохранения метки');
        }
      });
    },
    {
      eyebrow: `${bName} · ${currentFloor} этаж`,
      headerExtraHtml: `${currentList.length}/10`
    }
  );
}

// ================ ГИБРИДНЫЙ GPS + WI-FI / BLE FUSION + AFFINE MAP-MATCHING ПО КОРИДОРАМ ================

const DEFAULT_CLIENT_RSREU_ANCHORS = [
  { id: 'r_106a', label: 'Аудитория 106а (правое крыло, 1 эт.)', roomId: 'C_auditori_106a', building: 'C', floor: 1, lat: 54.614420, lon: 39.724645, x: 2065, y: 675 },
  { id: 'r_wardrobe_r', label: 'Вход и гардероб правого крыла', roomId: 'C_wardrobe_f1_r', building: 'C', floor: 1, lat: 54.614309, lon: 39.724223, x: 1844, y: 759 },
  { id: 'r_102m', label: 'Край правого крыла (лаб. 102м)', roomId: 'C_spec_iibmt_lab_102m', building: 'C', floor: 1, lat: 54.614678, lon: 39.724924, x: 2371, y: 787 },
  { id: 'c_main_entrance', label: 'Главный вход (центральный двор)', roomId: 'C_spec_ohrana', building: 'C', floor: 1, lat: 54.613595, lon: 39.723980, x: 1229, y: 238 },
  { id: 'l_wardrobe_l', label: 'Вход и гардероб левого крыла', roomId: 'C_wardrobe_f1_l', building: 'C', floor: 1, lat: 54.613639, lon: 39.722954, x: 806, y: 735 },
  { id: 'l_130', label: 'Аудитория 130 (левое крыло, 1 эт.)', roomId: 'C_auditori_130', building: 'C', floor: 1, lat: 54.613410, lon: 39.722760, x: 546, y: 661 },
  { id: 'l_gym', label: 'Край левого крыла (Спортзал)', roomId: 'C_gym_main', building: 'C', floor: 1, lat: 54.613136, lon: 39.722043, x: 20, y: 712 },
  { id: 'b_sw_153b', label: 'Юго-восточный фасад (левая часть, 153б)', roomId: 'C_spec_153b', building: 'C', floor: 1, lat: 54.613074, lon: 39.723438, x: 606, y: 12 },
  { id: 'b_ne_125a', label: 'Юго-восточный фасад (правая часть, 125а)', roomId: 'C_auditori_125a', building: 'C', floor: 1, lat: 54.613860, lon: 39.724908, x: 1790, y: 12 }
];

const GPS_LOCAL_OFFSET_KEY = 'radikmap_gps_offset_v2';

function getStoredLocalGpsOffset() {
  try {
    const raw = localStorage.getItem(GPS_LOCAL_OFFSET_KEY);
    if (!raw) return { dx: 0, dy: 0 };
    const parsed = JSON.parse(raw);
    const dx = Number(parsed?.dx);
    const dy = Number(parsed?.dy);
    if (Number.isFinite(dx) && Number.isFinite(dy) && Math.hypot(dx, dy) < 1200) {
      return { dx, dy, roomId: parsed.roomId || '', updatedAt: parsed.updatedAt || 0 };
    }
  } catch (e) {}
  return { dx: 0, dy: 0 };
}

function setStoredLocalGpsOffset(dx, dy, roomId = '') {
  try {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
      localStorage.removeItem(GPS_LOCAL_OFFSET_KEY);
      gpsState.localOffsetSvg = { dx: 0, dy: 0 };
      return;
    }
    const payload = {
      dx: Math.round(dx * 10) / 10,
      dy: Math.round(dy * 10) / 10,
      roomId: String(roomId || ''),
      updatedAt: Date.now()
    };
    localStorage.setItem(GPS_LOCAL_OFFSET_KEY, JSON.stringify(payload));
    gpsState.localOffsetSvg = payload;
  } catch (e) {}
}

function getEffectiveGpsBuildingConfig(building = currentBuilding) {
  const cfg = communityState.gpsConfig || {};
  const bCfg = (cfg.buildings && cfg.buildings[building]) || cfg || {};

  let centerLat = Number(bCfg.centerLat ?? cfg.centerLat ?? 54.613783);
  let centerLon = Number(bCfg.centerLon ?? bCfg.centerLng ?? cfg.centerLon ?? cfg.centerLng ?? 39.723850);
  let rotationDeg = Number(bCfg.rotationDeg ?? cfg.rotationDeg ?? 42.72);
  let scale = Number(bCfg.scaleMetersPerSvgUnit ?? bCfg.metersPerSvgUnit ?? cfg.scaleMetersPerSvgUnit ?? cfg.metersPerSvgUnit ?? 0.1065);

  if (!Number.isFinite(centerLat) || centerLat < 54.6110 || centerLat > 54.6170) centerLat = 54.613783;
  if (!Number.isFinite(centerLon) || centerLon < 39.7215 || centerLon > 39.7275) centerLon = 39.723850;
  if (!Number.isFinite(rotationDeg) || Math.abs(rotationDeg - (-18)) < 1) rotationDeg = 42.72;
  if (!Number.isFinite(scale) || scale < 0.02 || scale > 0.5) scale = 0.1065;

  const rawAnchors = [
    ...(Array.isArray(bCfg.anchors) ? bCfg.anchors : []),
    ...(Array.isArray(cfg.anchors) ? cfg.anchors : [])
  ];

  const anchorMap = new Map();
  for (const defA of DEFAULT_CLIENT_RSREU_ANCHORS) {
    anchorMap.set(defA.id, { ...defA });
  }
  for (const a of rawAnchors) {
    if (!a || typeof a !== 'object') continue;
    const lat = Number(a.lat);
    const lon = Number(a.lon ?? a.lng);
    const x = Number(a.x ?? a.svgX);
    const y = Number(a.y ?? a.svgY);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (lon < 39.7210 || lon > 39.7300 || lat < 54.6100 || lat > 54.6180) continue;
    const id = String(a.id || a.roomId || `a_${anchorMap.size + 1}`);
    anchorMap.set(id, {
      id,
      label: String(a.label || id),
      roomId: String(a.roomId || ''),
      building: String(a.building || building || 'C'),
      floor: Number.isFinite(Number(a.floor)) ? Number(a.floor) : 1,
      lat,
      lon,
      x,
      y
    });
  }

  return {
    centerLat,
    centerLon,
    rotationDeg,
    scaleMetersPerSvgUnit: scale,
    anchors: Array.from(anchorMap.values())
  };
}

function solveLinear3x3(A, B) {
  const m = A.map((row, idx) => [...row, B[idx]]);
  for (let i = 0; i < 3; i++) {
    let maxRow = i;
    for (let k = i + 1; k < 3; k++) {
      if (Math.abs(m[k][i]) > Math.abs(m[maxRow][i])) maxRow = k;
    }
    if (Math.abs(m[maxRow][i]) < 1e-9) return null;
    [m[i], m[maxRow]] = [m[maxRow], m[i]];
    for (let k = i + 1; k < 3; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j <= 3; j++) {
        m[k][j] -= f * m[i][j];
      }
    }
  }
  const res = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let sum = m[i][3];
    for (let j = i + 1; j < 3; j++) sum -= m[i][j] * res[j];
    res[i] = sum / m[i][i];
  }
  return res;
}

function computeMetersBetweenLatLon(lat1, lon1, lat2, lon2) {
  const cosLat = Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  const dNorth = (lat2 - lat1) * 111320;
  const dEast = (lon2 - lon1) * 111320 * cosLat;
  return Math.hypot(dEast, dNorth);
}

function projectLatLonToSvgFloor(lat, lon, building = currentBuilding, { applyLocalOffset = true } = {}) {
  const bCfg = getEffectiveGpsBuildingConfig(building);
  const anchors = bCfg.anchors;

  let basePt = null;

  // 1. Аффинная проекция по методу наименьших квадратов (МНК) + локальная коррекция невязок (IDW)
  if (anchors.length >= 3) {
    const lat0 = bCfg.centerLat;
    const lon0 = bCfg.centerLon;
    let Sxx = 0, Sxy = 0, Sx1 = 0, Syy = 0, Sy1 = 0, S11 = anchors.length;
    let SxX = 0, SyX = 0, S1X = 0, SxY = 0, SyY = 0, S1Y = 0;

    for (const a of anchors) {
      const u = (a.lat - lat0) * 1e4;
      const v = (a.lon - lon0) * 1e4;
      Sxx += u * u;
      Sxy += u * v;
      Sx1 += u;
      Syy += v * v;
      Sy1 += v;
      SxX += u * a.x;
      SyX += v * a.x;
      S1X += a.x;
      SxY += u * a.y;
      SyY += v * a.y;
      S1Y += a.y;
    }

    const mat = [
      [Sxx, Sxy, Sx1],
      [Sxy, Syy, Sy1],
      [Sx1, Sy1, S11]
    ];
    const cx = solveLinear3x3(mat, [SxX, SyX, S1X]);
    const cy = solveLinear3x3(mat, [SxY, SyY, S1Y]);

    if (cx && cy) {
      const u = (lat - lat0) * 1e4;
      const v = (lon - lon0) * 1e4;
      let affX = cx[0] * u + cx[1] * v + cx[2];
      let affY = cy[0] * u + cy[1] * v + cy[2];

      // Локальная поправка по обратному расстоянию (IDW) к реперам корпуса
      let sumW = 0;
      let corrX = 0;
      let corrY = 0;
      let minAnchorDistM = Infinity;
      for (const a of anchors) {
        const ua = (a.lat - lat0) * 1e4;
        const va = (a.lon - lon0) * 1e4;
        const predAx = cx[0] * ua + cx[1] * va + cx[2];
        const predAy = cy[0] * ua + cy[1] * va + cy[2];
        const resX = a.x - predAx;
        const resY = a.y - predAy;
        const distM = computeMetersBetweenLatLon(lat, lon, a.lat, a.lon);
        if (distM < minAnchorDistM) minAnchorDistM = distM;
        const w = 1 / (distM * distM + 25);
        sumW += w;
        corrX += w * resX;
        corrY += w * resY;
      }

      if (sumW > 0 && minAnchorDistM < 180) {
        const blend = Math.max(0, Math.min(1, 1 - (minAnchorDistM - 60) / 120));
        affX += (corrX / sumW) * blend;
        affY += (corrY / sumW) * blend;
      }

      basePt = { x: affX, y: affY };
    }
  }

  // 2. Резервная тригонометрическая проекция вдоль фасада РГРТУ (азимут +42.72° СВ, ось Y к ул. Гагарина СЗ)
  if (!basePt) {
    const { W, H } = currentSvgViewBox;
    const latRef = bCfg.centerLat;
    const lonRef = bCfg.centerLon;
    const eastM = (lon - lonRef) * 111320 * Math.cos((latRef * Math.PI) / 180);
    const northM = (lat - latRef) * 111320;
    const azimuthRad = ((Number(bCfg.rotationDeg) || 42.72) * Math.PI) / 180;
    // Ось X чертежа идёт с юго-запада (спортзал) на северо-восток (правое крыло, 106а)
    const alongFacadeM = eastM * Math.cos(azimuthRad) + northM * Math.sin(azimuthRad);
    // Ось Y чертежа (вниз, к y=714) идёт на северо-запад (к ул. Гагарина)
    const towardsGagarinaM = -eastM * Math.sin(azimuthRad) + northM * Math.cos(azimuthRad);
    const scale = Math.max(0.02, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
    basePt = {
      x: (W || 2374) * 0.52 + alongFacadeM / scale,
      y: (H || 714) * 0.45 + towardsGagarinaM / scale
    };
  }

  if (applyLocalOffset && gpsState.localOffsetSvg) {
    return {
      x: basePt.x + (Number(gpsState.localOffsetSvg.dx) || 0),
      y: basePt.y + (Number(gpsState.localOffsetSvg.dy) || 0)
    };
  }

  return basePt;
}

function evaluateCampusGeofence(lat, lon, rawSvgPt, accuracyMeters = 25, building = currentBuilding) {
  const bCfg = getEffectiveGpsBuildingConfig(building);
  const W = Math.max(currentSvgViewBox.W || 0, 2374);
  const H = Math.max(currentSvgViewBox.H || 0, 790);
  const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);

  // Расстояние в единицах SVG до прямоугольника плана корпуса [0..W, 0..H]
  const outX = rawSvgPt.x < 0 ? -rawSvgPt.x : (rawSvgPt.x > W ? rawSvgPt.x - W : 0);
  const outY = rawSvgPt.y < 0 ? -rawSvgPt.y : (rawSvgPt.y > H ? rawSvgPt.y - H : 0);
  const distOutsideMeters = Math.hypot(outX, outY) * scale;

  // Расстояние от геометрического центра корпуса РГРТУ
  const distCenterMeters = computeMetersBetweenLatLon(lat, lon, bCfg.centerLat, bCfg.centerLon);

  // Внутри здания погрешность по сотовым вышкам и Wi-Fi часто составляет 40–150 м.
  // Учитываем радиус точности телефона + запас на переотражения сигнала от стен.
  const effAcc = Math.max(15, Math.min(260, Number(accuracyMeters) || 35));
  const allowedOutsideMeters = Math.max(110, effAcc * 1.45 + 65);

  const inCampus = (distOutsideMeters <= allowedOutsideMeters) || (distCenterMeters <= 250 + effAcc);

  // Мягко ограничиваем точку в пределах чертежа корпуса, чтобы привязка к коридору работала без вылетов
  const clampedPt = {
    x: Math.max(8, Math.min(W - 8, rawSvgPt.x)),
    y: Math.max(8, Math.min(H - 8, rawSvgPt.y))
  };

  return {
    inCampus,
    distOutsideMeters: Math.round(distOutsideMeters),
    distCenterMeters: Math.round(distCenterMeters),
    clampedPt
  };
}

function findNearestRoomOnFloor(svgPt, building = currentBuilding, floor = currentFloor) {
  let bestRoomId = null;
  let bestRoomMeta = null;
  let bestDist = Infinity;

  for (const [id, meta] of Object.entries(roomsMeta || {})) {
    if (!meta || (meta.building || 'C') !== building || Number(meta.floor) !== Number(floor)) continue;
    const c = getShapeCentroidSvg(id);
    if (!c) continue;
    const d = Math.hypot(c.x - svgPt.x, c.y - svgPt.y);
    if (d < bestDist) {
      bestDist = d;
      bestRoomId = id;
      bestRoomMeta = meta;
    }
  }

  return bestRoomId ? { roomId: bestRoomId, meta: bestRoomMeta, distanceSvg: bestDist } : null;
}

function snapSvgPointToCorridor(rawPt, building = currentBuilding, floor = currentFloor) {
  const nodes = graph.nodes || {};
  const edges = graph.edges || [];
  let bestX = rawPt.x;
  let bestY = rawPt.y;
  let bestDist = Infinity;
  let nearestNodeId = null;

  for (const [id, n] of Object.entries(nodes)) {
    if (n.building !== building || Number(n.floor) !== Number(floor)) continue;
    const d = Math.hypot(n.x - rawPt.x, n.y - rawPt.y);
    if (d < bestDist) {
      bestDist = d;
      bestX = n.x;
      bestY = n.y;
      nearestNodeId = id;
    }
  }

  for (const e of edges) {
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (!a || !b) continue;
    if (a.building !== building || b.building !== building) continue;
    if (Number(a.floor) !== Number(floor) || Number(b.floor) !== Number(floor)) continue;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 0) {
      t = ((rawPt.x - a.x) * abx + (rawPt.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const px = a.x + t * abx;
    const py = a.y + t * aby;
    const d = Math.hypot(rawPt.x - px, rawPt.y - py);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestY = py;
      nearestNodeId = t < 0.5 ? e.from : e.to;
    }
  }

  return { x: bestX, y: bestY, nearestNodeId, distance: bestDist };
}

function updateGpsDiagnosticPanel() {
  const statusEl = document.getElementById('gps-diag-status');
  const latLonEl = document.getElementById('gps-diag-latlon');
  const accEl = document.getElementById('gps-diag-accuracy');
  const svgXyEl = document.getElementById('gps-diag-svgxy');
  const roomEl = document.getElementById('gps-diag-room');
  const roomInput = document.getElementById('gps-diag-room-input');

  if (statusEl) {
    statusEl.textContent = gpsState.statusText || (gpsState.active ? 'Активно' : 'Отключено');
  }
  if (latLonEl) {
    if (Number.isFinite(gpsState.rawLat) && Number.isFinite(gpsState.rawLon)) {
      latLonEl.textContent = `${gpsState.rawLat.toFixed(6)}, ${gpsState.rawLon.toFixed(6)}`;
    } else {
      latLonEl.textContent = 'Нет спутниковых данных';
    }
  }
  if (accEl) {
    const accStr = gpsState.accuracy ? `±${Math.round(gpsState.accuracy)} м` : '—';
    const wallStr = Number.isFinite(gpsState.distOutsideMeters)
      ? (gpsState.distOutsideMeters === 0 ? 'внутри контура' : `${gpsState.distOutsideMeters} м от стены`)
      : '';
    accEl.textContent = [accStr, wallStr].filter(Boolean).join(' · ') || '—';
  }
  if (svgXyEl) {
    if (gpsState.snapped) {
      const offsetTag = (gpsState.localOffsetSvg && (gpsState.localOffsetSvg.dx || gpsState.localOffsetSvg.dy))
        ? ' (с поправкой)'
        : '';
      svgXyEl.textContent = `X: ${Math.round(gpsState.snapped.x)}, Y: ${Math.round(gpsState.snapped.y)}${offsetTag}`;
    } else {
      svgXyEl.textContent = '—';
    }
  }
  if (roomEl) {
    if (gpsState.nearestRoom && gpsState.nearestRoom.meta) {
      const rName = gpsState.nearestRoom.meta.shortName || formatRoomName(gpsState.nearestRoom.meta.name);
      roomEl.textContent = `${rName} (${currentFloor} эт.)`;
      if (roomInput && !roomInput.value && document.activeElement !== roomInput) {
        roomInput.value = gpsState.nearestRoom.meta.shortName || rName;
      }
    } else {
      roomEl.textContent = `${currentFloor} этаж`;
    }
  }
}

function populateGpsDiagnosticRoomsDatalist() {
  const datalist = document.getElementById('gps-diag-room-datalist');
  if (!datalist || !roomsMeta) return;
  const items = [];
  for (const [id, meta] of Object.entries(roomsMeta)) {
    if (!meta || !meta.name) continue;
    const short = String(meta.shortName || '').trim();
    const label = short ? `${short} — ${meta.name} (${meta.floor} эт.)` : `${meta.name} (${meta.floor} эт.)`;
    items.push({ value: short || meta.name, label, floor: meta.floor || 1 });
  }
  items.sort((a, b) => String(a.value).localeCompare(String(b.value), 'ru', { numeric: true }));
  datalist.innerHTML = items
    .slice(0, 400)
    .map(it => `<option value="${escapeHtml(it.value)}">${escapeHtml(it.label)}</option>`)
    .join('');
}

function updateGpsPositionFromSvg(svgPt, accuracyMeters = 12, sourceLabel = 'GPS + Wi-Fi') {
  gpsState.building = currentBuilding;
  gpsState.floor = currentFloor;
  gpsState.accuracy = accuracyMeters;
  gpsState.statusText = sourceLabel;

  // Взвешенное сглаживание по точности: чем выше погрешность (например ±80 м в бетонных стенах),
  // тем плавнее фильтр, чтобы синяя точка не прыгала сквозь стены
  if (gpsState.lastSvgPos && !gpsState.skipNextSmoothing) {
    const acc = Math.max(5, Number(accuracyMeters) || 20);
    const alpha = acc <= 15 ? 0.72 : (acc <= 40 ? 0.50 : (acc <= 90 ? 0.32 : 0.20));
    svgPt = {
      x: gpsState.lastSvgPos.x * (1 - alpha) + svgPt.x * alpha,
      y: gpsState.lastSvgPos.y * (1 - alpha) + svgPt.y * alpha
    };
  }
  gpsState.skipNextSmoothing = false;
  gpsState.lastSvgPos = svgPt;
  gpsState.snapped = snapSvgPointToCorridor(svgPt, currentBuilding, currentFloor);
  gpsState.nearestRoom = findNearestRoomOnFloor(gpsState.snapped, currentBuilding, currentFloor);

  const banner = document.getElementById('map-gps-banner');
  const bannerText = document.getElementById('map-gps-banner-text');
  const bannerSub = document.getElementById('map-gps-banner-sub');
  if (banner && bannerText && gpsState.active) {
    banner.classList.remove('hidden');
    const accStr = accuracyMeters ? `±${Math.round(accuracyMeters)} м` : '';
    const rMeta = gpsState.nearestRoom?.meta;
    const rawShort = String(rMeta?.shortName || '').trim();
    const hasAlnumShort = rawShort && /[a-zA-Zа-яА-ЯёЁ0-9]/.test(rawShort);
    const nearRoomLabel = rMeta
      ? `Рядом: ${hasAlnumShort ? 'ауд. ' + rawShort : formatRoomName(rMeta.name)}`
      : `${currentFloor} эт.`;
    bannerText.textContent = [nearRoomLabel, accStr].filter(Boolean).join(' · ');
    if (bannerSub) {
      bannerSub.textContent = sourceLabel || '';
    }
  }

  updateGpsDiagnosticPanel();
  renderGpsPositionOnMap();

  if (routeState.fromRoomId === '__GPS__' && routeState.toRoomId) {
    onBuildRouteClick();
  }
}

function renderGpsPositionOnMap() {
  if (!gpsLayer) return;
  gpsLayer.clearLayers();
  if (!gpsState.active || !gpsState.snapped) return;
  if (gpsState.building !== currentBuilding || Number(gpsState.floor) !== Number(currentFloor)) return;

  const { H } = currentSvgViewBox;
  if (!H) return;

  const pt = gpsState.snapped;
  const latlng = L.latLng(H - pt.y, pt.x);

  // Отрисовываем мягкий круг радиуса точности в масштабе SVG
  const bCfg = getEffectiveGpsBuildingConfig(currentBuilding);
  const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
  const accMeters = Math.max(6, Math.min(65, Number(gpsState.accuracy) || 15));
  const radiusSvg = accMeters / scale;
  L.circle(latlng, {
    pane: 'gpsPane',
    radius: radiusSvg,
    color: '#3b82f6',
    weight: 1,
    opacity: 0.35,
    fillColor: '#3b82f6',
    fillOpacity: 0.10,
    interactive: false
  }).addTo(gpsLayer);

  const icon = L.divIcon({
    className: 'gps-user-dot-wrap',
    html: `<div class="gps-user-pulse"></div><div class="gps-user-dot"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
  L.marker(latlng, { pane: 'gpsPane', icon, interactive: false }).addTo(gpsLayer);
}

function handleIncomingGeolocationCoords(coords, sourceTag = 'GPS + Wi-Fi') {
  if (!coords) return;
  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  const accuracy = Number(coords.accuracy) || 25;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

  gpsState.rawLat = latitude;
  gpsState.rawLon = longitude;
  gpsState.accuracy = accuracy;
  gpsState.lastFixAt = Date.now();

  const rawSvgPt = projectLatLonToSvgFloor(latitude, longitude, currentBuilding, { applyLocalOffset: true });
  gpsState.rawSvgPt = rawSvgPt;

  const fence = evaluateCampusGeofence(latitude, longitude, rawSvgPt, accuracy, currentBuilding);
  gpsState.distOutsideMeters = fence.distOutsideMeters;
  gpsState.distCenterMeters = fence.distCenterMeters;

  if (fence.inCampus) {
    gpsState.outOfBoundsNotified = false;
    const label = fence.distOutsideMeters > 15
      ? `В корпусе (погрешность стен ±${Math.round(accuracy)} м)`
      : sourceTag;
    updateGpsPositionFromSvg(fence.clampedPt, accuracy, label);
    if (!gpsState.hasCenteredInitialFix) {
      gpsState.hasCenteredInitialFix = true;
    }
  } else {
    // Пользователь действительно далеко от кампуса РГРТУ (> 250–300 м с учётом погрешности)
    const distStr = fence.distCenterMeters >= 1000
      ? `${(fence.distCenterMeters / 1000).toFixed(1)} км от вуза`
      : `${fence.distCenterMeters} м от вуза`;
    if (!gpsState.outOfBoundsNotified) {
      gpsState.outOfBoundsNotified = true;
      showToast(`Геопозиция вне кампуса РГРТУ (${distStr}). Если вы в корпусе — нажмите «Уточнить»`);
    }
    const { W, H } = currentSvgViewBox;
    const fallbackPt = gpsState.lastSvgPos || fence.clampedPt || { x: (W || 2374) / 2, y: (H || 714) / 2 };
    updateGpsPositionFromSvg(fallbackPt, accuracy, `Вне кампуса (${distStr})`);
  }
}

async function startGpsTracking({ useForRoute = false } = {}) {
  const gpsBtn = document.getElementById('map-gps-btn');
  const banner = document.getElementById('map-gps-banner');
  const bannerText = document.getElementById('map-gps-banner-text');
  const bannerSub = document.getElementById('map-gps-banner-sub');

  gpsState.active = true;
  gpsState.localOffsetSvg = getStoredLocalGpsOffset();
  populateGpsDiagnosticRoomsDatalist();

  if (gpsBtn) gpsBtn.classList.add('active');
  if (banner) banner.classList.remove('hidden');
  if (bannerText) {
    bannerText.textContent = 'Определение позиции…';
  }
  if (bannerSub) {
    bannerSub.textContent = 'GPS + Wi-Fi';
  }
  updateGpsDiagnosticPanel();

  // Подключаем компас и шагомер (PDR Dead Reckoning) для плавного смещения по коридору
  if (!gpsState.orientationHandler && typeof window.DeviceOrientationEvent !== 'undefined') {
    gpsState.orientationHandler = (ev) => {
      const heading = ev.webkitCompassHeading ?? (ev.alpha != null ? (360 - ev.alpha) % 360 : null);
      if (heading != null && Number.isFinite(heading)) {
        gpsState.headingDeg = heading;
      }
    };
    window.addEventListener('deviceorientation', gpsState.orientationHandler, true);
  }

  if (!gpsState.motionHandler && typeof window.DeviceMotionEvent !== 'undefined') {
    let lastStepTs = 0;
    gpsState.motionHandler = (ev) => {
      if (!gpsState.active || !gpsState.lastSvgPos) return;
      const acc = ev.accelerationIncludingGravity;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      const now = Date.now();
      if (mag > 12.6 && now - lastStepTs > 460) {
        lastStepTs = now;
        const bCfg = getEffectiveGpsBuildingConfig(currentBuilding);
        const azimuthDeg = Number(bCfg.rotationDeg) || 42.72;
        const headingRad = ((Number(gpsState.headingDeg) || 0) * Math.PI) / 180;
        const eastStepM = Math.sin(headingRad) * 0.68;
        const northStepM = Math.cos(headingRad) * 0.68;
        const azRad = (azimuthDeg * Math.PI) / 180;
        const scale = Math.max(0.05, Number(bCfg.scaleMetersPerSvgUnit) || 0.1065);
        const dSvgX = (eastStepM * Math.cos(azRad) + northStepM * Math.sin(azRad)) / scale;
        const dSvgY = (-eastStepM * Math.sin(azRad) + northStepM * Math.cos(azRad)) / scale;
        const nextPt = {
          x: gpsState.lastSvgPos.x + dSvgX,
          y: gpsState.lastSvgPos.y + dSvgY
        };
        updateGpsPositionFromSvg(nextPt, gpsState.accuracy || 12, 'Шагомер + коридор');
      }
    };
    window.addEventListener('devicemotion', gpsState.motionHandler, true);
  }

  // Поддержка Telegram WebApp LocationManager (если доступно в клиенте Telegram)
  try {
    const tgLoc = window.Telegram?.WebApp?.LocationManager;
    if (tgLoc && typeof tgLoc.init === 'function') {
      tgLoc.init(() => {
        if (tgLoc.isLocationAvailable && typeof tgLoc.getLocation === 'function') {
          tgLoc.getLocation((locData) => {
            if (locData && Number.isFinite(locData.latitude) && Number.isFinite(locData.longitude)) {
              handleIncomingGeolocationCoords({
                latitude: locData.latitude,
                longitude: locData.longitude,
                accuracy: locData.horizontal_accuracy || 20
              }, 'Telegram GPS');
            }
          });
        }
      });
    }
  } catch (e) {}

  if ('geolocation' in navigator) {
    if (gpsState.watchId != null) {
      navigator.geolocation.clearWatch(gpsState.watchId);
      gpsState.watchId = null;
    }
    gpsState.outOfBoundsNotified = false;

    // Фаза 1: Быстрый первичный фикс по Wi-Fi / сотовым вышкам без ожидания спутников (внутри здания срабатывает за < 1 сек)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!gpsState.active) return;
        handleIncomingGeolocationCoords(pos.coords, 'Wi-Fi / Сеть');
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 6000 }
    );

    // Фаза 2: Непрерывное высокоточное отслеживание с автоматическим резервом при слабом сигнале в помещении
    const startWatch = (highAccuracy = true) => {
      if (!gpsState.active) return;
      if (gpsState.watchId != null) {
        navigator.geolocation.clearWatch(gpsState.watchId);
      }
      gpsState.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          handleIncomingGeolocationCoords(pos.coords, highAccuracy ? 'GPS + Wi-Fi' : 'Сеть внутри корпуса');
        },
        (err) => {
          // Если в помещении истёк таймаут спутникового GPS (code 3) или недоступна позиция (code 2),
          // переключаемся на мягкий режим Wi-Fi/сотовой сети без обрыва навигации
          if (highAccuracy && (err.code === 3 || err.code === 2)) {
            startWatch(false);
            return;
          }
          if (!gpsState.lastSvgPos) {
            const { W, H } = currentSvgViewBox;
            const fallbackPt = { x: (W || 2374) / 2, y: (H || 714) / 2 };
            updateGpsPositionFromSvg(fallbackPt, 20, 'Ручной режим · укажите аудиторию');
            showToast('Сигнал GPS слабый — нажмите «Уточнить» и укажите вашу точку на карте');
          }
        },
        {
          enableHighAccuracy: highAccuracy,
          maximumAge: highAccuracy ? 2500 : 10000,
          timeout: highAccuracy ? 20000 : 25000
        }
      );
    };

    startWatch(true);
  } else {
    const { W, H } = currentSvgViewBox;
    updateGpsPositionFromSvg({ x: (W || 2374) / 2, y: (H || 714) / 2 }, 15, 'Ориентир по коридору');
  }

  if (useForRoute && !gpsState.snapped) {
    const { W, H } = currentSvgViewBox;
    updateGpsPositionFromSvg({ x: (W || 2374) / 2, y: (H || 714) / 2 }, 15, 'Старт по коридору');
  }
}

function stopGpsTracking() {
  gpsState.active = false;
  gpsState.calibratingClick = false;
  if (gpsState.watchId != null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(gpsState.watchId);
    gpsState.watchId = null;
  }
  const gpsBtn = document.getElementById('map-gps-btn');
  const banner = document.getElementById('map-gps-banner');
  const diagPanel = document.getElementById('map-gps-diag-panel');
  if (gpsBtn) gpsBtn.classList.remove('active', 'calibrating');
  if (banner) banner.classList.add('hidden');
  if (diagPanel) diagPanel.classList.add('hidden');
  if (gpsLayer) gpsLayer.clearLayers();
}

async function calibrateGpsByRoomQuery(queryStr) {
  const q = String(queryStr || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!q) {
    showToast('Введите номер аудитории (например: 106а)');
    return;
  }

  let matchedId = null;
  let matchedMeta = null;

  // 1. Точное совпадение по shortName или ID
  for (const [id, meta] of Object.entries(roomsMeta || {})) {
    if (!meta) continue;
    const sName = String(meta.shortName || '').trim().toLowerCase().replace(/ё/g, 'е');
    const fullName = String(meta.name || '').trim().toLowerCase().replace(/ё/g, 'е');
    if (id.toLowerCase() === q || sName === q || fullName === q || sName === q.replace(/^ауд\.?\s*/i, '')) {
      matchedId = id;
      matchedMeta = meta;
      break;
    }
  }

  // 2. Частичное совпадение
  if (!matchedId) {
    for (const [id, meta] of Object.entries(roomsMeta || {})) {
      if (!meta) continue;
      const sName = String(meta.shortName || '').trim().toLowerCase().replace(/ё/g, 'е');
      const fullName = String(meta.name || '').trim().toLowerCase().replace(/ё/g, 'е');
      if (sName.includes(q) || fullName.includes(q)) {
        matchedId = id;
        matchedMeta = meta;
        break;
      }
    }
  }

  if (!matchedId || !matchedMeta) {
    showToast(`Аудитория «${queryStr}» не найдена на схеме`);
    return;
  }

  const targetBuilding = matchedMeta.building || 'C';
  const targetFloor = Number(matchedMeta.floor ?? 1);
  if (targetBuilding !== currentBuilding || targetFloor !== Number(currentFloor)) {
    await showFloor(targetBuilding, targetFloor);
  }

  let centroid = getShapeCentroidSvg(matchedId);
  if (!centroid) {
    centroid = await fetchSvgCentroid(targetBuilding, targetFloor, matchedId);
  }
  if (!centroid) {
    showToast('Не удалось определить координаты выбранной аудитории на чертеже');
    return;
  }

  if (!gpsState.active) {
    await startGpsTracking();
  }

  // Если телефон уже отдаёт реальные координаты WGS84 — вычисляем и сохраняем поправку (и глобальный репер)
  if (Number.isFinite(gpsState.rawLat) && Number.isFinite(gpsState.rawLon)) {
    const baseProj = projectLatLonToSvgFloor(gpsState.rawLat, gpsState.rawLon, targetBuilding, { applyLocalOffset: false });
    const dx = centroid.x - baseProj.x;
    const dy = centroid.y - baseProj.y;
    setStoredLocalGpsOffset(dx, dy, matchedId);

    // Пытаемся также сохранить точку как глобальный репер в БД сервера (если пользователь авторизован или админ)
    try {
      const editorToken = localStorage.getItem('rgrtu_editor_token') || '';
      const res = await fetch('/api/community/gps-calibrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(editorToken ? { 'X-Editor-Token': editorToken } : {})
        },
        body: JSON.stringify({
          userId: currentUserProfile?.id || '',
          id: `cal_${matchedId}`,
          roomId: matchedId,
          label: `${matchedMeta.name || matchedId} (${targetFloor} эт.)`,
          building: targetBuilding,
          floor: targetFloor,
          lat: gpsState.rawLat,
          lon: gpsState.rawLon,
          x: Math.round(centroid.x),
          y: Math.round(centroid.y)
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.gpsConfig) {
          communityState.gpsConfig = data.gpsConfig;
          // Поскольку репер теперь в глобальной матрице, обнуляем локальный сдвиг
          setStoredLocalGpsOffset(0, 0);
        }
      }
    } catch (e) {}
  }

  gpsState.skipNextSmoothing = true;
  const rLabel = matchedMeta.shortName || formatRoomName(matchedMeta.name);
  updateGpsPositionFromSvg({ x: centroid.x, y: centroid.y }, 3, `Откалибровано: ${rLabel}`);

  if (map && currentSvgViewBox.H) {
    const pt = gpsState.snapped || centroid;
    map.flyTo(L.latLng(currentSvgViewBox.H - pt.y, pt.x), Math.max(map.getZoom(), 1), {
      animate: true,
      duration: 0.65
    });
  }

  showToast(`Геопозиция привязана к «${matchedMeta.name}» (${targetFloor} этаж)`);
}

function setupHybridGpsTracking() {
  const gpsBtn = document.getElementById('map-gps-btn');
  const refineBtn = document.getElementById('map-gps-refine-btn');
  const diagBtn = document.getElementById('map-gps-diag-btn');
  const closeBtn = document.getElementById('map-gps-close-btn');
  const addPoiBtn = document.getElementById('map-add-poi-btn');
  const layersBtn = document.getElementById('map-layers-btn');
  const diagPanel = document.getElementById('map-gps-diag-panel');
  const diagCloseBtn = document.getElementById('map-gps-diag-close');
  const diagCopyBtn = document.getElementById('gps-diag-copy-btn');
  const diagCalibrateBtn = document.getElementById('gps-diag-calibrate-room-btn');
  const diagRoomInput = document.getElementById('gps-diag-room-input');
  const diagPickMapBtn = document.getElementById('gps-diag-pick-map-btn');
  const diagResetOffsetBtn = document.getElementById('gps-diag-reset-offset-btn');

  gpsState.localOffsetSvg = getStoredLocalGpsOffset();
  updatePoiToggleBtnUI();

  function centerMapOnUserPosition() {
    if (!gpsState.snapped || !map) return;
    const { H } = currentSvgViewBox;
    if (!H) return;
    const pt = gpsState.snapped;
    const targetLatLng = svgCoordsToScreenLatLng(pt.x, pt.y);
    if (gpsState.building && gpsState.building !== currentBuilding) {
      currentBuilding = gpsState.building;
    }
    if (gpsState.floor != null && Number(gpsState.floor) !== Number(currentFloor)) {
      showFloor(currentBuilding, Number(gpsState.floor));
    }
    const currentZoom = map.getZoom();
    const targetZoom = Math.max(currentZoom, 1);
    map.flyTo(targetLatLng, targetZoom, {
      animate: true,
      duration: 0.85,
      easeLinearity: 0.25
    });
  }

  if (layersBtn) {
    layersBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openMapLayersModal();
    });
  }

  if (gpsBtn) {
    gpsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (gpsState.active) {
        if (gpsState.snapped) {
          centerMapOnUserPosition();
          showToast('Перемещение к вашему местоположению');
        } else {
          showToast('Определяем координаты…');
        }
      } else {
        startGpsTracking();
      }
    });
  }

  if (diagBtn && diagPanel) {
    diagBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      populateGpsDiagnosticRoomsDatalist();
      diagPanel.classList.toggle('hidden');
      updateGpsDiagnosticPanel();
    });
  }

  if (diagCloseBtn && diagPanel) {
    diagCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      diagPanel.classList.add('hidden');
    });
  }

  if (diagCopyBtn) {
    diagCopyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!Number.isFinite(gpsState.rawLat) || !Number.isFinite(gpsState.rawLon)) {
        showToast('Координаты GPS ещё не получены');
        return;
      }
      const text = `${gpsState.rawLat.toFixed(6)}, ${gpsState.rawLon.toFixed(6)}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Скопировано: ${text}`);
      } catch (err) {
        showToast(text);
      }
    });
  }

  if (diagCalibrateBtn && diagRoomInput) {
    diagCalibrateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      calibrateGpsByRoomQuery(diagRoomInput.value);
    });
    diagRoomInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        calibrateGpsByRoomQuery(diagRoomInput.value);
      }
    });
  }

  if (diagPickMapBtn) {
    diagPickMapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      gpsState.calibratingClick = true;
      if (gpsBtn) gpsBtn.classList.add('calibrating');
      if (diagPanel) diagPanel.classList.add('hidden');
      showToast('Нажмите на место или аудиторию на карте, где вы сейчас находитесь');
    });
  }

  if (diagResetOffsetBtn) {
    diagResetOffsetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setStoredLocalGpsOffset(0, 0);
      if (Number.isFinite(gpsState.rawLat) && Number.isFinite(gpsState.rawLon)) {
        gpsState.skipNextSmoothing = true;
        handleIncomingGeolocationCoords({
          latitude: gpsState.rawLat,
          longitude: gpsState.rawLon,
          accuracy: gpsState.accuracy || 15
        }, 'GPS + Wi-Fi');
      }
      updateGpsDiagnosticPanel();
      showToast('Пользовательская поправка GPS сброшена к эталонной сетке корпуса');
    });
  }

  if (refineBtn) {
    refineBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      gpsState.calibratingClick = true;
      if (gpsBtn) gpsBtn.classList.add('calibrating');
      showToast('Коснитесь коридора или аудитории на карте, где вы сейчас находитесь');
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopGpsTracking();
    });
  }

  if (addPoiBtn) {
    addPoiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!requireTelegramAuthPrompt('добавления личных меток на карту')) return;
      const count = Array.isArray(userProfile.localMarkers) ? userProfile.localMarkers.length : 0;
      if (!addingPoiMode && count >= 10) {
        showToast('Достигнут лимит: максимум 10 личных меток. Удалите одну из существующих меток на карте.');
        return;
      }
      addingPoiMode = !addingPoiMode;
      addPoiBtn.classList.toggle('active', addingPoiMode);
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = addingPoiMode ? 'crosshair' : '';
      if (addingPoiMode) {
        showToast(`Нажмите на карту этажа, чтобы поставить личную метку (${count}/10)`);
      } else {
        showToast('Режим добавления личной метки отменён');
      }
    });
  }

  map.on('click', (e) => {
    const svgPt = screenLatLngToSvgCoords(e.latlng);
    if (!svgPt) return;
    const { x: svgX, y: svgY } = svgPt;

    if (pickingChatPinMode) {
      finishChatPinPicking({
        building: currentBuilding,
        floor: Number(currentFloor),
        x: Math.round(svgX),
        y: Math.round(svgY),
        source: 'map',
        label: `${BUILDINGS[currentBuilding]?.shortName || currentBuilding} · ${Math.round(currentFloor)} эт.`
      });
      return;
    }

    if (addingPoiMode) {
      addingPoiMode = false;
      if (addPoiBtn) addPoiBtn.classList.remove('active');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = '';
      openAddLocalMarkerModal(svgX, svgY);
      return;
    }

    if (gpsState.active && gpsState.calibratingClick) {
      gpsState.calibratingClick = false;
      if (gpsBtn) gpsBtn.classList.remove('calibrating');
      if (Number.isFinite(gpsState.rawLat) && Number.isFinite(gpsState.rawLon)) {
        const baseProj = projectLatLonToSvgFloor(gpsState.rawLat, gpsState.rawLon, currentBuilding, { applyLocalOffset: false });
        setStoredLocalGpsOffset(svgX - baseProj.x, svgY - baseProj.y);
      }
      gpsState.skipNextSmoothing = true;
      updateGpsPositionFromSvg({ x: svgX, y: svgY }, 3, 'Точка уточнена вручную');
      showToast('Местоположение привязано к выбранной точке коридора');
    }
  });
}

// ================ ГЛОБАЛЬНЫЙ ЧАТ КАМПУСА И РАДАР НАСТРОЕНИЯ ================

function formatChatTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function getChatAuthorDisplayName() {
  const isLinked = Boolean(userProfile.telegramLinked || userProfile.isTelegramLinked || userProfile.telegramId);
  if (!isLinked) return 'Гость';
  return userProfile.firstName || (userProfile.username ? `@${userProfile.username}` : 'Студент');
}

function updateChatUnreadDot() {
  const dot = document.getElementById('map-chat-unread-dot');
  if (!dot) return;
  dot.classList.toggle('hidden', !(chatState.unread > 0 && !chatState.open));
}

function cancelChatPinPicking({ reopenModal = false } = {}) {
  pickingChatPinMode = false;
  const banner = document.getElementById('chat-pin-pick-banner');
  if (banner) banner.classList.add('hidden');
  const mapEl = document.getElementById('map');
  if (mapEl) mapEl.style.cursor = addingPoiMode ? 'crosshair' : '';
  if (reopenModal) openCampusChatModal();
}

function finishChatPinPicking(pinObj) {
  pickingChatPinMode = false;
  const banner = document.getElementById('chat-pin-pick-banner');
  if (banner) banner.classList.add('hidden');
  const mapEl = document.getElementById('map');
  if (mapEl) mapEl.style.cursor = addingPoiMode ? 'crosshair' : '';
  chatState.pendingPin = pinObj || null;
  syncChatPinChipUI();
  openCampusChatModal();
  const input = document.getElementById('campus-chat-input');
  if (input) setTimeout(() => input.focus(), 60);
}

function syncChatPinChipUI() {
  const chip = document.getElementById('campus-chat-pin-chip');
  const labelEl = document.getElementById('campus-chat-pin-label');
  if (!chip || !labelEl) return;
  if (chatState.pendingPin) {
    const p = chatState.pendingPin;
    labelEl.textContent = p.label || `${BUILDINGS[p.building]?.shortName || p.building} · ${p.floor} этаж`;
    chip.classList.remove('hidden');
  } else {
    chip.classList.add('hidden');
  }
}

async function focusChatMessagePin(msg) {
  if (!msg || !msg.pin) return;
  const pin = msg.pin;
  closeCampusChatModal();
  const bld = (pin.building && BUILDINGS[pin.building]) ? pin.building : currentBuilding;
  const flr = Number(pin.floor);
  if (currentBuilding !== bld || Number(currentFloor) !== flr) {
    await showFloor(bld, Number.isFinite(flr) ? flr : currentFloor);
  }
  const targetLatLng = svgCoordsToScreenLatLng(pin.x, pin.y);
  if (map && targetLatLng) {
    const targetZoom = Math.max(map.getZoom(), 0.5);
    map.flyTo(targetLatLng, targetZoom, { animate: true, duration: 0.55 });
  }
  if (!chatBubblesVisible) {
    toggleChatBubblesLayer(true);
  } else {
    renderChatMapBubbles();
  }
  setTimeout(() => {
    const bubbleEl = document.querySelector(`.map-chat-bubble[data-msg-id="${CSS.escape(String(msg.id))}"]`);
    if (bubbleEl) {
      bubbleEl.classList.add('is-pulsing');
      setTimeout(() => bubbleEl.classList.remove('is-pulsing'), 1800);
    }
  }, 150);
}

function renderChatMapBubbles() {
  if (!chatBubblesLayer) return;
  chatBubblesLayer.clearLayers();
  if (!CAMPUS_CHAT_ENABLED || !chatBubblesVisible) return;
  const { H } = currentSvgViewBox;
  if (!H) return;

  const now = Date.now();
  const activePins = (chatState.messages || []).filter(m => {
    if (!m || !m.pin) return false;
    if (m.pin.expiresAt && Number(m.pin.expiresAt) < now) return false;
    const bld = m.pin.building || 'C';
    return bld === currentBuilding && Number(m.pin.floor) === Number(currentFloor);
  });

  activePins.forEach((m) => {
    const pin = m.pin;
    const latlng = L.latLng(H - Number(pin.y || 0), Number(pin.x || 0));
    const authorLabel = m.isAnonymous !== false ? 'Аноним' : (m.authorName || 'Студент');
    const icon = L.divIcon({
      className: 'map-chat-bubble-wrap',
      html: `
        <div class="map-chat-bubble" data-msg-id="${escapeHtml(m.id)}" title="${escapeHtml(m.text)}">
          <div class="map-chat-bubble-author">${escapeHtml(authorLabel)}</div>
          <div class="map-chat-bubble-text">${escapeHtml(m.text)}</div>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    const marker = L.marker(latlng, { pane: 'chatBubblesPane', icon });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      chatState.highlightId = m.id;
      openCampusChatModal();
    });
    marker.addTo(chatBubblesLayer);
  });
}

function renderCampusChatMessages({ scrollToBottom = false } = {}) {
  const listEl = document.getElementById('campus-chat-messages');
  if (!listEl) return;
  const messages = Array.isArray(chatState.messages) ? chatState.messages : [];
  if (!messages.length) {
    listEl.innerHTML = `<div class="campus-chat-empty">Пока тихо. Напишите первым, что происходит в корпусе, или поставьте облачко на карту!</div>`;
    return;
  }

  const uid = currentUserId || (typeof ensureUserId === 'function' ? ensureUserId() : '');
  const now = Date.now();
  listEl.innerHTML = messages.map((m) => {
    const isAnon = m.isAnonymous !== false;
    const author = isAnon ? 'Аноним' : (m.authorName || 'Студент');
    const targetTag = (!isAnon && m.authorTarget) ? `<span class="campus-chat-target">${escapeHtml(m.authorTarget)}</span>` : '';
    const canDelete = Boolean((uid && m.authorId && m.authorId === uid) || chatState.ownIds.has(m.id));
    const hasActivePin = Boolean(m.pin && (!m.pin.expiresAt || Number(m.pin.expiresAt) > now));
    const pinLabel = hasActivePin
      ? (m.pin.label || `${BUILDINGS[m.pin.building]?.shortName || m.pin.building || 'Корпус'} · ${m.pin.floor} эт.`)
      : '';
    return `
      <div class="campus-chat-msg" data-msg-id="${escapeHtml(m.id)}">
        <div class="campus-chat-msg-head">
          <span class="campus-chat-author-wrap">
            <span class="campus-chat-author ${isAnon ? 'is-anon' : ''}">${escapeHtml(author)}</span>
            ${targetTag}
          </span>
          <span class="campus-chat-meta-right">
            <span class="campus-chat-time">${escapeHtml(formatChatTime(m.createdAt))}</span>
            ${canDelete ? `<button type="button" class="campus-chat-del-btn" data-del-msg="${escapeHtml(m.id)}" title="Удалить сообщение" aria-label="Удалить"><i class="mdi mdi-delete-outline"></i></button>` : ''}
          </span>
        </div>
        <div class="campus-chat-text">${escapeHtml(m.text)}</div>
        ${hasActivePin ? `<button type="button" class="campus-chat-pin-link" data-pin-msg="${escapeHtml(m.id)}"><i class="mdi mdi-map-marker"></i><span>${escapeHtml(pinLabel)}</span></button>` : ''}
      </div>
    `;
  }).join('');

  if (chatState.highlightId) {
    const target = listEl.querySelector(`.campus-chat-msg[data-msg-id="${CSS.escape(String(chatState.highlightId))}"]`);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target.style.borderColor = 'var(--btn-flr-active)';
      setTimeout(() => { target.style.borderColor = ''; }, 1600);
    }
    chatState.highlightId = null;
  } else if (scrollToBottom) {
    listEl.scrollTop = listEl.scrollHeight;
  }
}

function openCampusChatModal() {
  if (!CAMPUS_CHAT_ENABLED) return;
  const backdrop = document.getElementById('campus-chat-backdrop');
  if (!backdrop) return;
  if (pickingChatPinMode) cancelChatPinPicking({ reopenModal: false });
  chatState.open = true;
  chatState.unread = 0;
  updateChatUnreadDot();
  backdrop.classList.remove('hidden');
  syncChatPinChipUI();
  renderCampusChatMessages({ scrollToBottom: !chatState.highlightId });
}

function closeCampusChatModal() {
  const backdrop = document.getElementById('campus-chat-backdrop');
  if (backdrop) backdrop.classList.add('hidden');
  chatState.open = false;
  updateChatUnreadDot();
}

function rememberOwnChatMessageId(id) {
  if (!id) return;
  chatState.ownIds.add(id);
  try {
    const arr = Array.from(chatState.ownIds).slice(-60);
    chatState.ownIds = new Set(arr);
    localStorage.setItem('radikmap_my_chat_msgs', JSON.stringify(arr));
  } catch (e) {}
}

function upsertChatMessage(msg) {
  if (!msg || !msg.id) return false;
  if (chatState.pendingEchoes.length) {
    const now = Date.now();
    chatState.pendingEchoes = chatState.pendingEchoes.filter(item => now - item.at < 15000);
    const matchIdx = chatState.pendingEchoes.findIndex(item => item.text === msg.text);
    if (matchIdx !== -1) {
      chatState.pendingEchoes.splice(matchIdx, 1);
      rememberOwnChatMessageId(msg.id);
    }
  }
  const idx = chatState.messages.findIndex(item => item.id === msg.id);
  if (idx !== -1) {
    chatState.messages[idx] = msg;
    return false;
  }
  chatState.messages.push(msg);
  if (chatState.messages.length > 120) {
    chatState.messages = chatState.messages.slice(-120);
  }
  return true;
}

function connectCampusChatSocket() {
  if (!CAMPUS_CHAT_ENABLED) return;
  if (chatState.ws && (chatState.ws.readyState === WebSocket.OPEN || chatState.ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  if (chatState.reconnectTimer) {
    clearTimeout(chatState.reconnectTimer);
    chatState.reconnectTimer = null;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let ws;
  try {
    ws = new WebSocket(`${proto}//${location.host}/ws/chat`);
  } catch (e) {
    return;
  }
  chatState.ws = ws;

  ws.addEventListener('open', () => {
    chatState.reconnectAttempt = 0;
  });

  ws.addEventListener('message', (ev) => {
    try {
      const payload = JSON.parse(String(ev.data || '{}'));
      if (payload.type === 'chat:init' && Array.isArray(payload.messages)) {
        chatState.messages = payload.messages;
        renderCampusChatMessages({ scrollToBottom: chatState.open });
        renderChatMapBubbles();
      } else if (payload.type === 'chat:message' && payload.message) {
        const isNew = upsertChatMessage(payload.message);
        if (isNew && !chatState.open) {
          chatState.unread += 1;
          updateChatUnreadDot();
        }
        renderCampusChatMessages({ scrollToBottom: chatState.open });
        renderChatMapBubbles();
      } else if (payload.type === 'chat:delete' && payload.id) {
        chatState.messages = chatState.messages.filter(m => m.id !== payload.id);
        renderCampusChatMessages();
        renderChatMapBubbles();
      } else if (payload.type === 'chat:error' && payload.error) {
        showToast(payload.error);
      }
    } catch (e) {}
  });

  ws.addEventListener('close', () => {
    chatState.ws = null;
    chatState.reconnectAttempt = Math.min(6, chatState.reconnectAttempt + 1);
    const delay = Math.min(12000, 1500 * Math.pow(1.6, chatState.reconnectAttempt - 1));
    chatState.reconnectTimer = setTimeout(connectCampusChatSocket, delay);
  });
}

async function fetchCampusChatInitial() {
  if (!CAMPUS_CHAT_ENABLED) return;
  try {
    const res = await fetch('/api/chat/messages');
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.messages)) {
      chatState.messages = data.messages;
      renderCampusChatMessages({ scrollToBottom: chatState.open });
      renderChatMapBubbles();
    }
  } catch (e) {}
}

async function deleteCampusChatMessage(id) {
  if (!id) return;
  const uid = currentUserId || (typeof ensureUserId === 'function' ? ensureUserId() : '');
  try {
    const res = await fetch('/api/chat/messages', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, userId: uid })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Не удалось удалить сообщение');
      return;
    }
    chatState.messages = chatState.messages.filter(m => m.id !== id);
    renderCampusChatMessages();
    renderChatMapBubbles();
  } catch (e) {
    showToast('Ошибка удаления сообщения');
  }
}

function setupCampusChat() {
  const openBtn = document.getElementById('map-chat-btn');
  const backdrop = document.getElementById('campus-chat-backdrop');
  const closeBtn = document.getElementById('campus-chat-close');
  const form = document.getElementById('campus-chat-form');
  const input = document.getElementById('campus-chat-input');
  const anonCheck = document.getElementById('campus-chat-anon');
  const pickMapBtn = document.getElementById('campus-chat-pick-map');
  const pickGpsBtn = document.getElementById('campus-chat-pick-gps');
  const pinClearBtn = document.getElementById('campus-chat-pin-clear');
  const pinBannerCancel = document.getElementById('chat-pin-pick-cancel');
  const listEl = document.getElementById('campus-chat-messages');

  if (!CAMPUS_CHAT_ENABLED) {
    if (openBtn) openBtn.classList.add('hidden');
    if (backdrop) backdrop.classList.add('hidden');
    const profileSection = document.getElementById('user-chat-bubbles-section');
    if (profileSection) profileSection.classList.add('hidden');
    const pinBanner = document.getElementById('chat-pin-pick-banner');
    if (pinBanner) pinBanner.classList.add('hidden');
    if (chatBubblesLayer) chatBubblesLayer.clearLayers();
    pickingChatPinMode = false;
    return;
  }

  if (openBtn) {
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCampusChatModal();
    });
  }
  if (closeBtn) closeBtn.addEventListener('click', closeCampusChatModal);
  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeCampusChatModal();
    });
  }
  if (pinClearBtn) {
    pinClearBtn.addEventListener('click', () => {
      chatState.pendingPin = null;
      syncChatPinChipUI();
    });
  }
  if (pinBannerCancel) {
    pinBannerCancel.addEventListener('click', () => {
      cancelChatPinPicking({ reopenModal: true });
    });
  }
  if (pickMapBtn) {
    pickMapBtn.addEventListener('click', () => {
      closeCampusChatModal();
      pickingChatPinMode = true;
      const banner = document.getElementById('chat-pin-pick-banner');
      if (banner) banner.classList.remove('hidden');
      const mapEl = document.getElementById('map');
      if (mapEl) mapEl.style.cursor = 'crosshair';
    });
  }
  if (pickGpsBtn) {
    pickGpsBtn.addEventListener('click', () => {
      if (gpsState.active && gpsState.snapped) {
        const bld = gpsState.building || currentBuilding;
        const flr = Number(gpsState.floor ?? currentFloor);
        chatState.pendingPin = {
          building: bld,
          floor: flr,
          x: Math.round(gpsState.snapped.x),
          y: Math.round(gpsState.snapped.y),
          source: 'gps',
          label: `Моё место · ${BUILDINGS[bld]?.shortName || bld} ${flr} эт.`
        };
        syncChatPinChipUI();
        showToast('Текущая позиция GPS прикреплена');
        return;
      }
      if (!navigator.geolocation) {
        showToast('Геолокация недоступна — выберите точку на карте');
        return;
      }
      showToast('Определяем ваше местоположение…');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const acc = pos.coords.accuracy || 25;
          const rawPt = projectLatLonToSvgFloor(lat, lon, currentBuilding);
          const geo = evaluateCampusGeofence(lat, lon, rawPt, acc, currentBuilding);
          const snapped = snapSvgPointToCorridor(geo.clampedPt, currentBuilding, currentFloor);
          chatState.pendingPin = {
            building: currentBuilding,
            floor: Number(currentFloor),
            x: Math.round(snapped.x),
            y: Math.round(snapped.y),
            source: 'gps',
            label: `Моё место · ${BUILDINGS[currentBuilding]?.shortName || currentBuilding} ${Math.round(currentFloor)} эт.`
          };
          syncChatPinChipUI();
          showToast(geo.inCampus ? 'Текущая позиция прикреплена' : 'Вы вне кампуса — прикреплена ближайшая точка этажа');
        },
        () => {
          showToast('Не удалось получить GPS — укажите точку на карте');
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 15000 }
      );
    });
  }

  if (listEl) {
    listEl.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-msg]');
      if (delBtn) {
        deleteCampusChatMessage(delBtn.dataset.delMsg);
        return;
      }
      const pinBtn = e.target.closest('[data-pin-msg]');
      if (pinBtn) {
        const msg = chatState.messages.find(item => item.id === pinBtn.dataset.pinMsg);
        if (msg) focusChatMessagePin(msg);
      }
    });
  }

  if (form && input) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const uid = currentUserId || (typeof ensureUserId === 'function' ? ensureUserId() : '');
      const isAnonymous = anonCheck ? anonCheck.checked : true;
      const authorName = isAnonymous ? '' : getChatAuthorDisplayName();
      const payload = {
        userId: uid,
        isAnonymous,
        authorName,
        text,
        pin: chatState.pendingPin || null
      };

      input.value = '';
      chatState.pendingPin = null;
      syncChatPinChipUI();

      if (chatState.ws && chatState.ws.readyState === WebSocket.OPEN) {
        try {
          chatState.pendingEchoes.push({ text, at: Date.now() });
          chatState.ws.send(JSON.stringify({ type: 'chat:send', ...payload }));
          return;
        } catch (err) {}
      }

      try {
        const res = await fetch('/api/chat/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.ok && data.message) {
          rememberOwnChatMessageId(data.message.id);
          upsertChatMessage(data.message);
          renderCampusChatMessages({ scrollToBottom: true });
          renderChatMapBubbles();
        } else {
          showToast(data.error || 'Не удалось отправить сообщение');
        }
      } catch (err) {
        showToast('Ошибка отправки сообщения');
      }
    });
  }

  fetchCampusChatInitial();
  connectCampusChatSocket();
  setInterval(() => { renderChatMapBubbles(); }, 60000);
}

// ================ СТАРТ ================

(async function init() {
  initTelegram();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  window.addEventListener('offline', () => {
    syncOfflineModeUIState();
    showToast('Офлайн-режим — используются сохранённые данные');
  });
  window.addEventListener('online', () => {
    clearWeakNetworkSignal();
    syncOfflineModeUIState();
    if (!isManualOfflineMode()) {
      showToast('Соединение с сетью восстановлено');
      precacheUserScheduleInBackground();
    }
  });
  const browserConn = getBrowserConnectionInfo();
  if (browserConn && typeof browserConn.addEventListener === 'function') {
    browserConn.addEventListener('change', () => {
      const wasActive = document.documentElement.dataset.offlineMode === 'true';
      syncOfflineModeUIState();
      const nowActive = isOfflineModeActive();
      if (!wasActive && nowActive && !isManualOfflineMode() && navigator.onLine) {
        showToast('Слабый сигнал сети — включён офлайн-режим');
      }
    });
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setTimeout(() => showToast('Офлайн-режим — используются сохранённые данные'), 1000);
  } else if (isWeakNetworkSignal() && !isManualOfflineMode()) {
    setTimeout(() => showToast('Слабый сигнал сети — включён офлайн-режим'), 1000);
  }

  // Сразу добавляем переключатель этажей на карту и инициализируем базовый UI без ожидания фоновых API
  createFloorSwitcher().addTo(map);
  updateFloorSwitcher();
  setupSearch();
  setupUserProfileAndTheme();
  setupPanelHandle();
  setupMobilePanelSheet();
  setupMapRotation();
  setupHybridGpsTracking();
  setupCampusChat();
  setupHotkeys();

  // Глобальный делегированный обработчик клика по кнопке/плашке заметки к паре
  document.addEventListener('click', (e) => {
    const noteEl = e.target.closest('[data-note-key]');
    if (noteEl) {
      e.preventDefault();
      e.stopPropagation();
      const key = noteEl.dataset.noteKey;
      const label = noteEl.dataset.noteLabel || '';
      if (key) openLessonNoteModal(key, label);
      return;
    }

    if (scheduleWeekDropdownOpen && !e.target.closest('#schedule-week-trigger') && !e.target.closest('#schedule-week-dropdown')) {
      scheduleWeekDropdownOpen = false;
      const dd = document.getElementById('schedule-week-dropdown');
      const tr = document.getElementById('schedule-week-trigger');
      if (dd) dd.classList.add('hidden');
      if (tr) tr.classList.remove('open');
    }
    if (roomWeekDropdownOpen && !e.target.closest('#room-week-trigger') && !e.target.closest('#room-week-dropdown')) {
      roomWeekDropdownOpen = false;
      const dd = document.getElementById('room-week-dropdown');
      const tr = document.getElementById('room-week-trigger');
      if (dd) dd.classList.add('hidden');
      if (tr) tr.classList.remove('open');
    }
    if (aiPromptsMenuOpen && !e.target.closest('#ai-prompts-curtain, #ai-prompts-btn')) {
      setAiPromptsMenuOpen(false);
    }
  });

  const cornerTab = document.getElementById('schedule-corner-tab');
  if (cornerTab) {
    cornerTab.addEventListener('click', () => {
      if (scheduleViewOpen) {
        closeScheduleView();
      } else {
        openScheduleDirectory();
      }
    });
  }

  try {
    roomsMeta = await fetch('data/rooms.json?v=1.5.6', { cache: 'no-cache' }).then(r => r.json());
  } catch (e) {
    console.warn('[init] Не удалось загрузить rooms.json:', e.message);
    roomsMeta = {};
  }

  await loadGraph().catch(() => {});

  await initOfflineScheduleDB().catch(() => {});

  // Фоновая загрузка справочника расписания, общей базы пар и меток сообщества (не блокирует показ карты)
  const dirPromise = loadScheduleDirectory().catch(() => {});
  loadCampusFullScheduleCache().catch(() => {});
  loadCommunityState().catch(() => {});

  syncModeUI();
  updateSmartNextClassPill();
  dirPromise.then(() => setTimeout(precacheUserScheduleInBackground, 400));

  const params = new URLSearchParams(location.search);
  const viewParam = params.get('view');
  const entityTypeParam = params.get('type');
  const entityNameParam = params.get('name');
  const roomId = params.get('room');
  const buildingParam = params.get('building');
  const floorParam = params.get('floor');
  const fromParam = params.get('from');
  const toParam = params.get('to');
  const outdoorParam = params.get('outdoor');

  if (outdoorParam === '1') routeIncludeOutdoor = true;

  if (fromParam && toParam && roomsMeta[fromParam] && roomsMeta[toParam]) {
    await showFloor(roomsMeta[fromParam].building || 'C', roomsMeta[fromParam].floor ?? 1);
    await executeRouteBetween(fromParam, toParam);
  } else if (roomId && roomsMeta[roomId]) {
    isPoppingState = true;
    await navigateToRoom(roomId);
    isPoppingState = false;
  } else {
    const startBld = (buildingParam && BUILDINGS[buildingParam]) ? buildingParam : 'C';
    const startFlr = (floorParam !== null && BUILDINGS[startBld]?.floors?.[Number(floorParam)])
      ? Number(floorParam)
      : 1;
    await showFloor(startBld, startFlr);
    if (viewParam === 'schedule') {
      await dirPromise;
      if (entityTypeParam && entityNameParam) {
        await openEntitySchedule(entityTypeParam, entityNameParam);
      } else {
        await openScheduleDirectory();
      }
    }
  }
})();