const {
  renderTelegramMarkdownToHtml,
  renderTelegramMarkdownToRichHtml,
  renderTelegramPlainText
} = require('../../js/user-store.js');

const TELEGRAM_API_TIMEOUT_MS = 9000;
const MIN_TELEGRAM_SEND_INTERVAL_MS = 34;
const TEST_MESSAGE_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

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

function getTelegramCaller(ctxOrTelegram) {
  if (!ctxOrTelegram) return null;
  if (typeof ctxOrTelegram.callApi === 'function') return ctxOrTelegram;
  if (ctxOrTelegram.telegram && typeof ctxOrTelegram.telegram.callApi === 'function') {
    return ctxOrTelegram.telegram;
  }
  return null;
}

function sleepMs(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

function isPermanentTelegramDeliveryError(err) {
  const code = Number(err?.response?.error_code || err?.error_code || 0);
  const desc = getTelegramErrorDescription(err);
  return code === 403 || code === 401
    || /(?:bot was blocked|user is deactivated|chat not found|have no rights to send|forbidden)/i.test(desc);
}

function flattenNestedBlockquotes(html) {
  let depth = 0;
  return String(html || '').replace(/<(\/?)blockquote(?:\s[^>]*)?>/gi, (match, closing) => {
    if (!closing) {
      depth += 1;
      return depth === 1 ? '<blockquote>' : '<br>';
    }
    if (depth <= 0) return '';
    depth -= 1;
    return depth === 0 ? '</blockquote>' : '';
  });
}

function buildSafeSimpleRichHtml(richHtml) {
  let s = sanitizeTelegramRichHtml(richHtml);
  if (!s) return '';
  s = s
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '<p><b>$1</b></p>')
    .replace(/<mark>([\s\S]*?)<\/mark>/gi, '<code>$1</code>')
    .replace(/<footer>([\s\S]*?)<\/footer>/gi, '<p><i>$1</i></p>')
    .replace(/<aside>([\s\S]*?)<\/aside>/gi, '<blockquote>$1</blockquote>')
    .replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, tbl) => {
      const rowLines = [];
      for (const rm of tbl.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
        if (/<th\b/i.test(rm[1])) continue;
        const cells = [...rm[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1].trim()).filter(Boolean);
        if (cells.length) rowLines.push(`• ${cells.join(' — ')}`);
      }
      return rowLines.length ? `<blockquote>${rowLines.join('<br>')}</blockquote>` : '';
    })
    .replace(/<details(?:\s+open)?>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi, (_, sum, body) => {
      const flatBody = String(body || '').replace(/<\/?blockquote[^>]*>/gi, '');
      return `<blockquote><b>${sum}</b><br>${flatBody}</blockquote>`;
    });
  s = flattenNestedBlockquotes(s)
    .replace(/<tg-button-row[^>]*>[\s\S]*?<\/tg-button-row>/gi, '')
    .replace(/(<br>\s*){3,}/gi, '<br><br>');
  return sanitizeTelegramRichHtml(s);
}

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

function createBotRichRenderer({
  Markup,
  userStore,
  getWebAppUrl,
  getScheduleWebAppUrl,
  getProfileWebAppUrl,
  getFreeRoomsWebAppUrl,
  getAiWebAppUrl
}) {
  let lastTelegramSendAt = 0;
  const interactiveWaitQueue = [];
  const backgroundWaitQueue = [];
  let queueDraining = false;

  const testMessageTemplateCache = new Map();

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

  function sanitizeWebAppTargetUrl(rawUrl, btnText = '') {
    let val = String(rawUrl || '').trim();
    const canonical = getWebAppUrl();
    if (!val) val = canonical;
    if (/https?:\/\/ais-(?:pre|dev)-[^/\s]+\.run\.app\/?/i.test(val)) {
      val = val.replace(/https?:\/\/ais-(?:pre|dev)-[^/\s]+\.run\.app\/?/i, canonical);
    }
    if (!/^(?:https?:\/\/|tg:\/\/)/i.test(val)) {
      val = `${canonical}${val.replace(/^\/+/, '')}`;
    }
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
        let embeddedApplied = false;
        const btnRowHtml = buildRichButtonRowsHtml(inlineButtons, { chatType, buttonsPerRow });
        if (btnRowHtml && effectiveRichHtml.length + btnRowHtml.length <= 32000) {
          effectiveRichHtml = `${effectiveRichHtml}${btnRowHtml}`;
          embeddedApplied = true;
        }
        if (!embeddedApplied && !richReplyMarkup && inlineMarkup.reply_markup) {
          richReplyMarkup = inlineMarkup.reply_markup;
        }
      } else if (inlineMarkup.reply_markup) {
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
        if (isPermanentTelegramDeliveryError(richErr)) throw richErr;
        let lastErr = richErr;
        const retryAfter = getRetryAfterSeconds(richErr);
        if (retryAfter) {
          await sleepMs((retryAfter + 1) * 1000);
          try {
            return await attemptRich(richParams);
          } catch (retryErr) {
            if (isPermanentTelegramDeliveryError(retryErr)) throw retryErr;
            lastErr = retryErr;
          }
        }

        const errDesc = getTelegramErrorDescription(lastErr);
        console.warn('[bot/rich] sendRichMessage ошибка:', errDesc);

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
            if (isPermanentTelegramDeliveryError(styleRetryErr)) throw styleRetryErr;
            lastErr = styleRetryErr;
            if (/style|button|reply_markup|keyboard/i.test(getTelegramErrorDescription(styleRetryErr))) {
              activeMarkup = plainStyledMarkup;
            }
          }
        }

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
              if (isPermanentTelegramDeliveryError(simpleErr)) throw simpleErr;
              console.warn('[bot/rich] Упрощённый sendRichMessage не прошёл, откат на sendMessage:', getTelegramErrorDescription(simpleErr));
            }
          }
        }
      }
    }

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
        if (isPermanentTelegramDeliveryError(htmlErr)) throw htmlErr;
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
            if (isPermanentTelegramDeliveryError(htmlRetryErr)) throw htmlRetryErr;
            console.warn('[bot/rich] Повтор sendMessage HTML без style не удался:', getTelegramErrorDescription(htmlRetryErr));
          }
        }
      }
    }

    const fallbackPlain = String(plain || fallbackHtml.replace(/<[^>]+>/g, '') || 'Готово').slice(0, 4090);
    try {
      await paceTelegramSend(priority);
      return await withPromiseTimeout(
        () => telegram.sendMessage(chatId, fallbackPlain, safeFallbackMarkup),
        TELEGRAM_API_TIMEOUT_MS,
        'sendMessage'
      );
    } catch (plainErr) {
      if (isPermanentTelegramDeliveryError(plainErr)) throw plainErr;
      console.warn('[bot/rich] Финальный plain fallback без клавиатуры:', getTelegramErrorDescription(plainErr));
      await paceTelegramSend(priority);
      return await withPromiseTimeout(
        () => telegram.sendMessage(chatId, fallbackPlain),
        TELEGRAM_API_TIMEOUT_MS,
        'sendMessage'
      );
    }
  }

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

  return {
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
  };
}

module.exports = {
  TELEGRAM_API_TIMEOUT_MS,
  escTgHtml,
  sleepMs,
  getRetryAfterSeconds,
  getTelegramErrorDescription,
  withPromiseTimeout,
  callTelegramApiSafe,
  createBotRichRenderer
};
