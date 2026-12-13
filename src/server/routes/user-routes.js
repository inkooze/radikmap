const { isEditorAuthorized } = require('../config.js');
const { readBody, sendJsonCompressed } = require('../http-utils.js');
const { verifyTelegramWebAppInitData } = require('../../../js/user-store.js');

function createUserRoutes({ campusData, userStore, pngExportStore, getBotModule }) {
  return async function handleUserRoutes(req, res, url) {
    const roomsMeta = campusData.getRoomsMeta();

    // --- API: Профиль пользователя ---
    if (url.pathname === '/api/user/profile' && req.method === 'GET') {
      await userStore.init().catch(() => {});
      const userId = (url.searchParams.get('userId') || '').trim();
      const rawUser = userId ? userStore.getUser(userId) : null;
      const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
      sendJsonCompressed(req, res, 200, {
        ok: true,
        user: userStore.toPublicUser(rawUser),
        botUsername: typeof botMod.getBotUsername === 'function' ? botMod.getBotUsername() : ''
      });
      return true;
    }

    if (url.pathname === '/api/user/profile' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const rawBody = await readBody(req);
        const body = JSON.parse(rawBody || '{}');
        const userId = String(body.userId || '').trim();
        if (!userId) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Missing userId' });
          return true;
        }
        const patch = {};
        if (body.role !== undefined) patch.role = body.role;
        if (body.targetName !== undefined) {
          patch.targetName = body.targetName;
          patch.explicitClear = body.targetName === '';
        }
        if (body.theme !== undefined) patch.theme = body.theme;
        if (body.notificationsEnabled !== undefined) patch.notificationsEnabled = body.notificationsEnabled;
        if (body.lessonRemindersEnabled !== undefined) patch.lessonRemindersEnabled = body.lessonRemindersEnabled;
        if (body.nextDayRemindersEnabled !== undefined) patch.nextDayRemindersEnabled = body.nextDayRemindersEnabled;
        if (body.firstName !== undefined) patch.firstName = body.firstName;
        if (body.username !== undefined) patch.username = body.username;
        const existingUser = userStore.getUser(userId);
        const isRegisteredUser = Boolean((existingUser && existingUser.telegramId) || /^tg_\d+$/.test(userId));
        if (body.favorites !== undefined && isRegisteredUser) patch.favorites = body.favorites;
        if (body.recentViews !== undefined) patch.recentViews = body.recentViews;

        const user = userStore.upsertUser(userId, patch);
        await userStore.pushToCloud([userId]).catch(() => {});
        if (patch.notificationsEnabled === true || patch.lessonRemindersEnabled === true || patch.nextDayRemindersEnabled === true || patch.targetName) {
          try {
            const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
            if (typeof botMod.checkUpcomingLessonNotifications === 'function') {
              setTimeout(() => botMod.checkUpcomingLessonNotifications().catch(() => {}), 300);
            }
          } catch (e) {}
        }
        sendJsonCompressed(req, res, 200, { ok: true, user });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    // --- API: Авторизация и привязка через Telegram ---
    if (url.pathname === '/api/user/auth-telegram' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const rawBody = await readBody(req);
        const body = JSON.parse(rawBody || '{}');
        const mode = String(body.mode || 'code').trim();
        const mergePrefs = {
          role: body.role,
          targetName: body.targetName,
          theme: body.theme,
          targetUpdatedAt: Number(body.targetUpdatedAt) || 0
        };

        if (mode === 'webapp') {
          const botToken = (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
          const tgUser = verifyTelegramWebAppInitData(body.initData, botToken);
          if (!tgUser || !tgUser.id) {
            sendJsonCompressed(req, res, 401, { ok: false, error: 'Не удалось подтвердить подпись Telegram WebApp' });
            return true;
          }
          const userId = `tg_${tgUser.id}`;
          const existing = userStore.getUser(userId);
          const patch = {
            telegramId: tgUser.id,
            firstName: tgUser.first_name || tgUser.firstName || '',
            username: tgUser.username || ''
          };
          const isClientTargetNewer = mergePrefs.targetUpdatedAt > (Number(existing && existing.updatedAt) || 0);
          if (((!existing || !existing.targetName) || isClientTargetNewer) && mergePrefs.targetName !== undefined) {
            if (mergePrefs.targetName || isClientTargetNewer) {
              patch.role = mergePrefs.role;
              patch.targetName = mergePrefs.targetName;
              patch.explicitClear = mergePrefs.targetName === '';
            }
          }
          const user = userStore.upsertUser(userId, patch);
          if (isClientTargetNewer) {
            await userStore.pushToCloud([userId]).catch(() => {});
          }
          sendJsonCompressed(req, res, 200, { ok: true, user });
          return true;
        }

        if (mode === 'session-start') {
          const sessionToken = userStore.createBrowserAuthSession();
          const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
          const botUsername = (typeof botMod.getBotUsername === 'function' && botMod.getBotUsername()) || 'radikmap_bot';
          sendJsonCompressed(req, res, 200, {
            ok: true,
            sessionToken,
            botUsername,
            botLink: `https://t.me/${botUsername}?start=login_${sessionToken}`
          });
          return true;
        }

        if (mode === 'session-check') {
          const result = userStore.checkBrowserAuthSession(body.sessionToken);
          if (result.status === 'verified' && result.user) {
            if (!result.user.targetName && mergePrefs.targetName) {
              result.user = userStore.upsertUser(result.user.id, {
                role: mergePrefs.role,
                targetName: mergePrefs.targetName
              });
            }
          }
          sendJsonCompressed(req, res, 200, { ok: true, ...result });
          return true;
        }

        if (mode === 'quick') {
          sendJsonCompressed(req, res, 410, {
            ok: false,
            error: 'Быстрый вход без подтверждения отключён. Авторизуйтесь через ссылку в боте Telegram.'
          });
          return true;
        }

        sendJsonCompressed(req, res, 400, { ok: false, error: 'Unsupported auth mode' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    // --- API: Личные заметки к парам ---
    if (url.pathname === '/api/user/notes' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req)) || '{}');
        const userId = String(body.userId || '').trim();
        const lessonKey = String(body.lessonKey || body.noteKey || '').trim();
        const noteText = String(body.noteText !== undefined ? body.noteText : (body.text || ''));
        if (!userId || !lessonKey) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Укажите userId и lessonKey' });
          return true;
        }
        const existing = userStore.getUser(userId);
        if (!existing || (!existing.telegramId && !existing.username)) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Личные заметки доступны только после входа через Telegram' });
          return true;
        }
        const lessonNotes = userStore.saveUserLessonNote(userId, lessonKey, noteText);
        sendJsonCompressed(req, res, 200, { ok: true, lessonNotes });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    // --- API: Личные локальные метки пользователя ---
    if (url.pathname === '/api/user/local-markers' && req.method === 'GET') {
      await userStore.init().catch(() => {});
      const userId = String(url.searchParams.get('userId') || '').trim();
      const u = userId ? userStore.getUser(userId) : null;
      if (!u || (!u.telegramId && !u.username)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Доступно только после входа через Telegram', localMarkers: [], max: 10 });
        return true;
      }
      sendJsonCompressed(req, res, 200, {
        ok: true,
        localMarkers: userStore.getUserLocalMarkers(userId),
        max: 10
      });
      return true;
    }

    if (url.pathname === '/api/user/local-markers' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req)) || '{}');
        const userId = String(body.userId || '').trim();
        const action = String(body.action || 'create').trim();
        const u = userId ? userStore.getUser(userId) : null;
        if (!u || (!u.telegramId && !u.username)) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Личные метки доступны только после входа через Telegram' });
          return true;
        }

        if (action === 'create') {
          const result = userStore.addUserLocalMarker(userId, {
            building: body.building || 'C',
            floor: Number(body.floor ?? 1),
            x: Number(body.x || 0),
            y: Number(body.y || 0),
            category: body.category || 'info',
            icon: body.icon || '',
            title: body.title || '',
            description: body.description || ''
          });
          await userStore.pushToCloud([userId]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
          return true;
        }

        if (action === 'delete') {
          const markerId = String(body.markerId || body.id || '').trim();
          if (!markerId) throw new Error('Не указан ID метки');
          const result = userStore.deleteUserLocalMarker(userId, markerId);
          await userStore.pushToCloud([userId]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
          return true;
        }

        if (action === 'submit-moderation') {
          const markerId = String(body.markerId || body.id || '').trim();
          if (!markerId) throw new Error('Не указан ID метки');
          const result = userStore.submitLocalMarkerForModeration(userId, markerId);
          await userStore.pushToCloud([userId]).catch(() => {});
          sendJsonCompressed(req, res, 200, { ok: true, ...result, max: 10 });
          return true;
        }

        sendJsonCompressed(req, res, 400, { ok: false, error: 'Неизвестное действие с личной меткой' });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    // --- API: Комьюнити-данные, отзывы, предложка описаний, GPS-калибровка ---
    if (url.pathname === '/api/community/state' && req.method === 'GET') {
      await userStore.init().catch(() => {});
      const reqUserId = String(url.searchParams.get('userId') || '').trim();
      let userReviews = [];
      if (reqUserId) {
        userReviews = userStore.getRoomReviews({ includeAll: true }).filter(r => r && r.authorId === reqUserId);
      }
      sendJsonCompressed(req, res, 200, {
        ok: true,
        markers: userStore.getApprovedMapMarkers(),
        reviews: userStore.getApprovedRoomReviews(),
        userReviews,
        gpsConfig: userStore.getGpsConfig()
      });
      return true;
    }

    if (url.pathname === '/api/community/gps-calibrate' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req, 64 * 1024)) || '{}');
        if (!isEditorAuthorized(req)) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Изменять глобальные реперы GPS может только администратор' });
          return true;
        }
        const rawX = body.x ?? body.svgX;
        const rawY = body.y ?? body.svgY;
        const rawLon = body.lon ?? body.lng;
        if (body.lat == null || body.lat === '' || rawLon == null || rawLon === '' || rawX == null || rawX === '' || rawY == null || rawY === '') {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Не указаны все координаты калибровки' });
          return true;
        }
        const lat = Number(body.lat);
        const lon = Number(rawLon);
        const x = Number(rawX);
        const y = Number(rawY);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(x) || !Number.isFinite(y)) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Некорректные координаты для калибровки' });
          return true;
        }
        if (lon < 39.7210 || lon > 39.7300 || lat < 54.6100 || lat > 54.6180) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Координаты находятся слишком далеко от кампуса РГРТУ' });
          return true;
        }
        if (x < 0 || x > 2600 || y < 0 || y > 1000) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'SVG-координаты выходят за пределы чертежа корпуса' });
          return true;
        }
        if (body.accuracy !== undefined && Number.isFinite(Number(body.accuracy)) && Number(body.accuracy) > 65) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Точность сигнала слишком низкая для сохранения глобального репера (нужно ≤ 65 м)' });
          return true;
        }
        const roomId = String(body.roomId || '').trim();
        const anchorId = String(body.id || (roomId ? `cal_${roomId}` : `cal_${Date.now()}`));
        const label = String(body.label || roomId || `Точка (${Math.round(x)}, ${Math.round(y)})`);
        const floor = Number.isFinite(Number(body.floor)) ? Number(body.floor) : 1;
        const gpsConfig = userStore.saveGpsConfig({
          upsertAnchor: {
            id: anchorId,
            label,
            roomId,
            building: String(body.building || 'C'),
            floor,
            lat,
            lon,
            x,
            y
          }
        });
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, gpsConfig });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    if (url.pathname === '/api/community/marker' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req)) || '{}');
        const isAdmin = isEditorAuthorized(req);
        const userId = String(body.userId || '').trim();
        const u = userId ? userStore.getUser(userId) : null;
        if (!isAdmin && (!u || (!u.telegramId && !u.username))) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Предлагать метки могут только авторизованные через Telegram пользователи' });
          return true;
        }
        const marker = userStore.addCommunityMarker({
          building: body.building || 'C',
          floor: Number(body.floor ?? 1),
          x: Number(body.x || 0),
          y: Number(body.y || 0),
          category: body.category || 'socket',
          title: body.title || '',
          description: body.description || '',
          status: isAdmin ? 'approved' : 'pending',
          authorId: isAdmin ? 'admin' : u.id,
          authorName: isAdmin ? 'Администратор' : (u.firstName || (u.username ? `@${u.username}` : 'Студент'))
        });
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, {
          ok: true,
          marker,
          approved: marker.status === 'approved'
        });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    if (url.pathname === '/api/community/review' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req)) || '{}');
        const userId = String(body.userId || '').trim();
        const roomId = String(body.roomId || '').trim();
        const u = userId ? userStore.getUser(userId) : null;
        if (!u || (!u.telegramId && !u.username)) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Оставлять оценки и отзывы могут только авторизованные через Telegram пользователи' });
          return true;
        }
        const meta = roomsMeta[roomId];
        if (!meta || meta.type !== 'buffet') {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Оценки и отзывы доступны только для столовых и буфетов' });
          return true;
        }
        const review = userStore.addRoomReview({
          roomId,
          roomName: meta.name || roomId,
          rating: Number(body.rating || 5),
          text: body.text || '',
          status: 'pending',
          authorId: u.id,
          authorName: u.firstName || (u.username ? `@${u.username}` : 'Студент')
        });
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, review });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    if (url.pathname === '/api/community/description' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const body = JSON.parse((await readBody(req)) || '{}');
        const userId = String(body.userId || '').trim();
        const roomId = String(body.roomId || '').trim();
        const u = userId ? userStore.getUser(userId) : null;
        if (!u || (!u.telegramId && !u.username)) {
          sendJsonCompressed(req, res, 403, { ok: false, error: 'Предлагать описание кабинета могут только авторизованные через Telegram пользователи' });
          return true;
        }
        const meta = roomsMeta[roomId];
        if (!meta) {
          sendJsonCompressed(req, res, 404, { ok: false, error: 'Кабинет не найден' });
          return true;
        }
        const suggestion = userStore.addDescriptionSuggestion({
          roomId,
          roomName: meta.name || roomId,
          suggestedDescription: body.description || '',
          status: 'pending',
          authorId: u.id,
          authorName: u.firstName || (u.username ? `@${u.username}` : 'Студент')
        });
        await userStore.pushToCloud([]).catch(() => {});
        sendJsonCompressed(req, res, 200, { ok: true, suggestion });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    // --- API: Экспорт PNG ---
    if (url.pathname === '/api/export-png' && req.method === 'POST') {
      try {
        const rawBody = await readBody(req, 6 * 1024 * 1024);
        const body = JSON.parse(rawBody || '{}');
        const dataUrl = String(body.dataUrl || '');
        const filename = String(body.filename || 'schedule.png').replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]/g, '_');
        const m = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
        if (!m) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Invalid PNG dataUrl' });
          return true;
        }
        const buf = Buffer.from(m[1], 'base64');
        const isValidPngMagic = buf.length >= 24 &&
          buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
          buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
        if (!isValidPngMagic || buf.length > 4 * 1024 * 1024) {
          sendJsonCompressed(req, res, 400, { ok: false, error: 'Invalid or oversized PNG payload' });
          return true;
        }
        const id = pngExportStore.save(buf, filename);

        let queuedToTelegram = false;
        const targetTgId = Number(body.telegramId);
        if (body.sendToTelegram && Number.isFinite(targetTgId) && targetTgId > 0) {
          const botToken = (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
          const verifiedTgUser = body.initData ? verifyTelegramWebAppInitData(body.initData, botToken) : null;
          const canSend = isEditorAuthorized(req) || (verifiedTgUser && Number(verifiedTgUser.id) === targetTgId);
          if (!canSend) {
            sendJsonCompressed(req, res, 403, { ok: false, error: 'Для отправки PNG в Telegram нужна подтверждённая сессия Telegram WebApp' });
            return true;
          }
          queuedToTelegram = true;
          setImmediate(async () => {
            try {
              const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
              if (typeof botMod.sendPngToTelegramUser === 'function') {
                await botMod.sendPngToTelegramUser(targetTgId, buf, filename);
              }
            } catch (e) {}
          });
        }

        sendJsonCompressed(req, res, 200, {
          ok: true,
          id,
          url: `/api/export-png/${id}/${encodeURIComponent(filename)}`,
          sentToTelegram: queuedToTelegram
        });
      } catch (e) {
        sendJsonCompressed(req, res, 400, { ok: false, error: e.message });
      }
      return true;
    }

    if (url.pathname.startsWith('/api/export-png/') && req.method === 'GET') {
      const parts = url.pathname.split('/').filter(Boolean);
      const id = parts[2] || '';
      const entry = pngExportStore.get(id);
      if (!entry) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Expired or not found');
        return true;
      }
      const safeAscii = entry.filename.replace(/[^\x20-\x7E]/g, '_') || 'schedule.png';
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': entry.buf.length,
        'Content-Disposition': `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(entry.filename)}`,
        'Cache-Control': 'no-store'
      });
      res.end(entry.buf);
      return true;
    }

    return false;
  };
}

module.exports = { createUserRoutes };
