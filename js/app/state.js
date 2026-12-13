// ================ СОСТОЯНИЕ ================

export function safeStorageGet(key, fallback = null) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const val = localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch (e) {
    return fallback;
  }
}

function safeStorageJson(key, fallback) {
  try {
    const raw = safeStorageGet(key, null);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

const initialMapCategoryLayers = (() => {
  const base = { wc: false, buffet: false, dekanat: false, kafedra: false, rectorate: false };
  const saved = safeStorageJson('radikmap_cat_layers', null);
  if (saved) {
    base.wc = Boolean(saved.wc);
    base.buffet = Boolean(saved.buffet);
    base.dekanat = Boolean(saved.dekanat);
    base.kafedra = Boolean(saved.kafedra);
    base.rectorate = Boolean(saved.rectorate);
  }
  return base;
})();

const legacyNotifFlag = safeStorageGet('rsreu_user_notif', null) !== 'false';
const rawLessonNotif = safeStorageGet('rsreu_user_notif_lesson', null);
const initLessonNotifFlag = rawLessonNotif !== null ? rawLessonNotif !== 'false' : legacyNotifFlag;
const rawNextDayNotif = safeStorageGet('rsreu_user_notif_nextday', null);
const initNextDayNotifFlag = rawNextDayNotif !== null ? rawNextDayNotif !== 'false' : legacyNotifFlag;

const initPoiVisible = (() => {
  const saved = safeStorageGet('radikmap_poi_layer', null);
  return saved === null ? true : saved !== 'false';
})();

const initLocalMarkersVisible = (() => {
  const saved = safeStorageGet('radikmap_local_layer', null);
  return saved === null ? true : saved !== 'false';
})();

export const appState = {
  telegramUser: null,
  map: null,
  routeLayer: null,
  routePickLayer: null,
  poiLayer: null,
  localMarkersLayer: null,
  gpsLayer: null,

  currentBuilding: 'C',
  currentFloor: 1,
  currentOverlay: null,
  currentLabels: null,
  labelTimer: null,
  roomsMeta: {},
  roomShapes: {},
  roomSvgCentroids: {},
  roomCentroidsByFloor: {},
  pendingHighlight: null,
  selectedRoomId: null,
  selectedShapes: [],
  hoveredRoomId: null,

  currentSvgViewBox: { W: 1000, H: 1000 },
  mapBearingDeg: 0,

  panelMode: null, // 'room' | 'free' | 'route' | 'ai' | null
  currentRoomPanelId: null,

  freeModeOn: false,
  freePanelCollapsed: false,
  freeRoomIds: new Set(),
  busyRoomIds: new Set(),
  freeRoomData: new Map(),
  busyRoomData: new Map(),

  isPoppingState: false,
  roomRequestToken: 0,

  // Маршруты
  graph: { nodes: {}, edges: [] },
  routeState: {
    fromRoomId: null,
    toRoomId: null,
    path: null
  },
  routePickSide: 'from',
  routeIncludeOutdoor: true,

  // ИИ-навигатор (v1.5)
  aiMessages: [],
  aiLoading: false,
  aiFreeFloorFilter: 'all', // 'all' | 0 | 1 | 2 | 3 | 4
  aiPendingScrollToBottom: false,
  aiPromptsMenuOpen: false,
  aiPromptsSettleTimer: null,
  aiHighlightState: {
    freeModeFromAi: false,
    categoryRoomIds: [],
    categoryBuilding: null,
    categoryFloor: null,
    categoryLabel: '',
    category: ''
  },
  aiLastContextMeta: null,
  siteGuideCache: null,

  // Слои категорий карты
  mapCategoryLayers: initialMapCategoryLayers,

  // Справочник расписания (Группы, Преподаватели и Аудитории)
  scheduleDirectory: { ready: false, groups: [], lecturers: [], classrooms: [] },
  directoryActiveTab: 'groups', // 'groups' | 'lecturers' | 'classrooms'
  directoryFilterQuery: '',
  currentEntitySchedule: null, // { type: 'group'|'lecturer'|'classroom', name: string }
  scheduleViewOpen: false,
  scheduleSidebarCollapsed: false,
  scheduleMobileStep: 'list', // 'list' | 'detail'
  scheduleDayFilter: 'all',   // 'all' | date string
  currentEntityData: null,
  entityLoading: false,
  entityError: null,
  scheduleEntityRequestToken: 0,
  selectedScheduleWeekDate: '',
  scheduleWeekDropdownOpen: false,
  availableScheduleWeeks: [],
  selectedRoomWeekDate: '',
  roomWeekDropdownOpen: false,

  // Пользовательский профиль и Telegram-авторизация
  currentUserId: safeStorageGet('rsreu_user_id', '') || '',
  userProfile: {
    role: safeStorageGet('rsreu_user_role', 'student') || 'student',
    targetName: safeStorageGet('rsreu_user_target', '') || '',
    notificationsEnabled: initLessonNotifFlag || initNextDayNotifFlag,
    lessonRemindersEnabled: initLessonNotifFlag,
    nextDayRemindersEnabled: initNextDayNotifFlag,
    telegramLinked: safeStorageGet('rsreu_user_linked', 'false') === 'true',
    firstName: safeStorageGet('rsreu_user_first_name', '') || '',
    username: safeStorageGet('rsreu_user_username', '') || '',
    favorites: safeStorageGet('rsreu_user_linked', 'false') === 'true' ? safeStorageJson('rsreu_user_favorites', []) : [],
    recentViews: safeStorageJson('rsreu_user_recent', {}),
    lessonNotes: safeStorageJson('rsreu_user_notes', {}),
    localMarkers: [],
    theme: safeStorageGet('theme', 'system') || 'system',
    networkMode: safeStorageGet('radikmap_network_mode', 'normal') === 'offline' ? 'offline' : 'normal'
  },
  networkWeakSignalUntil: 0,
  botUsername: 'radikmap_bot',
  authPollTimer: null,
  activeAuthSessionToken: '',
  currentWeekStatusByEntityKey: new Map(),

  // Двухрежимная визуализация многоэтажных маршрутов
  routeViewMode: 'stages', // 'stages' | 'stack3d'
  activeRouteStageIdx: 0,
  routeStackState: {
    open: false,
    rotX: 54,
    rotZ: -18,
    zoom: 1,
    spacing: 112,
    focusFloor: null
  },

  // Сообщество (POI метки, личные локальные метки, отзывы о буфетах) и гибридный GPS
  poiLayerVisible: initPoiVisible,
  localMarkersVisible: initLocalMarkersVisible,
  communityState: {
    markers: [],
    reviews: [],
    userReviews: [],
    gpsConfig: null
  },
  addingPoiMode: false,
  gpsState: {
    active: false,
    watchId: null,
    tgPollTimer: null,
    initialFixTimer: null,
    highAccRetryTimer: null,
    calibratingClick: false,
    manualPinned: false,
    manualPinnedAt: 0,
    hasCenteredInitialFix: false,
    hasTrueCompass: false,
    compassHeadingDeg: null,
    svgHeadingDeg: null,
    pickMode: false,
    pickingPoiMode: false,
    x: null,
    y: null,
    floor: 1,
    building: 'C',
    nearestNodeId: null,
    accuracy: null,
    accuracyMeters: null,
    rawLat: null,
    rawLon: null,
    rawSvgPt: null,
    lastSvgPos: null,
    snapped: null,
    nearestRoom: null,
    distOutsideMeters: null,
    distCenterMeters: null,
    statusText: '',
    outOfBoundsNotified: false,
    localOffsetSvg: { dx: 0, dy: 0 },
    lastFixAt: 0,
    lastRouteRefreshAt: 0,
    lastRouteStartNodeId: null,
    arrivedDestRoomId: null,
    lastStepAt: 0,
    orientationHandler: null,
    orientationAbsHandler: null,
    motionHandler: null
  },

  // Стек истории действий для Ctrl+Z / Ctrl+Y и кнопок мыши Назад/Вперёд
  navHistoryStack: [],
  navHistoryIndex: -1,
  isApplyingNavHistory: false,

  // Кэш для SVG документов при кросс-этажных запросах
  svgCache: {}
};

export function saveMapCategoryLayers() {
  try {
    localStorage.setItem('radikmap_cat_layers', JSON.stringify(appState.mapCategoryLayers));
  } catch (e) {}
}

export const SVG_ROOM_ID_ALIASES = {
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

export function resolveRoomShapesInMap(id) {
  if (!id) return [];
  if (appState.roomShapes[id] && appState.roomShapes[id].length > 0) return appState.roomShapes[id];
  const alias = SVG_ROOM_ID_ALIASES[id];
  if (alias && appState.roomShapes[alias] && appState.roomShapes[alias].length > 0) return appState.roomShapes[alias];
  return [];
}

export function getCurrentlyHighlightedRoomIdsAndLabel() {
  const idSet = new Set();
  const labels = [];

  if (Array.isArray(appState.aiHighlightState.categoryRoomIds) && appState.aiHighlightState.categoryRoomIds.length > 0) {
    appState.aiHighlightState.categoryRoomIds.forEach(id => {
      if (appState.roomsMeta[id]) idSet.add(id);
    });
    if (appState.aiHighlightState.categoryLabel) {
      labels.push(appState.aiHighlightState.categoryLabel);
    }
  }

  const catLabelsMap = {
    dekanat: 'Деканаты',
    kafedra: 'Кафедры',
    wc: 'Туалеты',
    buffet: 'Буфеты и столовые',
    rectorate: 'Ректорские помещения'
  };
  const activeLayerCats = ['dekanat', 'kafedra', 'wc', 'buffet', 'rectorate'].filter(c => appState.mapCategoryLayers[c]);
  if (activeLayerCats.length > 0) {
    for (const [id, meta] of Object.entries(appState.roomsMeta)) {
      if (!meta || meta.building !== appState.currentBuilding) continue;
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

  if (appState.freeModeOn && ((appState.freeRoomIds && appState.freeRoomIds.size > 0) || (appState.busyRoomIds && appState.busyRoomIds.size > 0))) {
    if (appState.freeRoomIds) {
      appState.freeRoomIds.forEach(id => {
        if (appState.roomsMeta[id]) idSet.add(id);
      });
    }
    if (appState.busyRoomIds) {
      appState.busyRoomIds.forEach(id => {
        if (appState.roomsMeta[id]) idSet.add(id);
      });
    }
    if (!labels.includes('Свободные аудитории')) labels.push('Свободные аудитории');
  }

  let fallbackCategory = '';
  if (idSet.size === 0 && Array.isArray(appState.aiMessages)) {
    for (let i = appState.aiMessages.length - 1; i >= 0; i--) {
      const m = appState.aiMessages[i];
      if (m && m.role === 'assistant') {
        if (m.mapAction && Array.isArray(m.mapAction.roomIds) && m.mapAction.roomIds.length > 0) {
          m.mapAction.roomIds.forEach(id => { if (appState.roomsMeta[id]) idSet.add(id); });
          if (m.mapAction.label) labels.push(m.mapAction.label);
          if (m.mapAction.category) fallbackCategory = m.mapAction.category;
          break;
        }
        if (Array.isArray(m.rooms) && m.rooms.length > 0) {
          m.rooms.forEach(r => { if (r && r.id && appState.roomsMeta[r.id]) idSet.add(r.id); });
          labels.push('Найденные объекты');
          break;
        }
      }
    }
  }

  const resolvedCategory = appState.aiHighlightState.category
    || fallbackCategory
    || (activeLayerCats.length === 1 ? activeLayerCats[0] : '');

  return {
    roomIds: [...idSet],
    label: labels.join(' · ') || 'Обзор корпуса',
    category: resolvedCategory
  };
}

export function roomMatchesCategoryLayer(meta, cat) {
  if (!meta) return false;
  if (cat === 'wc') return meta.type === 'wc';
  if (cat === 'buffet') return meta.type === 'buffet';
  if (cat === 'dekanat') return meta.type === 'dekanat' || /деканат/i.test(meta.name || '');
  if (cat === 'kafedra') return meta.type === 'kafedra' || /^кафедр[аы](?=$|[^а-яёa-z0-9])/i.test(meta.name || '');
  if (cat === 'rectorate') return /^(?:ректор|проректор)(?=$|[^а-яёa-z0-9])/i.test(String(meta.name || '').trim());
  return false;
}
