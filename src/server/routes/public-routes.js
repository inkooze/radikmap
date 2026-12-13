const crypto = require('crypto');
const path = require('path');
const zlib = require('zlib');
const { BUILDING_NAMES_BY_CODE, isEditorAuthorized } = require('../config.js');
const { readBody, sendJsonCompressed } = require('../http-utils.js');

function timingSafeSecretMatch(provided, expected) {
  const bufA = Buffer.from(String(provided || ''), 'utf8');
  const bufB = Buffer.from(String(expected || ''), 'utf8');
  return bufA.length === bufB.length && bufB.length > 0 && crypto.timingSafeEqual(bufA, bufB);
}

function createPublicRoutes({ campusData, scheduleService, userStore, aiOrchestrator, notificationsService }) {
  let cachedOfflineBundle = { key: '', gz: null, json: null, etag: '' };
  return async function handlePublicRoutes(req, res, url) {
    const roomsMeta = campusData.getRoomsMeta();
    const raspDirectoryMeta = campusData.getRaspDirectoryMeta();
    const classroomToRoomMap = campusData.getClassroomMap();
    const scheduleCache = scheduleService.getScheduleCache();
    const entityScheduleCache = scheduleService.getEntityScheduleCache();
    const cacheStatus = scheduleService.getCacheStatus();
    const universitySyncStatus = scheduleService.getUniversitySyncStatus();
    const scheduleIndex = scheduleService.getScheduleIndex();

    // --- API: справочник групп, преподавателей и аудиторий ---
    if (url.pathname === '/api/schedule-directory') {
      const q = (url.searchParams.get('q') || '').toLowerCase().replace(/ё/g, 'е').trim();
      const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

      const lecturers = [...scheduleIndex.lecturers.values()]
        .filter(l => {
          if (!q) return true;
          const hay = `${l.name} ${l.shortName} ${l.fullName || ''} ${l.regalia || ''}`.toLowerCase().replace(/ё/g, 'е');
          return hay.includes(q) || l.surname.includes(q);
        })
        .map(l => ({
          name: l.name,
          shortName: l.shortName,
          fullName: l.fullName || l.shortName,
          regalia: l.regalia || '',
          department: l.department || '',
          roomsCount: l.rooms.size,
          lessonsCount: l.lessons.length
        }))
        .sort((a, b) => collator.compare(a.fullName, b.fullName));

      const groups = [...scheduleIndex.groups.values()]
        .filter(g => {
          if (!q) return true;
          const hay = `${g.name} ${g.faculty || ''} ${g.facultyCode || ''}`.toLowerCase().replace(/ё/g, 'е');
          return hay.includes(q);
        })
        .map(g => ({
          name: g.name,
          faculty: g.faculty || '',
          facultyCode: g.facultyCode || '',
          roomsCount: g.rooms.size,
          lessonsCount: g.lessons.length
        }))
        .sort((a, b) => collator.compare(a.name, b.name));

      const seenClassroomIds = new Set();
      const classroomsRaw = [];

      for (const [roomId, meta] of Object.entries(roomsMeta)) {
        if (!meta || meta.hidden || !meta.classroom) continue;
        const cid = String(meta.classroom);
        seenClassroomIds.add(cid);
        const shortName = campusData.getRoomScheduleShortName(meta);
        const cachedEntry = scheduleCache[roomId];
        const lessonsCount = cachedEntry && Array.isArray(cachedEntry.days)
          ? cachedEntry.days.reduce((acc, d) => acc + (d.lessons ? d.lessons.length : 0), 0)
          : 0;
        const bCode = String(meta.building || 'C').toUpperCase();
        classroomsRaw.push({
          roomId,
          name: shortName || meta.name,
          shortName,
          fullName: meta.name || `Аудитория ${shortName}`,
          floor: meta.floor,
          building: bCode,
          buildingName: BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус',
          classroom: cid,
          lessonsCount
        });
      }

      if (raspDirectoryMeta && raspDirectoryMeta.classroomById) {
        for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
          if (!cInfo || seenClassroomIds.has(String(cid))) continue;
          const bCode = String(cInfo.building || 'C').toUpperCase();
          const shortBase = String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim();
          const displayName = bCode !== 'C' ? `${shortBase} (${bCode})` : shortBase;
          classroomsRaw.push({
            roomId: null,
            name: displayName,
            shortName: shortBase,
            fullName: `Аудитория ${shortBase} · ${cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || bCode}`,
            floor: cInfo.floor !== undefined ? cInfo.floor : null,
            building: bCode,
            buildingName: cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус',
            classroom: String(cid),
            lessonsCount: 0
          });
        }
      }

      const classrooms = classroomsRaw
        .filter(c => {
          if (!q) return true;
          const hay = `${c.name} ${c.shortName} ${c.fullName} ${c.building} ${c.buildingName || ''} ауд аудитория ${c.floor || ''} этаж`.toLowerCase().replace(/ё/g, 'е');
          return hay.includes(q);
        })
        .sort((a, b) => collator.compare(a.name, b.name));

      sendJsonCompressed(req, res, 200, {
        ready: cacheStatus.ready,
        lecturers,
        groups,
        classrooms,
        availableWeeks: scheduleService.getFormattedAvailableWeeks(),
        defaultWeek: scheduleService.getDefaultWeekValue()
      }, 'public, max-age=30');
      return true;
    }

    // --- API: единый сжатый пакет расписаний всего вуза для офлайн-доступа ---
    if (url.pathname === '/api/offline-university-bundle') {
      const cacheVer = `${cacheStatus.lastUpdate || 0}:${universitySyncStatus.lastCompletedAt || 0}:${campusData.getRoomsVisibilityVersion()}:${Object.keys(entityScheduleCache).length}`;
      const etag = `"bundle-${cacheVer}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
        res.end();
        return true;
      }

      if (cachedOfflineBundle.key !== cacheVer || !cachedOfflineBundle.json) {
        scheduleService.seedEntityCacheFromRoomCache();
        const defaultWeek = scheduleService.getDefaultWeekValue();
        const availableWeeks = scheduleService.getFormattedAvailableWeeks();
        const rooms = {};
        for (const [roomId, entry] of Object.entries(scheduleCache)) {
          if (!entry || !Array.isArray(entry.days)) continue;
          if (roomsMeta[roomId] && roomsMeta[roomId].hidden) continue;
          rooms[roomId] = {
            isoDate: defaultWeek || scheduleService.getCurrentMondayISO(),
            empty: Boolean(entry.empty),
            days: entry.days
          };
        }

        const entities = {};
        const ensureEntityBucket = (type, name) => {
          const eKey = `${type}:${name}`;
          if (!entities[eKey]) {
            let meta = { entityType: type, name, shortName: name, fullName: name };
            if (type === 'group') {
              const gObj = scheduleIndex.groups.get(name);
              meta = {
                entityType: 'group',
                name,
                shortName: name,
                fullName: name,
                faculty: (gObj && gObj.faculty) || campusData.resolveGroupFaculty(name),
                facultyCode: (gObj && gObj.facultyCode) || campusData.resolveGroupFacultyCode(name)
              };
            } else if (type === 'lecturer') {
              const lObj = scheduleIndex.lecturers.get(name);
              const lMeta = campusData.resolveLecturerMeta(name);
              meta = {
                entityType: 'lecturer',
                name,
                shortName: (lObj && lObj.shortName) || name,
                fullName: (lObj && lObj.fullName) || lMeta.fullName || name,
                regalia: (lObj && lObj.regalia) || lMeta.regalia || '',
                department: (lObj && lObj.department) || lMeta.department || ''
              };
            } else if (type === 'classroom') {
              meta = {
                entityType: 'classroom',
                name,
                shortName: name,
                fullName: `Аудитория ${name}`
              };
            }
            entities[eKey] = { meta, weeks: {} };
          }
          return entities[eKey];
        };

        for (const [cacheKey, entry] of Object.entries(entityScheduleCache)) {
          if (!entry || !Array.isArray(entry.days)) continue;
          const firstColon = cacheKey.indexOf(':');
          const lastColon = cacheKey.lastIndexOf(':');
          if (firstColon <= 0 || lastColon <= firstColon) continue;
          const type = cacheKey.slice(0, firstColon);
          const name = cacheKey.slice(firstColon + 1, lastColon);
          const wVal = cacheKey.slice(lastColon + 1);
          if (!type || !name || !wVal) continue;
          const bucket = ensureEntityBucket(type, name);
          bucket.weeks[wVal] = {
            days: entry.days,
            empty: Boolean(entry.empty),
            isCurrentWeek: wVal === defaultWeek
          };
        }

        if (defaultWeek) {
          const defaultDaysOf = (obj) => {
            const orderedDates = scheduleIndex.orderedDates.length > 0 ? scheduleIndex.orderedDates : [];
            return orderedDates.map(({ date, dayName }) => {
              const dayLessonsRaw = (obj.lessons || []).filter(l => l.date === date);
              const dedupMap = new Map();
              for (const l of dayLessonsRaw) {
                const key = `${l.time}|${l.type}|${l.subject}|${l.subgroup || ''}|${l.roomId || l.roomShort}|${l.group}|${l.lecturer}`;
                if (!dedupMap.has(key)) dedupMap.set(key, l);
              }
              const lessons = [...dedupMap.values()].sort((a, b) => a.time.localeCompare(b.time));
              return { date, dayName, lessons };
            });
          };

          for (const [gName, gObj] of scheduleIndex.groups.entries()) {
            if (!gObj || !Array.isArray(gObj.lessons) || gObj.lessons.length === 0) continue;
            const bucket = ensureEntityBucket('group', gName);
            if (!bucket.weeks[defaultWeek]) {
              bucket.weeks[defaultWeek] = {
                days: defaultDaysOf(gObj),
                empty: false,
                isCurrentWeek: true
              };
            }
          }
          for (const [lName, lObj] of scheduleIndex.lecturers.entries()) {
            if (!lObj || !Array.isArray(lObj.lessons) || lObj.lessons.length === 0) continue;
            const bucket = ensureEntityBucket('lecturer', lName);
            if (!bucket.weeks[defaultWeek]) {
              bucket.weeks[defaultWeek] = {
                days: defaultDaysOf(lObj),
                empty: false,
                isCurrentWeek: true
              };
            }
          }
        }

        for (const [eKey, bucket] of Object.entries(entities)) {
          if (!bucket || !bucket.weeks || Object.keys(bucket.weeks).length === 0) {
            delete entities[eKey];
          }
        }

        const jsonBuf = Buffer.from(JSON.stringify({
          generatedAt: Date.now(),
          defaultWeek,
          availableWeeks,
          serverSync: {
            running: Boolean(universitySyncStatus.running),
            done: Number(universitySyncStatus.done || 0),
            total: Number(universitySyncStatus.total || 0),
            complete: !universitySyncStatus.running && universitySyncStatus.lastCompletedAt !== null
          },
          rooms,
          entities
        }), 'utf8');
        let gzBuf = null;
        try { gzBuf = zlib.gzipSync(jsonBuf); } catch (e) {}
        cachedOfflineBundle = { key: cacheVer, json: jsonBuf, gz: gzBuf, etag };
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Vary': 'Accept-Encoding',
        'Access-Control-Allow-Origin': '*',
        ETag: cachedOfflineBundle.etag
      };
      if (cachedOfflineBundle.gz && acceptEncoding.includes('gzip')) {
        headers['Content-Encoding'] = 'gzip';
        res.writeHead(200, headers);
        res.end(cachedOfflineBundle.gz);
      } else {
        res.writeHead(200, headers);
        res.end(cachedOfflineBundle.json);
      }
      return true;
    }

    // --- API: полное расписание группы, преподавателя или аудитории ---
    if (url.pathname === '/api/entity-schedule') {
      const type = url.searchParams.get('type');
      const name = (url.searchParams.get('name') || '').trim();
      const dateParam = (url.searchParams.get('date') || '').trim();
      const isBundle = url.searchParams.get('bundle') === '1' || url.searchParams.get('all') === '1';
      const lite = url.searchParams.get('lite') === '1';
      if (!type || !name) {
        sendJsonCompressed(req, res, 400, { error: 'Missing type or name' });
        return true;
      }

      const entityObj = scheduleService.resolveEntityForApi(type, name);
      if (!entityObj) {
        sendJsonCompressed(req, res, 404, { error: 'Расписание не найдено' });
        return true;
      }

      if (isBundle) {
        const payload = await scheduleService.fetchEntitySemesterBundle(type, entityObj);
        sendJsonCompressed(req, res, 200, payload);
        return true;
      }

      const payload = await scheduleService.fetchCompleteEntitySchedule(type, entityObj, dateParam, { lite });
      sendJsonCompressed(req, res, 200, payload);
      return true;
    }

    if (url.pathname === '/api/schedule') {
      const building = url.searchParams.get('building');
      const classroom = url.searchParams.get('classroom');
      const date = url.searchParams.get('date');
      if (!building || !classroom || !date) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Missing params');
        return true;
      }
      try {
        const html = await scheduleService.fetchScheduleHtml(building, classroom, date);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': 'sandbox',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(html);
      } catch (e) {
        const mapped = classroomToRoomMap[String(classroom)];
        const buildingMatches = mapped && String(mapped.building || 'C').toUpperCase() === String(building || 'C').toUpperCase();
        if (buildingMatches && scheduleCache[mapped.roomId]) {
          const fallbackHtml = scheduleService.buildSyntheticScheduleHtmlFromCachedEntry(scheduleCache[mapped.roomId], date);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': 'sandbox',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(fallbackHtml);
          return true;
        }
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Proxy error: ' + e.message);
      }
      return true;
    }

    if (url.pathname === '/api/cache-status') {
      sendJsonCompressed(req, res, 200, cacheStatus);
      return true;
    }

    if (url.pathname === '/api/free-now') {
      const buildingFilter = url.searchParams.get('building');
      const snap = scheduleService.computeFreeNowPayload(buildingFilter);
      if (snap.status !== 200) {
        sendJsonCompressed(req, res, 503, snap.data);
        return true;
      }
      sendJsonCompressed(req, res, 200, snap.data);
      return true;
    }

    if (url.pathname === '/api/warm-up') {
      const expectedSecret = String(process.env.CRON_SECRET || '').trim();
      const cronAllowed = expectedSecret && timingSafeSecretMatch(req.headers['x-cron-secret'], expectedSecret);
      if (!isEditorAuthorized(req) && !cronAllowed) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Forbidden' });
        return true;
      }
      scheduleService.warmUpCache().catch(() => {});
      res.writeHead(202, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Warm-up triggered');
      return true;
    }

    if (url.pathname === '/api/knowledge-base' && req.method === 'GET') {
      await userStore.init().catch(() => {});
      const kb = userStore.getKnowledgeBase();
      sendJsonCompressed(req, res, 200, {
        ok: true,
        siteGuide: kb.siteGuide,
        customFacts: kb.customFacts,
        updatedAt: kb.updatedAt
      }, 'public, max-age=30');
      return true;
    }

    if (url.pathname === '/api/ai-assistant' && req.method === 'POST') {
      try {
        await userStore.init().catch(() => {});
        const rawBody = await readBody(req);
        const parsedBody = JSON.parse(rawBody || '{}');
        const result = await aiOrchestrator.processAiQuery({
          query: String(parsedBody.query || parsedBody.message || '').trim(),
          currentBuilding: String(parsedBody.currentBuilding || 'C').trim() || 'C',
          currentFloor: Number.isFinite(Number(parsedBody.currentFloor)) ? Number(parsedBody.currentFloor) : 1,
          userId: String(parsedBody.userId || '').trim(),
          clientProfile: (parsedBody.clientProfile && typeof parsedBody.clientProfile === 'object') ? parsedBody.clientProfile : {},
          gps: (parsedBody.gps && typeof parsedBody.gps === 'object') ? parsedBody.gps : {},
          history: Array.isArray(parsedBody.history) ? parsedBody.history : []
        });
        sendJsonCompressed(req, res, 200, result);
      } catch (e) {
        console.error('[ai-assistant]', e.message);
        sendJsonCompressed(req, res, 500, { error: e.message });
      }
      return true;
    }

    // --- API: Проверка приближающихся пар и вечерней сводки на завтра для рассылки уведомлений в Telegram ---
    if (url.pathname === '/api/internal/upcoming-notifications' && req.method === 'GET') {
      const expectedSecret = String(process.env.CRON_SECRET || '').trim();
      const cronAllowed = expectedSecret && timingSafeSecretMatch(req.headers['x-cron-secret'], expectedSecret);
      if (!isEditorAuthorized(req) && !cronAllowed) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Forbidden' });
        return true;
      }
      const markSentImmediately = url.searchParams.get('markSent') === '1';
      const forceNextDay = url.searchParams.get('includeNextDay') === '1';
      const result = await notificationsService.computeUpcomingNotificationsPayload({ markSentImmediately, forceNextDay });
      sendJsonCompressed(req, res, 200, result);
      return true;
    }

    // --- API: Внешний cron-триггер (пробуждает контейнер и проверяет уведомления строго по расписанию) ---
    if (url.pathname === '/api/internal/cron-tick' && (req.method === 'GET' || req.method === 'POST')) {
      const expectedSecret = String(process.env.CRON_SECRET || '').trim();
      const provided = String(req.headers['x-cron-secret'] || '').trim();
      if (expectedSecret && !timingSafeSecretMatch(provided, expectedSecret) && !isEditorAuthorized(req)) {
        sendJsonCompressed(req, res, 403, { ok: false, error: 'Forbidden' });
        return true;
      }
      try {
        const wantForce = url.searchParams.get('force') === '1';
        const force = wantForce && (isEditorAuthorized(req) || (expectedSecret && timingSafeSecretMatch(provided, expectedSecret)));
        const result = await notificationsService.handleCronTick({ force });
        sendJsonCompressed(req, res, 200, result);
      } catch (e) {
        sendJsonCompressed(req, res, 500, { ok: false, error: e.message });
      }
      return true;
    }

    // --- Отдаём публичному клиенту только видимые помещения (без hidden: true) ---
    const decodedPath = path.posix.normalize(decodeURIComponent(url.pathname).replace(/\\/g, '/')).toLowerCase();
    if (decodedPath === '/data/rooms.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      const etag = `"rooms-vis-v${campusData.getRoomsVisibilityVersion()}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache, no-store, must-revalidate' });
        res.end();
        return true;
      }
      const payload = Buffer.from(JSON.stringify(campusData.getVisibleRoomsMeta()), 'utf8');
      const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Vary': 'Accept-Encoding',
        'Access-Control-Allow-Origin': '*',
        ETag: etag
      };
      if (req.method === 'HEAD') {
        res.writeHead(200, headers);
        res.end();
        return true;
      }
      const acceptEncoding = req.headers['accept-encoding'] || '';
      if (payload.length > 1024 && acceptEncoding.includes('gzip')) {
        zlib.gzip(payload, (gzErr, compressed) => {
          if (gzErr) {
            res.writeHead(200, headers);
            res.end(payload);
            return;
          }
          headers['Content-Encoding'] = 'gzip';
          res.writeHead(200, headers);
          res.end(compressed);
        });
      } else {
        res.writeHead(200, headers);
        res.end(payload);
      }
      return true;
    }

    return false;
  };
}

module.exports = { createPublicRoutes };
