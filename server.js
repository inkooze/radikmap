const http = require('http');
const path = require('path');
const { URL } = require('url');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });

const { PORT, ROOT, REFRESH_INTERVAL_MS } = require('./src/server/config.js');
const { sendJsonCompressed, sendStaticFile, createPngExportStore } = require('./src/server/http-utils.js');
const { createCampusData } = require('./src/server/campus-data.js');
const { RGRTU_BELL_SLOTS, createScheduleService } = require('./src/server/schedule-service.js');
const { createNotificationsService } = require('./src/server/notifications-service.js');
const { createAdminRoutes } = require('./src/server/routes/admin-routes.js');
const { createUserRoutes } = require('./src/server/routes/user-routes.js');
const { createPublicRoutes } = require('./src/server/routes/public-routes.js');

const { buildGroupCheatSheet } = require('./js/graph-utils.js');
const { defaultUserStore } = require('./js/user-store.js');
const { createAiOrchestrator } = require('./js/ai-orchestrator.js');

const userStore = defaultUserStore;
let scheduleServiceRef = null;

const campusData = createCampusData({
  userStore,
  onRoomsChanged: () => {
    if (scheduleServiceRef) scheduleServiceRef.clearFreeNowSnapshotCache();
  }
});

const scheduleService = createScheduleService({ campusData, userStore });
scheduleServiceRef = scheduleService;

function getBotModule() {
  try {
    return require('./bot.js');
  } catch (e) {
    return {};
  }
}

const aiOrchestrator = createAiOrchestrator({
  rootDir: ROOT,
  getRoomsMeta: () => campusData.getVisibleRoomsMeta(),
  getCampusGraph: () => campusData.getCampusGraph(),
  getScheduleCache: () => scheduleService.getScheduleCache(),
  getCacheStatus: () => scheduleService.getCacheStatus(),
  getScheduleIndex: () => scheduleService.getScheduleIndex(),
  getMoscowClockNow: scheduleService.getMoscowClockNow,
  getAcademicWeekParity: scheduleService.getAcademicWeekParity,
  computeFreeStatus: scheduleService.computeFreeStatus,
  computeBusyStatus: scheduleService.computeBusyStatus,
  findMatchingLecturers: scheduleService.findMatchingLecturers,
  findMatchingGroups: scheduleService.findMatchingGroups,
  fetchCompleteEntitySchedule: scheduleService.fetchCompleteEntitySchedule,
  getCachedEntityScheduleFast: scheduleService.getCachedEntityScheduleFast,
  resolveLecturerMeta: campusData.resolveLecturerMeta,
  buildGroupCheatSheet,
  userStore,
  getRoomScheduleShortName: campusData.getRoomScheduleShortName,
  getFormattedAvailableWeeks: scheduleService.getFormattedAvailableWeeks,
  RGRTU_BELL_SLOTS
});

const notificationsService = createNotificationsService({
  scheduleService,
  userStore,
  getBotModule
});

const pngExportStore = createPngExportStore();

const handleAdminRoutes = createAdminRoutes({
  campusData,
  scheduleService,
  userStore,
  aiOrchestrator,
  getBotModule
});

const handlePublicRoutes = createPublicRoutes({
  campusData,
  scheduleService,
  userStore,
  aiOrchestrator,
  notificationsService
});

const handleUserRoutes = createUserRoutes({
  campusData,
  userStore,
  pngExportStore,
  getBotModule
});

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Editor-Token, X-Cron-Secret',
        'Access-Control-Max-Age': '86400'
      });
      res.end();
      return;
    }

    let url;
    let urlPath;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      urlPath = decodeURIComponent(url.pathname);
    } catch (badUrlErr) {
      sendJsonCompressed(req, res, 400, { ok: false, error: 'Invalid request URL' });
      return;
    }

    if (await handleAdminRoutes(req, res, url)) return;
    if (await handlePublicRoutes(req, res, url)) return;
    if (await handleUserRoutes(req, res, url)) return;

    if (urlPath === '/') urlPath = '/index.html';
    sendStaticFile(req, res, urlPath);
  } catch (e) {
    console.error('[server] Unhandled request error:', e && e.message ? e.message : e);
    if (!res.headersSent) {
      sendJsonCompressed(req, res, 500, { ok: false, error: 'Internal server error' });
    }
  }
});

let roomWarmupTimer = null;
let subscribedWarmupTimer = null;

// Синхронно поднимаем дисковые кэши и внутренний API бота ДО listen(), чтобы холодный старт не пропускал cron-tick
scheduleService.loadEntityCacheFromDisk();
scheduleService.loadCacheFromDisk();
try {
  const botModPre = getBotModule();
  if (typeof botModPre.setBotInternalApi === 'function') {
    botModPre.setBotInternalApi({
      getFreeRoomsSnapshot: () => {
        const snap = scheduleService.computeFreeNowPayload(null);
        return {
          ready: snap.status === 200,
          payload: snap.data,
          status: snap.status
        };
      },
      getEntitySchedule: async (type, name) => {
        const entityObj = scheduleService.resolveEntityByTypeAndName(type, name);
        if (!entityObj) return null;
        return scheduleService.fetchCompleteEntitySchedule(type, entityObj, '', { lite: true });
      },
      queryAiAssistant: async (payload) => aiOrchestrator.processAiQuery(payload),
      getUpcomingNotifications: async ({ markSent = false } = {}) =>
        notificationsService.computeUpcomingNotificationsPayload({ markSentImmediately: markSent, forceNextDay: false })
    });
  }
} catch (e) {
  console.error('[bot] Ошибка преднастройки API:', e.message);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] RadikMap запущен на порту ${PORT}`);

  setImmediate(() => {
    userStore.init().then(() => {
      if (campusData.applyRoomVisibilityOverridesFromStore()) {
        aiOrchestrator.invalidateGraphCaches();
      }
    }).catch(e => {
      console.warn('[users/db] Ошибка инициализации облачной базы:', e.message);
    });

    try {
      const botMod = getBotModule();
      if (typeof botMod.startBot === 'function') {
        botMod.startBot();
      }
    } catch (e) {
      console.error('[bot] Ошибка инициализации:', e.message);
    }

    const cacheStatus = scheduleService.getCacheStatus();
    if (cacheStatus.ready && cacheStatus.lastUpdate && Date.now() - cacheStatus.lastUpdate < REFRESH_INTERVAL_MS) {
      scheduleService.seedEntityCacheFromRoomCache();
      setTimeout(() => scheduleService.warmUpSubscribedUsersSchedules().catch(() => {}), 6000);
      setTimeout(() => scheduleService.warmUpAllUniversitySchedules().catch(() => {}), 20000);
    } else {
      setTimeout(() => scheduleService.warmUpSubscribedUsersSchedules().catch(() => {}), 6000);
      setTimeout(() => scheduleService.warmUpCache().catch(() => {}), 12000);
    }

    const centroidsTimer = setTimeout(() => {
      try { aiOrchestrator.ensureSvgCentroids(); } catch (e) {}
    }, 2500);
    if (centroidsTimer && typeof centroidsTimer.unref === 'function') centroidsTimer.unref();

    roomWarmupTimer = setInterval(() => { scheduleService.warmUpCache().catch(() => {}); }, REFRESH_INTERVAL_MS);
    if (roomWarmupTimer && typeof roomWarmupTimer.unref === 'function') roomWarmupTimer.unref();
    subscribedWarmupTimer = setInterval(() => { scheduleService.warmUpSubscribedUsersSchedules().catch(() => {}); }, 20 * 60 * 1000);
    if (subscribedWarmupTimer && typeof subscribedWarmupTimer.unref === 'function') subscribedWarmupTimer.unref();
  });
});

let shuttingDown = false;
async function gracefulShutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Получен ${sig}, завершаю работу…`);
  if (roomWarmupTimer) clearInterval(roomWarmupTimer);
  if (subscribedWarmupTimer) clearInterval(subscribedWarmupTimer);

  const forceTimer = setTimeout(() => process.exit(0), 4000);
  if (forceTimer && typeof forceTimer.unref === 'function') forceTimer.unref();

  try {
    const botMod = getBotModule();
    if (typeof botMod.stopBot === 'function') {
      await botMod.stopBot(sig);
    }
  } catch (e) {}
  try { userStore.flushSync(); } catch (e) {}

  server.close(() => {
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
