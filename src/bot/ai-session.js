const crypto = require('crypto');

const TELEGRAM_AI_CONTEXT_TTL_MS = 10 * 60 * 1000;
const TELEGRAM_AI_MAX_HISTORY = 12;
const TELEGRAM_AI_MAX_SESSIONS = 2000;
const telegramAiSessions = new Map();

const TELEGRAM_AI_FOLLOWUP_TTL_MS = 30 * 60 * 1000;
const TELEGRAM_AI_FOLLOWUP_MAX = 1500;
const telegramAiFollowUps = new Map();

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

function registerTelegramAiFollowUp(chatId, userId, queryText, nowMs = Date.now()) {
  const cleanQuery = String(queryText || '').trim().slice(0, 300);
  if (!cleanQuery) return null;
  const id = crypto.randomBytes(5).toString('hex');
  if (telegramAiFollowUps.size >= TELEGRAM_AI_FOLLOWUP_MAX) {
    for (const [k, v] of telegramAiFollowUps.entries()) {
      if (nowMs - v.createdAt > TELEGRAM_AI_FOLLOWUP_TTL_MS) {
        telegramAiFollowUps.delete(k);
      }
    }
    while (telegramAiFollowUps.size >= TELEGRAM_AI_FOLLOWUP_MAX) {
      const oldest = telegramAiFollowUps.keys().next().value;
      if (!oldest) break;
      telegramAiFollowUps.delete(oldest);
    }
  }
  telegramAiFollowUps.set(id, {
    chatId: chatId != null ? String(chatId) : '',
    userId: userId != null ? String(userId) : '',
    query: cleanQuery,
    createdAt: nowMs
  });
  return id;
}

function resolveTelegramAiFollowUp(id, chatId, userId, nowMs = Date.now()) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;
  const entry = telegramAiFollowUps.get(cleanId);
  if (!entry) return null;
  if (nowMs - entry.createdAt > TELEGRAM_AI_FOLLOWUP_TTL_MS) {
    telegramAiFollowUps.delete(cleanId);
    return null;
  }
  const reqChat = chatId != null ? String(chatId) : '';
  if (entry.chatId && reqChat && entry.chatId !== reqChat) {
    return null;
  }
  return {
    query: entry.query,
    userId: entry.userId
  };
}

function extractGroupAiQuestion(text, {
  chatType = 'private',
  botUsername = 'radikmap_bot',
  isReplyToBot = false
} = {}) {
  const raw = String(text || '').trim();
  if (!raw || raw.startsWith('/')) {
    return { shouldRespond: false, query: '' };
  }
  if (!chatType || chatType === 'private') {
    return { shouldRespond: true, query: raw };
  }

  const cleanBot = String(botUsername || 'radikmap_bot').replace(/^@/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mentionRx = new RegExp(`@${cleanBot}\\b`, 'i');
  const nameCallRx = /^(?:ии['’]?шка|иишка|бот)\s*[,:!?—-]?\s*/i;

  const hasMention = mentionRx.test(raw);
  const hasNameCall = nameCallRx.test(raw);

  if (!isReplyToBot && !hasMention && !hasNameCall) {
    return { shouldRespond: false, query: '' };
  }

  const cleaned = raw
    .replace(new RegExp(`@${cleanBot}\\b[,:!?\\s]*`, 'gi'), ' ')
    .replace(/^(?:ии['’]?шка|иишка|бот)\s*[,:!?—-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { shouldRespond: false, query: '' };
  }
  return { shouldRespond: true, query: cleaned };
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

module.exports = {
  getTelegramAiSessionKey,
  getTelegramAiHistory,
  appendTelegramAiTurn,
  clearTelegramAiHistory,
  registerTelegramAiFollowUp,
  resolveTelegramAiFollowUp,
  extractGroupAiQuestion,
  buildTelegramAiPayload
};
