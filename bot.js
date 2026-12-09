const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });
const { Telegraf, Markup } = require('telegraf');
const {
  defaultUserStore,
  renderTelegramMarkdownToHtml,
  renderTelegramMarkdownToRichHtml,
  renderTelegramPlainText
} = require('./js/user-store.js');

const BOT_TOKEN = (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
const DEFAULT_CANONICAL_WEBAPP_URL = 'https://radikmap.ai.studio/';
const API_BASE = `http://localhost:${process.env.PORT || 3000}`;

const userStore = defaultUserStore;
let cachedBotUsername = (process.env.BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || 'rgrtu_map_bot').replace(/^@/, '').trim();

function getBotUsername() {
  return cachedBotUsername;
}

function getWebAppUrl() {
  try {
    const cfg = userStore.getBotConfig();
    if (cfg && cfg.webappUrl && !/ais-pre-|run\.app|ngrok/i.test(cfg.webappUrl)) {
      return cfg.webappUrl.replace(/\/+$/, '') + '/';
    }
  } catch (e) {}
  const envUrl = (process.env.WEBAPP_PUBLIC_URL || '').trim();
  if (envUrl && !/ais-pre-|run\.app|ngrok/i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '') + '/';
  }
  return DEFAULT_CANONICAL_WEBAPP_URL;
}

function getScheduleWebAppUrl(extraQuery = '') {
  const base = `${getWebAppUrl()}?view=schedule`;
  return extraQuery ? `${base}&${extraQuery.replace(/^[?&]+/, '')}` : base;
}

function getProfileWebAppUrl() {
  return `${getWebAppUrl()}?view=profile`;
}

function getFreeRoomsWebAppUrl(floorFilter = 'all') {
  const base = `${getWebAppUrl()}?view=free`;
  const fl = String(floorFilter == null ? 'all' : floorFilter).trim();
  if (fl && fl !== 'all' && /^[0-4]$/.test(fl)) {
    return `${base}&floor=${encodeURIComponent(fl)}`;
  }
  return base;
}

function getAiWebAppUrl() {
  return `${getWebAppUrl()}?view=ai`;
}

function getMainReplyKeyboard(chatType = 'private') {
  if (chatType && chatType !== 'private') return {};
  const webUrl = getWebAppUrl();
  const schedUrl = getScheduleWebAppUrl();
  return Markup.keyboard([
    [
      Markup.button.webApp('🗺 Карта', webUrl),
      Markup.button.webApp('📅 Расписание', schedUrl)
    ]
  ]).resize().persistent();
}

if (!BOT_TOKEN && require.main === module) {
  console.error('❌ BOT_TOKEN не задан. Заполни BOT_TOKEN в .env или .env.example');
  process.exit(1);
}

const bot = BOT_TOKEN ? new Telegraf(BOT_TOKEN, { handlerTimeout: 20000 }) : null;

function escTgHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeButtonStyle(rawStyle, btnType) {
  const s = String(rawStyle || '').trim().toLowerCase();
  if (s === 'primary' || s === 'success' || s === 'danger') return s;
  if (s === 'link' && btnType === 'callback') return 'link';
  return '';
}

function sanitizeWebAppTargetUrl(rawUrl, btnText = '') {
  let val = String(rawUrl || '').trim();
  const canonical = getWebAppUrl();
  if (!val) val = canonical;
  // Заменяем устаревшие временные домены Cloud Run на канонический адрес сайта
  if (/https?:\/\/ais-(?:pre|dev)-[^/\s]+\.run\.app\/?/i.test(val)) {
    val = val.replace(/https?:\/\/ais-(?:pre|dev)-[^/\s]+\.run\.app\/?/i, canonical);
  }
  if (!/^(?:https?:\/\/|tg:\/\/)/i.test(val)) {
    val = `${canonical}${val.replace(/^\/+/, '')}`;
  }
  // Если в кнопке указан базовый URL без параметров, но подпись кнопки явно указывает на вкладку — открываем нужную вкладку
  const cleanCanonical = canonical.replace(/\/+$/, '');
  const cleanVal = val.replace(/\/+$/, '');
  if (cleanVal === cleanCanonical && btnText) {
    const label = String(btnText).trim();
    if (/профил|настро[йи]ть\s+профил|аккаунт/i.test(label)) {
      return getProfileWebAppUrl();
    }
    if (/расписан/i.test(label)) {
      return getScheduleWebAppUrl();
    }
    if (/свободн\w*\s+аудитор/i.test(label)) {
      return getFreeRoomsWebAppUrl();
    }
    if (/ии['’]?шк|ассистент/i.test(label)) {
      return getAiWebAppUrl();
    }
    if (/маршрут/i.test(label)) {
      return `${canonical}?view=route`;
    }
  }
  return val;
}

function buildInlineButtonObject(btn, { chatType = 'private' } = {}) {
  if (!btn || !String(btn.text || '').trim()) return null;
  const text = String(btn.text).trim();
  const type = String(btn.type || 'callback').trim().toLowerCase();
  const val = String(btn.value || '').trim();
  const style = normalizeButtonStyle(btn.style, type);
  const isPrivate = !chatType || chatType === 'private';

  let obj = null;
  if (type === 'copy_text') {
    if (!val) return null;
    obj = { text, copy_text: { text: val.slice(0, 256) } };
  } else if (type === 'webapp') {
    const targetUrl = sanitizeWebAppTargetUrl(val, text);
    obj = isPrivate ? { text, web_app: { url: targetUrl } } : { text, url: targetUrl };
  } else if (type === 'url') {
    const targetUrl = sanitizeWebAppTargetUrl(val, text);
    obj = { text, url: targetUrl };
  } else {
    obj = { text, callback_data: (val || 'noop').slice(0, 64) };
  }

  if (style && style !== 'link') {
    obj.style = style;
  }
  return obj;
}

/**
 * Рендерит inline-кнопки шаблона внутри Rich Message как нативные <tg-button-row>.
 * Используется только если для шаблона явно выбран режим buttonMode === 'embedded'.
 */
function buildRichButtonRowsHtml(buttons = [], { chatType = 'private', buttonsPerRow = 1 } = {}) {
  if (!Array.isArray(buttons) || buttons.length === 0) return '';
  const isPrivate = !chatType || chatType === 'private';
  const tags = [];

  for (const btn of buttons) {
    if (!btn || !String(btn.text || '').trim()) continue;
    const text = String(btn.text).trim();
    const type = String(btn.type || 'callback').trim().toLowerCase();
    const val = String(btn.value || '').trim();
    if (type === 'reply') continue;

    const style = normalizeButtonStyle(btn.style, type);
    const styleAttr = style ? ` style="${style}"` : '';

    if (type === 'copy_text') {
      if (!val) continue;
      tags.push(`<tg-button type="copy_text" text="${escTgHtml(val.slice(0, 256))}"${styleAttr}>${escTgHtml(text)}</tg-button>`);
    } else if (type === 'webapp') {
      const targetUrl = sanitizeWebAppTargetUrl(val, text);
      if (isPrivate) {
        tags.push(`<tg-button type="web_app" url="${escTgHtml(targetUrl)}"${styleAttr}>${escTgHtml(text)}</tg-button>`);
      } else {
        tags.push(`<tg-button type="url" url="${escTgHtml(targetUrl)}"${styleAttr}>${escTgHtml(text)}</tg-button>`);
      }
    } else if (type === 'url') {
      const targetUrl = sanitizeWebAppTargetUrl(val, text);
      tags.push(`<tg-button type="url" url="${escTgHtml(targetUrl)}"${styleAttr}>${escTgHtml(text)}</tg-button>`);
    } else {
      tags.push(`<tg-button type="callback_data" data="${escTgHtml((val || 'noop').slice(0, 64))}"${styleAttr}>${escTgHtml(text)}</tg-button>`);
    }
  }

  if (tags.length === 0) return '';
  const perRow = Number(buttonsPerRow) === 2 ? 2 : 1;
  const rows = [];
  for (let i = 0; i < tags.length; i += perRow) {
    rows.push(`<tg-button-row align="center">${tags.slice(i, i + perRow).join('')}</tg-button-row>`);
  }
  return rows.join('');
}

/**
 * Преобразует массив кнопок шаблона в объект reply_markup для Telegram Bot API.
 * По умолчанию размещает по 1 кнопке в ряд (во всю ширину под сообщением), либо по 2 в ряд.
 */
function buildTelegramMarkupFromTemplateButtons(buttons, fallbackExtraMarkup = {}, opts = {}) {
  if (!Array.isArray(buttons) || buttons.length === 0) {
    return fallbackExtraMarkup || {};
  }

  const inlineItems = [];
  const replyRows = [];
  const chatType = opts.chatType || 'private';
  const perRow = Number(opts.buttonsPerRow) === 2 ? 2 : 1;

  for (const btn of buttons) {
    if (!btn || !String(btn.text || '').trim()) continue;
    const text = String(btn.text).trim();
    const type = String(btn.type || 'callback').trim().toLowerCase();
    const val = String(btn.value || '').trim();

    if (type === 'reply') {
      if (val && (val.startsWith('http://') || val.startsWith('https://'))) {
        replyRows.push(Markup.button.webApp(text, sanitizeWebAppTargetUrl(val)));
      } else {
        replyRows.push(text);
      }
    } else {
      const inlineBtn = buildInlineButtonObject(btn, { chatType });
      if (inlineBtn) inlineItems.push(inlineBtn);
    }
  }

  if (inlineItems.length > 0) {
    const inlineRows = [];
    for (let i = 0; i < inlineItems.length; i += perRow) {
      inlineRows.push(inlineItems.slice(i, i + perRow));
    }
    return { reply_markup: { inline_keyboard: inlineRows } };
  }
  if (replyRows.length > 0) {
    const grouped = [];
    for (let i = 0; i < replyRows.length; i += 2) {
      grouped.push(replyRows.slice(i, i + 2));
    }
    return Markup.keyboard(grouped).resize().persistent();
  }
  return fallbackExtraMarkup || {};
}

function getTelegramCaller(ctxOrTelegram) {
  if (!ctxOrTelegram) return null;
  if (typeof ctxOrTelegram.callApi === 'function') return ctxOrTelegram;
  if (ctxOrTelegram.telegram && typeof ctxOrTelegram.telegram.callApi === 'function') {
    return ctxOrTelegram.telegram;
  }
  return null;
}

// ==================== ПРИОРИТЕТНЫЙ ДИСПЕТЧЕР И КЭШ ВЫСОКОЙ НАГРУЗКИ ====================

let lastTelegramSendAt = 0;
const MIN_TELEGRAM_SEND_INTERVAL_MS = 34; // ~29 req/s (лимит Telegram Bot API — 30 req/s)
const interactiveWaitQueue = [];
const backgroundWaitQueue = [];
let queueDraining = false;

function sleepMs(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function drainTelegramQueue() {
  if (queueDraining) return;
  queueDraining = true;
  (async () => {
    while (interactiveWaitQueue.length > 0 || backgroundWaitQueue.length > 0) {
      const nextResolve = interactiveWaitQueue.length > 0
        ? interactiveWaitQueue.shift()
        : backgroundWaitQueue.shift();
      const now = Date.now();
      const elapsed = now - lastTelegramSendAt;
      if (elapsed < MIN_TELEGRAM_SEND_INTERVAL_MS) {
        await sleepMs(MIN_TELEGRAM_SEND_INTERVAL_MS - elapsed);
      }
      lastTelegramSendAt = Date.now();
      if (typeof nextResolve === 'function') nextResolve();
    }
    queueDraining = false;
  })();
}

function paceTelegramSend(priority = 'interactive') {
  return new Promise(resolve => {
    if (priority === 'background') {
      backgroundWaitQueue.push(resolve);
    } else {
      interactiveWaitQueue.push(resolve);
    }
    drainTelegramQueue();
  });
}

let internalApi = null;
function setBotInternalApi(api) {
  internalApi = api && typeof api === 'object' ? api : null;
}

const TELEGRAM_API_TIMEOUT_MS = 9000;

async function withPromiseTimeout(promiseFactory, timeoutMs = TELEGRAM_API_TIMEOUT_MS, label = 'telegram api') {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        const err = new Error(`${label} timeout after ${timeoutMs}ms`);
        err.code = 'ETIMEDOUT';
        reject(err);
      }, timeoutMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
    });
    return await Promise.race([
      Promise.resolve().then(() => promiseFactory(controller ? controller.signal : undefined)),
      timeoutPromise
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callTelegramApiSafe(telegram, method, params, timeoutMs = TELEGRAM_API_TIMEOUT_MS) {
  return withPromiseTimeout(
    (signal) => (signal ? telegram.callApi(method, params, { signal }) : telegram.callApi(method, params)),
    timeoutMs,
    method
  );
}

// Короткоживущий in-memory кэш для мгновенного отклика при большом потоке пользователей
let freeRoomsCache = { data: null, status: 200, expiresAt: 0, inflight: null };
const FREE_ROOMS_CACHE_TTL_MS = 10 * 1000;

async function fetchFreeRoomsCached() {
  const now = Date.now();
  if (freeRoomsCache.data && now < freeRoomsCache.expiresAt) {
    return { status: freeRoomsCache.status, data: freeRoomsCache.data };
  }
  if (internalApi && typeof internalApi.getFreeRoomsSnapshot === 'function') {
    try {
      const snap = await Promise.resolve(internalApi.getFreeRoomsSnapshot());
      if (snap && snap.ready && snap.payload) {
        freeRoomsCache = {
          data: snap.payload,
          status: 200,
          expiresAt: Date.now() + FREE_ROOMS_CACHE_TTL_MS,
          inflight: null
        };
        return { status: 200, data: snap.payload };
      }
      return { status: 503, data: null };
    } catch (e) {}
  }
  if (freeRoomsCache.inflight) {
    return freeRoomsCache.inflight;
  }
  freeRoomsCache.inflight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/free-now`, {
        signal: AbortSignal.timeout(8000)
      });
      if (res.status === 503) {
        return { status: 503, data: null };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      freeRoomsCache = {
        data,
        status: 200,
        expiresAt: Date.now() + FREE_ROOMS_CACHE_TTL_MS,
        inflight: null
      };
      return { status: 200, data };
    } finally {
      freeRoomsCache.inflight = null;
    }
  })();
  return freeRoomsCache.inflight;
}

const entityScheduleMemCache = new Map();
const ENTITY_SCHEDULE_CACHE_TTL_MS = 45 * 1000;

async function fetchEntityScheduleCached(type, name) {
  const key = `${type}:${String(name || '').trim().toLowerCase()}`;
  const now = Date.now();
  const hit = entityScheduleMemCache.get(key);
  if (hit && now < hit.expiresAt) {
    return hit.data;
  }
  let data = null;
  if (internalApi && typeof internalApi.getEntitySchedule === 'function') {
    data = await internalApi.getEntitySchedule(type, name);
  } else {
    const res = await fetch(`${API_BASE}/api/entity-schedule?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&lite=1`, {
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;
    data = await res.json();
  }
  if (!data) return null;
  if (entityScheduleMemCache.size > 200) {
    const oldestKey = entityScheduleMemCache.keys().next().value;
    if (oldestKey) entityScheduleMemCache.delete(oldestKey);
  }
  entityScheduleMemCache.set(key, { data, expiresAt: Date.now() + ENTITY_SCHEDULE_CACHE_TTL_MS });
  return data;
}

function shouldSyncTelegramUserPatch(existingUser, from) {
  if (!from || !from.id) return false;
  if (!existingUser) return true;
  const nextFirst = from.first_name || '';
  const nextUsername = from.username || '';
  return (existingUser.firstName || '') !== nextFirst || (existingUser.username || '') !== nextUsername;
}

function getTelegramErrorDescription(err) {
  return String(
    err?.response?.description ||
    err?.description ||
    err?.message ||
    err ||
    'Unknown Telegram error'
  );
}

function getRetryAfterSeconds(err) {
  const val = err?.response?.parameters?.retry_after || err?.parameters?.retry_after;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function hasStyledButtonsInReplyMarkup(replyMarkup) {
  const rows = replyMarkup && Array.isArray(replyMarkup.inline_keyboard)
    ? replyMarkup.inline_keyboard
    : [];
  return rows.some(row => Array.isArray(row) && row.some(btn => btn && btn.style));
}

function stripButtonStylesFromReplyMarkup(replyMarkup) {
  if (!replyMarkup || typeof replyMarkup !== 'object') return replyMarkup;
  if (!Array.isArray(replyMarkup.inline_keyboard)) return replyMarkup;
  return {
    ...replyMarkup,
    inline_keyboard: replyMarkup.inline_keyboard.map(row =>
      Array.isArray(row)
        ? row.map(btn => {
          if (!btn || typeof btn !== 'object') return btn;
          const copy = { ...btn };
          delete copy.style;
          return copy;
        })
        : row
    )
  };
}

function sanitizeTelegramRichHtml(richHtml) {
  return String(richHtml || '')
    .trim()
    .replace(/<br\s*\/>/gi, '<br>')
    .replace(/<th\s+align="left">/gi, '<th>')
    .replace(/<td\s+align="left">/gi, '<td>')
    .replace(/<footer>\s*<\/footer>/g, '')
    .replace(/<aside>\s*(?:<br>\s*)*<\/aside>/g, '')
    .replace(/<p>\s*(?:<br>\s*)*<\/p>/g, '');
}

function buildSafeSimpleRichHtml(richHtml) {
  let s = sanitizeTelegramRichHtml(richHtml);
  if (!s) return '';
  s = s
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '<p><b>$1</b></p>')
    .replace(/<mark>([\s\S]*?)<\/mark>/gi, '<code>$1</code>')
    .replace(/<footer>([\s\S]*?)<\/footer>/gi, '<p><i>$1</i></p>')
    .replace(/<aside>([\s\S]*?)<\/aside>/gi, '<blockquote>$1</blockquote>')
    .replace(/<details(?:\s+open)?>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi, '<blockquote><b>$1</b><br>$2</blockquote>')
    .replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, tbl) => {
      const rowLines = [];
      for (const rm of tbl.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
        if (/<th\b/i.test(rm[1])) continue;
        const cells = [...rm[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1].trim()).filter(Boolean);
        if (cells.length) rowLines.push(`• ${cells.join(' — ')}`);
      }
      return rowLines.length ? `<blockquote>${rowLines.join('<br>')}</blockquote>` : '';
    })
    .replace(/<tg-button-row[^>]*>[\s\S]*?<\/tg-button-row>/gi, '')
    .replace(/(<br>\s*){3,}/gi, '<br><br>');
  return sanitizeTelegramRichHtml(s);
}

/**
 * Единая отправка Telegram Bot API 10.x Rich Message (`sendRichMessage`)
 * с автоматическим ретраем на 429, повторной попыткой без style/упрощённым Rich HTML
 * и мягким откатом на `sendMessage` HTML -> plain text.
 * По умолчанию использует полноценные нижние кнопки `inline_keyboard` под сообщением.
 */
async function sendRichOrFallback(ctxOrTelegram, chatId, payload = {}) {
  const telegram = getTelegramCaller(ctxOrTelegram);
  if (!telegram || !chatId) return null;

  const {
    richHtml = '',
    html = '',
    plain = '',
    markup = null,
    inlineButtons = null,
    preferEmbeddedButtons = false,
    buttonsPerRow = 1,
    priority = 'interactive',
    chatType = 'private'
  } = payload;

  let effectiveRichHtml = sanitizeTelegramRichHtml(richHtml);
  let richReplyMarkup = markup && markup.reply_markup ? markup.reply_markup : undefined;
  let fallbackMarkup = markup && markup.reply_markup ? { reply_markup: markup.reply_markup } : {};

  if (chatType && chatType !== 'private' && richReplyMarkup && richReplyMarkup.keyboard) {
    richReplyMarkup = undefined;
    fallbackMarkup = {};
  }

  if (Array.isArray(inlineButtons) && inlineButtons.length > 0) {
    const inlineMarkup = buildTelegramMarkupFromTemplateButtons(inlineButtons, {}, { chatType, buttonsPerRow });
    if (preferEmbeddedButtons) {
      const btnRowHtml = buildRichButtonRowsHtml(inlineButtons, { chatType, buttonsPerRow });
      if (btnRowHtml && effectiveRichHtml.length + btnRowHtml.length <= 32000) {
        effectiveRichHtml = `${effectiveRichHtml}${btnRowHtml}`;
      }
      if (!richReplyMarkup && inlineMarkup.reply_markup) {
        richReplyMarkup = inlineMarkup.reply_markup;
      }
    } else if (inlineMarkup.reply_markup) {
      // Всегда отдаём приоритет полноценным нижним inline-кнопкам под сообщением
      richReplyMarkup = inlineMarkup.reply_markup;
    }
    if (inlineMarkup.reply_markup) {
      fallbackMarkup = inlineMarkup;
    }
  }

  if (effectiveRichHtml && effectiveRichHtml.length <= 32700) {
    const richParams = {
      chat_id: chatId,
      rich_message: { html: effectiveRichHtml },
      ...(richReplyMarkup ? { reply_markup: richReplyMarkup } : {})
    };
    const attemptRich = async (params) => {
      await paceTelegramSend(priority);
      return await callTelegramApiSafe(telegram, 'sendRichMessage', params);
    };

    try {
      return await attemptRich(richParams);
    } catch (richErr) {
      let lastErr = richErr;
      const retryAfter = getRetryAfterSeconds(richErr);
      if (retryAfter) {
        await sleepMs((retryAfter + 1) * 1000);
        try {
          return await attemptRich(richParams);
        } catch (retryErr) {
          lastErr = retryErr;
        }
      }

      const errDesc = getTelegramErrorDescription(lastErr);
      console.warn('[bot/rich] sendRichMessage ошибка:', errDesc);

      // Если не прошёл цветной style у кнопок — повторяем sendRichMessage с обычными кнопками
      let activeMarkup = richReplyMarkup;
      if (hasStyledButtonsInReplyMarkup(richReplyMarkup) && !/method.*not found|unknown method/i.test(errDesc)) {
        const plainStyledMarkup = stripButtonStylesFromReplyMarkup(richReplyMarkup);
        try {
          const res = await attemptRich({
            chat_id: chatId,
            rich_message: { html: effectiveRichHtml },
            reply_markup: plainStyledMarkup
          });
          return res;
        } catch (styleRetryErr) {
          lastErr = styleRetryErr;
          if (/style|button|reply_markup|keyboard/i.test(getTelegramErrorDescription(styleRetryErr))) {
            activeMarkup = plainStyledMarkup;
          }
        }
      }

      // Если сервер не принял конкретный тег в Rich HTML — пробуем упрощённый безопасный Rich HTML
      const errDesc2 = getTelegramErrorDescription(lastErr);
      if (!/method.*not found|unknown method/i.test(errDesc2)) {
        const simpleRich = buildSafeSimpleRichHtml(effectiveRichHtml);
        if (simpleRich && simpleRich !== effectiveRichHtml && simpleRich.length <= 32700) {
          try {
            return await attemptRich({
              chat_id: chatId,
              rich_message: { html: simpleRich },
              ...(activeMarkup ? { reply_markup: activeMarkup } : {})
            });
          } catch (simpleErr) {
            console.warn('[bot/rich] Упрощённый sendRichMessage не прошёл, откат на sendMessage:', getTelegramErrorDescription(simpleErr));
          }
        }
      }
    }
  }

  // Fallback 1: классический sendMessage HTML
  const fallbackHtml = String(html || '').trim();
  const safeFallbackMarkup = (fallbackMarkup && fallbackMarkup.reply_markup && hasStyledButtonsInReplyMarkup(fallbackMarkup.reply_markup))
    ? { reply_markup: stripButtonStylesFromReplyMarkup(fallbackMarkup.reply_markup) }
    : (fallbackMarkup || {});

  if (fallbackHtml) {
    try {
      await paceTelegramSend(priority);
      return await withPromiseTimeout(
        () => telegram.sendMessage(chatId, fallbackHtml, {
          ...(fallbackMarkup || {}),
          parse_mode: 'HTML',
          disable_web_page_preview: true
        }),
        TELEGRAM_API_TIMEOUT_MS,
        'sendMessage'
      );
    } catch (htmlErr) {
      const retryAfter = getRetryAfterSeconds(htmlErr);
      if (retryAfter) {
        await sleepMs((retryAfter + 1) * 1000);
      }
      console.warn('[bot/rich] Откат sendMessage HTML ошибка:', getTelegramErrorDescription(htmlErr));
      if (fallbackMarkup && fallbackMarkup.reply_markup && hasStyledButtonsInReplyMarkup(fallbackMarkup.reply_markup)) {
        try {
          await paceTelegramSend(priority);
          return await withPromiseTimeout(
            () => telegram.sendMessage(chatId, fallbackHtml, {
              ...safeFallbackMarkup,
              parse_mode: 'HTML',
              disable_web_page_preview: true
            }),
            TELEGRAM_API_TIMEOUT_MS,
            'sendMessage'
          );
        } catch (htmlRetryErr) {
          console.warn('[bot/rich] Повтор sendMessage HTML без style не удался:', getTelegramErrorDescription(htmlRetryErr));
        }
      }
    }
  }

  // Fallback 2: чистый plain-text
  const fallbackPlain = String(plain || fallbackHtml.replace(/<[^>]+>/g, '') || 'Готово').slice(0, 4090);
  try {
    await paceTelegramSend(priority);
    return await withPromiseTimeout(
      () => telegram.sendMessage(chatId, fallbackPlain, safeFallbackMarkup),
      TELEGRAM_API_TIMEOUT_MS,
      'sendMessage'
    );
  } catch (plainErr) {
    console.warn('[bot/rich] Финальный plain fallback без клавиатуры:', getTelegramErrorDescription(plainErr));
    await paceTelegramSend(priority);
    return await withPromiseTimeout(
      () => telegram.sendMessage(chatId, fallbackPlain),
      TELEGRAM_API_TIMEOUT_MS,
      'sendMessage'
    );
  }
}

/**
 * Обновляет уже отправленное сообщение в нативный Rich Message через `editMessageText` с `rich_message`.
 */
async function editRichOrFallback(ctxOrTelegram, chatId, messageId, payload = {}) {
  const telegram = getTelegramCaller(ctxOrTelegram);
  if (!telegram || !chatId || !messageId) return null;

  const {
    richHtml = '',
    html = '',
    plain = '',
    inlineButtons = null,
    markup = null,
    buttonsPerRow = 1,
    chatType = 'private'
  } = payload;
  let inlineReplyMarkup = markup && markup.reply_markup && markup.reply_markup.inline_keyboard
    ? markup.reply_markup
    : undefined;

  if (!inlineReplyMarkup && Array.isArray(inlineButtons) && inlineButtons.length > 0) {
    const built = buildTelegramMarkupFromTemplateButtons(inlineButtons, {}, { chatType, buttonsPerRow });
    if (built.reply_markup && built.reply_markup.inline_keyboard) {
      inlineReplyMarkup = built.reply_markup;
    }
  }

  const effectiveRichHtml = sanitizeTelegramRichHtml(richHtml);
  const cleanReplyMarkup = hasStyledButtonsInReplyMarkup(inlineReplyMarkup)
    ? stripButtonStylesFromReplyMarkup(inlineReplyMarkup)
    : inlineReplyMarkup;

  if (effectiveRichHtml && effectiveRichHtml.length <= 32700) {
    try {
      await paceTelegramSend('interactive');
      return await callTelegramApiSafe(telegram, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        rich_message: { html: effectiveRichHtml },
        ...(inlineReplyMarkup ? { reply_markup: inlineReplyMarkup } : {})
      });
    } catch (richErr) {
      const errDesc = getTelegramErrorDescription(richErr);
      if (/message is not modified/i.test(errDesc)) return null;
      if (hasStyledButtonsInReplyMarkup(inlineReplyMarkup) && !/method.*not found|unknown method/i.test(errDesc)) {
        try {
          await paceTelegramSend('interactive');
          return await callTelegramApiSafe(telegram, 'editMessageText', {
            chat_id: chatId,
            message_id: messageId,
            rich_message: { html: effectiveRichHtml },
            reply_markup: cleanReplyMarkup
          });
        } catch (styleErr) {
          if (/message is not modified/i.test(getTelegramErrorDescription(styleErr))) return null;
        }
      }
      console.warn('[bot/rich] Откат editMessageText с rich_message на HTML:', errDesc);
    }
  }

  try {
    await paceTelegramSend('interactive');
    return await withPromiseTimeout(
      () => telegram.editMessageText(chatId, messageId, null, html || plain, {
        ...(inlineReplyMarkup ? { reply_markup: inlineReplyMarkup } : {}),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      TELEGRAM_API_TIMEOUT_MS,
      'editMessageText'
    );
  } catch (htmlErr) {
    const htmlErrDesc = getTelegramErrorDescription(htmlErr);
    if (/message is not modified/i.test(htmlErrDesc)) return null;
    if (hasStyledButtonsInReplyMarkup(inlineReplyMarkup)) {
      try {
        await paceTelegramSend('interactive');
        return await withPromiseTimeout(
          () => telegram.editMessageText(chatId, messageId, null, html || plain, {
            ...(cleanReplyMarkup ? { reply_markup: cleanReplyMarkup } : {}),
            parse_mode: 'HTML',
            disable_web_page_preview: true
          }),
          TELEGRAM_API_TIMEOUT_MS,
          'editMessageText'
        );
      } catch (e2) {
        if (/message is not modified/i.test(getTelegramErrorDescription(e2))) return null;
      }
    }
    await paceTelegramSend('interactive');
    return await withPromiseTimeout(
      () => telegram.editMessageText(
        chatId,
        messageId,
        null,
        plain || String(html || '').replace(/<[^>]+>/g, ''),
        cleanReplyMarkup ? { reply_markup: cleanReplyMarkup } : undefined
      ),
      TELEGRAM_API_TIMEOUT_MS,
      'editMessageText'
    ).catch(() => null);
  }
}

async function sendRichThinkingDraft(ctx, label = 'ИИ\'шка проверяет расписание и карту…') {
  try {
    if (!ctx || ctx.chat?.type !== 'private' || !ctx.chat?.id) return;
    const telegram = getTelegramCaller(ctx);
    if (!telegram) return;
    const draftId = Math.floor(1 + Math.random() * 2000000000);
    await callTelegramApiSafe(telegram, 'sendRichMessageDraft', {
      chat_id: ctx.chat.id,
      draft_id: draftId,
      rich_message: {
        html: `<tg-thinking>${escTgHtml(label)}</tg-thinking>`
      }
    }, 3500);
  } catch (e) {}
}

// Кэш тестовых сообщений из админки по ключу `${chatId}:${messageId}`,
// чтобы нажатие интерактивных кнопок (например toggle_notif) в тестовом сообщении
// сохраняло именно тестируемый шаблон и кнопки, а не сбрасывало их к старой версии.
const testMessageTemplateCache = new Map();
const TEST_MESSAGE_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

function registerTestMessageTemplate(chatId, messageId, snapshot = {}) {
  if (!chatId || !messageId || !snapshot || !snapshot.markdownText) return;
  const key = `${chatId}:${messageId}`;
  if (testMessageTemplateCache.size >= 300) {
    const oldestKey = testMessageTemplateCache.keys().next().value;
    if (oldestKey) testMessageTemplateCache.delete(oldestKey);
  }
  testMessageTemplateCache.set(key, {
    templateId: snapshot.templateId || null,
    markdownText: String(snapshot.markdownText),
    customButtons: Array.isArray(snapshot.customButtons)
      ? snapshot.customButtons.map(b => ({ ...b }))
      : null,
    buttonMode: snapshot.buttonMode || 'inline',
    buttonsPerRow: Number(snapshot.buttonsPerRow) === 2 ? 2 : 1,
    customVars: (snapshot.customVars && typeof snapshot.customVars === 'object')
      ? { ...snapshot.customVars }
      : {},
    createdAt: Date.now()
  });
}

function getTestMessageTemplate(chatId, messageId) {
  if (!chatId || !messageId) return null;
  const key = `${chatId}:${messageId}`;
  const entry = testMessageTemplateCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > TEST_MESSAGE_CACHE_TTL_MS) {
    testMessageTemplateCache.delete(key);
    return null;
  }
  return entry;
}

/**
 * Отправка шаблонного сообщения через Telegram Bot API Rich Messages (sendRichMessage) с полным fallback.
 */
async function replyWithRenderedTemplate(ctx, templateId, variables = {}, extraMarkup = {}) {
  userStore.reloadIfChanged(true);
  if (!userStore.isBotTemplateEnabled(templateId)) {
    return null;
  }
  const chatId = ctx?.chat?.id;
  if (!chatId) return null;
  const chatType = ctx?.chat?.type || 'private';

  const webUrl = getWebAppUrl();
  const schedUrl = getScheduleWebAppUrl();
  const fullVars = {
    webappUrl: webUrl,
    scheduleUrl: schedUrl,
    profileUrl: getProfileWebAppUrl(),
    freeUrl: getFreeRoomsWebAppUrl(),
    aiUrl: getAiWebAppUrl(),
    ...variables
  };
  const rendered = userStore.renderBotMessage(templateId, fullVars);
  const buttonMode = rendered.buttonMode || 'inline';
  const buttonsPerRow = rendered.buttonsPerRow || 1;

  const inlineOnlyButtons = buttonMode === 'none'
    ? []
    : (Array.isArray(rendered.buttons) ? rendered.buttons.filter(b => b && b.type !== 'reply') : []);
  const replyKeyboardButtons = buttonMode === 'none'
    ? []
    : (Array.isArray(rendered.buttons) ? rendered.buttons.filter(b => b && b.type === 'reply') : []);

  let baseMarkup = extraMarkup && extraMarkup.reply_markup ? extraMarkup : {};
  if (replyKeyboardButtons.length > 0) {
    baseMarkup = buildTelegramMarkupFromTemplateButtons(replyKeyboardButtons, baseMarkup, { chatType, buttonsPerRow });
  }

  const preferEmbedded = buttonMode === 'embedded' && inlineOnlyButtons.length > 0;
  const effectiveMarkup = inlineOnlyButtons.length > 0 && !preferEmbedded
    ? buildTelegramMarkupFromTemplateButtons(inlineOnlyButtons, baseMarkup, { chatType, buttonsPerRow })
    : baseMarkup;

  return sendRichOrFallback(ctx, chatId, {
    richHtml: rendered.richHtml,
    html: rendered.html,
    plain: rendered.text,
    markup: effectiveMarkup,
    inlineButtons: inlineOnlyButtons,
    preferEmbeddedButtons: preferEmbedded,
    buttonsPerRow,
    chatType
  });
}

async function editMessageWithRenderedTemplate(ctx, chatId, messageId, templateId, variables = {}, customReplyMarkup = null) {
  if (!messageId) return null;
  const chatType = ctx?.chat?.type || 'private';
  const baseVars = {
    webappUrl: getWebAppUrl(),
    scheduleUrl: getScheduleWebAppUrl(),
    profileUrl: getProfileWebAppUrl(),
    freeUrl: getFreeRoomsWebAppUrl(),
    aiUrl: getAiWebAppUrl()
  };

  const testOverride = getTestMessageTemplate(chatId, messageId);
  if (testOverride && (!testOverride.templateId || testOverride.templateId === templateId)) {
    const mergedVars = {
      ...baseVars,
      ...(testOverride.customVars || {}),
      ...variables
    };
    const raw = testOverride.markdownText;
    const richHtml = renderTelegramMarkdownToRichHtml(raw, mergedVars);
    const html = renderTelegramMarkdownToHtml(raw, mergedVars);
    const plain = renderTelegramPlainText(raw, mergedVars);
    const buttonMode = testOverride.buttonMode || 'inline';
    const buttonsPerRow = testOverride.buttonsPerRow || 1;
    let inlineOnlyButtons = [];
    if (buttonMode !== 'none' && Array.isArray(testOverride.customButtons)) {
      inlineOnlyButtons = testOverride.customButtons
        .map(b => ({
          text: renderTelegramPlainText(b.text || '', mergedVars),
          type: b.type || 'callback',
          value: renderTelegramPlainText(b.value || '', mergedVars),
          ...(b.style ? { style: b.style } : {})
        }))
        .filter(b => b.text && b.value && b.type !== 'reply');
    }
    return editRichOrFallback(ctx, chatId, messageId, {
      richHtml,
      html,
      plain,
      inlineButtons: inlineOnlyButtons,
      buttonsPerRow,
      markup: customReplyMarkup,
      chatType
    });
  }

  userStore.reloadIfChanged(true);
  if (!userStore.isBotTemplateEnabled(templateId)) {
    return null;
  }
  const fullVars = {
    ...baseVars,
    ...variables
  };
  const rendered = userStore.renderBotMessage(templateId, fullVars);
  const inlineOnlyButtons = rendered.buttonMode === 'none'
    ? []
    : (Array.isArray(rendered.buttons) ? rendered.buttons.filter(b => b && b.type !== 'reply') : []);

  return editRichOrFallback(ctx, chatId, messageId, {
    richHtml: rendered.richHtml,
    html: rendered.html,
    plain: rendered.text,
    inlineButtons: inlineOnlyButtons,
    buttonsPerRow: rendered.buttonsPerRow || 1,
    markup: customReplyMarkup,
    chatType
  });
}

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

/**
 * Группирует пары одного дня по временным слотам (объединяя подгруппы п.г. 1 и п.г. 2 в одну ячейку пары).
 */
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
  const h = parseInt(map.hour || '0', 10);
  const m = parseInt(map.minute || '0', 10);
  const s = parseInt(map.second || '0', 10);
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

/**
 * Формирует нативный Rich HTML для расписания (раскрывающиеся секции <details> + 2-колоночная <table bordered striped compact>).
 * Объединяет подгруппы одного временного слота в одну пару, добавляет время перерыва в столбец Время и убирает лишний столбец Ауд.
 */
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

/**
 * Строит 2-колоночную Markdown-таблицу свободных аудиторий (| Ауд. | Статус |, без столбца Этаж).
 */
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

/**
 * Собирает постраничное состояние и клавиатуру этажей/страниц для /free.
 */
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

  // Строим интерактивную inline-клавиатуру: переключение этажей + пагинация по 10 + кнопка карты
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

function formatAiTextToTgHtml(str) {
  let s = escTgHtml(str || '');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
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

function formatAiPayloadForTelegram(data = {}, { chatType = 'private' } = {}) {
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
      const daysWithSlots = card.days.filter(d => Array.isArray(d.commonSlots) && d.commonSlots.length > 0).slice(0, 6);
      const winLines = daysWithSlots
        .map(d => `• <b>${escTgHtml(d.dayName || '')}:</b> ${d.commonSlots.map(s => `<code>${escTgHtml(s.start)}–${escTgHtml(s.end)}</code>`).join(', ')}`);
      if (winLines.length) {
        fallbackParts.push(`<blockquote expandable><b>🪟 Общие окна: ${escTgHtml(card.myName || '')} и ${escTgHtml(card.peerName || '')}</b>\n${winLines.join('\n')}</blockquote>`);

        const trs = ['<tr><th>День</th><th>Свободные окна</th></tr>'];
        for (const d of daysWithSlots) {
          const slotsHtml = d.commonSlots.map(s => `<code>${escTgHtml(s.start)}–${escTgHtml(s.end)}</code>`).join(', ');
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
      url = `${webUrl}?room=${encodeURIComponent(btn.toRoomId)}`;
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

// ==================== КРАТКОСРОЧНАЯ ПАМЯТЬ ДИАЛОГА ИИ'ШКИ В TELEGRAM ====================

const TELEGRAM_AI_CONTEXT_TTL_MS = 10 * 60 * 1000; // 10 минут
const TELEGRAM_AI_MAX_HISTORY = 10; // до 5 пар «вопрос + ответ» (включая >= 3 последних сообщений)
const TELEGRAM_AI_MAX_SESSIONS = 2000;
const telegramAiSessions = new Map();

function getTelegramAiSessionKey(chatId, userId) {
  const c = chatId != null ? String(chatId) : '';
  const u = userId != null ? String(userId) : '';
  return u ? `${c}:${u}` : c;
}

function getTelegramAiHistory(chatId, userId, nowMs = Date.now()) {
  const key = getTelegramAiSessionKey(chatId, userId);
  if (!key) return [];
  const entry = telegramAiSessions.get(key);
  if (!entry) return [];
  if (nowMs - entry.updatedAt > TELEGRAM_AI_CONTEXT_TTL_MS) {
    telegramAiSessions.delete(key);
    return [];
  }
  return Array.isArray(entry.turns) ? entry.turns.slice(-TELEGRAM_AI_MAX_HISTORY) : [];
}

function appendTelegramAiTurn(chatId, userId, { query = '', data = null } = {}, nowMs = Date.now()) {
  const key = getTelegramAiSessionKey(chatId, userId);
  if (!key) return [];
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return getTelegramAiHistory(chatId, userId, nowMs);

  const prev = getTelegramAiHistory(chatId, userId, nowMs);
  const nextTurns = prev.slice();
  nextTurns.push({
    role: 'user',
    text: cleanQuery.slice(0, 500),
    roomIds: [],
    entitySchedule: null
  });

  if (data && typeof data === 'object') {
    const replyText = String(data.reply_text || data.reply || data.answer || '').trim();
    const roomIds = Array.isArray(data.roomIds) ? data.roomIds.filter(Boolean).slice(0, 6) : [];
    const entitySchedule = (data.entitySchedule && data.entitySchedule.type && data.entitySchedule.name)
      ? { type: String(data.entitySchedule.type), name: String(data.entitySchedule.name) }
      : null;
    if (replyText || roomIds.length > 0 || entitySchedule) {
      nextTurns.push({
        role: 'assistant',
        text: replyText.slice(0, 600) || 'Готово!',
        roomIds,
        entitySchedule
      });
    }
  }

  const trimmed = nextTurns.slice(-TELEGRAM_AI_MAX_HISTORY);
  // Refresh LRU insertion order
  if (telegramAiSessions.has(key)) {
    telegramAiSessions.delete(key);
  } else if (telegramAiSessions.size >= TELEGRAM_AI_MAX_SESSIONS) {
    const oldestKey = telegramAiSessions.keys().next().value;
    if (oldestKey) telegramAiSessions.delete(oldestKey);
  }
  telegramAiSessions.set(key, {
    turns: trimmed,
    updatedAt: nowMs
  });
  return trimmed;
}

function clearTelegramAiHistory(chatId, userId) {
  const key = getTelegramAiSessionKey(chatId, userId);
  if (key) telegramAiSessions.delete(key);
}

function buildTelegramAiPayload({ text, chatId, from, storedUser, history = [] } = {}) {
  const tgId = from?.id;
  const resolvedUserId = (storedUser && storedUser.id)
    ? String(storedUser.id)
    : (tgId ? `tg_${tgId}` : '');
  const u = storedUser || null;
  return {
    query: String(text || '').trim(),
    userId: resolvedUserId,
    currentBuilding: 'C',
    currentFloor: 1,
    clientProfile: u ? {
      firstName: u.firstName || from?.first_name || '',
      username: u.username || from?.username || '',
      role: u.role || 'student',
      targetName: u.targetName || '',
      telegramLinked: true
    } : {
      firstName: from?.first_name || '',
      username: from?.username || '',
      role: 'student',
      targetName: '',
      telegramLinked: Boolean(tgId)
    },
    gps: {
      active: false,
      building: 'C',
      floor: 1,
      x: null,
      y: null,
      nearestRoomId: null
    },
    history: Array.isArray(history) ? history : getTelegramAiHistory(chatId, tgId)
  };
}

// ==================== РЕГИСТРАЦИЯ ОБРАБОТЧИКОВ TELEGRAF ====================

if (bot) {
  bot.use((ctx, next) => {
    if (ctx.from && ctx.from.id) {
      try {
        const existing = userStore.getUserByTelegramId(ctx.from.id);
        if (shouldSyncTelegramUserPatch(existing, ctx.from)) {
          userStore.upsertUser(`tg_${ctx.from.id}`, {
            telegramId: ctx.from.id,
            firstName: ctx.from.first_name || '',
            username: ctx.from.username || ''
          });
        }
      } catch (e) {}
    }
    return next();
  });

  bot.start(async (ctx) => {
    const name = ctx.from.first_name || 'друг';
    const username = ctx.from.username || '';
    const payload = String(ctx.startPayload || '').trim();
    const replyKb = getMainReplyKeyboard(ctx.chat?.type || 'private');

    if (payload.startsWith('login_') || payload.startsWith('webauth_')) {
      const sessionToken = payload.replace(/^(login_|webauth_)/i, '');
      const ok = userStore.completeBrowserAuthSession(sessionToken, {
        telegramId: ctx.from.id,
        firstName: ctx.from.first_name || '',
        username: ctx.from.username || ''
      });
      if (ok) {
        await replyWithRenderedTemplate(
          ctx,
          'start_webauth_success',
          { name, username },
          replyKb
        );
        return replyWithRenderedTemplate(
          ctx,
          'start_webauth_manage_prompt',
          { name, username },
          Markup.inlineKeyboard([
            [Markup.button.callback('👤 Мой профиль и уведомления', 'my_profile')]
          ])
        );
      }
    }

    await replyWithRenderedTemplate(
      ctx,
      'start_welcome',
      { name, username },
      replyKb
    );

    return replyWithRenderedTemplate(
      ctx,
      'start_menu_prompt',
      { name, username },
      Markup.inlineKeyboard([
        [Markup.button.callback('👤 Моё расписание и уведомления', 'my_profile')],
        [Markup.button.callback('🟢 Свободные аудитории', 'free_now')]
      ])
    );
  });

  async function replyWithProfile(ctx, { editExisting = false } = {}) {
    userStore.reloadIfChanged(true);
    const u = userStore.getUserByTelegramId(ctx.from.id);
    const name = (u && u.firstName) || ctx.from.first_name || 'друг';
    const username = (u && u.username) || ctx.from.username || '';
    const roleLabel = u && u.role === 'lecturer' ? 'Преподаватель' : 'Студент';
    const targetLabel = u && u.targetName ? u.targetName : 'не выбрано (укажи на сайте в меню 👤)';
    const notifLabel = u && u.notificationsEnabled ? 'включены ✅' : 'выключены 🔕';
    const schedUrl = (u && u.targetName)
      ? getScheduleWebAppUrl(`type=${encodeURIComponent(u.role === 'lecturer' ? 'lecturer' : 'group')}&name=${encodeURIComponent(u.targetName)}`)
      : getScheduleWebAppUrl();

    const vars = {
      name,
      username,
      role: roleLabel,
      target: targetLabel,
      notifStatus: notifLabel,
      profileUrl: getProfileWebAppUrl(),
      scheduleUrl: schedUrl
    };

    const msgId = ctx.callbackQuery?.message?.message_id;
    if (editExisting && msgId && ctx.chat?.id) {
      return editMessageWithRenderedTemplate(ctx, ctx.chat.id, msgId, 'profile_card', vars);
    }

    return replyWithRenderedTemplate(
      ctx,
      'profile_card',
      vars,
      Markup.inlineKeyboard([
        [Markup.button.callback('🔔 Уведомления (Вкл / Выкл)', 'toggle_notif')]
      ])
    );
  }

  bot.command('my', (ctx) => replyWithProfile(ctx));

  bot.action('my_profile', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    return replyWithProfile(ctx);
  });

  bot.action('toggle_notif', async (ctx) => {
    const existing = userStore.getUserByTelegramId(ctx.from.id);
    const nextState = !(existing && existing.notificationsEnabled);
    userStore.upsertUser(`tg_${ctx.from.id}`, {
      telegramId: ctx.from.id,
      notificationsEnabled: nextState
    });
    await ctx.answerCbQuery(nextState ? 'Уведомления включены ✅' : 'Уведомления выключены 🔕').catch(() => {});
    if (nextState) {
      setTimeout(checkUpcomingLessonNotifications, 400);
    }
    return replyWithProfile(ctx, { editExisting: true });
  });

  bot.help((ctx) => {
    const name = ctx.from?.first_name || 'друг';
    return replyWithRenderedTemplate(ctx, 'help_command', { name }, getMainReplyKeyboard(ctx.chat?.type || 'private'));
  });

  bot.command('map', (ctx) => {
    const name = ctx.from?.first_name || 'друг';
    return replyWithRenderedTemplate(ctx, 'map_command', { name }, getMainReplyKeyboard(ctx.chat?.type || 'private'));
  });

  bot.command('schedule', async (ctx) => {
    const text = (ctx.message?.text || '').trim();
    const arg = text.replace(/^\/schedule(?:@\S+)?\s*/i, '').trim();
    const u = userStore.getUserByTelegramId(ctx.from.id);
    const target = arg || (u && u.targetName) || '';
    const chatType = ctx.chat?.type || 'private';

    if (target) {
      try {
        const isLecturerTarget = /[а-яё]{3,}/i.test(target) && !/\d/.test(target);
        const type = arg
          ? (isLecturerTarget ? 'lecturer' : 'group')
          : ((u && u.role === 'lecturer') ? 'lecturer' : 'group');
        const data = await fetchEntityScheduleCached(type, target);
        if (data && Array.isArray(data.days)) {
          const days = data.days;
          const title = type === 'group' && !String(data.fullName || target).toLowerCase().startsWith('группа')
            ? `Группа ${data.fullName || target}`
            : (data.fullName || target);
          const subtitle = data.selectedWeek?.label || '';
          const richHtml = buildScheduleDaysRichHtml(days, { maxDays: 6, title, subtitle });
          const schedHtml = buildScheduleDaysTgHtml(days, { maxDays: 4 });
          if (richHtml || schedHtml) {
            const weekInfo = subtitle ? ` · <i>${escTgHtml(subtitle)}</i>` : '';
            const html = `<blockquote><b>📅 ${escTgHtml(title)}</b>${weekInfo}</blockquote>\n\n${schedHtml}`;
            const schedBtnUrl = getScheduleWebAppUrl(`type=${encodeURIComponent(type)}&name=${encodeURIComponent(data.name || target)}`);
            const btnLabel = type === 'group' ? `📅 Расписание гр. ${data.name || target}` : `📅 Полное расписание`;
            const inlineButtons = [
              { text: btnLabel, type: 'webapp', value: schedBtnUrl, style: 'primary' }
            ];
            return await sendRichOrFallback(ctx, ctx.chat.id, {
              richHtml,
              html,
              plain: `📅 Расписание: ${title}`,
              inlineButtons,
              chatType
            });
          }
        }
      } catch (e) {}
    }

    const name = ctx.from?.first_name || 'друг';
    return replyWithRenderedTemplate(ctx, 'schedule_command', { name }, getMainReplyKeyboard(chatType));
  });

  async function renderAndSendFreeRooms(ctx, { floorFilter = 'all', page = 1, editMessageId = null } = {}) {
    const name = ctx.from?.first_name || 'друг';
    const chatType = ctx.chat?.type || 'private';
    let targetMsgId = editMessageId;
    let settled = false;
    let loadingPromise = null;

    const dataPromise = fetchFreeRoomsCached().finally(() => {
      settled = true;
    });

    if (!targetMsgId) {
      await Promise.race([dataPromise.catch(() => null), sleepMs(180)]);
      if (!settled) {
        loadingPromise = replyWithRenderedTemplate(ctx, 'free_loading', { name }).catch(() => null);
        const loading = await loadingPromise;
        targetMsgId = loading?.message_id || null;
      }
    }

    try {
      const { status, data } = await dataPromise;
      if (status === 503 || !data) {
        if (targetMsgId) {
          await editMessageWithRenderedTemplate(ctx, ctx.chat.id, targetMsgId, 'free_warming', { name });
        } else {
          await replyWithRenderedTemplate(ctx, 'free_warming', { name });
        }
        return;
      }

      const view = buildFreeRoomsViewPayload(data, { floorFilter, page, name, chatType });
      const fullVars = {
        webappUrl: getWebAppUrl(),
        scheduleUrl: getScheduleWebAppUrl(),
        ...view.variables
      };
      const rendered = userStore.renderBotMessage(view.templateId, fullVars);

      if (targetMsgId) {
        await editRichOrFallback(ctx, ctx.chat.id, targetMsgId, {
          richHtml: rendered.richHtml,
          html: rendered.html,
          plain: rendered.text,
          markup: view.replyMarkup,
          chatType
        });
      } else {
        await sendRichOrFallback(ctx, ctx.chat.id, {
          richHtml: rendered.richHtml,
          html: rendered.html,
          plain: rendered.text,
          markup: view.replyMarkup,
          chatType
        });
      }
    } catch (e) {
      console.error('[bot/free]', e);
      if (targetMsgId) {
        await ctx.telegram.editMessageText(
          ctx.chat.id, targetMsgId, null,
          '⚠️ Не удалось получить список свободных аудиторий. Попробуй через несколько секунд.'
        ).catch(() => {});
      }
    }
  }

  bot.command('free', async (ctx) => {
    const text = (ctx.message?.text || '').trim();
    const arg = text.replace(/^\/free(?:@\S+)?\s*/i, '').trim();
    const flMatch = arg.match(/^([0-4])$/);
    const floorFilter = flMatch ? flMatch[1] : 'all';
    return renderAndSendFreeRooms(ctx, { floorFilter, page: 1 });
  });

  bot.action('free_now', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    return renderAndSendFreeRooms(ctx, { floorFilter: 'all', page: 1 });
  });

  bot.action(/^free_nav:(all|[0-4]):(\d+)$/, async (ctx) => {
    const floorFilter = ctx.match[1] || 'all';
    const page = parseInt(ctx.match[2] || '1', 10) || 1;
    await ctx.answerCbQuery().catch(() => {});
    const msgId = ctx.callbackQuery?.message?.message_id;
    return renderAndSendFreeRooms(ctx, {
      floorFilter,
      page,
      editMessageId: msgId || null
    });
  });

  bot.on('text', async (ctx) => {
    const text = (ctx.message?.text || '').trim();
    if (!text || text.startsWith('/')) return;
    let thinkingTimer = setTimeout(() => {
      ctx.sendChatAction('typing').catch(() => {});
      sendRichThinkingDraft(ctx).catch(() => {});
    }, 350);
    if (thinkingTimer && typeof thinkingTimer.unref === 'function') thinkingTimer.unref();

    try {
      const u = ctx.from?.id ? userStore.getUserByTelegramId(ctx.from.id) : null;
      const history = getTelegramAiHistory(ctx.chat?.id, ctx.from?.id);
      const aiPayload = buildTelegramAiPayload({
        text,
        chatId: ctx.chat?.id,
        from: ctx.from,
        storedUser: u,
        history
      });

      let data = null;
      if (internalApi && typeof internalApi.queryAiAssistant === 'function') {
        data = await internalApi.queryAiAssistant(aiPayload);
      } else {
        const res = await fetch(`${API_BASE}/api/ai-assistant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(22000),
          body: JSON.stringify(aiPayload)
        });
        if (!res.ok) {
          console.warn('[bot/ai] /api/ai-assistant HTTP', res.status);
          return;
        }
        data = await res.json();
      }
      if (thinkingTimer) {
        clearTimeout(thinkingTimer);
        thinkingTimer = null;
      }

      if (data) {
        appendTelegramAiTurn(ctx.chat?.id, ctx.from?.id, { query: text, data });
      }

      const chatType = ctx.chat?.type || 'private';
      const formatted = formatAiPayloadForTelegram(data, { chatType });
      if (formatted.richHtml || formatted.html) {
        await sendRichOrFallback(ctx, ctx.chat.id, {
          richHtml: formatted.richHtml,
          html: formatted.html,
          plain: formatted.plain,
          markup: formatted.markup,
          inlineButtons: formatted.inlineButtons,
          chatType
        });
      }
    } catch (e) {
      console.warn('[bot/ai] Ошибка обработки сообщения:', e?.message || e);
    } finally {
      if (thinkingTimer) {
        clearTimeout(thinkingTimer);
        thinkingTimer = null;
      }
    }
  });

  bot.catch((err, ctx) => {
    console.error('[bot] error для', ctx?.updateType, err);
  });
}

async function sendPngToTelegramUser(telegramId, pngBuffer, filename = 'schedule.png') {
  if (!bot || !telegramId || !pngBuffer) return false;
  try {
    await paceTelegramSend('interactive');
    await bot.telegram.sendPhoto(
      telegramId,
      { source: pngBuffer, filename }
    );
    return true;
  } catch (e) {
    try {
      await paceTelegramSend('interactive');
      await bot.telegram.sendDocument(
        telegramId,
        { source: pngBuffer, filename }
      );
      return true;
    } catch (e2) {
      console.warn('[bot/sendPng]', e2.message);
      return false;
    }
  }
}

async function sendAdminTelegramMessage(telegramId, markdownText, variables = {}, customButtons = null, options = {}) {
  if (!bot) return { ok: false, error: 'BOT_TOKEN не настроен на сервере' };
  const raw = String(markdownText || '').trim();
  if (!telegramId || !raw) {
    return { ok: false, error: 'Не указан Telegram ID или текст сообщения' };
  }
  const fullVars = {
    webappUrl: getWebAppUrl(),
    scheduleUrl: getScheduleWebAppUrl(),
    profileUrl: getProfileWebAppUrl(),
    freeUrl: getFreeRoomsWebAppUrl(),
    aiUrl: getAiWebAppUrl(),
    ...variables
  };
  const richHtml = renderTelegramMarkdownToRichHtml(raw, fullVars);
  const html = renderTelegramMarkdownToHtml(raw, fullVars);
  const plain = renderTelegramPlainText(raw, fullVars);

  const buttonMode = ['inline', 'embedded', 'none'].includes(options.buttonMode)
    ? options.buttonMode
    : (userStore.getBotConfig().defaultButtonMode || 'inline');
  const buttonsPerRow = Number(options.buttonsPerRow) === 2 ? 2 : 1;

  let inlineButtons = [];
  let resolvedMarkup = {};
  if (buttonMode !== 'none' && Array.isArray(customButtons)) {
    const renderedBtns = customButtons.map(b => ({
      text: renderTelegramPlainText(b.text || '', fullVars),
      type: b.type || 'callback',
      value: renderTelegramPlainText(b.value || '', fullVars),
      ...(b.style ? { style: b.style } : {})
    })).filter(b => b.text && b.value);

    inlineButtons = renderedBtns.filter(b => b.type !== 'reply');
    const replyBtns = renderedBtns.filter(b => b.type === 'reply');

    if (inlineButtons.length > 0 && buttonMode !== 'embedded') {
      resolvedMarkup = buildTelegramMarkupFromTemplateButtons(inlineButtons, {}, { chatType: 'private', buttonsPerRow });
    } else if (replyBtns.length > 0) {
      resolvedMarkup = buildTelegramMarkupFromTemplateButtons(replyBtns, {}, { chatType: 'private', buttonsPerRow });
    }
  }

  try {
    const sent = await sendRichOrFallback(bot.telegram, telegramId, {
      richHtml,
      html,
      plain,
      markup: resolvedMarkup,
      inlineButtons,
      preferEmbeddedButtons: buttonMode === 'embedded',
      buttonsPerRow,
      priority: 'interactive',
      chatType: 'private'
    });
    const messageId = sent && sent.message_id ? sent.message_id : null;
    if (messageId) {
      registerTestMessageTemplate(telegramId, messageId, {
        templateId: options.templateId || null,
        markdownText: raw,
        customButtons,
        buttonMode,
        buttonsPerRow,
        customVars: fullVars
      });
    }
    return { ok: true, messageId, renderedRichHtml: richHtml, renderedHtml: html, renderedText: plain };
  } catch (e) {
    return { ok: false, error: e.message || 'Ошибка отправки в Telegram' };
  }
}

let isSendingNotificationBatch = false;

async function checkUpcomingLessonNotifications() {
  if (!bot || isSendingNotificationBatch) return;
  isSendingNotificationBatch = true;
  try {
    await userStore.init().catch(() => {});
    let data = null;
    if (internalApi && typeof internalApi.getUpcomingNotifications === 'function') {
      data = await internalApi.getUpcomingNotifications({ markSent: false });
    } else {
      const res = await fetch(`${API_BASE}/api/internal/upcoming-notifications?markSent=0`, {
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) return;
      data = await res.json();
    }
    if (!data) return;

    // 1. Уведомления за 15 минут до начала пары (через Rich Messages)
    if (Array.isArray(data.notifications) && data.notifications.length > 0 && userStore.isBotTemplateEnabled('lesson_reminder')) {
      for (const item of data.notifications) {
        if (!item.telegramId || !item.lesson) continue;
        const u = item.userId ? userStore.getUser(item.userId) : userStore.getUserByTelegramId(item.telegramId);
        if (u && item.slotKey && Array.isArray(u.notifiedSlots)) {
          if (u.notifiedSlots.some(s => s === item.slotKey || String(s).startsWith(item.slotKey + '|'))) {
            continue;
          }
        }

        const vars = buildLessonReminderVariables(
          {
            ...item,
            firstName: (u && u.firstName) || '',
            targetName: (u && u.targetName) || item.targetName || ''
          },
          { recalculateLive: true }
        );
        const rendered = userStore.renderBotMessage('lesson_reminder', vars);
        const inlineButtons = rendered.buttonMode === 'none'
          ? []
          : (Array.isArray(rendered.buttons) ? rendered.buttons.filter(b => b.type !== 'reply') : []);
        const buttonsPerRow = rendered.buttonsPerRow || 1;
        const markup = inlineButtons.length > 0
          ? buildTelegramMarkupFromTemplateButtons(inlineButtons, getMainReplyKeyboard(), { chatType: 'private', buttonsPerRow })
          : getMainReplyKeyboard();

        try {
          await sendRichOrFallback(bot.telegram, item.telegramId, {
            richHtml: rendered.richHtml,
            html: rendered.html,
            plain: rendered.text,
            markup,
            inlineButtons,
            preferEmbeddedButtons: rendered.buttonMode === 'embedded',
            buttonsPerRow,
            priority: 'background',
            chatType: 'private'
          });
          if (item.userId && item.slotKey) {
            userStore.upsertUser(item.userId, { lastNotifiedSlot: item.slotKey });
          }
        } catch (sendErr) {
          console.warn(`[bot/notify] Не удалось отправить уведомление ${item.telegramId}:`, sendErr.message);
        }
      }
    }

    // 2. Вечерние уведомления о занятиях следующего дня (через Rich Messages)
    if (Array.isArray(data.nextDayNotifications) && data.nextDayNotifications.length > 0 && userStore.isBotTemplateEnabled('next_day_reminder')) {
      for (const item of data.nextDayNotifications) {
        if (!item.telegramId || !Array.isArray(item.lessons) || !item.lessons.length) continue;
        const u = item.userId ? userStore.getUser(item.userId) : userStore.getUserByTelegramId(item.telegramId);
        if (u && item.slotKey && Array.isArray(u.notifiedSlots) && u.notifiedSlots.includes(item.slotKey)) {
          continue;
        }

        const vars = buildNextDayReminderVariables({
          ...item,
          firstName: (u && u.firstName) || '',
          targetName: (u && u.targetName) || item.targetName || ''
        });
        const rendered = userStore.renderBotMessage('next_day_reminder', vars);
        const inlineButtons = rendered.buttonMode === 'none'
          ? []
          : (Array.isArray(rendered.buttons) ? rendered.buttons.filter(b => b.type !== 'reply') : []);
        const buttonsPerRow = rendered.buttonsPerRow || 1;
        const markup = inlineButtons.length > 0
          ? buildTelegramMarkupFromTemplateButtons(inlineButtons, getMainReplyKeyboard(), { chatType: 'private', buttonsPerRow })
          : getMainReplyKeyboard();

        try {
          await sendRichOrFallback(bot.telegram, item.telegramId, {
            richHtml: rendered.richHtml,
            html: rendered.html,
            plain: rendered.text,
            markup,
            inlineButtons,
            preferEmbeddedButtons: rendered.buttonMode === 'embedded',
            buttonsPerRow,
            priority: 'background',
            chatType: 'private'
          });
          if (item.userId && item.slotKey) {
            userStore.upsertUser(item.userId, { lastNotifiedSlot: item.slotKey });
          }
        } catch (sendErr) {
          console.warn(`[bot/next-day] Не удалось отправить вечернее уведомление ${item.telegramId}:`, sendErr.message);
        }
      }
    }
  } catch (e) {
    if (e && e.name !== 'AbortError' && !String(e.message || '').includes('aborted')) {
      console.warn('[bot/notify]', e.message || e);
    }
  } finally {
    isSendingNotificationBatch = false;
  }
}

let botLaunched = false;
let botMetadataInitialized = false;
let botShutdownHookRegistered = false;
let notifyTimer = null;
let pollStopRequested = false;
let activePollAbort = null;
let pollOffset = 0;

async function runConcurrentPollingLoop() {
  const conflictDelays = [1000, 1500, 2500, 4000, 5000, 6000];
  let conflictAttempt = 0;
  let errorAttempt = 0;

  while (!pollStopRequested) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activePollAbort = controller;
    let timer = null;
    try {
      const pollTimeoutSec = 20;
      const hardWaitMs = (pollTimeoutSec + 6) * 1000;
      const updates = await Promise.race([
        bot.telegram.callApi(
          'getUpdates',
          {
            offset: pollOffset,
            limit: 100,
            timeout: pollTimeoutSec,
            allowed_updates: ['message', 'callback_query']
          },
          controller ? { signal: controller.signal } : undefined
        ),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            if (controller) {
              try { controller.abort(); } catch (e) {}
            }
            const err = new Error('getUpdates timeout');
            err.code = 'ETIMEDOUT';
            reject(err);
          }, hardWaitMs);
          if (timer && typeof timer.unref === 'function') timer.unref();
        })
      ]);

      conflictAttempt = 0;
      errorAttempt = 0;

      if (Array.isArray(updates) && updates.length > 0) {
        for (const update of updates) {
          if (update && typeof update.update_id === 'number' && update.update_id >= pollOffset) {
            pollOffset = update.update_id + 1;
          }
          // Не блокируем цикл polling обработкой тяжёлых апдейтов — каждый обрабатывается параллельно
          Promise.resolve(bot.handleUpdate(update)).catch((err) => {
            console.error('[bot/update]', err?.message || err);
          });
        }
      }
    } catch (err) {
      if (pollStopRequested) break;
      const msg = String(err?.response?.description || err?.description || err?.message || err || '');
      const statusCode = Number(err?.response?.error_code || err?.code || 0);

      if (statusCode === 409 || msg.includes('409')) {
        const delayMs = conflictDelays[Math.min(conflictAttempt, conflictDelays.length - 1)];
        if (conflictAttempt === 0 || conflictAttempt % 5 === 0) {
          console.warn(`[bot/poll] 409 Conflict (старый инстанс завершает polling), повтор через ${delayMs}мс`);
        }
        conflictAttempt++;
        await sleepMs(delayMs);
        continue;
      }

      const retryAfter = getRetryAfterSeconds(err);
      if (retryAfter > 0) {
        await sleepMs((retryAfter + 1) * 1000);
        continue;
      }

      const waitMs = Math.min(5000, 400 * Math.pow(1.6, Math.min(errorAttempt, 5)));
      if (errorAttempt === 0 || errorAttempt % 6 === 0) {
        console.warn('[bot/poll] Ошибка getUpdates:', msg);
      }
      errorAttempt++;
      await sleepMs(waitMs);
    } finally {
      if (timer) clearTimeout(timer);
      if (activePollAbort === controller) activePollAbort = null;
    }
  }
}

function stopBot(reason = 'shutdown') {
  pollStopRequested = true;
  botLaunched = false;
  if (activePollAbort) {
    try { activePollAbort.abort(); } catch (e) {}
    activePollAbort = null;
  }
  if (notifyTimer) {
    clearInterval(notifyTimer);
    notifyTimer = null;
  }
  console.log(`[bot] Остановка (${reason})`);
}

async function startBot() {
  if (!bot || botLaunched) return;
  botLaunched = true;
  pollStopRequested = false;

  userStore.init().catch(() => {});

  // Гарантируем, что bot.botInfo сразу заполнен, чтобы handleUpdate никогда не ждал getMe()
  if (!bot.botInfo) {
    bot.botInfo = {
      id: Number(String(BOT_TOKEN).split(':')[0]) || 0,
      is_bot: true,
      first_name: 'RadikMap',
      username: cachedBotUsername
    };
  }

  if (!botMetadataInitialized) {
    botMetadataInitialized = true;
    withPromiseTimeout(() => bot.telegram.getMe(), 5000, 'getMe')
      .then((me) => {
        if (me && me.username) {
          cachedBotUsername = me.username;
          bot.botInfo = me;
        }
      })
      .catch(() => {});

    withPromiseTimeout(() => bot.telegram.deleteWebhook({ drop_pending_updates: false }), 5000, 'deleteWebhook')
      .catch(() => {});

    withPromiseTimeout(() => bot.telegram.setMyCommands([
      { command: 'start', description: 'Главное меню' },
      { command: 'my', description: 'Мой профиль и уведомления' },
      { command: 'map', description: 'Интерактивная карта' },
      { command: 'schedule', description: 'Расписание занятий' },
      { command: 'free', description: 'Свободные аудитории' },
      { command: 'help', description: 'Помощь и команды' }
    ]), 6000, 'setMyCommands').catch(err => {
      console.warn('[bot] Не удалось установить команды бота:', err.message);
    });

    withPromiseTimeout(() => bot.telegram.setChatMenuButton({
      menuButton: { type: 'commands' }
    }), 6000, 'setChatMenuButton').catch(() => {});
  }

  if (!notifyTimer) {
    const firstT = setTimeout(checkUpcomingLessonNotifications, 4000);
    if (firstT && typeof firstT.unref === 'function') firstT.unref();
    notifyTimer = setInterval(checkUpcomingLessonNotifications, 20 * 1000);
    if (notifyTimer && typeof notifyTimer.unref === 'function') notifyTimer.unref();
  }

  if (!botShutdownHookRegistered) {
    botShutdownHookRegistered = true;
    process.once('SIGINT', () => stopBot('SIGINT'));
    process.once('SIGTERM', () => stopBot('SIGTERM'));
  }

  console.log(`[bot] Telegram-бот @${cachedBotUsername} запущен (concurrent polling)`);
  runConcurrentPollingLoop().catch((err) => {
    botLaunched = false;
    console.error('❌ Ошибка цикла polling Telegram-бота:', err?.message || err);
  });
}

if (require.main === module) {
  startBot();
}

module.exports = {
  bot,
  startBot,
  stopBot,
  setBotInternalApi,
  shouldSyncTelegramUserPatch,
  fetchFreeRoomsCached,
  fetchEntityScheduleCached,
  getBotUsername,
  getWebAppUrl,
  getScheduleWebAppUrl,
  getProfileWebAppUrl,
  getFreeRoomsWebAppUrl,
  getAiWebAppUrl,
  sanitizeWebAppTargetUrl,
  buildInlineButtonObject,
  buildRichButtonRowsHtml,
  buildTelegramMarkupFromTemplateButtons,
  buildScheduleDaysRichHtml,
  buildFreeRoomsMarkdownTable,
  buildFreeRoomsViewPayload,
  groupDayLessonsByTimeSlot,
  formatAiPayloadForTelegram,
  getTelegramAiHistory,
  appendTelegramAiTurn,
  clearTelegramAiHistory,
  buildTelegramAiPayload,
  sendRichOrFallback,
  editRichOrFallback,
  editMessageWithRenderedTemplate,
  registerTestMessageTemplate,
  getTestMessageTemplate,
  buildLessonReminderVariables,
  buildNextDayReminderVariables,
  checkUpcomingLessonNotifications,
  sendPngToTelegramUser,
  sendAdminTelegramMessage
};