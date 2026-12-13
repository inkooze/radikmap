const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, getEditorPassword, getValidEditorToken, isEditorAuthorized } = require('../config.js');
const { readBody, sendJsonCompressed } = require('../http-utils.js');
const { resolveUserNotificationFlags, formatNotificationStatusLabels } = require('../../../js/user-store.js');

const editorAuthAttempts = new Map();
const EDITOR_AUTH_WINDOW_MS = 15 * 60 * 1000;
const EDITOR_AUTH_MAX_ATTEMPTS = 12;

function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req?.socket?.remoteAddress || 'local';
}

function createAdminRoutes({ campusData, scheduleService, userStore, aiOrchestrator, getBotModule }) {
  return async function handleAdminRoutes(req, res, url) {
    // --- API: авторизация в редакторе графа ---
    if (url.pathname === '/api/editor/auth' && req.method === 'POST') {
      try {
        const ip = getClientIp(req);
        const now = Date.now();
        const recent = (editorAuthAttempts.get(ip) || []).filter(ts => now - ts < EDITOR_AUTH_WINDOW_MS);
        if (recent.length >= EDITOR_AUTH_MAX_ATTEMPTS) {
          sendJsonCompressed(req, res, 429, { ok: false, error: 'Слишком много попыток входа. Попробуйте позже.' });
          return true;
        }
        const body = await readBody(req, 32 * 1024);
        const { password = '' } = JSON.parse(body || '{}');
        const expected = getEditorPassword();
        const given = String(password || '').trim();
        const bufGiven = Buffer.from(given, 'utf8');
        const bufExpected = Buffer.from(expected, 'utf8');
        const isMatch = bufGiven.length === bufExpected.length &&
          crypto.timingSafeEqual(bufGiven, bufExpected);
        if (!isMatch) {
          recent.push(now);
          editorAuthAttempts.set(ip, recent);
          if (editorAuthAttempts.size > 500) {
            const firstIp = editorAuthAttempts.keys().next().value;
            if (firstIp) editorAuthAttempts.delete(firstIp);
          }
          sendJsonCompressed(req, res, 401, { ok: false, error: 'Неверный пароль администратора' });
          return true;
        }
        editorAuthAttempts.delete(ip);
        sendJsonCompressed(req, res, 200, { ok: true, token: getValidEditorToken() });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    if (url.pathname === '/api/editor/check' && req.method === 'GET') {
      const authorized = isEditorAuthorized(req);
      sendJsonCompressed(req, res, authorized ? 200 : 401, { ok: authorized });
      return true;
    }

    // --- API: Админ-панель управления базой данных, пользователями, ботом, аудиториями и кэшем ---
    if (url.pathname.startsWith('/api/admin/')) {
      if (!isEditorAuthorized(req)) {
        sendJsonCompressed(req, res, 401, { ok: false, error: 'Требуется авторизация администратора' });
        return true;
      }

      await userStore.init().catch(() => {});
      const roomsMeta = campusData.getRoomsMeta();
      const scheduleCache = scheduleService.getScheduleCache();
      const entityScheduleCache = scheduleService.getEntityScheduleCache();
      const cacheStatus = scheduleService.getCacheStatus();
      const scheduleIndex = scheduleService.getScheduleIndex();

      if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
        userStore.cleanupExpired();
        const usersList = Object.values(userStore.data.users || {})
          .filter(Boolean)
          .map(u => {
            const flags = resolveUserNotificationFlags(u);
            return {
              id: u.id,
              telegramId: u.telegramId || null,
              firstName: u.firstName || '',
              username: u.username || '',
              role: u.role || 'student',
              targetName: u.targetName || '',
              notificationsEnabled: flags.notificationsEnabled,
              lessonRemindersEnabled: flags.lessonRemindersEnabled,
              nextDayRemindersEnabled: flags.nextDayRemindersEnabled,
              theme: u.theme || 'system',
              favorites: Array.isArray(u.favorites) ? u.favorites : [],
              recentViews: u.recentViews && typeof u.recentViews === 'object' ? u.recentViews : {},
              lastNotifiedSlot: u.lastNotifiedSlot || null,
              notifiedSlots: Array.isArray(u.notifiedSlots) ? u.notifiedSlots : [],
              lessonNotes: (u.lessonNotes && typeof u.lessonNotes === 'object') ? u.lessonNotes : {},
              localMarkers: Array.isArray(u.localMarkers) ? u.localMarkers : [],
              createdAt: u.createdAt || null,
              updatedAt: u.updatedAt || null,
              isTelegramLinked: Boolean(u.telegramId || u.username)
            };
          })
          .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

        const authSessionsList = Object.entries(userStore.data.authSessions || {}).map(([token, info]) => ({
          token,
          status: info.status || 'pending',
          userId: info.userId || null,
          expiresAt: info.expiresAt || 0
        }));

        const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
        const modData = userStore.getModerationData();

        sendJsonCompressed(req, res, 200, {
          ok: true,
          users: usersList,
          authSessions: authSessionsList,
          botTemplates: userStore.getBotTemplatesCatalog(),
          botConfig: userStore.getBotConfig(),
          moderation: modData,
          mapMarkers: modData.markers,
          roomReviews: modData.reviews,
          descriptionSuggestions: modData.descriptions,
          gpsConfig: userStore.getGpsConfig(),
          knowledgeBase: userStore.getKnowledgeBase(),
          cloud: userStore.getCloudStatus(),
          bot: {
            configured: Boolean((process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim()),
            username: typeof botMod.getBotUsername === 'function' ? botMod.getBotUsername() : ''
          },
          cache: {
            ready: cacheStatus.ready,
            warming: cacheStatus.warming,
            progress: cacheStatus.progress,
            lastUpdate: cacheStatus.lastUpdate,
            roomsCachedCount: Object.keys(scheduleCache || {}).length,
            entityCachedCount: Object.keys(entityScheduleCache || {}).length,
            groupsCount: scheduleIndex.groups.size,
            lecturersCount: scheduleIndex.lecturers.size,
            departmentsCount: Object.keys(scheduleIndex.departmentRoomsIndex || {}).length,
            availableWeeks: scheduleService.getFormattedAvailableWeeks(),
            defaultWeek: scheduleService.getDefaultWeekValue(),
            moscowClock: scheduleService.getMoscowClockNow()
          },
          roomsCount: Object.keys(roomsMeta || {}).length
        });
        return true;
      }

      if (url.pathname === '/api/admin/bot/templates' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const mode = String(body.mode || 'save').trim();
          const templateId = String(body.templateId || '').trim();

          if (mode === 'save-config') {
            const botConfig = userStore.saveBotConfig(body.botConfig || {});
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              botConfig,
              botTemplates: userStore.getBotTemplatesCatalog()
            });
            return true;
          }

          if (mode === 'save') {
            const updatedTpl = userStore.saveBotTemplate(templateId, body.text, {
              enabled: body.enabled,
              buttons: body.buttons,
              buttonMode: body.buttonMode,
              buttonsPerRow: body.buttonsPerRow,
              customVars: body.customVars
            });
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              template: updatedTpl,
              botTemplates: userStore.getBotTemplatesCatalog()
            });
            return true;
          }

          if (mode === 'toggle-enabled') {
            const updatedTpl = userStore.saveBotTemplate(templateId, null, {
              enabled: Boolean(body.enabled)
            });
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              template: updatedTpl,
              botTemplates: userStore.getBotTemplatesCatalog()
            });
            return true;
          }

          if (mode === 'reset') {
            const updatedTpl = userStore.resetBotTemplate(templateId);
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              template: updatedTpl,
              botTemplates: userStore.getBotTemplatesCatalog()
            });
            return true;
          }

          if (mode === 'reset-all') {
            const catalog = userStore.resetAllBotTemplates();
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              botTemplates: catalog
            });
            return true;
          }

          if (mode === 'test-send') {
            const { sendAdminTelegramMessage } = typeof getBotModule === 'function' ? getBotModule() : {};
            if (typeof sendAdminTelegramMessage !== 'function') {
              throw new Error('Модуль Telegram-бота недоступен');
            }
            const catalog = userStore.getBotTemplatesCatalog();
            const tplMeta = catalog.find(t => t.id === templateId);
            if (!tplMeta) throw new Error('Шаблон не найден');

            const botCfg = userStore.getBotConfig();
            const defaultRomanTgId = Number(botCfg && botCfg.testRecipientTgId) || 1252333122;
            const requestedUserId = String(body.userId || '').trim();
            const requestedTgId = Number(body.telegramId) || (requestedUserId === 'roman' || requestedUserId === 'tg_1252333122' || !requestedUserId ? defaultRomanTgId : 0);

            const u = (requestedUserId && requestedUserId !== 'roman' && userStore.getUser(requestedUserId))
              || (requestedTgId && userStore.getUserByTelegramId(requestedTgId))
              || userStore.getUser('tg_1252333122')
              || Object.values(userStore.data.users || {}).find(x => x && x.telegramId)
              || null;
            const tgId = Number(body.telegramId) || (u && Number(u.telegramId)) || defaultRomanTgId;
            if (!tgId) {
              throw new Error('Выберите получателя с Telegram ID во вкладке «Telegram-бот»');
            }

            const baseWebApp = String((botCfg && botCfg.webappUrl) || 'https://radikmap.ai.studio/').replace(/\/?$/, '/');
            const notifLabels = formatNotificationStatusLabels(u);
            const sampleVars = {
              webappUrl: baseWebApp,
              profileUrl: `${baseWebApp}?view=profile`,
              scheduleUrl: `${baseWebApp}?view=schedule`,
              freeUrl: `${baseWebApp}?view=free`,
              roomUrl: `${baseWebApp}?room=322`,
              name: (u && u.firstName) || (tgId === 1252333122 ? 'Роман' : 'Студент'),
              username: (u && u.username) || (tgId === 1252333122 ? 'r0mchik22' : ''),
              role: u && u.role === 'lecturer' ? 'Преподаватель' : 'Студент',
              target: (u && u.targetName) || '546М',
              notifStatus: notifLabels.notifStatus,
              lessonNotifStatus: notifLabels.lessonNotifStatus,
              nextDayNotifStatus: notifLabels.nextDayNotifStatus
            };
            for (const v of (tplMeta.variables || [])) {
              if (v && v.key && v.sample !== undefined) {
                sampleVars[v.key] = v.sample;
              }
            }
            if (u) {
              if (u.firstName) sampleVars.name = u.firstName;
              if (u.username) sampleVars.username = u.username;
              sampleVars.role = u.role === 'lecturer' ? 'Преподаватель' : 'Студент';
              if (u.targetName) {
                sampleVars.target = u.targetName;
                const eType = u.role === 'lecturer' ? 'lecturer' : 'group';
                sampleVars.scheduleUrl = `${baseWebApp}?view=schedule&type=${encodeURIComponent(eType)}&name=${encodeURIComponent(u.targetName)}`;
              }
              sampleVars.notifStatus = notifLabels.notifStatus;
              sampleVars.lessonNotifStatus = notifLabels.lessonNotifStatus;
              sampleVars.nextDayNotifStatus = notifLabels.nextDayNotifStatus;
            }
            const customOverrides = (body.customVars && typeof body.customVars === 'object')
              ? body.customVars
              : (tplMeta.customVars && typeof tplMeta.customVars === 'object' ? tplMeta.customVars : {});
            for (const [k, val] of Object.entries(customOverrides)) {
              if (val !== undefined && val !== null && String(val).trim() !== '') {
                sampleVars[k] = String(val);
              }
            }

            const rawToTest = typeof body.text === 'string' && body.text.trim() ? body.text : tplMeta.text;
            const buttonsToTest = Array.isArray(body.buttons) ? body.buttons : tplMeta.buttons;
            const sendOptions = {
              templateId,
              customVars: customOverrides,
              buttonMode: body.buttonMode || tplMeta.buttonMode || 'inline',
              buttonsPerRow: Number(body.buttonsPerRow || tplMeta.buttonsPerRow) === 2 ? 2 : 1
            };
            const result = await sendAdminTelegramMessage(tgId, rawToTest, sampleVars, buttonsToTest, sendOptions);
            sendJsonCompressed(req, res, result.ok ? 200 : 400, {
              ...result,
              telegramId: tgId,
              recipientName: (u && u.firstName) || (tgId === 1252333122 ? 'Роман' : `ID ${tgId}`)
            });
            return true;
          }

          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с шаблонами' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/user/save' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          let userId = String(body.userId || body.id || '').trim();
          const tgIdNum = body.telegramId ? Number(body.telegramId) : null;
          if (!userId && tgIdNum) {
            userId = `tg_${tgIdNum}`;
          }
          if (!userId) {
            sendJsonCompressed(req, res, 400, { ok: false, error: 'Укажите ID пользователя или Telegram ID' });
            return true;
          }
          const hasLessonArg = body.lessonRemindersEnabled !== undefined;
          const hasNextDayArg = body.nextDayRemindersEnabled !== undefined;
          const patch = {
            telegramId: tgIdNum,
            firstName: body.firstName !== undefined ? String(body.firstName).trim() : undefined,
            username: body.username !== undefined ? String(body.username).replace(/^@/, '').trim() : undefined,
            clearEmptyProfileFields: body.firstName === '' || body.username === '',
            role: body.role !== undefined ? (body.role === 'lecturer' ? 'lecturer' : 'student') : undefined,
            targetName: body.targetName !== undefined ? String(body.targetName).trim() : undefined,
            explicitClear: body.targetName === '',
            notificationsEnabled: body.notificationsEnabled !== undefined ? Boolean(body.notificationsEnabled) : undefined,
            lessonRemindersEnabled: hasLessonArg ? Boolean(body.lessonRemindersEnabled) : (hasNextDayArg ? undefined : (body.notificationsEnabled !== undefined ? Boolean(body.notificationsEnabled) : undefined)),
            nextDayRemindersEnabled: hasNextDayArg ? Boolean(body.nextDayRemindersEnabled) : (hasLessonArg ? undefined : (body.notificationsEnabled !== undefined ? Boolean(body.notificationsEnabled) : undefined)),
            theme: body.theme !== undefined
              ? ((body.theme === 'dark' || body.theme === 'light' || body.theme === 'system') ? body.theme : 'system')
              : undefined,
            favorites: Array.isArray(body.favorites) ? body.favorites : undefined,
            recentViews: (body.recentViews && typeof body.recentViews === 'object' && !Array.isArray(body.recentViews)) ? body.recentViews : undefined,
            resetNotifiedSlots: Boolean(body.resetNotifiedSlots)
          };
          userStore.upsertUser(userId, patch);
          await userStore.pushToCloud([userId]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, user: userStore.data.users[userId] });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/user/delete' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const userId = String(body.userId || body.id || '').trim();
          if (!userId) {
            sendJsonCompressed(req, res, 400, { ok: false, error: 'Не указан userId' });
            return true;
          }
          await userStore.deleteUser(userId);
          sendJsonCompressed(req, res, 200, { ok: true, deletedId: userId });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/auth/action' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const action = String(body.action || '').trim();
          if (action === 'delete-session') {
            userStore.deleteAuthSession(body.token);
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true });
            return true;
          }
          if (action === 'clear-sessions') {
            userStore.clearAuthSessions();
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true });
            return true;
          }
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/cloud/sync' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const mode = String(body.mode || 'push').trim();
          if (mode === 'push') {
            const ok = await userStore.pushToCloud(Object.keys(userStore.data.users || {}));
            sendJsonCompressed(req, res, 200, {
              ok,
              cloud: userStore.getCloudStatus(),
              usersCount: Object.keys(userStore.data.users || {}).length
            });
            return true;
          }
          if (mode === 'pull') {
            const ok = await userStore.pullFromCloud(false);
            sendJsonCompressed(req, res, 200, {
              ok,
              cloud: userStore.getCloudStatus(),
              usersCount: Object.keys(userStore.data.users || {}).length
            });
            return true;
          }
          if (mode === 'import') {
            const importedCount = await userStore.importBackupData(body.backupData || {}, Boolean(body.replaceAll));
            sendJsonCompressed(req, res, 200, {
              ok: true,
              importedCount,
              cloud: userStore.getCloudStatus(),
              usersCount: Object.keys(userStore.data.users || {}).length
            });
            return true;
          }
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестный режим синхронизации' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/bot/send' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const mode = String(body.mode || 'direct').trim();
          const {
            sendAdminTelegramMessage,
            checkUpcomingLessonNotifications,
            buildLessonReminderVariables
          } = typeof getBotModule === 'function' ? getBotModule() : {};

          if (mode === 'run-check-now') {
            if (typeof checkUpcomingLessonNotifications === 'function') {
              await checkUpcomingLessonNotifications();
            }
            sendJsonCompressed(req, res, 200, {
              ok: true,
              candidatesCount: userStore.getUsersForNotifications().length
            });
            return true;
          }

          if (mode === 'test-lesson') {
            const userId = String(body.userId || '').trim();
            const u = userStore.getUser(userId) || (body.telegramId ? userStore.getUserByTelegramId(body.telegramId) : null);
            const tgId = (u && u.telegramId) || Number(body.telegramId) || null;
            if (!tgId) {
              sendJsonCompressed(req, res, 400, { ok: false, error: 'У пользователя не привязан числовой Telegram ID' });
              return true;
            }

            const role = (u && u.role) || 'student';
            const targetName = String((u && u.targetName) || body.targetName || '546М').trim();
            let sampleLesson = null;
            let sampleDayName = '';

            if (targetName) {
              const entityType = role === 'lecturer' ? 'lecturer' : 'group';
              const entityObj = entityType === 'lecturer'
                ? (scheduleIndex.lecturers.get(targetName) || scheduleService.findMatchingLecturers(targetName)[0] || null)
                : (scheduleIndex.groups.get(targetName.toUpperCase()) || scheduleIndex.groups.get(targetName) || null);
              if (entityObj) {
                const sched = await scheduleService.fetchCompleteEntitySchedule(entityType, entityObj).catch(() => null);
                if (sched && Array.isArray(sched.days)) {
                  const { todayISO } = scheduleService.getMoscowClockNow();
                  const dayWithLessons = sched.days.find(d => d.date >= todayISO && d.lessons && d.lessons.length > 0)
                    || sched.days.find(d => d.lessons && d.lessons.length > 0);
                  if (dayWithLessons && dayWithLessons.lessons.length > 0) {
                    sampleLesson = dayWithLessons.lessons[0];
                    sampleDayName = dayWithLessons.dayName || '';
                  }
                }
              }
            }

            if (!sampleLesson) {
              sampleLesson = {
                time: '09:55–11:30',
                type: 'Лек.',
                subject: 'Интеллектуальные информационные системы',
                subgroup: '',
                roomShort: '337',
                floor: 3,
                group: role === 'lecturer' ? '546М' : targetName,
                lecturer: role === 'lecturer' ? targetName : 'проф. Скворцов С.В.'
              };
            }

            const dayNote = sampleDayName ? ` (${sampleDayName})` : '';
            const vars = buildLessonReminderVariables({
              minutesLeft: 15,
              dayNote,
              role,
              firstName: (u && u.firstName) || 'друг',
              targetName,
              lesson: sampleLesson
            });

            const rawTemplate = userStore.getBotTemplateRaw('lesson_reminder');
            const templateButtons = userStore.getBotTemplateButtons('lesson_reminder');
            const result = await sendAdminTelegramMessage(tgId, rawTemplate, vars, templateButtons);
            sendJsonCompressed(req, res, result.ok ? 200 : 400, {
              ...result,
              previewText: result.renderedText || rawTemplate
            });
            return true;
          }

          if (mode === 'direct') {
            const tgId = Number(body.telegramId);
            const text = String(body.text || '').trim();
            const u = userStore.getUserByTelegramId(tgId);
            const nl = formatNotificationStatusLabels(u);
            const userVars = {
              name: (u && u.firstName) || 'друг',
              username: (u && u.username) || '',
              role: u && u.role === 'lecturer' ? 'Преподаватель' : 'Студент',
              target: (u && u.targetName) || 'не выбрано',
              notifStatus: nl.notifStatus,
              lessonNotifStatus: nl.lessonNotifStatus,
              nextDayNotifStatus: nl.nextDayNotifStatus
            };
            const result = await sendAdminTelegramMessage(tgId, text, userVars);
            sendJsonCompressed(req, res, result.ok ? 200 : 400, result);
            return true;
          }

          if (mode === 'broadcast') {
            const text = String(body.text || '').trim();
            const audience = String(body.audience || 'all').trim();
            const groupFilter = String(body.groupName || '').trim().toUpperCase();
            if (!text) {
              sendJsonCompressed(req, res, 400, { ok: false, error: 'Введите текст рассылки' });
              return true;
            }

            const allLinked = Object.values(userStore.data.users || {}).filter(u => u && u.telegramId);
            const recipients = allLinked.filter(u => {
              if (audience === 'student') return (u.role || 'student') === 'student';
              if (audience === 'lecturer') return u.role === 'lecturer';
              if (audience === 'group') return String(u.targetName || '').trim().toUpperCase() === groupFilter;
              return true;
            });

            let sentCount = 0;
            let failedCount = 0;
            const errors = [];

            for (const rec of recipients) {
              const nl = formatNotificationStatusLabels(rec);
              const userVars = {
                name: rec.firstName || 'друг',
                username: rec.username || '',
                role: rec.role === 'lecturer' ? 'Преподаватель' : 'Студент',
                target: rec.targetName || 'не выбрано',
                notifStatus: nl.notifStatus,
                lessonNotifStatus: nl.lessonNotifStatus,
                nextDayNotifStatus: nl.nextDayNotifStatus
              };
              const r = await sendAdminTelegramMessage(rec.telegramId, text, userVars);
              if (r.ok) sentCount++;
              else {
                failedCount++;
                errors.push({ telegramId: rec.telegramId, error: r.error });
              }
            }

            sendJsonCompressed(req, res, 200, {
              ok: true,
              totalRecipients: recipients.length,
              sentCount,
              failedCount,
              errors: errors.slice(0, 10)
            });
            return true;
          }

          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестный режим отправки' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/rooms' && req.method === 'GET') {
        sendJsonCompressed(req, res, 200, {
          ok: true,
          rooms: roomsMeta,
          svgRoomUsage: campusData.getSvgRoomUsage()
        });
        return true;
      }

      if (url.pathname === '/api/admin/rooms/save' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const summary = campusData.saveAdminRoomChange(body);
          scheduleService.rebuildScheduleIndex();
          if (aiOrchestrator && typeof aiOrchestrator.invalidateGraphCaches === 'function') {
            aiOrchestrator.invalidateGraphCaches();
          }
          sendJsonCompressed(req, res, 200, { ok: true, ...summary });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/cache/action' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const action = String(body.action || '').trim();
          if (action === 'warmup-rooms') {
            scheduleService.warmUpCache().catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, status: scheduleService.getCacheStatus() });
            return true;
          }
          if (action === 'clear-entities') {
            scheduleService.clearEntityScheduleCache();
            sendJsonCompressed(req, res, 200, { ok: true, entityCachedCount: 0 });
            return true;
          }
          if (action === 'rebuild-index') {
            scheduleService.rebuildScheduleIndex();
            const idx = scheduleService.getScheduleIndex();
            sendJsonCompressed(req, res, 200, {
              ok: true,
              groupsCount: idx.groups.size,
              lecturersCount: idx.lecturers.size
            });
            return true;
          }
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с кэшем' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/moderation/action' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const category = String(body.category || body.itemType || '').trim();
          const action = String(body.action || '').trim();
          const id = String(body.id || '').trim();

          if (category === 'marker') {
            if (action === 'create') {
              const marker = userStore.addCommunityMarker({
                ...body.marker,
                status: 'approved',
                authorName: 'Администратор'
              });
              await userStore.pushToCloud([]).catch(() => {});
              sendJsonCompressed(req, res, 200, { ok: true, marker, moderation: userStore.getModerationData() });
              return true;
            }
            if (action === 'delete') {
              userStore.deleteCommunityMarker(id);
              await userStore.pushToCloud([]).catch(() => {});
              sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
              return true;
            }
            const status = action === 'approve' ? 'approved' : 'rejected';
            const updated = userStore.moderateCommunityMarker(id, status, body.patch || {});
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, item: updated, moderation: userStore.getModerationData() });
            return true;
          }

          if (category === 'review') {
            if (action === 'delete') {
              userStore.deleteRoomReview(id);
              await userStore.pushToCloud([]).catch(() => {});
              sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
              return true;
            }
            const status = action === 'approve' ? 'approved' : 'rejected';
            const updated = userStore.moderateRoomReview(id, status, body.patch || {});
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, { ok: true, item: updated, moderation: userStore.getModerationData() });
            return true;
          }

          if (category === 'description') {
            if (action === 'delete') {
              userStore.deleteDescriptionSuggestion(id);
              await userStore.pushToCloud([]).catch(() => {});
              sendJsonCompressed(req, res, 200, { ok: true, moderation: userStore.getModerationData() });
              return true;
            }
            const status = action === 'approve' ? 'approved' : 'rejected';
            const updated = userStore.moderateDescriptionSuggestion(id, status, body.patch || {});
            let roomUpdated = false;
            if (status === 'approved' && updated && updated.roomId && roomsMeta[updated.roomId]) {
              roomsMeta[updated.roomId].description = String(updated.suggestedDescription || '').trim();
              const roomsPath = path.join(ROOT, 'data', 'rooms.json');
              const roomsTmp = `${roomsPath}.tmp`;
              fs.writeFileSync(roomsTmp, JSON.stringify(roomsMeta, null, 2), 'utf8');
              fs.renameSync(roomsTmp, roomsPath);
              campusData.invalidateVisibleRoomsCache();
              if (aiOrchestrator && typeof aiOrchestrator.invalidateGraphCaches === 'function') {
                aiOrchestrator.invalidateGraphCaches();
              }
              roomUpdated = true;
            }
            await userStore.pushToCloud([]).catch(() => {});
            sendJsonCompressed(req, res, 200, {
              ok: true,
              item: updated,
              moderation: userStore.getModerationData(),
              roomUpdated
            });
            return true;
          }

          sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестная категория модерации' });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/gps/save' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const gpsConfig = userStore.saveGpsConfig(body.gpsConfig || body || {});
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, gpsConfig });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      if (url.pathname === '/api/admin/knowledge-base' && req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req)) || '{}');
          const mode = String(body.mode || 'save').trim();
          let kb;
          if (mode === 'reset-guide') {
            kb = userStore.resetSiteGuide();
          } else if (mode === 'save') {
            kb = userStore.saveKnowledgeBase({
              siteGuide: body.siteGuide,
              customFacts: body.customFacts
            });
          } else {
            throw new Error('Неизвестное действие с базой знаний');
          }
          if (aiOrchestrator && typeof aiOrchestrator.invalidateGraphCaches === 'function') {
            aiOrchestrator.invalidateGraphCaches();
          }
          await userStore.pushToCloud([]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, knowledgeBase: kb });
        } catch (e) {
          sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
        }
        return true;
      }

      sendJsonCompressed(req, res, 404, { ok: false, error: 'Admin endpoint not found' });
      return true;
    }

    // --- API: сохранение graph.json (защищено токеном администратора для обоих путей) ---
    if ((url.pathname === '/api/graph/save' || url.pathname === '/api/save-graph') && req.method === 'POST') {
      if (!isEditorAuthorized(req)) {
        sendJsonCompressed(req, res, 401, { ok: false, error: 'Требуется авторизация администратора' });
        return true;
      }
      try {
        const body = await readBody(req);
        const parsed = JSON.parse(body);
        const { nodeCount, edgeCount } = campusData.saveCampusGraph(parsed);
        if (aiOrchestrator && typeof aiOrchestrator.invalidateGraphCaches === 'function') {
          aiOrchestrator.invalidateGraphCaches();
        }
        sendJsonCompressed(req, res, 200, { ok: true, nodes: nodeCount, edges: edgeCount });
      } catch (e) {
        console.error('[graph/save]', e.message);
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    return false;
  };
}

module.exports = { createAdminRoutes };
