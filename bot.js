const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });
const { Telegraf, Markup } = require('telegraf');
const {
  defaultUserStore,
  renderTelegramMarkdownToHtml,
  renderTelegramMarkdownToRichHtml,
  renderTelegramPlainText,
  resolveUserNotificationFlags,
  formatNotificationStatusLabels
} = require('./js/user-store.js');
const {
  escTgHtml,
  sleepMs,
  getRetryAfterSeconds,
  withPromiseTimeout,
  createBotRichRenderer
} = require('./src/bot/rich-renderer.js');
const {
  groupDayLessonsByTimeSlot,
  createBotFormatters
} = require('./src/bot/formatters.js');
const {
  getTelegramAiHistory,
  appendTelegramAiTurn,
  clearTelegramAiHistory,
  registerTelegramAiFollowUp,
  resolveTelegramAiFollowUp,
  extractGroupAiQuestion,
  buildTelegramAiPayload
} = require('./src/bot/ai-session.js');

const BOT_DISABLED = /^(1|true|yes|on)$/i.test(String(process.env.DISABLE_BOT || '').trim());
const BOT_TOKEN = BOT_DISABLED ? '' : (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
const DEFAULT_CANONICAL_WEBAPP_URL = 'https://radikmap.ai.studio/';
const API_BASE = `http://localhost:${process.env.PORT || 3000}`;

const userStore = defaultUserStore;
let cachedBotUsername = (process.env.BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || 'radikmap_bot').replace(/^@/, '').trim();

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

const bot = BOT_TOKEN ? new Telegraf(BOT_TOKEN, { handlerTimeout: 35000 }) : null;

const {
  sanitizeWebAppTargetUrl,
  buildInlineButtonObject,
  buildRichButtonRowsHtml,
  buildTelegramMarkupFromTemplateButtons,
  paceTelegramSend,
  sendRichOrFallback,
  editRichOrFallback,
  sendRichThinkingDraft,
  registerTestMessageTemplate,
  getTestMessageTemplate,
  replyWithRenderedTemplate,
  editMessageWithRenderedTemplate
} = createBotRichRenderer({
  Markup,
  userStore,
  getWebAppUrl,
  getScheduleWebAppUrl,
  getProfileWebAppUrl,
  getFreeRoomsWebAppUrl,
  getAiWebAppUrl
});

const {
  buildLessonReminderVariables,
  buildNextDayReminderVariables,
  buildScheduleDaysRichHtml,
  buildScheduleDaysTgHtml,
  buildFreeRoomsMarkdownTable,
  buildFreeRoomsViewPayload,
  formatAiPayloadForTelegram
} = createBotFormatters({
  userStore,
  getWebAppUrl,
  getScheduleWebAppUrl,
  getProfileWebAppUrl,
  getFreeRoomsWebAppUrl,
  getMainReplyKeyboard,
  buildInlineButtonObject,
  buildTelegramMarkupFromTemplateButtons
});

let internalApi = null;
function setBotInternalApi(api) {
  internalApi = api && typeof api === 'object' ? api : null;
}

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
      const ready = Boolean(snap && (snap.ready || snap.status === 200));
      const payload = snap ? (snap.payload || snap.data || null) : null;
      if (ready && payload) {
        freeRoomsCache = {
          data: payload,
          status: 200,
          expiresAt: Date.now() + FREE_ROOMS_CACHE_TTL_MS,
          inflight: null
        };
        return { status: 200, data: payload };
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
    const notifLabels = formatNotificationStatusLabels(u);
    const schedUrl = (u && u.targetName)
      ? getScheduleWebAppUrl(`type=${encodeURIComponent(u.role === 'lecturer' ? 'lecturer' : 'group')}&name=${encodeURIComponent(u.targetName)}`)
      : getScheduleWebAppUrl();

    const vars = {
      name,
      username,
      role: roleLabel,
      target: targetLabel,
      notifStatus: notifLabels.notifStatus,
      lessonNotifStatus: notifLabels.lessonNotifStatus,
      nextDayNotifStatus: notifLabels.nextDayNotifStatus,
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
        [Markup.button.callback(`🔔 За 15 мин: ${notifLabels.lessonNotifStatus}`, 'toggle_lesson_notif')],
        [Markup.button.callback(`🌙 За сутки: ${notifLabels.nextDayNotifStatus}`, 'toggle_nextday_notif')]
      ])
    );
  }

  bot.command('my', (ctx) => replyWithProfile(ctx));

  bot.action('my_profile', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    return replyWithProfile(ctx);
  });

  bot.action('toggle_notif', async (ctx) => {
    const uid = `tg_${ctx.from.id}`;
    const existing = userStore.getUserByTelegramId(ctx.from.id);
    const curFlags = resolveUserNotificationFlags(existing);
    const nextState = !curFlags.notificationsEnabled;
    userStore.upsertUser(uid, {
      telegramId: ctx.from.id,
      notificationsEnabled: nextState,
      lessonRemindersEnabled: nextState,
      nextDayRemindersEnabled: nextState
    });
    await userStore.pushToCloud([uid]).catch(() => {});
    await ctx.answerCbQuery(nextState ? 'Уведомления включены ✅' : 'Уведомления выключены 🔕').catch(() => {});
    if (nextState) {
      setTimeout(() => checkUpcomingLessonNotifications({ source: 'toggle_notif' }).catch(() => {}), 400);
    }
    return replyWithProfile(ctx, { editExisting: true });
  });

  bot.action('toggle_lesson_notif', async (ctx) => {
    const uid = `tg_${ctx.from.id}`;
    const existing = userStore.getUserByTelegramId(ctx.from.id);
    const curFlags = resolveUserNotificationFlags(existing);
    const nextState = !curFlags.lessonRemindersEnabled;
    userStore.upsertUser(uid, {
      telegramId: ctx.from.id,
      lessonRemindersEnabled: nextState,
      notificationsEnabled: nextState || curFlags.nextDayRemindersEnabled
    });
    await userStore.pushToCloud([uid]).catch(() => {});
    await ctx.answerCbQuery(nextState ? 'За 15 мин до пары: включено ✅' : 'За 15 мин до пары: выключено 🔕').catch(() => {});
    if (nextState) {
      setTimeout(() => checkUpcomingLessonNotifications({ source: 'toggle_lesson_notif' }).catch(() => {}), 400);
    }
    return replyWithProfile(ctx, { editExisting: true });
  });

  bot.action('toggle_nextday_notif', async (ctx) => {
    const uid = `tg_${ctx.from.id}`;
    const existing = userStore.getUserByTelegramId(ctx.from.id);
    const curFlags = resolveUserNotificationFlags(existing);
    const nextState = !curFlags.nextDayRemindersEnabled;
    userStore.upsertUser(uid, {
      telegramId: ctx.from.id,
      nextDayRemindersEnabled: nextState,
      notificationsEnabled: curFlags.lessonRemindersEnabled || nextState
    });
    await userStore.pushToCloud([uid]).catch(() => {});
    await ctx.answerCbQuery(nextState ? 'Сводка на завтра: включена ✅' : 'Сводка на завтра: выключена 🔕').catch(() => {});
    if (nextState) {
      setTimeout(() => checkUpcomingLessonNotifications({ source: 'toggle_nextday_notif' }).catch(() => {}), 400);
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
          const schedBtnUrl = getScheduleWebAppUrl(`type=${encodeURIComponent(type)}&name=${encodeURIComponent(data.name || target)}`);
          const btnLabel = type === 'group' ? `📅 Расписание гр. ${data.name || target}` : `📅 Полное расписание`;
          const inlineButtons = [
            { text: btnLabel, type: 'webapp', value: schedBtnUrl, style: 'primary' }
          ];
          if (richHtml || schedHtml) {
            const weekInfo = subtitle ? ` · <i>${escTgHtml(subtitle)}</i>` : '';
            const html = `<blockquote><b>📅 ${escTgHtml(title)}</b>${weekInfo}</blockquote>\n\n${schedHtml}`;
            return await sendRichOrFallback(ctx, ctx.chat.id, {
              richHtml,
              html,
              plain: `📅 Расписание: ${title}`,
              inlineButtons,
              chatType
            });
          }
          const emptyMsg = `📅 <b>${escTgHtml(title)}</b>${subtitle ? ` <i>(${escTgHtml(subtitle)})</i>` : ''}\nНа выбранной неделе пар по расписанию нет.`;
          return await sendRichOrFallback(ctx, ctx.chat.id, {
            richHtml: emptyMsg,
            html: emptyMsg,
            plain: `${title}: на выбранной неделе пар по расписанию нет.`,
            inlineButtons,
            chatType
          });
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

    const dataPromise = fetchFreeRoomsCached().finally(() => {
      settled = true;
    });

    if (!targetMsgId) {
      await Promise.race([dataPromise.catch(() => null), sleepMs(180)]);
      if (!settled) {
        const loading = await replyWithRenderedTemplate(ctx, 'free_loading', { name }).catch(() => null);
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
      } else {
        await ctx.reply('⚠️ Не удалось получить список свободных аудиторий. Попробуй через несколько секунд.').catch(() => {});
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

  async function handleTelegramAiQuestion(ctx, queryText) {
    const cleanText = String(queryText || '').trim();
    if (!cleanText) return;

    let thinkingTimer = setTimeout(() => {
      ctx.sendChatAction('typing').catch(() => {});
      sendRichThinkingDraft(ctx).catch(() => {});
    }, 350);
    if (thinkingTimer && typeof thinkingTimer.unref === 'function') thinkingTimer.unref();

    try {
      if (typeof userStore.reloadIfChanged === 'function') {
        userStore.reloadIfChanged();
      }
      const u = ctx.from?.id ? userStore.getUserByTelegramId(ctx.from.id) : null;
      const history = getTelegramAiHistory(ctx.chat?.id, ctx.from?.id);
      const aiPayload = buildTelegramAiPayload({
        text: cleanText,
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
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify(aiPayload)
        });
        if (!res.ok) {
          throw new Error(`/api/ai-assistant HTTP ${res.status}`);
        }
        data = await res.json();
      }
      if (thinkingTimer) {
        clearTimeout(thinkingTimer);
        thinkingTimer = null;
      }

      if (data) {
        appendTelegramAiTurn(ctx.chat?.id, ctx.from?.id, { query: cleanText, data });
      }

      const chatType = ctx.chat?.type || 'private';
      const formatted = formatAiPayloadForTelegram(data, {
        chatType,
        registerFollowUp: (chipQ) => registerTelegramAiFollowUp(ctx.chat?.id, ctx.from?.id, chipQ)
      });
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
      const chatType = ctx.chat?.type || 'private';
      await ctx.reply(
        '⚠️ Не удалось получить ответ от ИИ\'шки прямо сейчас. Попробуй перефразировать или повторить запрос через пару секунд.',
        chatType === 'private' ? getMainReplyKeyboard(chatType) : undefined
      ).catch(() => {});
    } finally {
      if (thinkingTimer) {
        clearTimeout(thinkingTimer);
        thinkingTimer = null;
      }
    }
  }

  bot.command(['ai', 'ask'], async (ctx) => {
    const rawText = (ctx.message?.text || '').trim();
    const arg = rawText.replace(/^\/(?:ai|ask)(?:@\S+)?\s*/i, '').trim();
    if (arg) {
      return handleTelegramAiQuestion(ctx, arg);
    }

    const chatType = ctx.chat?.type || 'private';
    const exampleQuestions = [
      'Есть ли зачёты у Скворцова на следующей неделе?',
      'Какие аудитории сейчас свободны?',
      'Успею ли поесть?'
    ];
    const inlineButtons = exampleQuestions
      .map(q => {
        const chipId = registerTelegramAiFollowUp(ctx.chat?.id, ctx.from?.id, q);
        return chipId ? { text: `💬 ${q}`, type: 'callback', value: `ai_q:${chipId}` } : null;
      })
      .filter(Boolean);
    inlineButtons.push({ text: '✨ Открыть ИИ\'шку на сайте', type: 'webapp', value: getAiWebAppUrl(), style: 'primary' });

    const html = [
      '<b>✨ ИИ\'шка — умный помощник по РГРТУ</b>',
      '',
      'Можешь писать обычным сообщением в личку или через <code>/ai вопрос</code> (и по <code>@' + escTgHtml(getBotUsername()) + '</code> в групповом чате):',
      '• <b>Расписание и сессия:</b> пары, зачёты, экзамены, консультации, окна',
      '• <b>Преподаватели и кафедры:</b> кто где сейчас, кто ведёт предмет у группы',
      '• <b>Аудитории и корпус:</b> свободные сейчас, маршруты, буфет, база знаний',
      '• <b>Сброс контекста:</b> <code>/reset</code>'
    ].join('\n');
    const richHtml = [
      '<h4>✨ ИИ\'шка — умный помощник по РГРТУ</h4>',
      '<blockquote>Пиши любой вопрос прямо сюда в чат, командой <code>/ai вопрос</code> или через <code>@' + escTgHtml(getBotUsername()) + '</code> в группе.</blockquote>',
      '<ul>',
      '<li><b>Расписание и сессия:</b> зачёты, экзамены, лабы, окна, точное время</li>',
      '<li><b>Преподаватели и группы:</b> кто где сейчас, кто ведёт предмет, кафедры</li>',
      '<li><b>Навигация и справка:</b> свободные аудитории, маршруты, буфеты, база знаний</li>',
      '</ul>',
      '<footer>Для очистки памяти диалога используй /reset</footer>'
    ].join('');

    const replyKb = getMainReplyKeyboard(chatType);
    const markup = buildTelegramMarkupFromTemplateButtons(inlineButtons, replyKb, { chatType, buttonsPerRow: 1 });
    return sendRichOrFallback(ctx, ctx.chat.id, {
      richHtml,
      html,
      plain: 'ИИ\'шка готова отвечать на любые вопросы по РГРТУ. Просто напиши вопрос или нажми кнопку ниже.',
      markup,
      inlineButtons,
      chatType
    });
  });

  bot.command('reset', async (ctx) => {
    clearTelegramAiHistory(ctx.chat?.id, ctx.from?.id);
    const chatType = ctx.chat?.type || 'private';
    return ctx.reply(
      '🧹 Контекст диалога с ИИ\'шкой очищен. Можешь задать новый вопрос!',
      chatType === 'private' ? getMainReplyKeyboard(chatType) : undefined
    ).catch(() => {});
  });

  bot.action(/^ai_q:([a-z0-9_-]{4,24})$/i, async (ctx) => {
    const chipId = ctx.match[1];
    const hit = resolveTelegramAiFollowUp(chipId, ctx.chat?.id, ctx.from?.id);
    if (!hit || !hit.query) {
      await ctx.answerCbQuery('Подсказка устарела — просто напиши вопрос в чат').catch(() => {});
      return;
    }
    await ctx.answerCbQuery('Спрашиваю ИИ\'шку…').catch(() => {});
    return handleTelegramAiQuestion(ctx, hit.query);
  });

  bot.on('text', async (ctx) => {
    const text = (ctx.message?.text || '').trim();
    const chatType = ctx.chat?.type || 'private';
    const replyFrom = ctx.message?.reply_to_message?.from;
    const isReplyToBot = Boolean(
      replyFrom && replyFrom.is_bot && (!bot.botInfo?.id || replyFrom.id === bot.botInfo.id)
    );
    const parsed = extractGroupAiQuestion(text, {
      chatType,
      botUsername: getBotUsername(),
      isReplyToBot
    });
    if (!parsed.shouldRespond || !parsed.query) return;
    return handleTelegramAiQuestion(ctx, parsed.query);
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
      priority: options.priority || (options.templateId ? 'interactive' : 'background'),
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
const inFlightNotificationKeys = new Set();

async function checkUpcomingLessonNotifications() {
  if (!bot || isSendingNotificationBatch) {
    return { sentLessonCount: 0, sentNextDayCount: 0, skipped: true };
  }
  isSendingNotificationBatch = true;
  let sentLessonCount = 0;
  let sentNextDayCount = 0;
  const dirtyUserIds = new Set();
  try {
    await userStore.init().catch(() => {});
    let data = null;
    if (internalApi && typeof internalApi.getUpcomingNotifications === 'function') {
      data = await internalApi.getUpcomingNotifications({ markSent: false });
    } else {
      const res = await fetch(`${API_BASE}/api/internal/upcoming-notifications?markSent=0`, {
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) return { sentLessonCount: 0, sentNextDayCount: 0, skipped: true };
      data = await res.json();
    }
    if (!data) return { sentLessonCount: 0, sentNextDayCount: 0, skipped: false };

    // 1. Уведомления за 15 минут до начала пары
    if (Array.isArray(data.notifications) && data.notifications.length > 0 && userStore.isBotTemplateEnabled('lesson_reminder')) {
      for (const item of data.notifications) {
        if (!item.telegramId || !item.lesson) continue;
        const u = item.userId ? userStore.getUser(item.userId) : userStore.getUserByTelegramId(item.telegramId);
        if (u && !resolveUserNotificationFlags(u).lessonRemindersEnabled) continue;
        if (u && item.slotKey && Array.isArray(u.notifiedSlots)) {
          if (u.notifiedSlots.some(s => s === item.slotKey || String(s).startsWith(item.slotKey + '|'))) {
            continue;
          }
        }
        const flightKey = `${item.userId || item.telegramId}:${item.slotKey || item.lesson.time || ''}`;
        if (inFlightNotificationKeys.has(flightKey)) continue;
        inFlightNotificationKeys.add(flightKey);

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
            dirtyUserIds.add(item.userId);
          }
          sentLessonCount++;
        } catch (sendErr) {
          const errCode = Number(sendErr?.response?.error_code || sendErr?.error_code || 0);
          const errMsg = String(sendErr?.response?.description || sendErr?.message || sendErr || '');
          const isPermanentBlocked = errCode === 403 || errCode === 401
            || /(?:bot was blocked|user is deactivated|chat not found|forbidden)/i.test(errMsg);
          if (isPermanentBlocked && item.userId) {
            userStore.upsertUser(item.userId, {
              notificationsEnabled: false,
              lessonRemindersEnabled: false,
              nextDayRemindersEnabled: false,
              ...(item.slotKey ? { lastNotifiedSlot: item.slotKey } : {})
            });
            dirtyUserIds.add(item.userId);
            console.warn(`[bot/notify] Пользователь ${item.telegramId} недоступен (${errMsg}), уведомления отключены.`);
          } else {
            console.warn(`[bot/notify] Не удалось отправить уведомление ${item.telegramId}:`, sendErr.message);
          }
        } finally {
          inFlightNotificationKeys.delete(flightKey);
        }
      }
    }

    // 2. Вечерние уведомления о занятиях следующего дня
    if (Array.isArray(data.nextDayNotifications) && data.nextDayNotifications.length > 0 && userStore.isBotTemplateEnabled('next_day_reminder')) {
      for (const item of data.nextDayNotifications) {
        if (!item.telegramId || !Array.isArray(item.lessons) || !item.lessons.length) continue;
        const u = item.userId ? userStore.getUser(item.userId) : userStore.getUserByTelegramId(item.telegramId);
        if (u && !resolveUserNotificationFlags(u).nextDayRemindersEnabled) continue;
        if (u && item.slotKey && Array.isArray(u.notifiedSlots) && u.notifiedSlots.includes(item.slotKey)) {
          continue;
        }
        const flightKey = `${item.userId || item.telegramId}:${item.slotKey || item.date || ''}`;
        if (inFlightNotificationKeys.has(flightKey)) continue;
        inFlightNotificationKeys.add(flightKey);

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
            dirtyUserIds.add(item.userId);
          }
          sentNextDayCount++;
        } catch (sendErr) {
          const errCode = Number(sendErr?.response?.error_code || sendErr?.error_code || 0);
          const errMsg = String(sendErr?.response?.description || sendErr?.message || sendErr || '');
          const isPermanentBlocked = errCode === 403 || errCode === 401
            || /(?:bot was blocked|user is deactivated|chat not found|forbidden)/i.test(errMsg);
          if (isPermanentBlocked && item.userId) {
            userStore.upsertUser(item.userId, {
              notificationsEnabled: false,
              lessonRemindersEnabled: false,
              nextDayRemindersEnabled: false,
              ...(item.slotKey ? { lastNotifiedSlot: item.slotKey } : {})
            });
            dirtyUserIds.add(item.userId);
            console.warn(`[bot/next-day] Пользователь ${item.telegramId} недоступен (${errMsg}), уведомления отключены.`);
          } else {
            console.warn(`[bot/next-day] Не удалось отправить вечернее уведомление ${item.telegramId}:`, sendErr.message);
          }
        } finally {
          inFlightNotificationKeys.delete(flightKey);
        }
      }
    }

    if (dirtyUserIds.size > 0) {
      await userStore.pushToCloud(Array.from(dirtyUserIds)).catch(() => {});
    }
    return { sentLessonCount, sentNextDayCount, skipped: false };
  } catch (e) {
    if (e && e.name !== 'AbortError' && !String(e.message || '').includes('aborted')) {
      console.warn('[bot/notify]', e.message || e);
    }
    return { sentLessonCount, sentNextDayCount, skipped: false, error: e.message };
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
  if (BOT_DISABLED) {
    console.log('[bot] Запуск Telegram-бота отключён (DISABLE_BOT=1). Боевой бот в проде не затрагивается.');
    return;
  }
  if (!bot || botLaunched) return;
  botLaunched = true;
  pollStopRequested = false;

  userStore.init().catch(() => {});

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

    await withPromiseTimeout(() => bot.telegram.deleteWebhook({ drop_pending_updates: false }), 5000, 'deleteWebhook')
      .catch(() => {});

    withPromiseTimeout(() => bot.telegram.setMyCommands([
      { command: 'start', description: 'Главное меню' },
      { command: 'ai', description: 'Спросить ИИ\'шку (любой вопрос)' },
      { command: 'my', description: 'Мой профиль и уведомления' },
      { command: 'map', description: 'Интерактивная карта' },
      { command: 'schedule', description: 'Расписание занятий' },
      { command: 'free', description: 'Свободные аудитории' },
      { command: 'reset', description: 'Очистить память диалога с ИИ\'шкой' },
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

  if (require.main === module && !botShutdownHookRegistered) {
    botShutdownHookRegistered = true;
    const standaloneExit = (sig) => {
      stopBot(sig);
      try { userStore.flushSync(); } catch (e) {}
      process.exit(0);
    };
    process.once('SIGINT', () => standaloneExit('SIGINT'));
    process.once('SIGTERM', () => standaloneExit('SIGTERM'));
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
  registerTelegramAiFollowUp,
  resolveTelegramAiFollowUp,
  extractGroupAiQuestion,
  buildTelegramAiPayload,
  sendRichOrFallback,
  editRichOrFallback,
  editMessageWithRenderedTemplate,
  registerTestMessageTemplate,
  getTestMessageTemplate,
  buildLessonReminderVariables,
  buildNextDayReminderVariables,
  checkUpcomingLessonNotifications,
  isBotRunning: () => Boolean(bot && botLaunched),
  sendPngToTelegramUser,
  sendAdminTelegramMessage
};
