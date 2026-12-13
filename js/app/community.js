import { BUILDINGS } from './config.js';
import { escapeHtml, formatRoomName, showToast } from './utils.js';
import { appState, getCurrentlyHighlightedRoomIdsAndLabel, saveMapCategoryLayers } from './state.js';
import { applyFreeHighlight, updateFloorSwitcher } from './map.js';
import { collapseFreePanel, disableFreeMode, toggleFreeMode } from './panel.js';
import { renderAiPanel } from './ai-panel.js';
import { ensureUserId, saveUserProfileLocalCache } from './profile.js';
import { onRoomClick } from './room-panel.js';
import { renderScheduleWorkspace } from './schedule-view.js';
import { closeRouteStack3d, openHighlightStack3d } from './stack-3d.js';

// ================ СООБЩЕСТВО, ЗАМЕТКИ К ПАРАМ, БУФЕТЫ, POI И ГИБРИДНЫЙ GPS ================

const POI_CATEGORY_META = {
  socket: { emoji: '🔌', label: 'Розетка / зарядка' },
  coffee: { emoji: '☕', label: 'Кофемашина / снэки' },
  wifi:   { emoji: '📶', label: 'Точка Wi-Fi' },
  blocked:{ emoji: '🚧', label: 'Перекрытый проход' },
  info:   { emoji: 'ℹ️', label: 'Полезное место' }
};

const LOCAL_MARKER_ICONS = [
  { icon: 'mdi-map-marker-outline',   category: 'info',    label: 'Ориентир' },
  { icon: 'mdi-power-plug-outline',   category: 'socket',  label: 'Розетка / зарядка' },
  { icon: 'mdi-coffee-outline',       category: 'coffee',  label: 'Кофе / перекус' },
  { icon: 'mdi-wifi',                 category: 'wifi',    label: 'Точка Wi-Fi' },
  { icon: 'mdi-sofa-outline',         category: 'info',    label: 'Зона отдыха' },
  { icon: 'mdi-printer-outline',      category: 'info',    label: 'Принтер / печать' },
  { icon: 'mdi-book-open-variant',    category: 'info',    label: 'Учебное место' },
  { icon: 'mdi-star-outline',         category: 'info',    label: 'Избранное место' },
  { icon: 'mdi-lock-outline',         category: 'info',    label: 'Шкафчик / камера' },
  { icon: 'mdi-alert-circle-outline', category: 'blocked', label: 'Предупреждение' }
];
const ALLOWED_LOCAL_ICON_SET = new Set(LOCAL_MARKER_ICONS.map(i => i.icon));

function getPoiIconHtml(markerObj) {
  const ico = markerObj && typeof markerObj.icon === 'string' ? markerObj.icon.trim() : '';
  if (ico && ALLOWED_LOCAL_ICON_SET.has(ico)) {
    return `<i class="mdi ${escapeHtml(ico)}"></i>`;
  }
  const cat = POI_CATEGORY_META[markerObj?.category] || POI_CATEGORY_META.info;
  return cat.emoji;
}

export async function loadCommunityState() {
  try {
    const uid = appState.currentUserId || (typeof ensureUserId === 'function' ? ensureUserId() : '');
    const url = uid ? `/api/community/state?userId=${encodeURIComponent(uid)}` : '/api/community/state';
    const res = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;
    appState.communityState.markers = Array.isArray(data.markers) ? data.markers : [];
    appState.communityState.reviews = Array.isArray(data.reviews) ? data.reviews : [];
    appState.communityState.userReviews = Array.isArray(data.userReviews) ? data.userReviews : [];
    if (data.gpsConfig && typeof data.gpsConfig === 'object') {
      appState.communityState.gpsConfig = data.gpsConfig;
    }
    renderCommunityPoiMarkers();
    updatePoiToggleBtnUI();
  } catch (e) {
    console.warn('[community] failed to load state:', e.message);
  }
}

export function updatePoiToggleBtnUI() {
  const poiLayerCheck = document.getElementById('modal-layer-toggle-poi');
  if (poiLayerCheck) {
    poiLayerCheck.checked = Boolean(appState.poiLayerVisible);
  }
  const localLayerCheck = document.getElementById('modal-layer-toggle-local');
  if (localLayerCheck) {
    localLayerCheck.checked = Boolean(appState.localMarkersVisible);
  }
}

export function openMapLayersModal() {
  const isLinked = Boolean(appState.userProfile.telegramLinked || appState.userProfile.isTelegramLinked || appState.userProfile.telegramId);
  const is3dOpenNow = Boolean(appState.routeStackState && appState.routeStackState.open);
  openCommunityModal(
    `<span>Слои карты</span>`,
    `
      <div class="layers-modal-list">
        <label class="layers-modal-row" for="modal-layer-toggle-free">
          <span class="user-layer-switch-text">Свободные и занятые аудитории</span>
          <input type="checkbox" id="modal-layer-toggle-free" class="user-layer-checkbox" ${appState.freeModeOn ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-wc">
          <span class="user-layer-switch-text">Туалеты</span>
          <input type="checkbox" id="modal-layer-toggle-wc" class="user-layer-checkbox" ${appState.mapCategoryLayers.wc ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-buffet">
          <span class="user-layer-switch-text">Буфеты и столовые</span>
          <input type="checkbox" id="modal-layer-toggle-buffet" class="user-layer-checkbox" ${appState.mapCategoryLayers.buffet ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-dekanat">
          <span class="user-layer-switch-text">Деканаты</span>
          <input type="checkbox" id="modal-layer-toggle-dekanat" class="user-layer-checkbox" ${appState.mapCategoryLayers.dekanat ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-kafedra">
          <span class="user-layer-switch-text">Кафедры</span>
          <input type="checkbox" id="modal-layer-toggle-kafedra" class="user-layer-checkbox" ${appState.mapCategoryLayers.kafedra ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row" for="modal-layer-toggle-rectorate">
          <span class="user-layer-switch-text">Ректорские помещения</span>
          <input type="checkbox" id="modal-layer-toggle-rectorate" class="user-layer-checkbox" ${appState.mapCategoryLayers.rectorate ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <div class="layers-modal-divider"></div>
        <label class="layers-modal-row" for="modal-layer-toggle-poi">
          <span class="user-layer-switch-text">Полезные метки (POI)</span>
          <input type="checkbox" id="modal-layer-toggle-poi" class="user-layer-checkbox" ${appState.poiLayerVisible ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <label class="layers-modal-row ${isLinked ? '' : 'hidden'}" id="modal-layer-toggle-local-row" for="modal-layer-toggle-local">
          <span class="user-layer-switch-text">Мои локальные метки</span>
          <input type="checkbox" id="modal-layer-toggle-local" class="user-layer-checkbox" ${appState.localMarkersVisible ? 'checked' : ''}>
          <span class="user-layer-switch-ui" aria-hidden="true"></span>
        </label>
        <div class="layers-modal-divider"></div>
        <button type="button" class="community-btn primary" id="modal-open-25d-btn" style="width:100%;justify-content:center;gap:6px;margin:4px 0;">
          <i class="mdi ${is3dOpenNow ? 'mdi-map-outline' : 'mdi-layers-triple-outline'}"></i>
          <span>${is3dOpenNow ? 'Вернуться в 2D' : 'Включить 2.5D'}</span>
        </button>
      </div>
      ${isLinked ? '' : '<div style="font-size:11.5px;color:var(--text-muted)">Войдите через Telegram в профиле, чтобы создавать и отображать личные метки.</div>'}
    `,
    (bodyEl, close) => {
      const freeCheck = bodyEl.querySelector('#modal-layer-toggle-free');
      const wcCheck = bodyEl.querySelector('#modal-layer-toggle-wc');
      const buffetCheck = bodyEl.querySelector('#modal-layer-toggle-buffet');
      const dekanatCheck = bodyEl.querySelector('#modal-layer-toggle-dekanat');
      const kafedraCheck = bodyEl.querySelector('#modal-layer-toggle-kafedra');
      const rectorateCheck = bodyEl.querySelector('#modal-layer-toggle-rectorate');
      const poiCheck = bodyEl.querySelector('#modal-layer-toggle-poi');
      const localCheck = bodyEl.querySelector('#modal-layer-toggle-local');
      const open25dBtn = bodyEl.querySelector('#modal-open-25d-btn');

      const refreshActiveHighlight3dIfOpen = async () => {
        if (appState.routeStackState && appState.routeStackState.open && appState.routeStackState.mode === 'highlight') {
          const { roomIds, label, category } = getCurrentlyHighlightedRoomIdsAndLabel();
          await openHighlightStack3d(roomIds, label, { category });
        }
      };

      if (open25dBtn) {
        open25dBtn.addEventListener('click', async () => {
          close();
          if (appState.routeStackState && appState.routeStackState.open) {
            closeRouteStack3d({ restorePanel: window.innerWidth <= 1050 });
            updateFloorSwitcher();
            if (appState.panelMode === 'ai') renderAiPanel();
            return;
          }
          if (window.innerWidth <= 1050 && document.getElementById('panel')?.classList.contains('open')) {
            appState.routeStackState.reopenPanelAfterClose = true;
            collapseFreePanel();
          }
          const { roomIds, label, category } = getCurrentlyHighlightedRoomIdsAndLabel();
          await openHighlightStack3d(roomIds, label, { category });
          updateFloorSwitcher();
          if (appState.panelMode === 'ai') renderAiPanel();
        });
      }

      if (freeCheck) {
        freeCheck.addEventListener('change', async () => {
          if (freeCheck.checked && !appState.freeModeOn) {
            await toggleFreeMode({ fromAi: false });
          } else if (!freeCheck.checked && appState.freeModeOn) {
            disableFreeMode();
          }
          await refreshActiveHighlight3dIfOpen();
        });
      }
      const bindCatLayer = (el, catKey) => {
        if (!el) return;
        el.addEventListener('change', async () => {
          appState.mapCategoryLayers[catKey] = el.checked;
          saveMapCategoryLayers();
          applyFreeHighlight();
          await refreshActiveHighlight3dIfOpen();
        });
      };
      bindCatLayer(wcCheck, 'wc');
      bindCatLayer(buffetCheck, 'buffet');
      bindCatLayer(dekanatCheck, 'dekanat');
      bindCatLayer(kafedraCheck, 'kafedra');
      bindCatLayer(rectorateCheck, 'rectorate');

      if (poiCheck) {
        poiCheck.addEventListener('change', () => {
          togglePoiLayer(poiCheck.checked);
        });
      }
      if (localCheck) {
        localCheck.addEventListener('change', () => {
          toggleLocalMarkersLayer(localCheck.checked);
        });
      }
    }
  );
}

function togglePoiLayer(forcedState = null) {
  appState.poiLayerVisible = forcedState !== null ? Boolean(forcedState) : !appState.poiLayerVisible;
  try {
    localStorage.setItem('radikmap_poi_layer', appState.poiLayerVisible ? 'true' : 'false');
  } catch (e) {}
  updatePoiToggleBtnUI();
  renderCommunityPoiMarkers();
  showToast(appState.poiLayerVisible ? 'Слой полезных меток включён' : 'Слой полезных меток скрыт');
}

function toggleLocalMarkersLayer(forcedState = null) {
  appState.localMarkersVisible = forcedState !== null ? Boolean(forcedState) : !appState.localMarkersVisible;
  try {
    localStorage.setItem('radikmap_local_layer', appState.localMarkersVisible ? 'true' : 'false');
  } catch (e) {}
  updatePoiToggleBtnUI();
  renderLocalMarkers();
  showToast(appState.localMarkersVisible ? 'Слой локальных меток включён' : 'Слой локальных меток скрыт');
}

export function renderCommunityPoiMarkers() {
  if (!appState.poiLayer) return;
  appState.poiLayer.clearLayers();
  if (!appState.poiLayerVisible) return;

  const { H } = appState.currentSvgViewBox;
  if (!H) return;

  const markers = (appState.communityState.markers || []).filter(m =>
    m && m.building === appState.currentBuilding && Number(m.floor) === Number(appState.currentFloor)
  );

  markers.forEach(m => {
    const cat = POI_CATEGORY_META[m.category] || POI_CATEGORY_META.info;
    const latlng = L.latLng(H - Number(m.y || 0), Number(m.x || 0));
    const titleText = m.title || cat.label;
    const icon = L.divIcon({
      className: 'poi-marker-wrap',
      html: `<div class="poi-marker-badge" data-cat="${escapeHtml(m.category || 'info')}" title="${escapeHtml(titleText)}">${getPoiIconHtml(m)}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    const marker = L.marker(latlng, { pane: 'poiPane', icon });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      showToast(`${titleText}${m.description ? ' — ' + m.description : ''}`);
    });
    marker.addTo(appState.poiLayer);
  });
}

export function renderLocalMarkers() {
  if (!appState.localMarkersLayer) return;
  appState.localMarkersLayer.clearLayers();
  if (!appState.localMarkersVisible || !appState.userProfile.telegramLinked) return;

  const { H } = appState.currentSvgViewBox;
  if (!H) return;

  const markers = (Array.isArray(appState.userProfile.localMarkers) ? appState.userProfile.localMarkers : []).filter(m =>
    m && m.building === appState.currentBuilding && Number(m.floor) === Number(appState.currentFloor)
  );

  markers.forEach(m => {
    const cat = POI_CATEGORY_META[m.category] || POI_CATEGORY_META.info;
    const latlng = L.latLng(H - Number(m.y || 0), Number(m.x || 0));
    const titleText = m.title || cat.label;
    const icon = L.divIcon({
      className: 'poi-marker-wrap',
      html: `<div class="poi-marker-badge is-local" data-cat="${escapeHtml(m.category || 'info')}" title="Личная метка: ${escapeHtml(titleText)}">${getPoiIconHtml(m)}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    const marker = L.marker(latlng, { pane: 'poiPane', icon });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      openLocalMarkerDetailModal(m);
    });
    marker.addTo(appState.localMarkersLayer);
  });
}

function openLocalMarkerDetailModal(markerObj) {
  if (!markerObj) return;
  const cat = POI_CATEGORY_META[markerObj.category] || POI_CATEGORY_META.info;
  const status = markerObj.moderationStatus || 'none';
  const statusLabelMap = {
    none: 'Личная метка (видна только вам)',
    local: 'Личная метка (видна только вам)',
    pending: 'Отправлена на модерацию',
    approved: 'Одобрена модератором (видна всем)',
    rejected: 'Отклонена модератором'
  };
  const statusText = statusLabelMap[status] || statusLabelMap.none;
  const canSubmitModeration = status === 'none' || status === 'local' || status === 'rejected';
  const bName = BUILDINGS[markerObj.building]?.name || markerObj.building || 'Корпус';
  const descText = String(markerObj.description || '').trim();

  openCommunityModal(
    `<span>${getPoiIconHtml(markerObj)}</span><span>${escapeHtml(markerObj.title || cat.label)}</span>`,
    `
      <div class="local-marker-desc-text ${descText ? '' : 'is-empty'}">
        ${descText ? escapeHtml(descText) : 'Описание отсутствует'}
      </div>
      <div class="community-modal-actions is-local-detail">
        <button type="button" class="community-icon-btn danger" id="local-marker-delete-btn" title="Удалить метку" aria-label="Удалить метку">
          <i class="mdi mdi-trash-can-outline"></i>
        </button>
        ${canSubmitModeration ? `<button type="button" class="community-btn primary" id="local-marker-mod-btn">Отправить на модерацию</button>` : ''}
      </div>
    `,
    (bodyEl, close) => {
      bodyEl.querySelector('#local-marker-delete-btn')?.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: appState.currentUserId, action: 'delete', markerId: markerObj.id })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось удалить метку');
            return;
          }
          appState.userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          renderLocalMarkers();
          close();
          showToast('Личная метка удалена');
        } catch (e) {
          showToast('Ошибка удаления метки');
        }
      });

      bodyEl.querySelector('#local-marker-mod-btn')?.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: appState.currentUserId, action: 'submit-moderation', markerId: markerObj.id })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось отправить метку на модерацию');
            return;
          }
          appState.userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          renderLocalMarkers();
          close();
          showToast('Метка отправлена на модерацию!');
        } catch (e) {
          showToast('Ошибка отправки на модерацию');
        }
      });
    },
    {
      eyebrow: `${bName} · ${markerObj.floor} этаж`,
      subtitleHtml: escapeHtml(statusText)
    }
  );
}

function openCommunityModal(titleHtml, bodyHtml, onReady, options = {}) {
  const backdrop = document.getElementById('community-modal-backdrop');
  if (!backdrop) return;
  let titleEl = document.getElementById('community-modal-title');
  let bodyEl = document.getElementById('community-modal-body');
  if (!titleEl || !bodyEl) {
    backdrop.innerHTML = `
      <div class="cheatsheet-modal-card community-modal-card">
        <div class="cheatsheet-modal-header">
          <div class="community-modal-title-group">
            <div class="modal-eyebrow hidden" id="community-modal-eyebrow"></div>
            <div class="cheatsheet-modal-title" id="community-modal-title"></div>
            <div class="modal-subtitle hidden" id="community-modal-subtitle"></div>
          </div>
          <div class="cheatsheet-modal-header-actions">
            <span class="modal-header-extra hidden" id="community-modal-extra"></span>
            <button type="button" class="cheatsheet-modal-close" id="community-modal-close" aria-label="Закрыть">✕</button>
          </div>
        </div>
        <div class="cheatsheet-modal-body community-modal-body" id="community-modal-body"></div>
      </div>
    `;
    titleEl = document.getElementById('community-modal-title');
    bodyEl = document.getElementById('community-modal-body');
  }
  const eyebrowEl = document.getElementById('community-modal-eyebrow');
  const subtitleEl = document.getElementById('community-modal-subtitle');
  const extraEl = document.getElementById('community-modal-extra');
  if (eyebrowEl) {
    if (options.eyebrow) {
      eyebrowEl.textContent = options.eyebrow;
      eyebrowEl.classList.remove('hidden');
    } else {
      eyebrowEl.textContent = '';
      eyebrowEl.classList.add('hidden');
    }
  }
  if (subtitleEl) {
    if (options.subtitleHtml) {
      subtitleEl.innerHTML = options.subtitleHtml;
      subtitleEl.classList.remove('hidden');
    } else {
      subtitleEl.innerHTML = '';
      subtitleEl.classList.add('hidden');
    }
  }
  if (extraEl) {
    if (options.headerExtraHtml) {
      extraEl.innerHTML = options.headerExtraHtml;
      extraEl.classList.remove('hidden');
    } else {
      extraEl.innerHTML = '';
      extraEl.classList.add('hidden');
    }
  }

  titleEl.innerHTML = titleHtml;
  bodyEl.innerHTML = bodyHtml;
  backdrop.classList.remove('hidden');

  const close = () => backdrop.classList.add('hidden');
  const closeBtn = document.getElementById('community-modal-close');
  if (closeBtn) closeBtn.onclick = close;
  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };
  if (typeof onReady === 'function') onReady(bodyEl, close);
}

export function requireTelegramAuthPrompt(featureName = 'этой функции') {
  if (appState.userProfile.telegramLinked && appState.currentUserId) return true;
  showToast(`Войдите через Telegram в профиле (справа сверху) для использования ${featureName}`);
  const btn = document.getElementById('user-menu-btn');
  if (btn) btn.click();
  return false;
}

export function openLessonNoteModal(noteKey, noteLabel) {
  if (!requireTelegramAuthPrompt('личных заметок к парам')) return;
  const rawVal = appState.userProfile.lessonNotes && appState.userProfile.lessonNotes[noteKey];
  const currentText = rawVal ? (typeof rawVal === 'object' ? String(rawVal.text || '') : String(rawVal)) : '';
  openCommunityModal(
    `<i class="mdi mdi-note-edit-outline"></i><span>Личная заметка к паре</span>`,
    `
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">${escapeHtml(noteLabel)}</div>
      <div class="community-form-field">
        <label class="community-form-label">Текст заметки (виден только вам)</label>
        <textarea class="community-textarea" id="lesson-note-textarea" maxlength="400" placeholder="Например: Сдать лабу №3, принести зачётку, ссылка на задание…">${escapeHtml(currentText)}</textarea>
      </div>
      <div class="community-modal-actions">
        ${currentText ? `<button type="button" class="community-btn danger" id="lesson-note-delete-btn">Удалить</button>` : ''}
        <button type="button" class="community-btn" id="lesson-note-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="lesson-note-save-btn">Сохранить</button>
      </div>
    `,
    (bodyEl, close) => {
      const ta = bodyEl.querySelector('#lesson-note-textarea');
      if (ta) setTimeout(() => ta.focus(), 40);

      const saveNote = async (textVal) => {
        try {
          const res = await fetch('/api/user/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: appState.currentUserId,
              lessonKey: noteKey,
              noteKey,
              noteText: textVal,
              text: textVal
            })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить заметку');
            return;
          }
          appState.userProfile.lessonNotes = data.lessonNotes || {};
          saveUserProfileLocalCache();
          close();
          if (appState.scheduleViewOpen) renderScheduleWorkspace();
          if (appState.panelMode === 'ai') renderAiPanel();
          if (appState.panelMode === 'room' && appState.currentRoomPanelId) {
            const rid = appState.currentRoomPanelId;
            appState.currentRoomPanelId = null;
            onRoomClick(rid, { pushHistory: false });
          }
          showToast(textVal ? 'Заметка сохранена' : 'Заметка удалена');
        } catch (e) {
          showToast('Ошибка сохранения заметки');
        }
      };

      bodyEl.querySelector('#lesson-note-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#lesson-note-delete-btn')?.addEventListener('click', () => saveNote(''));
      bodyEl.querySelector('#lesson-note-save-btn')?.addEventListener('click', () => {
        saveNote(ta ? ta.value.trim() : '');
      });
    }
  );
}

export function attachLessonNoteListeners(container) {
  if (!container) return;
  container.querySelectorAll('[data-note-key]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = el.dataset.noteKey;
      const label = el.dataset.noteLabel || '';
      if (key) openLessonNoteModal(key, label);
    });
  });
}

export function openBuffetReviewModal(roomId) {
  if (!requireTelegramAuthPrompt('оценки буфетов и столовых')) return;
  const meta = appState.roomsMeta[roomId];
  const roomName = formatRoomName(meta?.name || roomId);
  const bName = BUILDINGS[meta?.building]?.name || meta?.building || 'Корпус';
  const floorPart = meta?.floor != null ? ` · ${meta.floor} этаж` : '';
  const eyebrow = `${bName}${floorPart} · ${roomName}`;

  // Ищем существующий отзыв пользователя к этому буфету
  const existingReview = (appState.communityState.userReviews || []).find(r => r && r.roomId === roomId) ||
    (appState.communityState.reviews || []).find(r => r && r.roomId === roomId && r.authorId === appState.currentUserId);

  const initialRating = existingReview ? (Number(existingReview.rating) || 5) : 5;
  const initialText = existingReview ? (existingReview.text || '') : '';
  const isEditing = Boolean(existingReview);

  openCommunityModal(
    `<span>${isEditing ? 'Редактировать отзыв' : 'Оставить отзыв'}</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Ваша оценка</label>
        <div class="star-picker-row" id="review-star-picker" role="radiogroup" aria-label="Оценка">
          ${[1, 2, 3, 4, 5].map(n => `
            <button type="button" class="star-picker-btn ${n <= initialRating ? 'active' : ''}" data-star="${n}" title="${n} из 5" aria-label="${n} звёзд">
              <svg viewBox="0 0 24 24" class="star-picker-svg">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
            </button>
          `).join('')}
        </div>
      </div>
      <div class="community-form-field">
        <label class="community-form-label">Отзыв (меню, цены, очереди)</label>
        <textarea class="community-textarea" id="review-text-input" maxlength="500" placeholder="Поделитесь впечатлением о буфете или столовой…">${escapeHtml(initialText)}</textarea>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">Отзыв появится в карточке буфета после быстрой проверки модератором.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="review-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="review-submit-btn">${isEditing ? 'Сохранить' : 'Отправить'}</button>
      </div>
    `,
    (bodyEl, close) => {
      let rating = initialRating;
      const starBtns = bodyEl.querySelectorAll('[data-star]');
      const updateStarDisplay = (val) => {
        starBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.star) <= val));
      };
      starBtns.forEach(btn => {
        btn.addEventListener('mouseenter', () => {
          updateStarDisplay(Number(btn.dataset.star) || 5);
        });
        btn.addEventListener('mouseleave', () => {
          updateStarDisplay(rating);
        });
        btn.addEventListener('click', () => {
          rating = Number(btn.dataset.star) || 5;
          updateStarDisplay(rating);
        });
      });
      bodyEl.querySelector('#review-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#review-submit-btn')?.addEventListener('click', async () => {
        const text = bodyEl.querySelector('#review-text-input')?.value.trim() || '';
        try {
          const res = await fetch('/api/community/review', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: appState.currentUserId, roomId, rating, text })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить отзыв');
            return;
          }
          if (data.review) {
            // Обновляем локальный список отзывов пользователя
            if (!Array.isArray(appState.communityState.userReviews)) appState.communityState.userReviews = [];
            const idx = appState.communityState.userReviews.findIndex(r => r && r.roomId === roomId);
            if (idx !== -1) {
              appState.communityState.userReviews[idx] = data.review;
            } else {
              appState.communityState.userReviews.unshift(data.review);
            }
          }
          close();
          // Перезагружаем карточку помещения, чтобы отобразить обновлённый статус
          if (appState.panelMode === 'room' && appState.currentRoomPanelId === roomId) {
            appState.currentRoomPanelId = null;
            onRoomClick(roomId, { pushHistory: false });
          }
          showToast(isEditing ? 'Отзыв обновлён!' : 'Спасибо! Отзыв отправлен на модерацию');
        } catch (e) {
          showToast('Ошибка отправки отзыва');
        }
      });
    },
    { eyebrow }
  );
}

export function openRoomDescriptionSuggestModal(roomId) {
  if (!requireTelegramAuthPrompt('предложения описаний кабинетов')) return;
  const meta = appState.roomsMeta[roomId];
  const roomName = formatRoomName(meta?.name || roomId);
  openCommunityModal(
    `<i class="mdi mdi-pencil-plus-outline"></i><span>Описание: ${escapeHtml(roomName)}</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Предложите описание или ориентир для кабинета</label>
        <textarea class="community-textarea" id="desc-suggest-input" maxlength="600" placeholder="Например: Кафедра ЭВМ, вход через 336а, есть проектор и розетки у окна…">${escapeHtml(meta?.description || '')}</textarea>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">После проверки в админ-панели описание обновится на карте для всех студентов.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="desc-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="desc-submit-btn">Отправить</button>
      </div>
    `,
    (bodyEl, close) => {
      bodyEl.querySelector('#desc-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#desc-submit-btn')?.addEventListener('click', async () => {
        const description = bodyEl.querySelector('#desc-suggest-input')?.value.trim() || '';
        if (!description) {
          showToast('Введите текст описания');
          return;
        }
        try {
          const res = await fetch('/api/community/description', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: appState.currentUserId, roomId, description })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось отправить предложение');
            return;
          }
          close();
          showToast('Описание отправлено на модерацию!');
        } catch (e) {
          showToast('Ошибка соединения с сервером');
        }
      });
    }
  );
}

export function openAddLocalMarkerModal(svgX, svgY) {
  if (!requireTelegramAuthPrompt('добавления личных меток на карту')) return;
  const currentList = Array.isArray(appState.userProfile.localMarkers) ? appState.userProfile.localMarkers : [];
  if (currentList.length >= 10) {
    showToast('Достигнут лимит: не более 10 личных меток. Удалите старую метку, чтобы добавить новую.');
    return;
  }
  const bName = BUILDINGS[appState.currentBuilding]?.name || '';
  const defaultIconItem = LOCAL_MARKER_ICONS[0];
  const iconsStripHtml = LOCAL_MARKER_ICONS.map((item, idx) => `
    <button type="button" class="local-icon-chip ${idx === 0 ? 'active' : ''}" data-icon="${escapeHtml(item.icon)}" data-cat="${escapeHtml(item.category)}" title="${escapeHtml(item.label)}" aria-label="${escapeHtml(item.label)}">
      <i class="mdi ${escapeHtml(item.icon)}"></i>
    </button>
  `).join('');

  openCommunityModal(
    `<span>Новая личная метка</span>`,
    `
      <div class="community-form-field">
        <label class="community-form-label">Иконка</label>
        <div class="local-icon-strip" id="local-icon-strip">${iconsStripHtml}</div>
      </div>
      <div class="community-form-field">
        <label class="community-form-label" for="poi-title-input">Название</label>
        <input type="text" class="community-input" id="poi-title-input" maxlength="60" placeholder="Любимое место с розеткой">
      </div>
      <div class="community-form-field">
        <label class="community-form-label" for="poi-desc-input">Описание</label>
        <input type="text" class="community-input" id="poi-desc-input" maxlength="200" placeholder="У окна слева, всегда свободно">
      </div>
      <div style="font-size:11.5px;color:var(--text-muted)">Метка видна только вам. Нажмите на неё на карте, чтобы удалить или отправить на модерацию.</div>
      <div class="community-modal-actions">
        <button type="button" class="community-btn" id="poi-cancel-btn">Отмена</button>
        <button type="button" class="community-btn primary" id="poi-submit-btn">Сохранить метку</button>
      </div>
    `,
    (bodyEl, close) => {
      let selectedIcon = defaultIconItem.icon;
      let selectedCat = defaultIconItem.category;
      let selectedLabel = defaultIconItem.label;

      const stripEl = bodyEl.querySelector('#local-icon-strip');
      if (stripEl) {
        stripEl.addEventListener('wheel', (e) => {
          if (e.deltaY !== 0) {
            e.preventDefault();
            stripEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
        stripEl.querySelectorAll('.local-icon-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            stripEl.querySelectorAll('.local-icon-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            selectedIcon = chip.dataset.icon || defaultIconItem.icon;
            selectedCat = chip.dataset.cat || 'info';
            selectedLabel = chip.title || 'Метка';
          });
        });
      }

      bodyEl.querySelector('#poi-cancel-btn')?.addEventListener('click', close);
      bodyEl.querySelector('#poi-submit-btn')?.addEventListener('click', async () => {
        const title = bodyEl.querySelector('#poi-title-input')?.value.trim() || selectedLabel;
        const description = bodyEl.querySelector('#poi-desc-input')?.value.trim() || '';
        try {
          const res = await fetch('/api/user/local-markers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: appState.currentUserId,
              action: 'create',
              building: appState.currentBuilding,
              floor: appState.currentFloor,
              x: Math.round(svgX),
              y: Math.round(svgY),
              category: selectedCat,
              icon: selectedIcon,
              title,
              description
            })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showToast(data.error || 'Не удалось сохранить личную метку');
            return;
          }
          appState.userProfile.localMarkers = Array.isArray(data.localMarkers) ? data.localMarkers : [];
          saveUserProfileLocalCache();
          if (!appState.localMarkersVisible) {
            appState.localMarkersVisible = true;
            updatePoiToggleBtnUI();
          }
          renderLocalMarkers();
          close();
          showToast(`Личная метка сохранена (${appState.userProfile.localMarkers.length}/10)`);
        } catch (e) {
          showToast('Ошибка сохранения метки');
        }
      });
    },
    {
      eyebrow: `${bName} · ${appState.currentFloor} этаж`,
      headerExtraHtml: `${currentList.length}/10`
    }
  );
}

