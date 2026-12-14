const fs = require('fs');
const path = require('path');
const {
  ROOT,
  GRAPH_FILE,
  GRAPH_BACKUP_FILE,
  FACULTY_FULL_NAMES,
  BUILDING_NAMES_BY_CODE
} = require('./config.js');

function createCampusData({ userStore, onRoomsChanged } = {}) {
  let roomsMeta = {};
  let visibleRoomsMetaCache = null;
  let roomsVisibilityVersion = 1;
  let classroomToRoomMap = {};
  let campusGraph = { nodes: {}, edges: [] };

  let raspDirectoryMeta = {
    departments: [],
    lecturersInRasp: [],
    groupsInRasp: [],
    groupIdByName: {},
    deptByFullFio: {},
    facultyByGroup: {},
    classroomById: {},
    availableWeeks: []
  };
  let lecturersReportList = [];

  function invalidateVisibleRoomsCache() {
    visibleRoomsMetaCache = null;
    roomsVisibilityVersion += 1;
    if (typeof onRoomsChanged === 'function') {
      onRoomsChanged();
    }
  }

  function getVisibleRoomsMeta() {
    if (!visibleRoomsMetaCache) {
      const out = {};
      for (const [id, meta] of Object.entries(roomsMeta || {})) {
        if (meta && !meta.hidden) {
          out[id] = meta;
        }
      }
      visibleRoomsMetaCache = out;
    }
    return visibleRoomsMetaCache;
  }

  function applyRoomVisibilityOverridesFromStore() {
    const overrides = userStore.getRoomVisibilityOverrides();
    if (!overrides || typeof overrides !== 'object') return false;
    let changed = false;
    for (const [roomId, hiddenFlag] of Object.entries(overrides)) {
      const meta = roomsMeta[roomId];
      if (!meta) continue;
      const isHiddenNow = Boolean(meta.hidden);
      if (Boolean(hiddenFlag) !== isHiddenNow) {
        if (hiddenFlag) meta.hidden = true;
        else delete meta.hidden;
        changed = true;
      }
    }
    if (changed) {
      invalidateVisibleRoomsCache();
    }
    return changed;
  }

  function getRoomScheduleShortName(meta) {
    if (!meta) return '';
    const rawShort = String(meta.shortName || '').trim();
    if (rawShort && /[0-9А-Яа-яЁёA-Za-z]/.test(rawShort)) {
      return rawShort;
    }
    return String(meta.name || '').replace(/^Аудитория\s+/i, '').trim() || rawShort || String(meta.classroom || '');
  }

  function rebuildClassroomMap() {
    classroomToRoomMap = {};
    if (raspDirectoryMeta && raspDirectoryMeta.classroomById && typeof raspDirectoryMeta.classroomById === 'object') {
      for (const [cid, cInfo] of Object.entries(raspDirectoryMeta.classroomById)) {
        if (!cInfo) continue;
        const bCode = String(cInfo.building || 'C').trim().toUpperCase();
        classroomToRoomMap[String(cid)] = {
          roomId: null,
          roomShort: String(cInfo.shortName || cInfo.label || cid).replace(/\s+[CBFLСВФЛ]$/i, '').trim(),
          roomName: `Аудитория ${cInfo.shortName || cid}`,
          floor: cInfo.floor !== undefined ? cInfo.floor : null,
          building: bCode,
          buildingName: cInfo.buildingName || BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус'
        };
      }
    }
    for (const [roomId, meta] of Object.entries(roomsMeta)) {
      if (meta && meta.classroom) {
        const bCode = String(meta.building || 'C').trim().toUpperCase();
        classroomToRoomMap[String(meta.classroom)] = {
          roomId,
          roomShort: getRoomScheduleShortName(meta),
          roomName: meta.name,
          floor: meta.floor,
          building: bCode,
          buildingName: BUILDING_NAMES_BY_CODE[bCode] || 'Главный корпус'
        };
      }
    }
  }

  function saveRaspDirectoryMeta() {
    try {
      const raspMetaPath = path.join(ROOT, 'data', 'rasp-directory-meta.json');
      const tmpPath = `${raspMetaPath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(raspDirectoryMeta, null, 2), 'utf8');
      fs.renameSync(tmpPath, raspMetaPath);
      return true;
    } catch (e) {
      console.warn('[campus-data] Не удалось сохранить rasp-directory-meta.json:', e.message);
      return false;
    }
  }

  function loadCampusGraphFromDisk() {
    try {
      if (fs.existsSync(GRAPH_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(GRAPH_FILE, 'utf8'));
        if (parsed && typeof parsed.nodes === 'object' && Array.isArray(parsed.edges)) {
          campusGraph = parsed;
        }
      }
    } catch (e) {
      console.warn('[init] Не удалось загрузить graph.json:', e.message);
    }
  }

  function saveCampusGraph(parsed) {
    if (!parsed || typeof parsed.nodes !== 'object' || !Array.isArray(parsed.edges)) {
      throw new Error('Некорректная структура графа');
    }
    const nodeCount = Object.keys(parsed.nodes).length;
    if (nodeCount < 5) {
      throw new Error('Защита от случайного стирания: граф содержит слишком мало узлов');
    }
    if (fs.existsSync(GRAPH_FILE)) {
      try {
        fs.copyFileSync(GRAPH_FILE, GRAPH_BACKUP_FILE);
      } catch (backupErr) {
        console.warn('[graph/backup]', backupErr.message);
      }
    }
    fs.writeFileSync(GRAPH_FILE, JSON.stringify(parsed, null, 2));
    loadCampusGraphFromDisk();
    console.log(`[graph] сохранён: ${nodeCount} узлов, ${parsed.edges.length} рёбер`);
    return { nodeCount, edgeCount: parsed.edges.length };
  }

  function resolveLecturerMeta(lecName) {
    const raw = String(lecName || '').trim();
    const prefixMatch = raw.match(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)/i);
    const posShort = prefixMatch ? prefixMatch[1].toLowerCase().replace(/\s+/g, ' ') : 'преп.';
    const clean = raw
      .replace(/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s*(?:ИнЯз\s+)?/i, '')
      .trim();

    let fullName = clean;
    let department = '';
    let repMatch = null;
    let raspId = null;

    const m = clean.match(/^([А-ЯЁа-яё-]+)\s+([А-ЯЁа-яё])\.\s*([А-ЯЁа-яё])\.?/);
    if (m) {
      const [, sur, i1, i2] = m;
      const surNorm = sur.toLowerCase().replace(/ё/g, 'е');
      const i1Norm = i1.toLowerCase().replace(/ё/g, 'е');
      const i2Norm = i2.toLowerCase().replace(/ё/g, 'е');

      const matchFio = (fio) => {
        const parts = String(fio || '').trim().split(/\s+/);
        if (parts.length < 3) return false;
        return parts[0].toLowerCase().replace(/ё/g, 'е') === surNorm &&
               parts[1][0].toLowerCase().replace(/ё/g, 'е') === i1Norm &&
               parts[2][0].toLowerCase().replace(/ё/g, 'е') === i2Norm;
      };

      const raspEntry = (raspDirectoryMeta.lecturersInRasp || []).find(x => matchFio(x.label));
      repMatch = (lecturersReportList || []).find(x => matchFio(x.fio));

      if (raspEntry && raspEntry.label) {
        fullName = raspEntry.label.trim();
        raspId = raspEntry.value || null;
      } else if (repMatch && repMatch.fio) {
        fullName = repMatch.fio.trim();
      }
      if (fullName && raspDirectoryMeta.deptByFullFio && raspDirectoryMeta.deptByFullFio[fullName]) {
        department = raspDirectoryMeta.deptByFullFio[fullName];
      } else if (/ИнЯз/i.test(raw)) {
        department = 'ИнЯз';
      }
    } else {
      const raspByFull = (raspDirectoryMeta.lecturersInRasp || []).find(
        x => String(x.label || '').toLowerCase().replace(/ё/g, 'е') === clean.toLowerCase().replace(/ё/g, 'е')
      );
      if (raspByFull) {
        fullName = raspByFull.label.trim();
        raspId = raspByFull.value || null;
        if (raspDirectoryMeta.deptByFullFio && raspDirectoryMeta.deptByFullFio[fullName]) {
          department = raspDirectoryMeta.deptByFullFio[fullName];
        }
      }
    }

    const isEcon = ['ЭиММ', 'ЭБАиУ', 'ГМКУ', 'ЭМОП', 'ЭП'].includes(department);
    const isPhysMath = ['ВМ', 'ОиЭФ'].includes(department);
    const isHum = ['ИФП'].includes(department);
    const isPed = ['ИнЯз', 'ФВ'].includes(department);
    const branch = isEcon ? 'э' : isPhysMath ? 'ф.-м' : isHum ? 'и' : isPed ? 'пед' : 'т';

    let deg = '';
    if (repMatch) {
      if (repMatch.degree === 'Доктор наук') deg = `д.${branch}.н.`;
      else if (repMatch.degree === 'Кандидат наук') deg = `к.${branch}.н.`;
    } else {
      if (posShort === 'проф.') deg = `д.${branch}.н.`;
      else if (posShort === 'доц.') deg = `к.${branch}.н.`;
    }

    const headPart = deg ? `${deg}, ${posShort}` : posShort;
    const regalia = department ? `${headPart} каф. ${department}` : headPart;

    return {
      fullName,
      fullFio: fullName,
      positionShort: posShort,
      degreeShort: deg,
      regalia,
      metaLine: regalia,
      department,
      raspId
    };
  }

  function resolveGroupFacultyCode(groupName) {
    const clean = String(groupName || '').trim().toUpperCase().replace(/Ё/g, 'Е');
    if (raspDirectoryMeta.facultyByGroup && raspDirectoryMeta.facultyByGroup[clean]) {
      return raspDirectoryMeta.facultyByGroup[clean];
    }
    const digits = clean.replace(/\D+/g, '');
    if (digits.length >= 2) {
      const facDigit = digits[1] === '0' && digits.length >= 3 ? digits[2] : digits[1];
      if (facDigit === '1') return 'ФРТ';
      if (facDigit === '2') return 'ФЭ';
      if (facDigit === '3') return 'ФАИТУ';
      if (facDigit === '4') return 'ФВТ';
      if (['5', '6', '7', '8'].includes(facDigit)) return 'ИЭФ';
    }
    return 'РГРТУ';
  }

  function resolveGroupFaculty(groupName) {
    const code = resolveGroupFacultyCode(groupName);
    return FACULTY_FULL_NAMES[code] || code;
  }

  function resolveGroupRaspId(groupName) {
    const clean = String(groupName || '').trim();
    if (raspDirectoryMeta.groupIdByName && raspDirectoryMeta.groupIdByName[clean]) {
      return raspDirectoryMeta.groupIdByName[clean];
    }
    const upper = clean.toUpperCase().replace(/Ё/g, 'Е');
    if (raspDirectoryMeta.groupIdByName && raspDirectoryMeta.groupIdByName[upper]) {
      return raspDirectoryMeta.groupIdByName[upper];
    }
    return null;
  }

  function getSvgRoomUsage() {
    const svgRoomUsage = {};
    for (let fl = 0; fl <= 4; fl++) {
      const svgPath = path.join(ROOT, 'data', `floor${fl}.svg`);
      if (!fs.existsSync(svgPath)) continue;
      try {
        const svgText = fs.readFileSync(svgPath, 'utf8');
        const idMatches = svgText.matchAll(/\bid=["']([^"']+)["']/g);
        for (const m of idMatches) {
          const rid = m[1];
          if (!rid || !/^(C|L|B|F)_/.test(rid)) continue;
          if (!svgRoomUsage[rid]) svgRoomUsage[rid] = [];
          if (!svgRoomUsage[rid].includes(fl)) svgRoomUsage[rid].push(fl);
        }
      } catch (e) {}
    }
    return svgRoomUsage;
  }

  function saveAdminRoomChange(body = {}) {
    const mode = String(body.mode || 'upsert').trim();
    const roomsPath = path.join(ROOT, 'data', 'rooms.json');
    const roomsBackupPath = path.join(ROOT, 'data', 'rooms.backup.json');

    if (fs.existsSync(roomsPath)) {
      try { fs.copyFileSync(roomsPath, roomsBackupPath); } catch (e) {}
    }

    if (mode === 'upsert') {
      const roomId = String(body.roomId || '').trim();
      const previousRoomId = String(body.previousRoomId || '').trim();
      const roomData = body.room || {};
      if (!roomId || !roomData.name) {
        throw new Error('Укажите ID и название помещения');
      }
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(roomId)) {
        throw new Error('Некорректный формат ID помещения');
      }
      const isRename = Boolean(previousRoomId && previousRoomId !== roomId);
      if (isRename && roomsMeta[roomId]) {
        throw new Error(`Помещение с ID "${roomId}" уже существует в справочнике`);
      }
      const existing = (isRename ? roomsMeta[previousRoomId] : roomsMeta[roomId]) || {};
      const rawShort = roomData.shortName !== undefined ? roomData.shortName : existing.shortName;
      const shortTrimmed = rawShort != null ? String(rawShort).trim() : '';
      const rawFloor = (roomData.floor !== undefined && roomData.floor !== null && roomData.floor !== '')
        ? Number(roomData.floor)
        : Number(existing.floor ?? 1);
      const safeFloor = Number.isFinite(rawFloor) ? Math.max(0, Math.min(10, Math.round(rawFloor))) : 1;
      const updatedRoom = {
        ...existing,
        name: String(roomData.name || '').trim(),
        shortName: shortTrimmed ? shortTrimmed : null,
        building: String(roomData.building || existing.building || 'C').trim(),
        floor: safeFloor,
        type: String(roomData.type || existing.type || 'classroom').trim(),
        description: String(roomData.description !== undefined ? roomData.description : (existing.description || '')).trim()
      };
      if (!updatedRoom.description) {
        delete updatedRoom.description;
      }
      const clsVal = String(roomData.classroom !== undefined ? roomData.classroom : (existing.classroom || '')).trim();
      if (clsVal) {
        updatedRoom.classroom = clsVal;
      } else {
        delete updatedRoom.classroom;
      }
      if (roomData.hidden !== undefined) {
        if (roomData.hidden) updatedRoom.hidden = true;
        else delete updatedRoom.hidden;
      }

      if (isRename && roomsMeta[previousRoomId]) {
        const nextRoomsMeta = {};
        for (const [k, v] of Object.entries(roomsMeta)) {
          if (k === previousRoomId) {
            nextRoomsMeta[roomId] = updatedRoom;
          } else {
            nextRoomsMeta[k] = v;
          }
        }
        roomsMeta = nextRoomsMeta;

        // Синхронизируем переименованный ID в graph.json, если он там использовался
        if (fs.existsSync(GRAPH_FILE)) {
          try {
            const graphRaw = JSON.parse(fs.readFileSync(GRAPH_FILE, 'utf8'));
            let graphChanged = false;
            if (graphRaw && graphRaw.nodes && typeof graphRaw.nodes === 'object') {
              if (graphRaw.nodes[previousRoomId] && !graphRaw.nodes[roomId]) {
                graphRaw.nodes[roomId] = graphRaw.nodes[previousRoomId];
                delete graphRaw.nodes[previousRoomId];
                graphChanged = true;
              }
              for (const n of Object.values(graphRaw.nodes)) {
                if (n && n.roomId === previousRoomId) {
                  n.roomId = roomId;
                  graphChanged = true;
                }
              }
            }
            if (graphRaw && Array.isArray(graphRaw.edges)) {
              for (const edge of graphRaw.edges) {
                if (edge.from === previousRoomId) { edge.from = roomId; graphChanged = true; }
                if (edge.to === previousRoomId) { edge.to = roomId; graphChanged = true; }
              }
            }
            if (graphChanged) {
              fs.writeFileSync(GRAPH_FILE, JSON.stringify(graphRaw, null, 2), 'utf8');
            }
          } catch (graphSyncErr) {
            console.warn('[rooms/rename graph sync]', graphSyncErr.message);
          }
        }

        // Синхронизируем id="..." / id='...' в SVG-планах этажей, если полигон уже был размечен
        const escPrev = previousRoomId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const svgIdRx = new RegExp(`(\\bid\\s*=\\s*)(["'])${escPrev}\\2`, 'g');
        for (let fl = 0; fl <= 4; fl++) {
          const svgPath = path.join(ROOT, 'data', `floor${fl}.svg`);
          if (fs.existsSync(svgPath)) {
            try {
              const svgContent = fs.readFileSync(svgPath, 'utf8');
              if (svgIdRx.test(svgContent)) {
                const updatedSvg = svgContent.replace(svgIdRx, `$1"${roomId}"`);
                fs.writeFileSync(svgPath, updatedSvg, 'utf8');
              }
            } catch (svgSyncErr) {
              console.warn('[rooms/rename svg sync]', svgSyncErr.message);
            }
          }
        }
        const visOverrides = userStore.getRoomVisibilityOverrides();
        if (visOverrides && Object.prototype.hasOwnProperty.call(visOverrides, previousRoomId)) {
          userStore.setRoomVisibility(roomId, Boolean(visOverrides[previousRoomId]));
          userStore.setRoomVisibility(previousRoomId, false);
          userStore.pushToCloud([]).catch(() => {});
        }
      } else {
        roomsMeta[roomId] = updatedRoom;
      }
      if (roomData.hidden !== undefined) {
        userStore.setRoomVisibility(roomId, Boolean(roomData.hidden));
        userStore.pushToCloud([]).catch(() => {});
      }
    } else if (mode === 'toggle-hidden') {
      const roomId = String(body.roomId || '').trim();
      if (!roomId || !roomsMeta[roomId]) {
        throw new Error('Помещение не найдено');
      }
      const nextHidden = body.hidden !== undefined ? Boolean(body.hidden) : !Boolean(roomsMeta[roomId].hidden);
      if (nextHidden) roomsMeta[roomId].hidden = true;
      else delete roomsMeta[roomId].hidden;
      userStore.setRoomVisibility(roomId, nextHidden);
      userStore.pushToCloud([]).catch(() => {});
    } else if (mode === 'delete') {
      const roomId = String(body.roomId || '').trim();
      if (!roomId || !roomsMeta[roomId]) {
        throw new Error('Помещение не найдено');
      }
      delete roomsMeta[roomId];
    } else if (mode === 'bulk') {
      if (!body.rooms || typeof body.rooms !== 'object' || Object.keys(body.rooms).length < 10) {
        throw new Error('Некорректный объект rooms.json');
      }
      roomsMeta = body.rooms;
    } else {
      throw new Error('Неизвестный режим сохранения rooms.json');
    }

    const roomsTmpPath = `${roomsPath}.tmp`;
    fs.writeFileSync(roomsTmpPath, JSON.stringify(roomsMeta, null, 2), 'utf8');
    fs.renameSync(roomsTmpPath, roomsPath);
    invalidateVisibleRoomsCache();
    rebuildClassroomMap();
    loadCampusGraphFromDisk();

    return {
      roomsCount: Object.keys(roomsMeta).length,
      visibleCount: Object.keys(getVisibleRoomsMeta()).length
    };
  }

  // Начальная загрузка метаданных, помещений и графа с диска
  try {
    const raspMetaPath = path.join(ROOT, 'data', 'rasp-directory-meta.json');
    if (fs.existsSync(raspMetaPath)) {
      raspDirectoryMeta = {
        ...raspDirectoryMeta,
        ...JSON.parse(fs.readFileSync(raspMetaPath, 'utf8'))
      };
    }
    const repPath = path.join(ROOT, 'data', 'lecturers-report.json');
    if (fs.existsSync(repPath)) {
      lecturersReportList = JSON.parse(fs.readFileSync(repPath, 'utf8'));
    }
  } catch (e) {
    console.warn('[init] Не удалось загрузить метаданные справочника:', e.message);
  }

  try {
    const roomsPath = path.join(ROOT, 'data', 'rooms.json');
    roomsMeta = JSON.parse(fs.readFileSync(roomsPath, 'utf8'));
    applyRoomVisibilityOverridesFromStore();
    invalidateVisibleRoomsCache();
    rebuildClassroomMap();
    console.log(`[init] Помещения: ${Object.keys(roomsMeta).length} (видимых: ${Object.keys(getVisibleRoomsMeta()).length}), аудиторий в карте: ${Object.keys(classroomToRoomMap).length}`);
  } catch (e) {
    console.error('[init] Ошибка чтения rooms.json:', e.message);
  }

  loadCampusGraphFromDisk();

  return {
    getRoomsMeta: () => roomsMeta,
    getVisibleRoomsMeta,
    getRoomsVisibilityVersion: () => roomsVisibilityVersion,
    invalidateVisibleRoomsCache,
    applyRoomVisibilityOverridesFromStore,
    getClassroomMap: () => classroomToRoomMap,
    getRoomScheduleShortName,
    rebuildClassroomMap,
    getCampusGraph: () => campusGraph,
    loadCampusGraphFromDisk,
    saveCampusGraph,
    getRaspDirectoryMeta: () => raspDirectoryMeta,
    saveRaspDirectoryMeta,
    getLecturersReportList: () => lecturersReportList,
    resolveLecturerMeta,
    resolveGroupFacultyCode,
    resolveGroupFaculty,
    resolveGroupRaspId,
    getSvgRoomUsage,
    saveAdminRoomChange
  };
}

module.exports = { createCampusData };
