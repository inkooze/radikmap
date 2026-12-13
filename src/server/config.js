const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3000', 10);
const ROOT = path.resolve(__dirname, '..', '..');
const CACHE_FILE = path.join(ROOT, 'data', 'cache.json');
const ENTITY_CACHE_FILE = path.join(ROOT, 'data', 'entity-schedule-cache.json');
const GRAPH_FILE = path.join(ROOT, 'data', 'graph.json');
const GRAPH_BACKUP_FILE = path.join(ROOT, 'data', 'graph.backup.json');
const USERS_FILE = path.join(ROOT, 'data', 'users.json');

const REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const ENTITY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const NOTIF_SCHEDULE_FRESH_MS = 4 * 60 * 60 * 1000;
const CRON_TICK_MIN_INTERVAL_MS = 15 * 1000;

function getEditorPassword() {
  return String(process.env.EDITOR_PASSWORD || process.env.ADMIN_TOKEN || 'radik-admin-2026').trim();
}

function getValidEditorToken() {
  return crypto
    .createHmac('sha256', getEditorPassword())
    .update('radikmap-editor-auth-v1')
    .digest('hex');
}

function isEditorAuthorized(req) {
  const headerToken = String((req && req.headers && req.headers['x-editor-token']) || '').trim();
  const validToken = getValidEditorToken();
  if (!headerToken || headerToken.length !== validToken.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(validToken));
  } catch (e) {
    return false;
  }
}

const DAY_NAMES_GENITIVE = {
  'понедельник': 'понедельника',
  'вторник': 'вторника',
  'среда': 'среды',
  'четверг': 'четверга',
  'пятница': 'пятницы',
  'суббота': 'субботы',
  'воскресенье': 'воскресенья'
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

const BUILDING_NAMES_BY_CODE = {
  C: 'Главный корпус',
  L: 'Лабораторный корпус',
  B: 'Бизнес-инкубатор',
  F: 'Первый корпус'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest']);

module.exports = {
  PORT,
  ROOT,
  CACHE_FILE,
  ENTITY_CACHE_FILE,
  GRAPH_FILE,
  GRAPH_BACKUP_FILE,
  USERS_FILE,
  REFRESH_INTERVAL_MS,
  ENTITY_CACHE_TTL_MS,
  NOTIF_SCHEDULE_FRESH_MS,
  CRON_TICK_MIN_INTERVAL_MS,
  getEditorPassword,
  getValidEditorToken,
  isEditorAuthorized,
  DAY_NAMES_GENITIVE,
  FACULTY_FULL_NAMES,
  BUILDING_NAMES_BY_CODE,
  MIME,
  COMPRESSIBLE_EXTS
};
