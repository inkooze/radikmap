const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const FIREBASE_CONFIG_FILE = path.join(__dirname, '..', 'firebase-applet-config.json');
const APP_STORAGE_KEY = 'radikmap-v1-store';

/**
 * Полный каталог шаблонов сообщений Telegram-бота с описанием переменных и дефолтным Markdown-текстом.
 */
const DEFAULT_BOT_CONFIG = {
  webappUrl: 'https://radikmap.ai.studio/',
  testRecipientTgId: 1252333122,
  testRecipientName: 'Роман',
  freePageSize: 10,
  scheduleShowBreak: true,
  scheduleMergeSubgroups: true,
  scheduleOpenAllDays: false,
  defaultButtonMode: 'inline',
  defaultButtonsPerRow: 1
};

const DEFAULT_BOT_TEMPLATES = {
  start_welcome: {
    id: 'start_welcome',
    title: 'Главное приветствие (/start)',
    category: 'Авторизация и старт',
    trigger: 'Команда /start',
    description: 'Первое Rich-сообщение при запуске бота вместе с 6-значным кодом быстрого входа.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'username', label: 'Telegram @username', sample: 'roman_rsreu' },
      { key: 'code', label: '6-значный код входа', sample: '482910' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' },
      { key: 'scheduleUrl', label: 'Ссылка на расписание', sample: 'https://radikmap.ai.studio/?view=schedule' }
    ],
    defaultText:
      '### 👋 Добро пожаловать в RadikMap, {{name}}!\n\n' +
      '> 🗺️ *Интерактивная карта* корпусов, этажей и маршрутов в 2.5D\n' +
      '> 🗓️ *Актуальное расписание* групп, преподавателей и общих окон\n' +
      '> ⚡️ *Свободные аудитории* в реальном времени по этажам\n' +
      '> 🔔 *Напоминания* за 15 мин до каждой пары и вечерняя сводка\n' +
      '> 📝 *Личные заметки* к парам и полезные метки Wi-Fi / розеток\n\n' +
      '> 🛜 *Оффлайн-доступ:* открой карту с интернетом хотя бы один раз — планы этажей и загруженные расписания будут работать даже без сети!\n\n' +
      '> 🔑 Код быстрого входа на сайте: =={{code}}==',
    defaultButtons: [
      { text: '🗺 Открыть карту РГРТУ', type: 'webapp', value: '{{webappUrl}}', style: 'primary' },
      { text: '📅 Открыть расписание', type: 'webapp', value: '{{scheduleUrl}}', style: 'success' }
    ]
  },
  start_menu_prompt: {
    id: 'start_menu_prompt',
    title: 'Меню действий под приветствием (/start)',
    category: 'Авторизация и старт',
    trigger: 'Второе сообщение при /start (с inline-кнопками)',
    description: 'Компактная панель быстрых действий после приветствия.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText:
      '### ⚡ Быстрые действия\n\n' +
      '> Выбери нужный раздел кнопкой ниже или просто напиши вопрос *ИИ\'шке* прямо сюда в чат.\n\n' +
      '[--Например: «Где сейчас Скворцов?», «Свободные на 3 этаже», «Расписание 546 на завтра»--]',
    defaultButtons: [
      { text: '🔑 Код входа для сайта', type: 'callback', value: 'login_code', style: 'primary' },
      { text: '👤 Профиль и уведомления', type: 'callback', value: 'my_profile' },
      { text: '🟢 Свободные аудитории', type: 'callback', value: 'free_now', style: 'success' }
    ]
  },
  start_webauth_success: {
    id: 'start_webauth_success',
    title: 'Подтверждение входа на сайте (/start login_...)',
    category: 'Авторизация и старт',
    trigger: 'Переход по кнопке «Войти через Telegram» с сайта',
    description: 'Отправляется после успешного подтверждения браузерной сессии входа.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'username', label: 'Telegram @username', sample: 'roman_rsreu' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' },
      { key: 'scheduleUrl', label: 'Ссылка на расписание', sample: 'https://radikmap.ai.studio/?view=schedule' }
    ],
    defaultText:
      '### ✅ Вход на сайт подтверждён, {{name}}!\n\n' +
      '> 🔄 *Синхронизация активна:* твой профиль, заметки к парам, избранные кабинеты и настройки уведомлений успешно привязаны.\n\n' +
      '[--Можешь вернуться обратно в браузер или открыть приложение кнопкой ниже.--]',
    defaultButtons: [
      { text: '🗺 Открыть карту', type: 'webapp', value: '{{webappUrl}}', style: 'primary' },
      { text: '📅 Открыть расписание', type: 'webapp', value: '{{scheduleUrl}}' }
    ]
  },
  start_webauth_manage_prompt: {
    id: 'start_webauth_manage_prompt',
    title: 'Подсказка профиля после входа',
    category: 'Авторизация и старт',
    trigger: 'Второе сообщение после авто-входа',
    description: 'Короткий блок над inline-кнопкой «👤 Мой профиль и уведомления».',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText:
      '> 🔔 Управлять расписанием и напоминаниями за 15 минут до пар можно прямо в боте:',
    defaultButtons: [
      { text: '👤 Мой профиль и уведомления', type: 'callback', value: 'my_profile', style: 'primary' }
    ]
  },
  login_command: {
    id: 'login_command',
    title: 'Код входа по команде /login',
    category: 'Авторизация и старт',
    trigger: 'Команда /login',
    description: 'Отправляет пользователю новый 6-значный одноразовый код без лишних кнопок.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'code', label: '6-значный код входа', sample: '482910' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 🔑 Новый код входа: =={{code}}==\n\n' +
      '> Введи этот 6-значный код в окне профиля (👤) на сайте Карты РГРТУ.\n' +
      '> ⏱ *Срок действия:* 10 минут (код одноразовый).',
    defaultButtons: []
  },
  login_callback: {
    id: 'login_callback',
    title: 'Код входа по inline-кнопке',
    category: 'Авторизация и старт',
    trigger: 'Кнопка «🔑 Код входа для сайта»',
    description: 'Ответ бота при нажатии inline-кнопки получения кода входа.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'code', label: '6-значный код входа', sample: '482910' }
    ],
    defaultText:
      '### 🔑 Новый код входа: =={{code}}==\n\n' +
      '> Введи его в окне профиля (👤) на сайте Карты РГРТУ.\n' +
      '> ⏱ *Действует 10 минут.*',
    defaultButtons: []
  },
  profile_card: {
    id: 'profile_card',
    title: 'Карточка профиля и уведомлений (/my)',
    category: 'Профиль и уведомления',
    trigger: 'Команда /my и кнопка «Мой профиль»',
    description: 'Rich-таблица со статусом пользователя, выбранной группой/ФИО и тумблером уведомлений.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'username', label: 'Telegram @username', sample: 'roman_rsreu' },
      { key: 'role', label: 'Роль (Студент / Преподаватель)', sample: 'Студент' },
      { key: 'target', label: 'Выбранная группа или ФИО', sample: '546' },
      { key: 'notifStatus', label: 'Статус уведомлений', sample: 'Включены ✅' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 👤 Профиль RadikMap — {{name}}\n\n' +
      '| Параметр | Значение |\n' +
      '| :--- | :--- |\n' +
      '| 🎓 Статус | *{{role}}* |\n' +
      '| 📅 Расписание | =={{target}}== |\n' +
      '| 🔔 Напоминания за 15 мин | *{{notifStatus}}* |\n\n' +
      '> 💡 Сменить учебную группу или преподавателя можно на сайте в меню профиля (👤) — бот подхватит изменения мгновенно.',
    defaultButtons: [
      { text: '🔔 Уведомления (Вкл / Выкл)', type: 'callback', value: 'toggle_notif', style: 'primary' },
      { text: '📅 Настроить профиль на сайте', type: 'webapp', value: '{{webappUrl}}' }
    ]
  },
  lesson_reminder: {
    id: 'lesson_reminder',
    title: 'Уведомление за 15 минут до начала пары',
    category: 'Профиль и уведомления',
    trigger: 'Автоматическое напоминание за 15 мин до пары и тест из админки',
    description: 'Rich-карточка уведомления о предстоящем занятии со структурированной таблицей деталей и кнопкой аудитории на карте.',
    variables: [
      { key: 'minutesLeft', label: 'Точное число минут до начала пары в момент отправки', sample: '15' },
      { key: 'typeTagEmoji', label: 'Эмодзи типа пары (📖 / ✒️ / 🔬 / 💬 / ✅ / 🎓)', sample: '🔬' },
      { key: 'typeTag', label: 'Тип занятия без скобок (Лек. / Упр. / Лаб. / Конс. / Зач. / Экз.)', sample: 'Лаб.' },
      { key: 'type', label: 'Тип занятия (синоним typeTag)', sample: 'Лаб.' },
      { key: 'subject', label: 'Название дисциплины', sample: 'Интеллектуальные методы оптимизации' },
      { key: 'time', label: 'Время начала и конца пары', sample: '08:10–09:45' },
      { key: 'startUnix', label: 'UNIX-время начала пары (для tg-time)', sample: '1794818400' },
      { key: 'breakTime', label: 'Время 5-минутного перерыва внутри пары', sample: '08:55–09:00' },
      { key: 'room', label: 'Номер или название аудитории (отдельно)', sample: '204а' },
      { key: 'building', label: 'Название корпуса (отдельно)', sample: 'Главный корпус' },
      { key: 'floor', label: 'Номер этажа (отдельно)', sample: '2' },
      { key: 'lecturer', label: 'ФИО преподавателя или нескольких преподавателей по подгруппам', sample: 'проф. Скворцов С.В. (п.г. 1), асс. Анисимов К.В. (п.г. 2)' },
      { key: 'group', label: 'Номер учебной группы (чистый текст без подписи)', sample: '546' },
      { key: 'subgroup', label: 'Подгруппа (чистый текст без подписи)', sample: 'п.г. 1, п.г. 2' },
      { key: 'dayName', label: 'День недели занятия (чистый текст)', sample: 'Четверг' },
      { key: 'dayNote', label: 'Пометка дня (чистый текст без скобок)', sample: 'Четверг' },
      { key: 'locationLine', label: 'Составная локация (аудитория, корпус, этаж)', sample: '204а, Главный корпус, 2 этаж' },
      { key: 'extraInfo', label: 'Составная строка (преподаватель, группа, подгруппа)', sample: 'проф. Скворцов С.В. (п.г. 1), асс. Анисимов К.В. (п.г. 2), 546' },
      { key: 'name', label: 'Имя получателя', sample: 'Роман' },
      { key: 'target', label: 'Целевая группа или ФИО профиля', sample: '546' },
      { key: 'roomUrl', label: 'Ссылка на аудиторию на карте', sample: 'https://radikmap.ai.studio/?room=C_auditori_204a' },
      { key: 'scheduleUrl', label: 'Ссылка на расписание', sample: 'https://radikmap.ai.studio/?view=schedule' }
    ],
    defaultText:
      '### 🔔 Через {{minutesLeft}} мин начало пары!\n\n' +
      '> {{typeTagEmoji}} =={{typeTag}}== *{{subject}}*\n' +
      '> 📍 Аудитория *{{room}}* ({{building}}, {{floor}} этаж)\n\n' +
      '| Деталь | Информация |\n' +
      '| :--- | :--- |\n' +
      '| 🕒 Время пары | `{{time}}`<br>[--пер. {{breakTime}}--] |\n' +
      '| 👤 Преподаватель | {{lecturer}} |\n' +
      '| 👥 Группа | `{{target}}` |\n\n' +
      '[--Открой маршрут до аудитории {{room}} одной кнопкой ниже:--]',
    defaultButtons: [
      { text: '🗺 Аудитория {{room}} на карте', type: 'webapp', value: '{{roomUrl}}', style: 'primary' },
      { text: '📅 Полное расписание', type: 'webapp', value: '{{scheduleUrl}}' }
    ]
  },
  next_day_reminder: {
    id: 'next_day_reminder',
    title: 'Уведомление на завтра (за день до занятий)',
    category: 'Профиль и уведомления',
    trigger: 'Автоматическое вечернее уведомление за день до пар (после 18:00 МСК) и тест из админки',
    description: 'Вечерняя Rich-сводка на завтра с выносной цитатой и таблицей всех занятий (без лишнего столбца Ауд.).',
    variables: [
      { key: 'name', label: 'Имя получателя', sample: 'Роман' },
      { key: 'target', label: 'Целевая группа или ФИО профиля', sample: '546' },
      { key: 'dayName', label: 'День недели завтра', sample: 'Четверг' },
      { key: 'date', label: 'Дата завтрашнего дня', sample: '19 ноября' },
      { key: 'lessonsCount', label: 'Количество пар завтра (подгруппы объединены)', sample: '2' },
      { key: 'firstLessonTime', label: 'Время начала первой пары', sample: '08:10' },
      {
        key: 'lessonsList',
        label: 'Таблица пар на завтра (2 колонки: Время с перерывом | Занятие с аудиторией)',
        sample:
          '| Время | Занятие |\n' +
          '| :--- | :--- |\n' +
          '| `08:10–09:45`<br>[--пер. 08:55–09:00--] | 🔬 *Лаб. Интеллектуальные методы оптимизации*<br>• _п.г. 1:_ проф. Скворцов С.В. · *ауд. 204а*<br>• _п.г. 2:_ асс. Анисимов К.В. · *ауд. 204а* |\n' +
          '| `09:55–11:30`<br>[--пер. 10:40–10:45--] | 🔬 *Лаб. Интеллектуальные методы оптимизации*<br>• _п.г. 1:_ проф. Скворцов С.В. · *ауд. 204а*<br>• _п.г. 2:_ асс. Анисимов К.В. · *ауд. 204а* |'
      },
      { key: 'scheduleUrl', label: 'Ссылка на расписание', sample: 'https://radikmap.ai.studio/?view=schedule' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 🌙 Расписание на завтра — {{dayName}} ({{date}})\n\n' +
      '> 👥 *{{target}}* · пар завтра: =={{lessonsCount}}== · к первой паре к `{{firstLessonTime}}`\n\n' +
      ':::collapse open {{dayName}} · {{date}} ({{lessonsCount}} пары)\n' +
      '{{lessonsList}}\n' +
      ':::\n\n' +
      '[--Нажми на заголовок дня, чтобы свернуть или развернуть таблицу.--]',
    defaultButtons: [
      { text: '📅 Открыть расписание на сайте', type: 'webapp', value: '{{scheduleUrl}}', style: 'primary' },
      { text: '🗺 Открыть карту корпуса', type: 'webapp', value: '{{webappUrl}}' }
    ]
  },
  help_command: {
    id: 'help_command',
    title: 'Справка по командам (/help)',
    category: 'Команды и навигация',
    trigger: 'Команда /help',
    description: 'Rich-таблица доступных команд Telegram-бота и выносная подсказка по ИИ\'шке.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 📖 Команды и возможности RadikMap\n\n' +
      '| Команда | Назначение |\n' +
      '| :--- | :--- |\n' +
      '| `/start` | Главное меню и код быстрого входа |\n' +
      '| `/schedule` | Расписание группы или преподавателя (`546`, `Скворцов`) |\n' +
      '| `/free` | Свободные аудитории сейчас (с фильтром по этажам) |\n' +
      '| `/my` | Профиль и напоминания за 15 минут до пар |\n' +
      '| `/map` | Открыть интерактивную 2.5D-карту РГРТУ |\n' +
      '| `/login` | Получить 6-значный код входа на сайт |\n\n' +
      '> 💬 *ИИ\'шка в чате:* можно просто написать вопрос обычным текстом — например, «какие пары завтра», «где сейчас Скворцов» или «свободные на 3 этаже».',
    defaultButtons: [
      { text: '🗺 Открыть карту РГРТУ', type: 'webapp', value: '{{webappUrl}}', style: 'primary' }
    ]
  },
  map_command: {
    id: 'map_command',
    title: 'Ответ на команду /map',
    category: 'Команды и навигация',
    trigger: 'Команда /map',
    description: 'Подсказка для открытия интерактивной карты.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 🗺 Интерактивная карта РГРТУ\n\n' +
      '> Нажми кнопку ниже, чтобы открыть 2.5D-карту корпусов, маршруты между аудиториями и слои кампуса (деканаты, кафедры, буфеты, ректорат).\n\n' +
      '[--Карта работает в том числе в оффлайн-режиме после первой загрузки.--]',
    defaultButtons: [
      { text: '🗺 Открыть карту РГРТУ', type: 'webapp', value: '{{webappUrl}}', style: 'primary' }
    ]
  },
  schedule_command: {
    id: 'schedule_command',
    title: 'Ответ на команду /schedule',
    category: 'Команды и навигация',
    trigger: 'Команда /schedule',
    description: 'Подсказка для открытия расписания.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' },
      { key: 'scheduleUrl', label: 'Ссылка на расписание', sample: 'https://radikmap.ai.studio/?view=schedule' }
    ],
    defaultText:
      '### 📅 Расписание занятий РГРТУ\n\n' +
      '> Напиши номер группы или фамилию преподавателя прямо в чат или после команды:\n' +
      '> • `/schedule 546`\n' +
      '> • `/schedule Скворцов`\n\n' +
      '[--Или открой полную интерактивную таблицу семестра по кнопке ниже:--]',
    defaultButtons: [
      { text: '📅 Открыть расписание на сайте', type: 'webapp', value: '{{scheduleUrl}}', style: 'primary' }
    ]
  },
  free_loading: {
    id: 'free_loading',
    title: 'Индикатор загрузки (/free)',
    category: 'Свободные аудитории',
    trigger: 'Команда /free (старт запроса)',
    description: 'Короткое сообщение пока бот запрашивает список свободных кабинетов.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText: '> ⏳ Проверяю свободные аудитории по текущему расписанию…',
    defaultButtons: []
  },
  free_warming: {
    id: 'free_warming',
    title: 'Кэш расписания прогревается (/free)',
    category: 'Свободные аудитории',
    trigger: 'Команда /free (статус 503)',
    description: 'Отправляется, если сервер ещё загружает расписание с сайта РГРТУ.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText:
      '### ⏳ Кэш расписания прогревается\n\n' +
      '> Данные с сервера РГРТУ загружаются. Повтори команду `/free` через 30–60 секунд.',
    defaultButtons: []
  },
  free_empty: {
    id: 'free_empty',
    title: 'Свободных аудиторий нет (/free)',
    category: 'Свободные аудитории',
    trigger: 'Команда /free (пустой список)',
    description: 'Показывается, если все аудитории выбранного этажа сейчас заняты.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText:
      '### 😔 Свободных аудиторий сейчас нет\n\n' +
      '> Попробуй выбрать другой этаж кнопками ниже или открой карту корпуса, чтобы посмотреть время окончания текущих пар.',
    defaultButtons: []
  },
  free_list: {
    id: 'free_list',
    title: 'Список свободных аудиторий (/free)',
    category: 'Свободные аудитории',
    trigger: 'Команда /free и переключение этажей/страниц',
    description: 'Выводит количество и постраничную Rich-таблицу по 10 свободных аудиторий (без колонки Этаж) с кнопками этажей.',
    variables: [
      { key: 'totalCount', label: 'Свободных аудиторий (по текущему фильтру)', sample: '86' },
      { key: 'floorLabel', label: 'Текущий фильтр этажа', sample: 'Все этажи (0–4)' },
      { key: 'pageInfo', label: 'Номер текущей страницы', sample: 'Стр. 1 из 9' },
      {
        key: 'roomsList',
        label: 'Таблица из 10 аудиторий со статусом (2 колонки: Ауд. | Статус)',
        sample:
          '| Ауд. | Статус |\n' +
          '| :--- | :--- |\n' +
          '| *100* | ==до конца дня== |\n' +
          '| *106а* | `до 13:15` |\n' +
          '| *118* | ==до конца дня== |\n' +
          '| *125* | `до 15:10` |\n' +
          '| *130* | ==до конца дня== |'
      },
      { key: 'moreFooter', label: 'Подпись под таблицей', sample: 'Показаны 1–10 из 86 · выбери этаж или листай страницы кнопками ниже' },
      { key: 'webappUrl', label: 'Ссылка на карту', sample: 'https://radikmap.ai.studio/' }
    ],
    defaultText:
      '### 🟢 Свободно в Главном корпусе: =={{totalCount}}==\n\n' +
      '> 🏢 Фильтр: *{{floorLabel}}* · {{pageInfo}}\n\n' +
      '{{roomsList}}\n\n' +
      '[--{{moreFooter}}--]',
    defaultButtons: [
      { text: '🗺 Посмотреть на карте', type: 'webapp', value: '{{webappUrl}}', style: 'success' }
    ]
  },
  free_callback_hint: {
    id: 'free_callback_hint',
    title: 'Подсказка по кнопке «Свободные аудитории»',
    category: 'Свободные аудитории',
    trigger: 'Кнопка «🟢 Свободные аудитории»',
    description: 'Используется как резервная подсказка, если интерактивный список отключён.',
    variables: [
      { key: 'name', label: 'Имя пользователя', sample: 'Роман' }
    ],
    defaultText: '> Нажми `/free`, чтобы открыть интерактивную таблицу свободных аудиторий по этажам.',
    defaultButtons: []
  }
};

function escapeTelegramHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SUBSCRIPT_MAP = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  'a': 'ₐ', 'e': 'ₑ', 'h': 'ₕ', 'i': 'ᵢ', 'j': 'ⱼ', 'k': 'ₖ', 'l': 'ₗ', 'm': 'ₘ', 'n': 'ₙ', 'o': 'ₒ',
  'p': 'ₚ', 'r': 'ᵣ', 's': 'ₛ', 't': 'ₜ', 'u': 'ᵤ', 'v': 'ᵥ', 'x': 'ₓ'
};

const SUPERSCRIPT_MAP = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ', 'i': 'ⁱ'
};

function toUnicodeSubscript(text) {
  return String(text || '').split('').map(ch => SUBSCRIPT_MAP[ch] || SUBSCRIPT_MAP[ch.toLowerCase()] || ch).join('');
}

function toUnicodeSuperscript(text) {
  return String(text || '').split('').map(ch => SUPERSCRIPT_MAP[ch] || SUPERSCRIPT_MAP[ch.toLowerCase()] || ch).join('');
}

function cleanInterpolatedLines(str) {
  return String(str || '')
    .split('\n')
    .map(line => line
      .replace(/\(\s*перерыв\s*(?:<code><\/code>|``)?\s*\)/gi, '')
      .replace(/\s*\(\s*к\s*(?:<code><\/code>|``)?\s*\)/gi, '')
      .replace(/\(\s*,\s*(\d+\s*эт\.?|\d+\s*этаж)\)/gi, '($1)')
      .replace(/\(\s*([^,()]+),\s*эт\.?\)/gi, '($1)')
      .replace(/\(\s*([^,()]+),\s*этаж\)/gi, '($1)')
      .replace(/\(\s*,?\s*(?:этаж|эт\.)\s*\)/gi, '')
      .replace(/[ \t]+$/g, '')
    )
    .filter(line => {
      const plain = line.replace(/<[^>]+>/g, '').trim();
      if (/^(?:👤|👥|📍|🕒)\s*[^:]+:\s*$/.test(plain)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatVariableTelegramMarkdown(escapedVal) {
  let v = String(escapedVal || '');
  if (!v) return '';
  v = v.replace(/&lt;br\s*\/?&gt;/gi, '\n  ');
  const codes = [];
  v = v.replace(/`([^`\n]+)`/g, (_, c) => {
    const idx = codes.length;
    codes.push(`<code>${c}</code>`);
    return `ZXVVARCODE${idx}VXZ`;
  });
  v = v.replace(/\[--([^\n\]]+)--\]/g, '<i>$1</i>');
  v = v.replace(/\*\*([^\n*]+)\*\*/g, '<b>$1</b>');
  v = v.replace(/__([^\n_]+)__/g, '<u>$1</u>');
  v = v.replace(/~~([^\n~]+)~~/g, '<s>$1</s>');
  v = v.replace(/==([^\n=]+)==/g, '<code>$1</code>');
  v = v.replace(/\|\|([^\n|]+)\|\|/g, '<tg-spoiler>$1</tg-spoiler>');
  v = v.replace(/(^|[\s(>«"'—–-])\*([^\n*]+)\*(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<b>$2</b>');
  v = v.replace(/(^|[\s(>«"'—–-])_([^\n_]+)_(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<i>$2</i>');
  v = v.replace(/ZXVVARCODE(\d+)VXZ/g, (_, idx) => codes[Number(idx)] || '');
  return v;
}

function formatTelegramLineBlockElements(rawLine) {
  let line = String(rawLine == null ? '' : rawLine);

  // Разделитель (--- или ─── или ***)
  if (/^\s*(?:---+|───+|\*\*\*+)\s*$/.test(line)) {
    return '──────────────────';
  }

  // Заголовки H1..H6 (# .. ######)
  const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
  if (headingMatch) {
    const level = headingMatch[1].length;
    const content = headingMatch[2].trim();
    if (level <= 2) return `<b>${content.toUpperCase()}</b>`;
    if (level <= 4) return `<b>${content}</b>`;
    return `<b><i>${content}</i></b>`;
  }

  // Контрольный список (чек-лист): - [x] / * [x] / • [x] / [ ]
  line = line
    .replace(/^(\s*)(?:[-*•]\s+)?\[\s*[xXхХ✓✔]\s*\]\s+(.+)$/, '$1☑️ <s>$2</s>')
    .replace(/^(\s*)(?:[-*•]\s+)?\[\s*\]\s+(.+)$/, '$1⬜ $2');

  // Маркированный список (- пункт или * пункт -> • пункт; одиночный * без пробела не трогаем)
  line = line.replace(/^(\s*)[-*]\s+/, '$1• ');

  return line;
}

function isMarkdownTableSeparatorLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  if (!cells.length) return false;
  return cells.every(c => /^:?-{2,}:?$/.test(c));
}

function splitMarkdownTableCells(line) {
  const trimmed = String(line || '').trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(c => c.trim());
}

function parseTableAlignments(sepLine) {
  return splitMarkdownTableCells(sepLine).map(cell => {
    if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
    if (cell.endsWith(':')) return 'right';
    return 'left';
  });
}

function isMarkdownTableRowLine(line) {
  const t = String(line || '').trim();
  return t.startsWith('|') && t.endsWith('|') && t.length >= 3 && (t.match(/\|/g) || []).length >= 2;
}

/**
 * Конвертирует расширенный Telegram Markdown в legacy HTML (parse_mode: 'HTML') для fallback-отправки.
 */
function renderTelegramMarkdownToHtml(markdownText, variables = {}) {
  const raw = String(markdownText == null ? '' : markdownText);
  if (!raw) return '';

  const richMarkdownKeys = new Set(['lessonsList', 'roomsList']);

  // 1. Заменяем переменные {{key}} на уникальные токены до парсинга Markdown
  const varTokens = [];
  const withVarTokens = raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    const val = Object.prototype.hasOwnProperty.call(variables, key)
      ? String(variables[key] == null ? '' : variables[key])
      : '';
    const idx = varTokens.length;
    const escaped = escapeTelegramHtml(val);
    if (richMarkdownKeys.has(key)) {
      // Если переменная содержит Markdown-таблицу — переводим её в читаемый список для legacy fallback
      const rawLines = escaped.split('\n');
      const fallbackLines = [];
      for (let i = 0; i < rawLines.length; i++) {
        const cur = rawLines[i];
        if (isMarkdownTableRowLine(cur)) {
          if (i + 1 < rawLines.length && isMarkdownTableSeparatorLine(rawLines[i + 1])) {
            i++; // пропускаем заголовок + разделитель
            continue;
          }
          const cells = splitMarkdownTableCells(cur)
            .map((cell, cIdx) => cIdx === 0
              ? cell.replace(/&lt;br\s*\/?&gt;/gi, ' · ')
              : cell.replace(/&lt;br\s*\/?&gt;/gi, '\n  '))
            .filter(Boolean);
          if (cells.length) fallbackLines.push(`• ${cells.join(' — ')}`);
          continue;
        }
        if (isMarkdownTableSeparatorLine(cur)) continue;
        fallbackLines.push(formatTelegramLineBlockElements(cur));
      }
      varTokens.push(formatVariableTelegramMarkdown(fallbackLines.join('\n')));
    } else {
      varTokens.push(escaped);
    }
    return `ZXVVARTOKEN${idx}VXZ`;
  });

  // 2. Экранируем HTML-символы в самом шаблоне
  let text = escapeTelegramHtml(withVarTokens);

  // 3. Защищаем блоки кода ```...``` и инлайн-код `...`
  const codeBlocks = [];
  text = text.replace(/```(?:[a-zA-Z0-9_-]*\n)?([\s\S]*?)```/g, (_, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${code.replace(/^\n+|\n+$/g, '')}</code></pre>`);
    return `ZXVCODEBLOCK${idx}VXZ`;
  });

  const inlineCodes = [];
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code>${code}</code>`);
    return `ZXVINLINECODE${idx}VXZ`;
  });

  // 4. Сворачиваемые блоки :::collapse [open] Title\n...\n::: -> <blockquote expandable>
  text = text.replace(/:::collapse(?:\s+(?:open\s+)?([^\n]*))?\n?([\s\S]*?)\n?:::/gi, (_, title, body) => {
    const head = title && title.trim() ? `<b>${title.trim()}</b>\n` : '';
    const innerLines = String(body || '').trim().split('\n').map(formatTelegramLineBlockElements).join('\n');
    return `<blockquote expandable>${head}${innerLines}</blockquote>`;
  });

  // 5. Ссылки [текст](https://...)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|ZXVVARTOKEN\d+VXZ)\)/g, (_, label, url) => {
    return `<a href="${url}">${label}</a>`;
  });

  // 6. Построчная обработка + таблицы в шаблоне
  const lines = text.split('\n');
  const processedLines = [];
  let quoteBuffer = [];
  let expandableQuoteBuffer = [];

  const flushQuotes = () => {
    if (quoteBuffer.length > 0) {
      processedLines.push(`<blockquote>${quoteBuffer.join('\n')}</blockquote>`);
      quoteBuffer = [];
    }
    if (expandableQuoteBuffer.length > 0) {
      processedLines.push(`<blockquote expandable>${expandableQuoteBuffer.join('\n')}</blockquote>`);
      expandableQuoteBuffer = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Markdown-таблица в legacy fallback -> blockquote со строками
    if (isMarkdownTableRowLine(line) && i + 1 < lines.length && isMarkdownTableSeparatorLine(lines[i + 1])) {
      flushQuotes();
      i += 1; // пропуск разделителя
      const tableRows = [];
      while (i + 1 < lines.length && isMarkdownTableRowLine(lines[i + 1])) {
        i += 1;
        const cells = splitMarkdownTableCells(lines[i]).map(c => c.replace(/&lt;br\s*\/?&gt;/gi, ' · '));
        const labelCell = cells[0] || '';
        const valueCells = cells.slice(1).map(c => c.trim()).filter(Boolean);
        if (valueCells.length > 0) {
          tableRows.push(labelCell ? `• ${labelCell}: ${valueCells.join(' — ')}` : `• ${valueCells.join(' — ')}`);
        }
      }
      if (tableRows.length > 0) {
        processedLines.push(`<blockquote>${tableRows.join('\n')}</blockquote>`);
      }
      continue;
    }

    if (/^(?:\*\*&gt;|&gt;&gt;)\s?(.*)$/.test(line)) {
      if (quoteBuffer.length > 0) flushQuotes();
      const inner = line.replace(/^(?:\*\*&gt;|&gt;&gt;)\s?/, '');
      expandableQuoteBuffer.push(formatTelegramLineBlockElements(inner));
      continue;
    }
    if (/^&gt;&gt;&gt;\s?(.*)$/.test(line)) {
      if (expandableQuoteBuffer.length > 0) flushQuotes();
      const inner = line.replace(/^&gt;&gt;&gt;\s?/, '');
      quoteBuffer.push(formatTelegramLineBlockElements(inner));
      continue;
    }
    if (/^&gt;\s?(.*)$/.test(line)) {
      if (expandableQuoteBuffer.length > 0) flushQuotes();
      const inner = line.replace(/^&gt;\s?/, '');
      quoteBuffer.push(formatTelegramLineBlockElements(inner));
      continue;
    }

    flushQuotes();
    processedLines.push(formatTelegramLineBlockElements(line));
  }
  flushQuotes();
  text = processedLines.join('\n');

  // 7. Надстрочный ^{текст} и подстрочный ~{текст}
  text = text.replace(/\^\{([^}\n]+)\}/g, (_, inner) => toUnicodeSuperscript(inner));
  text = text.replace(/~\{([^}\n]+)\}/g, (_, inner) => toUnicodeSubscript(inner));

  // 8. Мелкий шрифт [--текст--]
  text = text.replace(/\[--([^\n\]]+)--\]/g, '<i>$1</i>');

  // 9. Выделенный текст ==текст== (в legacy HTML рендерится <code>)
  text = text.replace(/==([^\n=]+)==/g, '<code>$1</code>');

  // 10. Спойлер ||текст||
  text = text.replace(/\|\|([^\n|]+)\|\|/g, '<tg-spoiler>$1</tg-spoiler>');

  // 11. Зачёркнутый ~~текст~~
  text = text.replace(/~~([^\n~]+)~~/g, '<s>$1</s>');

  // 12. Жирный **текст** и подчёркнутый __текст__
  text = text.replace(/\*\*([^\n*]+)\*\*/g, '<b>$1</b>');
  text = text.replace(/__([^\n_]+)__/g, '<u>$1</u>');

  // 13. Одинарный *жирный* и _курсив_
  text = text.replace(/(^|[\s(>«"'—–-])\*([^\n*]+)\*(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<b>$2</b>');
  text = text.replace(/(^|[\s(>«"'—–-])_([^\n_]+)_(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<i>$2</i>');

  // 14. Возвращаем инлайн-код, блоки кода и значения переменных
  text = text.replace(/ZXVINLINECODE(\d+)VXZ/g, (_, idx) => inlineCodes[Number(idx)] || '');
  text = text.replace(/ZXVCODEBLOCK(\d+)VXZ/g, (_, idx) => codeBlocks[Number(idx)] || '');
  text = text.replace(/ZXVVARTOKEN(\d+)VXZ/g, (_, idx) => varTokens[Number(idx)] || '');

  return cleanInterpolatedLines(text);
}

/**
 * Очищает пустые или неполные фрагменты внутри сгенерированного Telegram Rich HTML.
 */
function cleanInterpolatedRichHtml(html) {
  let out = String(html || '');
  // Убираем артефакты пустых скобок типа "(Главный корпус, эт.)" или "(, 2 эт.)"
  out = out
    .replace(/\(\s*перерыв\s*(?:<code><\/code>|``)?\s*\)/gi, '')
    .replace(/\(\s*,\s*(\d+\s*(?:эт\.?|этаж))\)/gi, '($1)')
    .replace(/\(\s*([^,()]+),\s*(?:эт\.?|этаж)\)/gi, '($1)')
    .replace(/\(\s*,?\s*(?:эт\.?|этаж)\s*\)/gi, '')
    .replace(/\(\s*\)/g, '');

  // Удаляем пустые строки <tr> в таблицах (где все ячейки значения после 1-го столбца пустые)
  out = out.replace(/<tr>([\s\S]*?)<\/tr>/g, (full, rowInner) => {
    if (rowInner.includes('<th')) return full;
    const cells = [...rowInner.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    if (cells.length >= 2) {
      const restPlain = cells.slice(1).map(c => c.replace(/<[^>]+>/g, '').trim()).join('');
      if (!restPlain) return '';
    } else if (cells.length === 1) {
      const onlyPlain = cells[0].replace(/<[^>]+>/g, '').trim();
      if (!onlyPlain) return '';
    }
    return full;
  });

  // Удаляем пустые таблицы, в которых не осталось ни одной ячейки <td>
  out = out.replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (full, tblInner) => {
    return /<td\b/i.test(tblInner) ? full : '';
  });

  // В Telegram Bot API Rich HTML переносы строк задаются только как <br> (без слеша)
  out = out
    .replace(/<br\s*\/>/gi, '<br>')
    .replace(/<footer>\s*<\/footer>/g, '')
    .replace(/<(blockquote(?:\s+expandable)?)>\s*(?:<br>\s*)*<\/blockquote>/g, '')
    .replace(/<p>\s*(?:<br>\s*)*<\/p>/g, '');

  return out.trim();
}

/**
 * Конвертирует расширенный Markdown шаблона в нативный Telegram Bot API Rich HTML
 * (для sendRichMessage / editMessageText с InputRichMessage.html).
 * Используются только поддерживаемые Telegram Bot API 10.x теги и сущности.
 */
function renderTelegramMarkdownToRichHtml(markdownText, variables = {}) {
  const raw = String(markdownText == null ? '' : markdownText);
  if (!raw) return '';

  const inlineExpandKeys = new Set(['lessonsList', 'roomsList']);

  // 1. Встраиваем многострочные markdown-переменные (таблицы/списки) до блочного парсинга,
  // а обычные скалярные переменные защищаем токенами с безопасным экранированием.
  const varTokens = [];
  const expandedRaw = raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = Object.prototype.hasOwnProperty.call(variables, key)
      ? String(variables[key] == null ? '' : variables[key])
      : '';
    if (inlineExpandKeys.has(key)) {
      return val;
    }
    const idx = varTokens.length;
    varTokens.push(escapeTelegramHtml(val));
    return `ZXVVARTOKEN${idx}VXZ`;
  });

  // 2. Экранируем HTML-символы шаблона и встроенных списков/таблиц
  let text = escapeTelegramHtml(expandedRaw);

  // 3. Выделяем fenced-блоки кода ```lang\n...\n```
  const codeBlocks = [];
  text = text.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const cleanCode = code.replace(/^\n+|\n+$/g, '');
    const cls = lang ? ` class="language-${lang}"` : '';
    codeBlocks.push(`<pre><code${cls}>${cleanCode}</code></pre>`);
    return `ZXVCODEBLOCK${idx}VXZ`;
  });

  function formatRichInline(src, { restoreVars = true } = {}) {
    let s = String(src == null ? '' : src);
    const localInlineCodes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = localInlineCodes.length;
      localInlineCodes.push(`<code>${code}</code>`);
      return `ZXVRICHCODE${idx}VXZ`;
    });

    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|tg:\/\/[^\s)]+|ZXVVARTOKEN\d+VXZ)\)/g, (_, label, url) => {
      return `<a href="${url}">${label}</a>`;
    });

    s = s.replace(/&lt;br\s*\/?&gt;/gi, '<br>');
    s = s.replace(/\^\{([^}\n]+)\}/g, (_, inner) => `<sup>${inner}</sup>`);
    s = s.replace(/~\{([^}\n]+)\}/g, (_, inner) => `<sub>${inner}</sub>`);
    s = s.replace(/\[--([^\n\]]+)--\]/g, '<i>$1</i>');
    s = s.replace(/==([^\n=]+)==/g, '<mark>$1</mark>');
    s = s.replace(/\|\|([^\n|]+)\|\|/g, '<tg-spoiler>$1</tg-spoiler>');
    s = s.replace(/~~([^\n~]+)~~/g, '<s>$1</s>');
    s = s.replace(/\*\*([^\n*]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/__([^\n_]+)__/g, '<u>$1</u>');
    s = s.replace(/(^|[\s(>«"'—–-])\*([^\n*]+)\*(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<b>$2</b>');
    s = s.replace(/(^|[\s(>«"'—–-])_([^\n_]+)_(?=$|[\s).,!?:;»"'<—–-])/gm, '$1<i>$2</i>');

    s = s.replace(/ZXVRICHCODE(\d+)VXZ/g, (_, idx) => localInlineCodes[Number(idx)] || '');
    if (restoreVars) {
      s = s.replace(/ZXVVARTOKEN(\d+)VXZ/g, (_, idx) => varTokens[Number(idx)] || '');
    }
    return s;
  }

  function parseRichBlocks(lineList) {
    const blocks = [];
    let i = 0;

    while (i < lineList.length) {
      const line = lineList[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Кодовый блок на отдельной строке
      if (/^ZXVCODEBLOCK\d+VXZ$/.test(trimmed)) {
        const matchIdx = trimmed.match(/^ZXVCODEBLOCK(\d+)VXZ$/)[1];
        blocks.push(codeBlocks[Number(matchIdx)] || '');
        i++;
        continue;
      }

      // Разделитель --- / ─── / ***
      if (/^\s*(?:---+|───+|\*\*\*+)\s*$/.test(line)) {
        blocks.push('<hr/>');
        i++;
        continue;
      }

      // Сворачиваемый блок :::collapse [open] Title ... :::
      const collapseStart = line.match(/^:::collapse(?:\s+(open))?(?:\s+(.+))?$/i);
      if (collapseStart) {
        const isOpen = Boolean(collapseStart[1]);
        const summaryTitle = formatRichInline((collapseStart[2] || 'Подробнее').trim());
        const innerLines = [];
        i++;
        while (i < lineList.length && !/^:::\s*$/.test(lineList[i])) {
          innerLines.push(lineList[i]);
          i++;
        }
        if (i < lineList.length && /^:::\s*$/.test(lineList[i])) i++;
        const innerHtml = parseRichBlocks(innerLines);
        blocks.push(`<details${isOpen ? ' open' : ''}><summary>${summaryTitle}</summary>${innerHtml}</details>`);
        continue;
      }

      // Заголовки H1..H6
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(6, Math.max(1, headingMatch[1].length));
        blocks.push(`<h${level}>${formatRichInline(headingMatch[2].trim())}</h${level}>`);
        i++;
        continue;
      }

      // Самостоятельный футер [--текст--]
      const footerMatch = trimmed.match(/^\[--([\s\S]+)--\]$/);
      if (footerMatch && !trimmed.slice(3, -3).includes('[--')) {
        blocks.push(`<footer>${formatRichInline(footerMatch[1].trim())}</footer>`);
        i++;
        continue;
      }

      // Markdown-таблица
      if (isMarkdownTableRowLine(line) && i + 1 < lineList.length && isMarkdownTableSeparatorLine(lineList[i + 1])) {
        const headers = splitMarkdownTableCells(line);
        const aligns = parseTableAlignments(lineList[i + 1]);
        i += 2;
        const rowsHtml = [];
        rowsHtml.push(
          '<tr>' +
          headers.map((h, colIdx) => {
            const alignAttr = aligns[colIdx] && aligns[colIdx] !== 'left' ? ` align="${aligns[colIdx]}"` : '';
            return `<th${alignAttr}>${formatRichInline(h)}</th>`;
          }).join('') +
          '</tr>'
        );
        while (i < lineList.length && isMarkdownTableRowLine(lineList[i])) {
          const cells = splitMarkdownTableCells(lineList[i]);
          rowsHtml.push(
            '<tr>' +
            headers.map((_, colIdx) => {
              const alignAttr = aligns[colIdx] && aligns[colIdx] !== 'left' ? ` align="${aligns[colIdx]}"` : '';
              return `<td${alignAttr}>${formatRichInline(cells[colIdx] || '')}</td>`;
            }).join('') +
            '</tr>'
          );
          i++;
        }
        blocks.push(`<table bordered striped compact>${rowsHtml.join('')}</table>`);
        continue;
      }

      // Выносная pull-quote цитата (>>> )
      if (/^&gt;&gt;&gt;\s?(.*)$/.test(line)) {
        const qLines = [];
        while (i < lineList.length && /^&gt;&gt;&gt;\s?(.*)$/.test(lineList[i])) {
          qLines.push(formatRichInline(lineList[i].replace(/^&gt;&gt;&gt;\s?/, '')));
          i++;
        }
        blocks.push(`<aside>${qLines.join('<br>')}</aside>`);
        continue;
      }

      // Сворачиваемая цитата (**> или >>)
      if (/^(?:\*\*&gt;|&gt;&gt;)\s?(.*)$/.test(line)) {
        const qLines = [];
        while (i < lineList.length && /^(?:\*\*&gt;|&gt;&gt;)\s?(.*)$/.test(lineList[i])) {
          const inner = lineList[i].replace(/^(?:\*\*&gt;|&gt;&gt;)\s?/, '').replace(/^[-*]\s+/, '• ');
          qLines.push(formatRichInline(inner));
          i++;
        }
        blocks.push(`<blockquote expandable>${qLines.join('<br>')}</blockquote>`);
        continue;
      }

      // Обычная цитата (> )
      if (/^&gt;\s?(.*)$/.test(line)) {
        const qLines = [];
        while (i < lineList.length && /^&gt;\s?(.*)$/.test(lineList[i])) {
          const inner = lineList[i].replace(/^&gt;\s?/, '').replace(/^[-*]\s+/, '• ');
          qLines.push(formatRichInline(inner));
          i++;
        }
        blocks.push(`<blockquote>${qLines.join('<br>')}</blockquote>`);
        continue;
      }

      // Контрольный список (- [x] / - [ ])
      if (/^\s*(?:[-*•]\s+)?\[\s*(?:[xXхХ✓✔]|\s*)\s*\]\s+/.test(line)) {
        const items = [];
        while (i < lineList.length && /^\s*(?:[-*•]\s+)?\[\s*(?:[xXхХ✓✔]|\s*)\s*\]\s+/.test(lineList[i])) {
          const checkedMatch = lineList[i].match(/^\s*(?:[-*•]\s+)?\[\s*([xXхХ✓✔])\s*\]\s+(.+)$/);
          if (checkedMatch) {
            items.push(`<li><input type="checkbox" checked>${formatRichInline(checkedMatch[2])}</li>`);
          } else {
            const uncheckedMatch = lineList[i].match(/^\s*(?:[-*•]\s+)?\[\s*\]\s+(.+)$/);
            items.push(`<li><input type="checkbox">${formatRichInline(uncheckedMatch ? uncheckedMatch[1] : lineList[i])}</li>`);
          }
          i++;
        }
        blocks.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Маркированный список (- / * / •)
      if (/^\s*[-*•]\s+/.test(line)) {
        const items = [];
        while (i < lineList.length && /^\s*[-*•]\s+/.test(lineList[i])) {
          const itemText = lineList[i].replace(/^\s*[-*•]\s+/, '');
          items.push(`<li>${formatRichInline(itemText)}</li>`);
          i++;
        }
        blocks.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Нумерованный список (1. )
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lineList.length && /^\s*\d+\.\s+/.test(lineList[i])) {
          const itemText = lineList[i].replace(/^\s*\d+\.\s+/, '');
          items.push(`<li>${formatRichInline(itemText)}</li>`);
          i++;
        }
        blocks.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      // Обычный абзац (собираем смежные строки до следующего блочного элемента или пустой строки)
      const pLines = [];
      while (i < lineList.length) {
        const cur = lineList[i];
        const curTrim = cur.trim();
        if (!curTrim) break;
        if (
          /^ZXVCODEBLOCK\d+VXZ$/.test(curTrim) ||
          /^\s*(?:---+|───+|\*\*\*+)\s*$/.test(cur) ||
          /^:::collapse/i.test(cur) ||
          /^(#{1,6})\s+/.test(cur) ||
          /^\[--([\s\S]+)--\]$/.test(curTrim) ||
          (isMarkdownTableRowLine(cur) && i + 1 < lineList.length && isMarkdownTableSeparatorLine(lineList[i + 1])) ||
          /^&gt;/.test(cur) ||
          /^(?:\*\*&gt;|&gt;&gt;)/.test(cur) ||
          /^\s*(?:[-*•]\s+)?\[\s*(?:[xXхХ✓✔]|\s*)\s*\]\s+/.test(cur) ||
          /^\s*[-*•]\s+/.test(cur) ||
          /^\s*\d+\.\s+/.test(cur)
        ) {
          break;
        }
        pLines.push(formatRichInline(cur));
        i++;
      }
      if (pLines.length > 0) {
        blocks.push(`<p>${pLines.join('<br>')}</p>`);
      }
    }

    return blocks.join('');
  }

  let htmlOut = parseRichBlocks(text.split('\n'));
  htmlOut = htmlOut.replace(/ZXVVARTOKEN(\d+)VXZ/g, (_, idx) => varTokens[Number(idx)] || '');
  htmlOut = htmlOut.replace(/ZXVCODEBLOCK(\d+)VXZ/g, (_, idx) => codeBlocks[Number(idx)] || '');
  return cleanInterpolatedRichHtml(htmlOut);
}

/**
 * Создаёт чистый plain-text вариант сообщения (для fallback, если Telegram отклонит HTML).
 */
function renderTelegramPlainText(markdownText, variables = {}) {
  const raw = String(markdownText == null ? '' : markdownText);
  if (!raw) return '';
  const interpolated = raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    return Object.prototype.hasOwnProperty.call(variables, key)
      ? String(variables[key] == null ? '' : variables[key])
      : '';
  });
  const plainLines = interpolated
    .replace(/<br\s*\/?>/gi, ' · ')
    .replace(/```(?:[a-zA-Z0-9_-]*\n)?([\s\S]*?)```/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/:::collapse(?:\s+(?:open\s+)?([^\n]*))?\n?([\s\S]*?)\n?:::/gi, (_, t, b) => (t ? `${t.trim()}\n${b}` : b))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|tg:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .split('\n')
    .map((line) => {
      if (isMarkdownTableSeparatorLine(line)) return null;
      if (isMarkdownTableRowLine(line)) {
        const cells = splitMarkdownTableCells(line).filter(Boolean);
        return cells.length ? `• ${cells.join(' — ')}` : null;
      }
      return line;
    })
    .filter(line => line !== null)
    .join('\n');

  const plain = plainLines
    .replace(/^(?:\*\*>|>>>|>>|>)\s?/gm, '')
    .replace(/^\s*(?:---+|───+|\*\*\*+)\s*$/gm, '──────────────────')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)(?:[-*•]\s+)?\[\s*[xXхХ✓✔]\s*\]\s+/gm, '$1☑️ ')
    .replace(/^(\s*)(?:[-*•]\s+)?\[\s*\]\s+/gm, '$1⬜ ')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .replace(/\^\{([^}\n]+)\}/g, (_, inner) => toUnicodeSuperscript(inner))
    .replace(/~\{([^}\n]+)\}/g, (_, inner) => toUnicodeSubscript(inner))
    .replace(/\[--([^\n\]]+)--\]/g, '$1')
    .replace(/==([^\n=]+)==/g, '$1')
    .replace(/\|\|([^\n|]+)\|\|/g, '$1')
    .replace(/~~([^\n~]+)~~/g, '$1')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/__([^\n_]+)__/g, '$1')
    .replace(/(^|[\s(>«"'])\*([^\n*]+)\*(?=$|[\s).,!?:;»"'<])/gm, '$1$2')
    .replace(/(^|[\s(>«"'])_([^\n_]+)_(?=$|[\s).,!?:;»"'<])/gm, '$1$2');
  return cleanInterpolatedLines(plain);
}

/**
 * Splits a raw group + lecturer string from rasp.rsreu.ru into normalized group codes and lecturer name.
 * Preserves Cyrillic suffixes in group names (e.g. "546М" vs "546", "441Маг") and subgroup tags.
 */
function splitGroupAndLecturer(groupStr, lecturerStr) {
  const combined = [groupStr, lecturerStr]
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .join(', ');
  if (!combined) return { group: '', groups: [], subgroup: '', lecturer: '' };

  const tokens = combined.split(',').map(t => t.trim()).filter(Boolean);
  const groupTokens = [];
  const lecturerTokens = [];
  let hitLecturer = false;

  const isGroupLike = (tok) => {
    if (/^(доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.|к\.т\.н\.|д\.т\.н\.|вакансия)/i.test(tok)) return false;
    if (/[А-ЯЁ][а-яё]+\s+[А-ЯЁ]\.\s*[А-ЯЁ]\./.test(tok)) return false;
    if (/^\d/.test(tok)) return true;
    if (/п\.?\s*г\.?/i.test(tok) || /подгр|сборная\s+группа|подготовительные\s+курсы/i.test(tok)) return true;
    if (/^[А-ЯЁA-Z0-9-]{2,8}$/i.test(tok) && /\d/.test(tok)) return true;
    return false;
  };

  for (const tok of tokens) {
    if (!hitLecturer && isGroupLike(tok)) {
      groupTokens.push(tok);
    } else {
      hitLecturer = true;
      lecturerTokens.push(tok);
    }
  }

  let subgroup = '';
  const rawGroupJoined = groupTokens.join(', ');
  const subMatch = rawGroupJoined.match(/(?:п\.?\s*г\.?\s*(\d+)|(?:^|,\s*|\s+)([1-4])\s*п\.?\s*г\.?)/i);
  if (subMatch) {
    subgroup = `п.г. ${subMatch[1] || subMatch[2]}`;
  }

  // Извлекаем чистые номера групп с сохранением кириллических суффиксов (например "546М", "445")
  const cleanGroups = [];
  for (const gt of groupTokens) {
    const cleaned = gt
      .replace(/(?:^|[\s(])\d+\s*п\.?\s*г\.?(?=$|[\s),.])/gi, ' ')
      .replace(/(?:^|[\s(])п\.?\s*г\.?\s*\d+(?=$|[\s),.])/gi, ' ')
      .replace(/[()]/g, ' ')
      .trim();

    const matches = cleaned.match(/\d{2,5}[а-яёa-z]{0,4}/gi);
    if (matches) {
      matches.forEach(m => {
        const norm = m.trim().toUpperCase().replace(/Ё/g, 'Е');
        if (norm && !cleanGroups.includes(norm)) cleanGroups.push(norm);
      });
    }
  }

  const normalizedLecturer = lecturerTokens
    .join(', ')
    .replace(/^((?:доц\.|проф\.|ст\.\s*преп\.|преп\.|асс\.|зав\.\s*каф\.)\s+)ИнЯз\s+/i, '$1')
    .trim();

  return {
    group: rawGroupJoined,
    groups: cleanGroups,
    subgroup,
    lecturer: normalizedLecturer
  };
}

function loadFirebaseCloudConfig() {
  try {
    if (fs.existsSync(FIREBASE_CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8'));
      if (cfg && cfg.projectId && cfg.apiKey) {
        return {
          projectId: String(cfg.projectId).trim(),
          databaseId: String(cfg.firestoreDatabaseId || '(default)').trim(),
          apiKey: String(cfg.apiKey).trim()
        };
      }
    }
  } catch (e) {}

  const envProject = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const envApiKey = String(process.env.FIREBASE_API_KEY || '').trim();
  if (envProject && envApiKey) {
    return {
      projectId: envProject,
      databaseId: String(process.env.FIREBASE_DATABASE_ID || '(default)').trim(),
      apiKey: envApiKey
    };
  }
  return null;
}

const DEFAULT_RSREU_ANCHORS = [
  { id: 'r_106a', label: 'Аудитория 106а (правое крыло, 1 эт.)', roomId: 'C_auditori_106a', building: 'C', floor: 1, lat: 54.614420, lon: 39.724645, lng: 39.724645, x: 2065, y: 675, svgX: 2065, svgY: 675 },
  { id: 'r_wardrobe_r', label: 'Вход и гардероб правого крыла', roomId: 'C_wardrobe_f1_r', building: 'C', floor: 1, lat: 54.614309, lon: 39.724223, lng: 39.724223, x: 1844, y: 759, svgX: 1844, svgY: 759 },
  { id: 'r_102m', label: 'Край правого крыла (лаб. 102м)', roomId: 'C_spec_iibmt_lab_102m', building: 'C', floor: 1, lat: 54.614678, lon: 39.724924, lng: 39.724924, x: 2371, y: 787, svgX: 2371, svgY: 787 },
  { id: 'c_main_entrance', label: 'Главный вход (центральный двор)', roomId: 'C_spec_ohrana', building: 'C', floor: 1, lat: 54.613595, lon: 39.723980, lng: 39.723980, x: 1229, y: 238, svgX: 1229, svgY: 238 },
  { id: 'l_wardrobe_l', label: 'Вход и гардероб левого крыла', roomId: 'C_wardrobe_f1_l', building: 'C', floor: 1, lat: 54.613639, lon: 39.722954, lng: 39.722954, x: 806, y: 735, svgX: 806, svgY: 735 },
  { id: 'l_130', label: 'Аудитория 130 (левое крыло, 1 эт.)', roomId: 'C_auditori_130', building: 'C', floor: 1, lat: 54.613410, lon: 39.722760, lng: 39.722760, x: 546, y: 661, svgX: 546, svgY: 661 },
  { id: 'l_gym', label: 'Край левого крыла (Спортзал)', roomId: 'C_gym_main', building: 'C', floor: 1, lat: 54.613136, lon: 39.722043, lng: 39.722043, x: 20, y: 712, svgX: 20, svgY: 712 },
  { id: 'b_sw_153b', label: 'Юго-восточный фасад (левая часть, 153б)', roomId: 'C_spec_153b', building: 'C', floor: 1, lat: 54.613074, lon: 39.723438, lng: 39.723438, x: 606, y: 12, svgX: 606, svgY: 12 },
  { id: 'b_ne_125a', label: 'Юго-восточный фасад (правая часть, 125а)', roomId: 'C_auditori_125a', building: 'C', floor: 1, lat: 54.613860, lon: 39.724908, lng: 39.724908, x: 1790, y: 12, svgX: 1790, svgY: 12 }
];

const DEFAULT_GPS_CONFIG = {
  version: 3,
  building: 'C',
  buildingName: 'Главный корпус РГРТУ (ул. Гагарина, 59/1)',
  centerLat: 54.613783,
  centerLon: 39.723850,
  centerLng: 39.723850,
  rotationDeg: 42.72,
  scaleMetersPerSvgUnit: 0.1065,
  metersPerSvgUnit: 0.1065,
  corridorSnapRadiusSvg: 85,
  campusRadiusMeters: 160,
  smoothingFactor: 0.35,
  enableStepDeadReckoning: true,
  enableWifiBleHint: true,
  anchors: DEFAULT_RSREU_ANCHORS,
  buildings: {
    C: {
      centerLat: 54.613783,
      centerLon: 39.723850,
      rotationDeg: 42.72,
      scaleMetersPerSvgUnit: 0.1065,
      anchors: DEFAULT_RSREU_ANCHORS
    }
  },
  wifiAnchors: [
    { id: 'wifi_main_1', ssid: 'RSREU-Free', bssid: '', building: 'C', floor: 1, svgX: 1229, svgY: 238, label: 'Холл 1 этажа (Главный вход)' },
    { id: 'wifi_main_2', ssid: 'RSREU-Staff', bssid: '', building: 'C', floor: 1, svgX: 2065, svgY: 675, label: 'Правое крыло 1 этажа (ауд. 106а)' },
    { id: 'wifi_main_3', ssid: 'RSREU-Student', bssid: '', building: 'C', floor: 2, svgX: 1200, svgY: 350, label: 'Центральный коридор 2 этажа' }
  ]
};

function normalizeGpsAnchor(a, idx = 0) {
  if (!a || typeof a !== 'object') return null;
  const lat = Number(a.lat);
  const lon = Number(a.lon ?? a.lng);
  const x = Number(a.x ?? a.svgX);
  const y = Number(a.y ?? a.svgY);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  // Отсеиваем старые ошибочные координаты (< 39.7210 — это на 300–1000 м западнее корпуса РГРТУ)
  if (lon < 39.7210 || lon > 39.7300 || lat < 54.6100 || lat > 54.6180) return null;
  return {
    id: String(a.id || `anchor_${idx + 1}`),
    label: String(a.label || `Репер ${idx + 1}`),
    roomId: String(a.roomId || ''),
    building: String(a.building || 'C'),
    floor: Number.isFinite(Number(a.floor)) ? Number(a.floor) : 1,
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    lng: Number(lon.toFixed(6)),
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    svgX: Math.round(x * 10) / 10,
    svgY: Math.round(y * 10) / 10
  };
}

function normalizeGpsConfig(raw = {}) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const bC = (src.buildings && src.buildings.C && typeof src.buildings.C === 'object') ? src.buildings.C : {};

  let centerLat = Number(bC.centerLat ?? src.centerLat ?? DEFAULT_GPS_CONFIG.centerLat);
  let centerLon = Number(bC.centerLon ?? bC.centerLng ?? src.centerLon ?? src.centerLng ?? DEFAULT_GPS_CONFIG.centerLon);
  let rotationDeg = Number(bC.rotationDeg ?? src.rotationDeg ?? DEFAULT_GPS_CONFIG.rotationDeg);
  let scale = Number(bC.scaleMetersPerSvgUnit ?? src.scaleMetersPerSvgUnit ?? src.metersPerSvgUnit ?? DEFAULT_GPS_CONFIG.scaleMetersPerSvgUnit);

  // Автоматическая миграция старых ошибочных значений (version < 2, 39.70825 / 39.71925 или угол -18)
  const isLegacyConfig = Number(src.version) < 2 || Math.abs(centerLat - 54.61432) < 0.0001 || Math.abs(centerLat - 54.61435) < 0.0001;
  if (isLegacyConfig || !Number.isFinite(centerLat) || centerLat < 54.6110 || centerLat > 54.6170) {
    centerLat = DEFAULT_GPS_CONFIG.centerLat;
  }
  if (isLegacyConfig || !Number.isFinite(centerLon) || centerLon < 39.7215 || centerLon > 39.7275) {
    centerLon = DEFAULT_GPS_CONFIG.centerLon;
  }
  if (isLegacyConfig || !Number.isFinite(rotationDeg) || Math.abs(rotationDeg - (-18)) < 1) {
    rotationDeg = DEFAULT_GPS_CONFIG.rotationDeg;
  }
  if (isLegacyConfig || !Number.isFinite(scale) || scale < 0.02 || scale > 0.5) {
    scale = DEFAULT_GPS_CONFIG.scaleMetersPerSvgUnit;
  }

  const rawAnchors = [
    ...(Array.isArray(bC.anchors) ? bC.anchors : []),
    ...(Array.isArray(src.anchors) ? src.anchors : [])
  ];

  const validMap = new Map();
  // Сначала закладываем эталонные реперы корпуса РГРТУ
  if (!src.replaceDefaultAnchors) {
    for (const defA of DEFAULT_RSREU_ANCHORS) {
      validMap.set(defA.id, { ...defA });
    }
  }
  // Загружаем пользовательские/админские реперы, но для эталонных ID при version < 3 используем обновлённые Y-координаты нового SVG
  const defaultById = new Map(DEFAULT_RSREU_ANCHORS.map(a => [a.id, a]));
  const isPreV3 = Number(src.version) < 3;
  rawAnchors.forEach((item, idx) => {
    const norm = normalizeGpsAnchor(item, idx);
    if (!norm) return;
    if (isPreV3 && defaultById.has(norm.id)) {
      validMap.set(norm.id, { ...defaultById.get(norm.id) });
      return;
    }
    validMap.set(norm.id, norm);
  });

  const anchors = Array.from(validMap.values());
  if (anchors.length === 0) {
    for (const defA of DEFAULT_RSREU_ANCHORS) {
      anchors.push({ ...defA });
    }
  }

  const normalized = {
    ...DEFAULT_GPS_CONFIG,
    ...src,
    version: 3,
    building: 'C',
    centerLat,
    centerLon,
    centerLng: centerLon,
    rotationDeg,
    scaleMetersPerSvgUnit: scale,
    metersPerSvgUnit: scale,
    anchors,
    buildings: {
      ...(src.buildings || {}),
      C: {
        centerLat,
        centerLon,
        centerLng: centerLon,
        rotationDeg,
        scaleMetersPerSvgUnit: scale,
        metersPerSvgUnit: scale,
        anchors
      }
    },
    wifiAnchors: Array.isArray(src.wifiAnchors) && src.wifiAnchors.length > 0
      ? src.wifiAnchors
      : DEFAULT_GPS_CONFIG.wifiAnchors,
    updatedAt: Number(src.updatedAt) || Date.now()
  };
  delete normalized.replaceDefaultAnchors;
  return normalized;
}

const DEFAULT_COMMUNITY_MARKERS = [
  {
    id: 'poi_seed_coffee_1',
    building: 'C',
    floor: 1,
    x: 495,
    y: 740,
    category: 'coffee',
    title: 'Кофе-аппарат у главного входа',
    description: 'Зерновой кофе и снеки на 1 этаже рядом с гардеробом, оплата картой и СБП.',
    status: 'approved',
    authorId: 'admin',
    authorName: 'Администрация',
    createdAt: 1756713600000,
    updatedAt: 1756713600000
  },
  {
    id: 'poi_seed_socket_2',
    building: 'C',
    floor: 2,
    x: 510,
    y: 485,
    category: 'socket',
    title: 'Розетки у лавочек в холле',
    description: 'Удобные рабочие места с розетками 220В для зарядки ноутбуков и телефонов.',
    status: 'approved',
    authorId: 'admin',
    authorName: 'Администрация',
    createdAt: 1756713600000,
    updatedAt: 1756713600000
  },
  {
    id: 'poi_seed_wifi_3',
    building: 'C',
    floor: 3,
    x: 480,
    y: 510,
    category: 'wifi',
    title: 'Точка доступа Wi-Fi РГРТУ',
    description: 'Стабильный сигнал студенческой сети Wi-Fi в центральном коридоре 3 этажа.',
    status: 'approved',
    authorId: 'admin',
    authorName: 'Администрация',
    createdAt: 1756713600000,
    updatedAt: 1756713600000
  }
];

const MAX_LOCAL_MARKERS_PER_USER = 10;

const ALLOWED_LOCAL_MARKER_ICONS = new Set([
  'mdi-map-marker-outline',
  'mdi-power-plug-outline',
  'mdi-coffee-outline',
  'mdi-wifi',
  'mdi-sofa-outline',
  'mdi-printer-outline',
  'mdi-book-open-variant',
  'mdi-star-outline',
  'mdi-lock-outline',
  'mdi-alert-circle-outline'
]);

function sanitizeLocalMarkerItem(m) {
  if (!m || typeof m !== 'object') return null;
  const x = Math.round(Number(m.x));
  const y = Math.round(Number(m.y));
  const floor = Number(m.floor);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(floor)) return null;
  const cat = ['socket', 'coffee', 'wifi', 'blocked', 'info'].includes(String(m.category || '')) ? String(m.category) : 'info';
  const rawIcon = String(m.icon || '').trim();
  const icon = ALLOWED_LOCAL_MARKER_ICONS.has(rawIcon) ? rawIcon : '';
  const modSt = ['none', 'pending', 'approved', 'rejected'].includes(String(m.moderationStatus || 'none'))
    ? String(m.moderationStatus || 'none')
    : 'none';
  return {
    id: String(m.id || `lpoi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).slice(0, 80),
    building: String(m.building || 'C').trim().slice(0, 10) || 'C',
    floor,
    x,
    y,
    category: cat,
    ...(icon ? { icon } : {}),
    title: String(m.title || '').trim().slice(0, 80) || 'Личная метка',
    description: String(m.description || '').trim().slice(0, 250),
    moderationStatus: modSt,
    publicMarkerId: m.publicMarkerId ? String(m.publicMarkerId).slice(0, 80) : null,
    createdAt: Number(m.createdAt) || Date.now(),
    updatedAt: Number(m.updatedAt) || Date.now()
  };
}

function sanitizeLocalMarkers(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const clean = sanitizeLocalMarkerItem(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
    if (out.length >= MAX_LOCAL_MARKERS_PER_USER) break;
  }
  return out;
}

const CHAT_MAX_MESSAGES = 120;
const CHAT_PIN_TTL_MS = 6 * 60 * 60 * 1000;

const DEFAULT_SITE_GUIDE = [
  '## Поиск по кампусу и расписанию',
  'В верхней строке поиска можно ввести номер аудитории (например, `100`, `050`, `302`), название места или синоним (`столовая`, `туалет`, `деканат ФВТ`, `медпункт`, `клоповник`), номер учебной группы (`546М`) или фамилию преподавателя.',
  'Нажатие на аудиторию на карте или в поиске открывает карточку кабинета: этаж, описание, текущее расписание, статус («Свободна» / «Занята»), отзывы и кнопки «Сюда» / «Отсюда».',
  '',
  '## Свободные аудитории сейчас',
  'Кнопка со значком двери/слоя включает режим свободных аудиторий: свободные подсвечиваются зелёным, занятые — красным, а карта показывает время до следующей пары. Переключатель этажей слева (`0`–`4`) позволяет быстро просматривать разные этажи.',
  '',
  '## Маршруты 2D и 2.5D стек этажей',
  'Нажмите синюю кнопку маршрута в верхней панели или кнопку «Сюда» в карточке аудитории, выберите начальную и конечную точки — система построит кратчайший путь по графу коридоров, лестниц и переходов (с расчётом метров, минут и калорий).',
  'В построенном маршруте доступен переключатель `2D` / `2.5D`: режим `2.5D` раскрывает этажи объёмным стеком и позволяет пошагово пролистать переходы между лестницами. Галочка «Также через улицу» разрешает уличные переходы между крыльями.',
  '',
  '## Гибридный GPS и геопозиция',
  'Кнопка геопозиции (прицел) включает отслеживание: сигнал GPS пересчитывается в координаты SVG-плана корпуса и автоматически примагничивается (Map-Matching) к ближайшему коридору.',
  'Если GPS активен, ИИ\'шка и конструктор маршрутов автоматически строят путь от вашей текущей точки (`__GPS__`).',
  '',
  '## Расписание, шпаргалка группы и заметки к парам',
  'Вкладка «Расписание» и кнопка в профиле открывают полную сетку пар по неделям (Числитель / Знаменатель) для любой группы, преподавателя или аудитории.',
  'Для учебных групп доступна кнопка «Шпаргалка» — единая сводка по всем предметам, преподавателям и кафедрам группы. Внутри любой пары авторизованные пользователи могут оставлять личные заметки.',
  '',
  '## Пользовательские метки (розетки, кофе, Wi-Fi) и отзывы',
  'Авторизованные через Telegram пользователи могут ставить личные метки (розетки, Wi-Fi, кофе-поинты, перекрытия) прямо на карте и отправлять их на модерацию, чтобы они стали видимы всем студентам, а также оставлять отзывы к помещениям.',
  '',
  '## Умная ИИ\'шка v1.5',
  'Нажмите кнопку «ИИ\'шка» в поисковой панели. Помощник знает текущее московское время, номер и чётность недели, ваш профиль и геопозицию. Спрашивайте: расписание на конкретный день, свободные аудитории на этаже, «где сейчас преподаватель», «успею ли поесть на перемене», «общие окна с группой», «тихая аудитория с розеткой», а также вопросы по работе сайта.',
  'При полном закрытии чата ИИ\'шки (кнопка `✕`) подсветка свободных или найденных аудиторий на карте автоматически отключается.',
  '',
  '## Telegram-бот и уведомления',
  'Привяжите аккаунт через кнопку «Войти через Telegram» в меню профиля справа сверху. После входа сохраняются группа/ФИО, избранные места, заметки к парам и включаются напоминания за 15 минут до начала пары (с номером аудитории и ссылкой на карту).',
  '',
  '## Офлайн-режим и PWA',
  'Карта и кэшированные расписания работают даже без интернета (приложение автоматически переходит в офлайн при потере сети или ручном переключении в меню профиля). Сайт можно установить на экран телефона как PWA.'
].join('\n');

function sanitizeCustomFact(item, idx = 0) {
  if (!item || typeof item !== 'object') return null;
  const title = String(item.title || '').trim().slice(0, 120);
  const answer = String(item.answer ?? item.content ?? '').trim().slice(0, 2000);
  if (!title && !answer) return null;
  const keywords = Array.isArray(item.keywords)
    ? item.keywords.map(k => String(k || '').trim()).filter(Boolean).join(', ').slice(0, 300)
    : String(item.keywords || '').trim().slice(0, 300);
  const id = String(item.id || `fact_${Date.now()}_${idx}`).trim().slice(0, 80);
  return {
    id,
    title: title || 'Факт базы знаний',
    keywords,
    answer
  };
}

function normalizeKnowledgeBase(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const hasGuide = typeof src.siteGuide === 'string' && src.siteGuide.trim().length > 0;
  const siteGuide = hasGuide ? src.siteGuide.slice(0, 40000) : DEFAULT_SITE_GUIDE;
  const customFacts = Array.isArray(src.customFacts)
    ? src.customFacts.map((f, i) => sanitizeCustomFact(f, i)).filter(Boolean).slice(0, 150)
    : [];
  const updatedAt = Number(src.updatedAt) || 0;
  return {
    siteGuide,
    customFacts,
    updatedAt,
    isDefaultGuide: !hasGuide || siteGuide.trim() === DEFAULT_SITE_GUIDE.trim()
  };
}

function sanitizeChatMessageItem(m) {
  if (!m || typeof m !== 'object') return null;
  const text = String(m.text || '').replace(/\r\n/g, '\n').trim().slice(0, 280);
  if (!text) return null;
  const createdAt = Number(m.createdAt) || Date.now();
  const isAnonymous = Boolean(m.isAnonymous);
  const authorId = isAnonymous ? '' : String(m.authorId || '').trim().slice(0, 80);
  const rawName = String(m.authorName || '').trim().slice(0, 64);
  const authorName = isAnonymous ? 'Аноним' : (rawName || 'Студент');
  const authorTarget = isAnonymous ? '' : String(m.authorTarget || '').trim().slice(0, 80);

  let pin = null;
  if (m.pin && typeof m.pin === 'object') {
    const px = Math.round(Number(m.pin.x));
    const py = Math.round(Number(m.pin.y));
    const pFloor = Number(m.pin.floor);
    const expiresAt = Number(m.pin.expiresAt) || (createdAt + CHAT_PIN_TTL_MS);
    if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pFloor)) {
      pin = {
        building: String(m.pin.building || 'C').trim().slice(0, 10) || 'C',
        floor: pFloor,
        x: px,
        y: py,
        source: m.pin.source === 'gps' ? 'gps' : 'map',
        label: String(m.pin.label || '').trim().slice(0, 80),
        expiresAt
      };
    }
  }

  return {
    id: String(m.id || `chat_${createdAt}_${crypto.randomBytes(4).toString('hex')}`).slice(0, 80),
    text,
    isAnonymous,
    ...(authorId ? { authorId } : {}),
    ...(authorId ? { ownerHash: m.ownerHash ? String(m.ownerHash).slice(0, 40) : '' } : (m.ownerHash ? { ownerHash: String(m.ownerHash).slice(0, 40) } : {})),
    authorName,
    ...(authorTarget ? { authorTarget } : {}),
    ...(pin ? { pin } : {}),
    createdAt
  };
}

function mergeUserRecords(existing, incoming) {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const existingTime = Number(existing.updatedAt) || 0;
  const incomingTime = Number(incoming.updatedAt) || 0;
  const newer = incomingTime >= existingTime ? incoming : existing;
  const older = incomingTime >= existingTime ? existing : incoming;

  const mergedNotified = Array.from(new Set([
    ...(Array.isArray(older.notifiedSlots) ? older.notifiedSlots : []),
    ...(Array.isArray(newer.notifiedSlots) ? newer.notifiedSlots : []),
    older.lastNotifiedSlot,
    newer.lastNotifiedSlot
  ].filter(Boolean))).slice(-80);

  const mergedFavorites = (Array.isArray(newer.favorites) && newer.favorites.length > 0)
    ? newer.favorites
    : (Array.isArray(older.favorites) ? older.favorites : []);

  const mergedRecentViews = {
    ...(older.recentViews && typeof older.recentViews === 'object' ? older.recentViews : {}),
    ...(newer.recentViews && typeof newer.recentViews === 'object' ? newer.recentViews : {})
  };

  const mergedLessonNotes = {
    ...(older.lessonNotes && typeof older.lessonNotes === 'object' ? older.lessonNotes : {}),
    ...(newer.lessonNotes && typeof newer.lessonNotes === 'object' ? newer.lessonNotes : {})
  };

  const mergedLocalMarkers = Array.isArray(newer.localMarkers)
    ? sanitizeLocalMarkers(newer.localMarkers)
    : sanitizeLocalMarkers(older.localMarkers);

  return {
    ...older,
    ...newer,
    telegramId: newer.telegramId || older.telegramId || null,
    firstName: newer.firstName || older.firstName || '',
    username: newer.username || older.username || '',
    role: newer.role || older.role || 'student',
    targetName: newer.targetName !== undefined && (newer.targetName || newer.explicitClear)
      ? newer.targetName
      : (older.targetName || ''),
    notificationsEnabled: newer.notificationsEnabled !== undefined
      ? Boolean(newer.notificationsEnabled)
      : (older.notificationsEnabled !== false),
    theme: newer.theme || older.theme || 'system',
    favorites: mergedFavorites,
    recentViews: mergedRecentViews,
    lessonNotes: mergedLessonNotes,
    localMarkers: mergedLocalMarkers,
    lastNotifiedSlot: newer.lastNotifiedSlot || older.lastNotifiedSlot || null,
    notifiedSlots: mergedNotified,
    createdAt: Math.min(Number(older.createdAt) || Date.now(), Number(newer.createdAt) || Date.now()),
    updatedAt: Math.max(existingTime, incomingTime) || Date.now()
  };
}

function sanitizeTemplateButtons(buttons) {
  if (!Array.isArray(buttons)) return null;
  const cleaned = [];
  for (const b of buttons) {
    if (!b || typeof b !== 'object') continue;
    const text = String(b.text || '').trim().slice(0, 120);
    if (!text) continue;
    const rawType = String(b.type || 'webapp').trim().toLowerCase();
    const type = ['webapp', 'url', 'callback', 'reply', 'copy_text'].includes(rawType) ? rawType : 'webapp';
    const value = String(b.value || '').trim().slice(0, 500);
    const rawStyle = String(b.style || '').trim().toLowerCase();
    const style = ['primary', 'success', 'danger', 'link'].includes(rawStyle) ? rawStyle : '';
    const item = { text, type, value };
    if (style) item.style = style;
    cleaned.push(item);
  }
  return cleaned;
}

const BOT_TEMPLATE_SCHEMA_VERSION = 4;

function normalizeBotConfig(raw = {}) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  let webappUrl = String(src.webappUrl || DEFAULT_BOT_CONFIG.webappUrl).trim();
  if (!webappUrl || /ais-pre-|run\.app/i.test(webappUrl)) {
    webappUrl = DEFAULT_BOT_CONFIG.webappUrl;
  }
  if (!webappUrl.endsWith('/')) webappUrl += '/';
  const testRecipientTgId = Number(src.testRecipientTgId) > 0
    ? Number(src.testRecipientTgId)
    : DEFAULT_BOT_CONFIG.testRecipientTgId;
  const testRecipientName = String(src.testRecipientName || DEFAULT_BOT_CONFIG.testRecipientName).trim().slice(0, 64) || 'Роман';
  const freePageSize = Math.max(5, Math.min(25, Math.round(Number(src.freePageSize) || DEFAULT_BOT_CONFIG.freePageSize)));
  const scheduleShowBreak = src.scheduleShowBreak !== undefined ? Boolean(src.scheduleShowBreak) : DEFAULT_BOT_CONFIG.scheduleShowBreak;
  const scheduleMergeSubgroups = src.scheduleMergeSubgroups !== undefined ? Boolean(src.scheduleMergeSubgroups) : DEFAULT_BOT_CONFIG.scheduleMergeSubgroups;
  const scheduleOpenAllDays = src.scheduleOpenAllDays !== undefined ? Boolean(src.scheduleOpenAllDays) : DEFAULT_BOT_CONFIG.scheduleOpenAllDays;
  const defaultButtonMode = ['inline', 'embedded', 'none'].includes(src.defaultButtonMode) ? src.defaultButtonMode : DEFAULT_BOT_CONFIG.defaultButtonMode;
  const defaultButtonsPerRow = Number(src.defaultButtonsPerRow) === 2 ? 2 : 1;

  return {
    webappUrl,
    testRecipientTgId,
    testRecipientName,
    freePageSize,
    scheduleShowBreak,
    scheduleMergeSubgroups,
    scheduleOpenAllDays,
    defaultButtonMode,
    defaultButtonsPerRow
  };
}

function hasRichTemplateSyntax(tplText) {
  const s = String(tplText || '');
  return /(?:^#{1,6}\s|^\|.+\|\s*$|:::collapse|==[^=\n]+==|\[--[^\]\n]+--\])/m.test(s);
}

class UserStore {
  constructor(filePath = DEFAULT_USERS_FILE, options = {}) {
    this.filePath = filePath;
    this.data = {
      templateSchemaVersion: BOT_TEMPLATE_SCHEMA_VERSION,
      users: {},              // userId -> userRecord
      authCodes: {},          // 6-digit code -> { telegramId, firstName, username, expiresAt }
      authSessions: {},       // sessionToken -> { status: 'pending'|'verified', userId, expiresAt }
      botConfig: { ...DEFAULT_BOT_CONFIG },
      botTemplates: {},       // templateId -> custom markdown string
      botTemplateConfigs: {}, // templateId -> { enabled?, buttons?, buttonMode?, buttonsPerRow?, customVars? }
      mapMarkers: [...DEFAULT_COMMUNITY_MARKERS],
      roomReviews: [],
      descriptionSuggestions: [],
      gpsConfig: JSON.parse(JSON.stringify(DEFAULT_GPS_CONFIG)),
      knowledgeBase: normalizeKnowledgeBase(null),
      chatMessages: []
    };
    this._saveTimer = null;
    this._cloudPushTimer = null;
    this._pendingUserIds = new Set();
    this._lastMtime = 0;
    this._lastStatCheckAt = 0;
    this._dirty = false;
    const isDefaultStore = path.resolve(filePath) === path.resolve(DEFAULT_USERS_FILE);
    this._isDefaultStore = isDefaultStore;
    const shouldUseCloud = options.enableCloud !== undefined ? Boolean(options.enableCloud) : isDefaultStore;
    this._cloudConfig = shouldUseCloud ? loadFirebaseCloudConfig() : null;
    this._cloudReady = false;
    this._cloudSyncing = false;
    this._lastPullAt = null;
    this._lastPushAt = null;
    this._lastError = null;
    this._initPromise = null;
    this.load();
    if (isDefaultStore) {
      process.once('exit', () => {
        if (this._dirty) {
          try { this.flushSync(); } catch (e) {}
        }
      });
    }
  }

  getCloudStatus() {
    if (!this._cloudConfig) {
      return {
        enabled: false,
        ready: false,
        projectId: '',
        databaseId: '',
        lastPullAt: null,
        lastPushAt: null,
        lastError: null,
        firebaseConsoleUrl: '',
        gcpConsoleUrl: ''
      };
    }
    const { projectId, databaseId } = this._cloudConfig;
    return {
      enabled: true,
      ready: this._cloudReady,
      projectId,
      databaseId,
      lastPullAt: this._lastPullAt,
      lastPushAt: this._lastPushAt,
      lastError: this._lastError,
      firebaseConsoleUrl: `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/databases/${encodeURIComponent(databaseId)}/data`,
      gcpConsoleUrl: `https://console.cloud.google.com/firestore/databases/${encodeURIComponent(databaseId)}/data/panel?project=${encodeURIComponent(projectId)}`
    };
  }

  getFirestoreBaseUrl() {
    if (!this._cloudConfig) return null;
    const { projectId, databaseId } = this._cloudConfig;
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      this.load();
      if (!this._cloudConfig) {
        console.log('[users/db] Облачная конфигурация не найдена, используется локальный файл data/users.json');
        return false;
      }
      const ok = await this.pullFromCloud(true);
      if (ok) {
        this._cloudReady = true;
        console.log(`[users/db] Подключена облачная БД Firebase Firestore (${this._cloudConfig.projectId}). Пользователей в базе: ${Object.keys(this.data.users).length}`);
      }
      const syncTimer = setInterval(() => {
        this.pullFromCloud(false).catch(() => {});
      }, 25 * 1000);
      if (syncTimer && typeof syncTimer.unref === 'function') {
        syncTimer.unref();
      }
      return ok;
    })();
    return this._initPromise;
  }

  async pullFromCloud(pushBackIfLocalHasData = false) {
    if (!this._cloudConfig || this._cloudSyncing) return false;
    this._cloudSyncing = true;
    try {
      const baseUrl = this.getFirestoreBaseUrl();
      const apiKey = encodeURIComponent(this._cloudConfig.apiKey);
      const snapshotUrl = `${baseUrl}/radikmap_state/user_store?key=${apiKey}`;

      let cloudUsers = {};
      let cloudCodes = {};
      let cloudSessions = {};
      let cloudBotConfig = null;
      let cloudBotTemplates = null;
      let cloudBotTemplateConfigs = null;
      let cloudMapMarkers = null;
      let cloudRoomReviews = null;
      let cloudDescriptionSuggestions = null;
      let cloudGpsConfig = null;
      let cloudChatMessages = null;
      let snapshotExists = false;
      let changedLocally = false;

      const resp = await fetch(snapshotUrl, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(6000)
      });

      if (resp.ok) {
        snapshotExists = true;
        const doc = await resp.json();
        const f = (doc && doc.fields) || {};
        if (f.usersJson && f.usersJson.stringValue) {
          try { cloudUsers = JSON.parse(f.usersJson.stringValue) || {}; } catch (e) {}
        }
        if (f.authCodesJson && f.authCodesJson.stringValue) {
          try { cloudCodes = JSON.parse(f.authCodesJson.stringValue) || {}; } catch (e) {}
        }
        if (f.authSessionsJson && f.authSessionsJson.stringValue) {
          try { cloudSessions = JSON.parse(f.authSessionsJson.stringValue) || {}; } catch (e) {}
        }
        let cloudTemplateSchemaVersion = 1;
        if (f.templateSchemaVersion) {
          cloudTemplateSchemaVersion = Number(f.templateSchemaVersion.integerValue || f.templateSchemaVersion.stringValue || 1);
        }
        if (f.botConfigJson && f.botConfigJson.stringValue) {
          try { cloudBotConfig = JSON.parse(f.botConfigJson.stringValue) || null; } catch (e) {}
        }
        if (f.botTemplatesJson && f.botTemplatesJson.stringValue && cloudTemplateSchemaVersion >= 3) {
          try {
            const parsedCloudTpls = JSON.parse(f.botTemplatesJson.stringValue) || {};
            cloudBotTemplates = {};
            for (const [k, v] of Object.entries(parsedCloudTpls)) {
              if (typeof v === 'string' && hasRichTemplateSyntax(v)) {
                cloudBotTemplates[k] = v.replace(/<br\s*\/>/gi, '<br>');
              }
            }
          } catch (e) {}
        }
        if (f.botTemplateConfigsJson && f.botTemplateConfigsJson.stringValue && cloudTemplateSchemaVersion >= 3) {
          try { cloudBotTemplateConfigs = JSON.parse(f.botTemplateConfigsJson.stringValue) || {}; } catch (e) {}
        }
        if (f.mapMarkersJson && f.mapMarkersJson.stringValue) {
          try { cloudMapMarkers = JSON.parse(f.mapMarkersJson.stringValue); } catch (e) {}
        }
        if (f.roomReviewsJson && f.roomReviewsJson.stringValue) {
          try { cloudRoomReviews = JSON.parse(f.roomReviewsJson.stringValue); } catch (e) {}
        }
        if (f.descriptionSuggestionsJson && f.descriptionSuggestionsJson.stringValue) {
          try { cloudDescriptionSuggestions = JSON.parse(f.descriptionSuggestionsJson.stringValue); } catch (e) {}
        }
        if (f.gpsConfigJson && f.gpsConfigJson.stringValue) {
          try { cloudGpsConfig = JSON.parse(f.gpsConfigJson.stringValue); } catch (e) {}
        }
        if (f.knowledgeBaseJson && f.knowledgeBaseJson.stringValue) {
          try {
            const parsedKb = JSON.parse(f.knowledgeBaseJson.stringValue);
            if (parsedKb && typeof parsedKb === 'object') {
              const cloudKb = normalizeKnowledgeBase(parsedKb);
              const localKb = normalizeKnowledgeBase(this.data.knowledgeBase);
              if (cloudKb.updatedAt > localKb.updatedAt) {
                this.data.knowledgeBase = cloudKb;
                changedLocally = true;
              }
            }
          } catch (e) {}
        }
        if (f.chatMessagesJson && f.chatMessagesJson.stringValue) {
          try { cloudChatMessages = JSON.parse(f.chatMessagesJson.stringValue); } catch (e) {}
        }
      } else if (resp.status !== 404) {
        const errText = await resp.text().catch(() => '');
        console.warn(`[users/db] Ошибка чтения snapshot (${resp.status}):`, errText.slice(0, 180));
        return false;
      }

      // Дополнительно читаем коллекцию radikmap_users (индивидуальные профили)
      try {
        const usersColUrl = `${baseUrl}/radikmap_users?pageSize=250&key=${apiKey}`;
        const colResp = await fetch(usersColUrl, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: AbortSignal.timeout(6000)
        });
        if (colResp.ok) {
          const colData = await colResp.json();
          const docs = Array.isArray(colData.documents) ? colData.documents : [];
          for (const d of docs) {
            const fields = d && d.fields;
            if (fields && fields.id && fields.id.stringValue && fields.payloadJson && fields.payloadJson.stringValue) {
              try {
                const parsedUser = JSON.parse(fields.payloadJson.stringValue);
                const uid = fields.id.stringValue;
                if (parsedUser && parsedUser.deleted === true) {
                  delete cloudUsers[uid];
                  continue;
                }
                if (parsedUser && uid && uid !== 'tg_777888999' && uid !== 'guest-123') {
                  cloudUsers[uid] = mergeUserRecords(cloudUsers[uid], parsedUser);
                }
              } catch (e) {}
            }
          }
        }
      } catch (e) {}

      const localUserCountBefore = Object.keys(this.data.users).length;

      for (const [uid, cloudU] of Object.entries(cloudUsers)) {
        if (!uid || !cloudU || typeof cloudU !== 'object') continue;
        const localU = this.data.users[uid];
        if (!localU || (Number(cloudU.updatedAt) || 0) > (Number(localU.updatedAt) || 0)) {
          changedLocally = true;
        }
        this.data.users[uid] = mergeUserRecords(localU, cloudU);
      }

      const now = Date.now();
      for (const [code, info] of Object.entries(cloudCodes)) {
        if (info && info.expiresAt > now && !this.data.authCodes[code]) {
          this.data.authCodes[code] = info;
          changedLocally = true;
        }
      }
      for (const [token, info] of Object.entries(cloudSessions)) {
        if (info && info.expiresAt > now) {
          const localSess = this.data.authSessions[token];
          if (!localSess || (info.status === 'verified' && localSess.status !== 'verified')) {
            this.data.authSessions[token] = info;
            changedLocally = true;
          }
        }
      }

      if (cloudBotConfig && typeof cloudBotConfig === 'object') {
        this.data.botConfig = normalizeBotConfig({ ...this.data.botConfig, ...cloudBotConfig });
      }

      if (cloudBotTemplates && typeof cloudBotTemplates === 'object') {
        if (!this.data.botTemplates || typeof this.data.botTemplates !== 'object') {
          this.data.botTemplates = {};
        }
        for (const [tplId, tplVal] of Object.entries(cloudBotTemplates)) {
          if (DEFAULT_BOT_TEMPLATES[tplId] && typeof tplVal === 'string' && this.data.botTemplates[tplId] === undefined) {
            this.data.botTemplates[tplId] = tplVal;
            changedLocally = true;
          }
        }
      }

      if (cloudBotTemplateConfigs && typeof cloudBotTemplateConfigs === 'object') {
        if (!this.data.botTemplateConfigs || typeof this.data.botTemplateConfigs !== 'object') {
          this.data.botTemplateConfigs = {};
        }
        for (const [tplId, cfgVal] of Object.entries(cloudBotTemplateConfigs)) {
          if (DEFAULT_BOT_TEMPLATES[tplId] && cfgVal && typeof cfgVal === 'object' && this.data.botTemplateConfigs[tplId] === undefined) {
            this.data.botTemplateConfigs[tplId] = cfgVal;
            changedLocally = true;
          }
        }
      }

      if (Array.isArray(cloudMapMarkers) && cloudMapMarkers.length > 0) {
        this.data.mapMarkers = cloudMapMarkers;
        changedLocally = true;
      }
      if (Array.isArray(cloudRoomReviews) && cloudRoomReviews.length > 0) {
        this.data.roomReviews = cloudRoomReviews;
        changedLocally = true;
      }
      if (Array.isArray(cloudDescriptionSuggestions) && cloudDescriptionSuggestions.length > 0) {
        this.data.descriptionSuggestions = cloudDescriptionSuggestions;
        changedLocally = true;
      }
      if (cloudGpsConfig && typeof cloudGpsConfig === 'object') {
        this.data.gpsConfig = normalizeGpsConfig(cloudGpsConfig);
        changedLocally = true;
      }
      if (Array.isArray(cloudChatMessages) && cloudChatMessages.length > 0) {
        const mergedMap = new Map();
        (Array.isArray(this.data.chatMessages) ? this.data.chatMessages : []).forEach(msg => {
          const clean = sanitizeChatMessageItem(msg);
          if (clean) mergedMap.set(clean.id, clean);
        });
        cloudChatMessages.forEach(msg => {
          const clean = sanitizeChatMessageItem(msg);
          if (clean && !mergedMap.has(clean.id)) {
            mergedMap.set(clean.id, clean);
            changedLocally = true;
          }
        });
        this.data.chatMessages = Array.from(mergedMap.values())
          .sort((a, b) => a.createdAt - b.createdAt)
          .slice(-CHAT_MAX_MESSAGES);
      }

      this.cleanupExpired();
      if (changedLocally) {
        this.flushAsync();
      }

      if (pushBackIfLocalHasData && (!snapshotExists || localUserCountBefore > 0)) {
        await this.pushToCloud(Object.keys(this.data.users));
      }

      this._cloudReady = true;
      this._lastPullAt = Date.now();
      this._lastError = null;
      return true;
    } catch (e) {
      this._lastError = e.message;
      console.warn('[users/db] Не удалось синхронизировать с облачной БД:', e.message);
      return false;
    } finally {
      this._cloudSyncing = false;
    }
  }

  scheduleCloudPush(userId = null) {
    if (!this._cloudConfig) return;
    if (userId) this._pendingUserIds.add(String(userId));
    if (this._cloudPushTimer) clearTimeout(this._cloudPushTimer);
    this._cloudPushTimer = setTimeout(() => {
      this._cloudPushTimer = null;
      const uids = Array.from(this._pendingUserIds);
      this._pendingUserIds.clear();
      this.pushToCloud(uids).catch(() => {});
    }, 120);
  }

  async pushToCloud(userIds = []) {
    if (!this._cloudConfig) return false;
    try {
      this.cleanupExpired();
      const baseUrl = this.getFirestoreBaseUrl();
      const apiKey = encodeURIComponent(this._cloudConfig.apiKey);
      const snapshotUrl = `${baseUrl}/radikmap_state/user_store?key=${apiKey}`;
      const now = Date.now();

      const snapshotBody = {
        fields: {
          appKey: { stringValue: APP_STORAGE_KEY },
          usersJson: { stringValue: JSON.stringify(this.data.users || {}) },
          authCodesJson: { stringValue: JSON.stringify(this.data.authCodes || {}) },
          authSessionsJson: { stringValue: JSON.stringify(this.data.authSessions || {}) },
          templateSchemaVersion: { integerValue: String(BOT_TEMPLATE_SCHEMA_VERSION) },
          botConfigJson: { stringValue: JSON.stringify(normalizeBotConfig(this.data.botConfig)) },
          botTemplatesJson: { stringValue: JSON.stringify(this.data.botTemplates || {}) },
          botTemplateConfigsJson: { stringValue: JSON.stringify(this.data.botTemplateConfigs || {}) },
          mapMarkersJson: { stringValue: JSON.stringify(this.data.mapMarkers || []) },
          roomReviewsJson: { stringValue: JSON.stringify(this.data.roomReviews || []) },
          descriptionSuggestionsJson: { stringValue: JSON.stringify(this.data.descriptionSuggestions || []) },
          gpsConfigJson: { stringValue: JSON.stringify(this.data.gpsConfig || DEFAULT_GPS_CONFIG) },
          knowledgeBaseJson: { stringValue: JSON.stringify(normalizeKnowledgeBase(this.data.knowledgeBase)) },
          chatMessagesJson: { stringValue: JSON.stringify(this.data.chatMessages || []) },
          updatedAt: { integerValue: String(now) }
        }
      };

      const resp = await fetch(snapshotUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshotBody),
        signal: AbortSignal.timeout(6000)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        console.warn(`[users/db] Ошибка записи snapshot (${resp.status}):`, errText.slice(0, 180));
      }

      const uniqueUids = Array.from(new Set(userIds.filter(Boolean))).slice(0, 20);
      await Promise.all(uniqueUids.map(async (uid) => {
        const u = this.data.users[uid];
        if (!u) return;
        const safeDocId = encodeURIComponent(String(uid));
        const userUrl = `${baseUrl}/radikmap_users/${safeDocId}?key=${apiKey}`;
        const userBody = {
          fields: {
            appKey: { stringValue: APP_STORAGE_KEY },
            id: { stringValue: String(uid) },
            role: { stringValue: String(u.role || 'student') },
            targetName: { stringValue: String(u.targetName || '') },
            notificationsEnabled: { booleanValue: u.notificationsEnabled !== false },
            lastNotifiedSlot: { stringValue: String(u.lastNotifiedSlot || '') },
            payloadJson: { stringValue: JSON.stringify(u) },
            updatedAt: { integerValue: String(Number(u.updatedAt) || now) }
          }
        };
        try {
          await fetch(userUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(userBody),
            signal: AbortSignal.timeout(5000)
          });
        } catch (e) {}
      }));

      if (resp.ok) {
        this._cloudReady = true;
        this._lastPushAt = Date.now();
        this._lastError = null;
      } else {
        this._lastError = `HTTP ${resp.status}`;
      }
      return resp.ok;
    } catch (e) {
      this._lastError = e.message;
      console.warn('[users/db] Ошибка отправки данных в облачную БД:', e.message);
      return false;
    }
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const stat = fs.statSync(this.filePath);
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const diskUsers = (parsed.users || parsed.authCodes || parsed.authSessions || parsed.botTemplates)
            ? (parsed.users || {})
            : parsed;
          const diskCodes = parsed.authCodes || {};
          const diskSessions = parsed.authSessions || {};
          const diskTemplates = parsed.botTemplates || {};
          const diskTemplateConfigs = parsed.botTemplateConfigs || {};

          for (const [uid, u] of Object.entries(diskUsers)) {
            if (!uid || !u || typeof u !== 'object') continue;
            this.data.users[uid] = mergeUserRecords(this.data.users[uid], u);
          }
          for (const [code, info] of Object.entries(diskCodes)) {
            if (info && !this.data.authCodes[code]) {
              this.data.authCodes[code] = info;
            }
          }
          for (const [token, info] of Object.entries(diskSessions)) {
            if (info) {
              const existing = this.data.authSessions[token];
              if (!existing || (info.status === 'verified' && existing.status !== 'verified')) {
                this.data.authSessions[token] = info;
              }
            }
          }
          this.data.botConfig = normalizeBotConfig(parsed.botConfig);
          const diskSchemaVersion = Number(parsed.templateSchemaVersion || 1);
          const needsRichUpgrade = diskSchemaVersion < 3;
          if (!this.data.botTemplates || typeof this.data.botTemplates !== 'object') {
            this.data.botTemplates = {};
          }
          for (const [tplId, tplText] of Object.entries(diskTemplates)) {
            if (DEFAULT_BOT_TEMPLATES[tplId] && typeof tplText === 'string') {
              if (needsRichUpgrade || !hasRichTemplateSyntax(tplText)) {
                delete this.data.botTemplates[tplId];
              } else {
                this.data.botTemplates[tplId] = tplText.replace(/<br\s*\/>/gi, '<br>');
              }
            }
          }
          if (!this.data.botTemplateConfigs || typeof this.data.botTemplateConfigs !== 'object') {
            this.data.botTemplateConfigs = {};
          }
          for (const [tplId, cfg] of Object.entries(diskTemplateConfigs)) {
            if (DEFAULT_BOT_TEMPLATES[tplId] && cfg && typeof cfg === 'object') {
              if (needsRichUpgrade) {
                this.data.botTemplateConfigs[tplId] = {
                  enabled: cfg.enabled !== false
                };
              } else {
                const cleanCfg = {
                  enabled: cfg.enabled !== false
                };
                if (Array.isArray(cfg.buttons)) cleanCfg.buttons = sanitizeTemplateButtons(cfg.buttons);
                if (['inline', 'embedded', 'none'].includes(cfg.buttonMode)) cleanCfg.buttonMode = cfg.buttonMode;
                if (Number(cfg.buttonsPerRow) === 1 || Number(cfg.buttonsPerRow) === 2) cleanCfg.buttonsPerRow = Number(cfg.buttonsPerRow);
                if (cfg.customVars && typeof cfg.customVars === 'object' && !Array.isArray(cfg.customVars)) {
                  cleanCfg.customVars = { ...cfg.customVars };
                }
                this.data.botTemplateConfigs[tplId] = cleanCfg;
              }
            }
          }
          this.data.templateSchemaVersion = BOT_TEMPLATE_SCHEMA_VERSION;
          if (Array.isArray(parsed.mapMarkers)) {
            this.data.mapMarkers = parsed.mapMarkers;
          }
          if (Array.isArray(parsed.roomReviews)) {
            this.data.roomReviews = parsed.roomReviews;
          }
          if (Array.isArray(parsed.descriptionSuggestions)) {
            this.data.descriptionSuggestions = parsed.descriptionSuggestions;
          }
          if (parsed.gpsConfig && typeof parsed.gpsConfig === 'object') {
            this.data.gpsConfig = normalizeGpsConfig(parsed.gpsConfig);
          } else {
            this.data.gpsConfig = normalizeGpsConfig(DEFAULT_GPS_CONFIG);
          }
          if (parsed.knowledgeBase && typeof parsed.knowledgeBase === 'object') {
            this.data.knowledgeBase = normalizeKnowledgeBase(parsed.knowledgeBase);
          } else {
            this.data.knowledgeBase = normalizeKnowledgeBase(null);
          }
          if (Array.isArray(parsed.chatMessages)) {
            this.data.chatMessages = parsed.chatMessages
              .map(sanitizeChatMessageItem)
              .filter(Boolean)
              .sort((a, b) => a.createdAt - b.createdAt)
              .slice(-CHAT_MAX_MESSAGES);
          }
          this._lastMtime = stat.mtimeMs;
          this._lastStatCheckAt = Date.now();
        }
      }
    } catch (e) {
      console.error('[users] Ошибка чтения базы пользователей:', e.message);
    }
  }

  reloadIfChanged(force = false) {
    try {
      const now = Date.now();
      if (!force && this._isDefaultStore && (now - this._lastStatCheckAt < 1500)) {
        return;
      }
      this._lastStatCheckAt = now;
      if (!fs.existsSync(this.filePath)) return;
      const stat = fs.statSync(this.filePath);
      if (!this._lastMtime || stat.mtimeMs > this._lastMtime) {
        this.load();
      }
    } catch (e) {}
  }

  save(immediate = false, changedUserId = null) {
    this.cleanupExpired();
    this._dirty = true;
    // Для тестовых сторов сохраняем синхронно, а для рабочего стора — неблокирующе в фоне
    if (immediate && !this._isDefaultStore) {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      this.flushSync();
      this.scheduleCloudPush(changedUserId);
      return;
    }
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flushAsync();
    }, immediate ? 40 : 120);
    if (this._saveTimer && typeof this._saveTimer.unref === 'function') {
      this._saveTimer.unref();
    }
    this.scheduleCloudPush(changedUserId);
  }

  flushSync() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpFile = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpFile, this.filePath);
      this._dirty = false;
      try {
        this._lastMtime = fs.statSync(this.filePath).mtimeMs;
        this._lastStatCheckAt = Date.now();
      } catch (e) {}
    } catch (e) {
      console.error('[users] Ошибка сохранения базы пользователей:', e.message);
    }
  }

  async flushAsync() {
    try {
      const dir = path.dirname(this.filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpFile = `${this.filePath}.tmp`;
      await fs.promises.writeFile(tmpFile, JSON.stringify(this.data, null, 2), 'utf8');
      await fs.promises.rename(tmpFile, this.filePath);
      this._dirty = false;
      try {
        const stat = await fs.promises.stat(this.filePath);
        this._lastMtime = stat.mtimeMs;
        this._lastStatCheckAt = Date.now();
      } catch (e) {}
    } catch (e) {
      console.error('[users] Ошибка асинхронного сохранения базы пользователей:', e.message);
    }
  }

  cleanupExpired() {
    const now = Date.now();
    for (const [code, info] of Object.entries(this.data.authCodes)) {
      if (!info || info.expiresAt < now) delete this.data.authCodes[code];
    }
    for (const [token, info] of Object.entries(this.data.authSessions)) {
      if (!info || info.expiresAt < now) delete this.data.authSessions[token];
    }
    if (Array.isArray(this.data.chatMessages)) {
      this.data.chatMessages = this.data.chatMessages
        .map(m => {
          if (!m) return null;
          if (m.pin && Number(m.pin.expiresAt || 0) <= now) {
            const copy = { ...m };
            delete copy.pin;
            return copy;
          }
          return m;
        })
        .filter(Boolean)
        .slice(-CHAT_MAX_MESSAGES);
    }
  }

  // ================ ГЛОБАЛЬНЫЕ НАСТРОЙКИ И ШАБЛОНЫ СООБЩЕНИЙ БОТА ================

  getBotConfig() {
    this.reloadIfChanged();
    this.data.botConfig = normalizeBotConfig(this.data.botConfig);
    return { ...this.data.botConfig };
  }

  saveBotConfig(patch = {}) {
    this.reloadIfChanged();
    const cur = this.getBotConfig();
    this.data.botConfig = normalizeBotConfig({ ...cur, ...patch });
    this.save(true);
    return { ...this.data.botConfig };
  }

  getBotTemplateConfig(templateId) {
    this.reloadIfChanged();
    const botCfg = this.getBotConfig();
    const cfg = (this.data.botTemplateConfigs && this.data.botTemplateConfigs[templateId]) || {};
    return {
      enabled: cfg.enabled !== false,
      buttonMode: ['inline', 'embedded', 'none'].includes(cfg.buttonMode)
        ? cfg.buttonMode
        : (botCfg.defaultButtonMode || 'inline'),
      buttonsPerRow: (Number(cfg.buttonsPerRow) === 1 || Number(cfg.buttonsPerRow) === 2)
        ? Number(cfg.buttonsPerRow)
        : (botCfg.defaultButtonsPerRow || 1),
      customVars: (cfg.customVars && typeof cfg.customVars === 'object' && !Array.isArray(cfg.customVars))
        ? { ...cfg.customVars }
        : {}
    };
  }

  getBotTemplateRaw(templateId) {
    this.reloadIfChanged();
    const meta = DEFAULT_BOT_TEMPLATES[templateId];
    if (!meta) return '';
    const custom = this.data.botTemplates && this.data.botTemplates[templateId];
    return (typeof custom === 'string' && custom.trim()) ? custom : meta.defaultText;
  }

  isBotTemplateEnabled(templateId) {
    this.reloadIfChanged();
    if (!DEFAULT_BOT_TEMPLATES[templateId]) return false;
    const cfg = this.data.botTemplateConfigs && this.data.botTemplateConfigs[templateId];
    if (cfg && cfg.enabled === false) return false;
    return true;
  }

  getBotTemplateButtons(templateId) {
    this.reloadIfChanged();
    const meta = DEFAULT_BOT_TEMPLATES[templateId];
    if (!meta) return [];
    const cfg = this.data.botTemplateConfigs && this.data.botTemplateConfigs[templateId];
    if (cfg && Array.isArray(cfg.buttons)) {
      return cfg.buttons.map(b => ({ ...b }));
    }
    return Array.isArray(meta.defaultButtons) ? meta.defaultButtons.map(b => ({ ...b })) : [];
  }

  renderBotTemplateButtons(templateId, variables = {}) {
    const tplCfg = this.getBotTemplateConfig(templateId);
    if (tplCfg.buttonMode === 'none') return [];
    const buttons = this.getBotTemplateButtons(templateId);
    const interpolate = (str) => String(str || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
      return Object.prototype.hasOwnProperty.call(variables, key)
        ? String(variables[key] == null ? '' : variables[key])
        : '';
    }).trim();

    return buttons
      .map(b => ({
        text: interpolate(b.text),
        type: b.type || 'webapp',
        value: interpolate(b.value),
        ...(b.style ? { style: b.style } : {})
      }))
      .filter(b => b.text && b.value);
  }

  renderBotMessage(templateId, variables = {}) {
    const rawTemplate = this.getBotTemplateRaw(templateId);
    const enabled = this.isBotTemplateEnabled(templateId);
    const tplConfig = this.getBotTemplateConfig(templateId);
    const mergedVars = {
      ...(tplConfig.customVars || {}),
      ...(variables || {})
    };
    const buttons = this.renderBotTemplateButtons(templateId, mergedVars);
    return {
      enabled,
      rawTemplate,
      buttons,
      buttonMode: tplConfig.buttonMode,
      buttonsPerRow: tplConfig.buttonsPerRow,
      customVars: tplConfig.customVars,
      richHtml: renderTelegramMarkdownToRichHtml(rawTemplate, mergedVars),
      html: renderTelegramMarkdownToHtml(rawTemplate, mergedVars),
      text: renderTelegramPlainText(rawTemplate, mergedVars)
    };
  }

  getBotTemplatesCatalog() {
    this.reloadIfChanged();
    const customMap = this.data.botTemplates || {};
    const cfgMap = this.data.botTemplateConfigs || {};
    const botCfg = this.getBotConfig();
    return Object.values(DEFAULT_BOT_TEMPLATES).map(meta => {
      const hasCustomText = typeof customMap[meta.id] === 'string' && customMap[meta.id].trim().length > 0 && customMap[meta.id] !== meta.defaultText;
      const currentText = hasCustomText ? customMap[meta.id] : meta.defaultText;
      const cfg = cfgMap[meta.id] || {};
      const enabled = cfg.enabled !== false;
      const defaultButtons = Array.isArray(meta.defaultButtons) ? meta.defaultButtons : [];
      const currentButtons = Array.isArray(cfg.buttons) ? cfg.buttons : defaultButtons;
      const buttonMode = ['inline', 'embedded', 'none'].includes(cfg.buttonMode) ? cfg.buttonMode : (botCfg.defaultButtonMode || 'inline');
      const buttonsPerRow = (Number(cfg.buttonsPerRow) === 1 || Number(cfg.buttonsPerRow) === 2) ? Number(cfg.buttonsPerRow) : (botCfg.defaultButtonsPerRow || 1);
      const customVars = (cfg.customVars && typeof cfg.customVars === 'object' && !Array.isArray(cfg.customVars)) ? { ...cfg.customVars } : {};
      const hasCustomButtons = Array.isArray(cfg.buttons) && JSON.stringify(cfg.buttons) !== JSON.stringify(defaultButtons);
      const hasCustomMode = Boolean(cfg.buttonMode && cfg.buttonMode !== (botCfg.defaultButtonMode || 'inline'));
      const hasCustomPerRow = Boolean(cfg.buttonsPerRow && Number(cfg.buttonsPerRow) !== (botCfg.defaultButtonsPerRow || 1));
      const hasCustomVars = Object.keys(customVars).length > 0;
      const isModified = hasCustomText || !enabled || hasCustomButtons || hasCustomMode || hasCustomPerRow || hasCustomVars;

      return {
        id: meta.id,
        title: meta.title,
        category: meta.category,
        trigger: meta.trigger,
        description: meta.description,
        variables: meta.variables,
        defaultText: meta.defaultText,
        text: currentText,
        enabled,
        buttonMode,
        buttonsPerRow,
        customVars,
        defaultButtons,
        buttons: currentButtons,
        isModified
      };
    });
  }

  saveBotTemplate(templateId, text, options = {}) {
    if (!DEFAULT_BOT_TEMPLATES[templateId]) {
      throw new Error(`Неизвестный шаблон: ${templateId}`);
    }
    this.reloadIfChanged();
    if (!this.data.botTemplates || typeof this.data.botTemplates !== 'object') {
      this.data.botTemplates = {};
    }
    if (!this.data.botTemplateConfigs || typeof this.data.botTemplateConfigs !== 'object') {
      this.data.botTemplateConfigs = {};
    }

    const meta = DEFAULT_BOT_TEMPLATES[templateId];
    if (text !== undefined && text !== null) {
      const cleaned = String(text).replace(/\r\n/g, '\n').trim();
      if (!cleaned || cleaned === meta.defaultText) {
        delete this.data.botTemplates[templateId];
      } else {
        this.data.botTemplates[templateId] = cleaned.slice(0, 8000);
      }
    }

    if (options && typeof options === 'object') {
      const prevCfg = this.data.botTemplateConfigs[templateId] || {};
      const nextCfg = { ...prevCfg };

      if (options.enabled !== undefined) {
        nextCfg.enabled = Boolean(options.enabled);
      }
      if (options.buttonMode !== undefined) {
        if (['inline', 'embedded', 'none'].includes(options.buttonMode)) {
          nextCfg.buttonMode = options.buttonMode;
        } else {
          delete nextCfg.buttonMode;
        }
      }
      if (options.buttonsPerRow !== undefined) {
        const bpr = Number(options.buttonsPerRow);
        if (bpr === 1 || bpr === 2) {
          nextCfg.buttonsPerRow = bpr;
        } else {
          delete nextCfg.buttonsPerRow;
        }
      }
      if (options.customVars !== undefined) {
        if (options.customVars && typeof options.customVars === 'object' && !Array.isArray(options.customVars)) {
          const cleanedVars = {};
          for (const [k, v] of Object.entries(options.customVars)) {
            const valStr = String(v == null ? '' : v).trim();
            if (k && valStr) cleanedVars[String(k).slice(0, 60)] = valStr.slice(0, 1000);
          }
          if (Object.keys(cleanedVars).length > 0) {
            nextCfg.customVars = cleanedVars;
          } else {
            delete nextCfg.customVars;
          }
        } else {
          delete nextCfg.customVars;
        }
      }
      if (Array.isArray(options.buttons)) {
        const cleanBtns = sanitizeTemplateButtons(options.buttons);
        const defaultBtns = Array.isArray(meta.defaultButtons) ? meta.defaultButtons : [];
        if (JSON.stringify(cleanBtns) === JSON.stringify(defaultBtns)) {
          delete nextCfg.buttons;
        } else {
          nextCfg.buttons = cleanBtns;
        }
      }

      if (
        nextCfg.enabled !== false &&
        nextCfg.buttons === undefined &&
        nextCfg.buttonMode === undefined &&
        nextCfg.buttonsPerRow === undefined &&
        nextCfg.customVars === undefined
      ) {
        delete this.data.botTemplateConfigs[templateId];
      } else {
        this.data.botTemplateConfigs[templateId] = nextCfg;
      }
    }

    this.save(true);
    return this.getBotTemplatesCatalog().find(t => t.id === templateId);
  }

  resetBotTemplate(templateId) {
    if (!DEFAULT_BOT_TEMPLATES[templateId]) {
      throw new Error(`Неизвестный шаблон: ${templateId}`);
    }
    this.reloadIfChanged();
    if (this.data.botTemplates) {
      delete this.data.botTemplates[templateId];
    }
    if (this.data.botTemplateConfigs) {
      delete this.data.botTemplateConfigs[templateId];
    }
    this.save(true);
    return this.getBotTemplatesCatalog().find(t => t.id === templateId);
  }

  resetAllBotTemplates() {
    this.reloadIfChanged();
    this.data.botTemplates = {};
    this.data.botTemplateConfigs = {};
    this.save(true);
    return this.getBotTemplatesCatalog();
  }

  // ================ ПОЛЬЗОВАТЕЛЬСКИЕ ЗАМЕТКИ К ПАРАМ ================

  saveUserLessonNote(userId, lessonKey, noteText) {
    if (!userId || !lessonKey) throw new Error('userId и lessonKey обязательны');
    this.reloadIfChanged();
    const key = String(userId);
    const existing = this.data.users[key];
    if (!existing) {
      this.upsertUser(key, {});
    }
    const u = this.data.users[key];
    if (!u.lessonNotes || typeof u.lessonNotes !== 'object' || Array.isArray(u.lessonNotes)) {
      u.lessonNotes = {};
    }
    const cleanKey = String(lessonKey).trim().slice(0, 180);
    const cleanText = String(noteText == null ? '' : noteText).trim().slice(0, 500);
    if (!cleanText) {
      delete u.lessonNotes[cleanKey];
    } else {
      u.lessonNotes[cleanKey] = cleanText;
    }
    u.updatedAt = Date.now();
    this.save(true, key);
    return u.lessonNotes;
  }

  // ================ ПОЛЬЗОВАТЕЛЬСКИЕ МЕТКИ, ОТЗЫВЫ, ОПИСАНИЯ И GPS ================

  getGpsConfig() {
    this.reloadIfChanged();
    this.data.gpsConfig = normalizeGpsConfig(this.data.gpsConfig);
    return this.data.gpsConfig;
  }

  saveGpsConfig(patch = {}) {
    this.reloadIfChanged();
    const cur = this.getGpsConfig();
    if (patch && patch.resetToDefault) {
      this.data.gpsConfig = normalizeGpsConfig(DEFAULT_GPS_CONFIG);
      this.save(true);
      return this.data.gpsConfig;
    }
    if (patch && patch.upsertAnchor && typeof patch.upsertAnchor === 'object') {
      const normA = normalizeGpsAnchor(patch.upsertAnchor, cur.anchors.length);
      if (normA) {
        const nextAnchors = cur.anchors.filter(a => a.id !== normA.id && (!normA.roomId || a.roomId !== normA.roomId));
        nextAnchors.push(normA);
        this.data.gpsConfig = normalizeGpsConfig({
          ...cur,
          anchors: nextAnchors,
          replaceDefaultAnchors: true,
          updatedAt: Date.now()
        });
        this.save(true);
      }
      return this.data.gpsConfig;
    }
    if (patch && patch.deleteAnchorId) {
      const delId = String(patch.deleteAnchorId);
      const nextAnchors = cur.anchors.filter(a => a.id !== delId);
      this.data.gpsConfig = normalizeGpsConfig({
        ...cur,
        anchors: nextAnchors,
        replaceDefaultAnchors: true,
        updatedAt: Date.now()
      });
      this.save(true);
      return this.data.gpsConfig;
    }
    const merged = {
      ...cur,
      ...patch,
      buildings: {
        ...(cur.buildings || {}),
        ...(patch.buildings || {})
      },
      updatedAt: Date.now()
    };
    this.data.gpsConfig = normalizeGpsConfig(merged);
    this.save(true);
    return this.data.gpsConfig;
  }

  // ================ БАЗА ЗНАНИЙ И ИНСТРУКЦИЯ ИИ'ШКИ ================

  getKnowledgeBase() {
    this.reloadIfChanged();
    this.data.knowledgeBase = normalizeKnowledgeBase(this.data.knowledgeBase);
    return this.data.knowledgeBase;
  }

  saveKnowledgeBase(patch = {}) {
    this.reloadIfChanged();
    const cur = this.getKnowledgeBase();
    const next = normalizeKnowledgeBase({
      siteGuide: patch.siteGuide !== undefined ? String(patch.siteGuide || '') : cur.siteGuide,
      customFacts: patch.customFacts !== undefined ? patch.customFacts : cur.customFacts,
      updatedAt: Date.now()
    });
    this.data.knowledgeBase = next;
    this.save(true);
    return this.data.knowledgeBase;
  }

  resetSiteGuide() {
    this.reloadIfChanged();
    const cur = this.getKnowledgeBase();
    this.data.knowledgeBase = normalizeKnowledgeBase({
      siteGuide: DEFAULT_SITE_GUIDE,
      customFacts: cur.customFacts,
      updatedAt: Date.now()
    });
    this.save(true);
    return this.data.knowledgeBase;
  }

  getMapMarkers({ includeAll = false, onlyApproved = false } = {}) {
    this.reloadIfChanged();
    const list = Array.isArray(this.data.mapMarkers) ? this.data.mapMarkers : [];
    if (includeAll && !onlyApproved) return list;
    return list.filter(m => m && m.status === 'approved');
  }

  getApprovedMapMarkers() {
    return this.getMapMarkers({ includeAll: false });
  }

  getCommunityMarkers({ onlyApproved = false, includeAll = false } = {}) {
    return this.getMapMarkers({ includeAll: includeAll || !onlyApproved, onlyApproved });
  }

  addMapMarker(payload = {}, { isAdmin = false } = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.mapMarkers)) this.data.mapMarkers = [];
    const now = Date.now();
    const validCategories = ['socket', 'coffee', 'wifi', 'blocked', 'info'];
    const category = validCategories.includes(payload.category) ? payload.category : 'info';
    const approvedByStatus = isAdmin || payload.status === 'approved';
    const rawIcon = String(payload.icon || '').trim();
    const item = {
      id: payload.id || `poi_${now}_${crypto.randomBytes(3).toString('hex')}`,
      building: String(payload.building || 'C'),
      floor: Number.isFinite(Number(payload.floor)) ? Number(payload.floor) : 1,
      x: Math.round(Number(payload.x) || 500),
      y: Math.round(Number(payload.y) || 500),
      category,
      ...(ALLOWED_LOCAL_MARKER_ICONS.has(rawIcon) ? { icon: rawIcon } : {}),
      title: String(payload.title || '').trim().slice(0, 120) || 'Метка на карте',
      description: String(payload.description || '').trim().slice(0, 400),
      status: approvedByStatus ? 'approved' : 'pending',
      authorId: String(payload.authorId || (approvedByStatus ? 'admin' : '')),
      authorName: String(payload.authorName || (approvedByStatus ? 'Администратор' : 'Студент')),
      ...(payload.localOwnerId ? { localOwnerId: String(payload.localOwnerId) } : {}),
      ...(payload.localMarkerId ? { localMarkerId: String(payload.localMarkerId) } : {}),
      createdAt: now,
      updatedAt: now
    };
    this.data.mapMarkers.unshift(item);
    this.save(true);
    return item;
  }

  addCommunityMarker(payload = {}, options = {}) {
    return this.addMapMarker(payload, options);
  }

  updateMapMarker(id, patch = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.mapMarkers)) return null;
    const idx = this.data.mapMarkers.findIndex(m => m && m.id === id);
    if (idx === -1) return null;
    const cur = this.data.mapMarkers[idx];
    const updated = {
      ...cur,
      ...patch,
      id: cur.id,
      floor: patch.floor !== undefined ? Number(patch.floor) : cur.floor,
      x: patch.x !== undefined ? Math.round(Number(patch.x)) : cur.x,
      y: patch.y !== undefined ? Math.round(Number(patch.y)) : cur.y,
      updatedAt: Date.now()
    };
    this.data.mapMarkers[idx] = updated;
    const ownerUserId = updated.localOwnerId || (updated.authorId && String(updated.authorId).startsWith('tg_') ? updated.authorId : null);
    if (ownerUserId && this.data.users[ownerUserId] && Array.isArray(this.data.users[ownerUserId].localMarkers)) {
      let touched = false;
      this.data.users[ownerUserId].localMarkers = this.data.users[ownerUserId].localMarkers.map(lm => {
        if (!lm) return lm;
        if (lm.publicMarkerId === updated.id || (updated.localMarkerId && lm.id === updated.localMarkerId)) {
          touched = true;
          return {
            ...lm,
            moderationStatus: updated.status || lm.moderationStatus,
            publicMarkerId: updated.id,
            updatedAt: Date.now()
          };
        }
        return lm;
      });
      if (touched) {
        this.data.users[ownerUserId].updatedAt = Math.max(Date.now(), (Number(this.data.users[ownerUserId].updatedAt) || 0) + 1);
      }
    }
    this.save(true, ownerUserId || undefined);
    return updated;
  }

  moderateCommunityMarker(id, statusOrAction, patch = {}) {
    const status = (statusOrAction === 'approve' || statusOrAction === 'approved') ? 'approved' : 'rejected';
    return this.updateMapMarker(id, { ...patch, status });
  }

  deleteMapMarker(id) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.mapMarkers)) return false;
    const target = this.data.mapMarkers.find(m => m && m.id === id);
    const prevLen = this.data.mapMarkers.length;
    this.data.mapMarkers = this.data.mapMarkers.filter(m => m && m.id !== id);
    if (this.data.mapMarkers.length !== prevLen) {
      let touchedUserId;
      const ownerUserId = target && (target.localOwnerId || target.authorId);
      if (ownerUserId && this.data.users[ownerUserId] && Array.isArray(this.data.users[ownerUserId].localMarkers)) {
        this.data.users[ownerUserId].localMarkers = this.data.users[ownerUserId].localMarkers.map(lm => {
          if (lm && (lm.publicMarkerId === id || (target.localMarkerId && lm.id === target.localMarkerId))) {
            touchedUserId = ownerUserId;
            return { ...lm, moderationStatus: 'none', publicMarkerId: null, updatedAt: Date.now() };
          }
          return lm;
        });
        if (touchedUserId) {
          this.data.users[ownerUserId].updatedAt = Math.max(Date.now(), (Number(this.data.users[ownerUserId].updatedAt) || 0) + 1);
        }
      }
      this.save(true, touchedUserId);
      return true;
    }
    return false;
  }

  deleteCommunityMarker(id) {
    return this.deleteMapMarker(id);
  }

  getRoomReviews({ roomId = null, includeAll = false, onlyApproved = false } = {}) {
    this.reloadIfChanged();
    const list = Array.isArray(this.data.roomReviews) ? this.data.roomReviews : [];
    const wantOnlyApproved = onlyApproved || !includeAll;
    return list.filter(r => {
      if (!r) return false;
      if (roomId && r.roomId !== roomId) return false;
      if (wantOnlyApproved && r.status !== 'approved') return false;
      return true;
    });
  }

  getApprovedRoomReviews(roomId = null) {
    return this.getRoomReviews({ roomId, includeAll: false, onlyApproved: true });
  }

  addRoomReview(payload = {}, { isAdmin = false } = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.roomReviews)) this.data.roomReviews = [];
    const now = Date.now();
    const rating = Math.max(1, Math.min(5, Math.round(Number(payload.rating) || 5)));
    const roomId = String(payload.roomId || '').trim();
    const authorId = String(payload.authorId || '');

    // Если этот пользователь уже оставлял отзыв к этому помещению — обновляем его (1 пользователь = 1 отзыв)
    if (authorId && roomId) {
      const existingIdx = this.data.roomReviews.findIndex(r => r && r.roomId === roomId && r.authorId === authorId);
      if (existingIdx !== -1) {
        const cur = this.data.roomReviews[existingIdx];
        const updated = {
          ...cur,
          rating,
          text: String(payload.text || '').trim().slice(0, 600),
          authorName: String(payload.authorName || cur.authorName || 'Студент'),
          status: (isAdmin || cur.status === 'approved') ? 'approved' : 'pending',
          updatedAt: now
        };
        this.data.roomReviews[existingIdx] = updated;
        this.save(true);
        return updated;
      }
    }

    const review = {
      id: `rev_${now}_${crypto.randomBytes(3).toString('hex')}`,
      roomId,
      roomName: String(payload.roomName || payload.roomId || '').trim(),
      rating,
      text: String(payload.text || '').trim().slice(0, 600),
      status: (isAdmin || payload.status === 'approved') ? 'approved' : 'pending',
      authorId,
      authorName: String(payload.authorName || 'Студент'),
      createdAt: now,
      updatedAt: now
    };
    this.data.roomReviews.unshift(review);
    this.save(true);
    return review;
  }

  updateRoomReview(id, patch = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.roomReviews)) return null;
    const idx = this.data.roomReviews.findIndex(r => r && r.id === id);
    if (idx === -1) return null;
    const cur = this.data.roomReviews[idx];
    const updated = {
      ...cur,
      ...patch,
      id: cur.id,
      rating: patch.rating !== undefined ? Math.max(1, Math.min(5, Math.round(Number(patch.rating) || 5))) : cur.rating,
      updatedAt: Date.now()
    };
    this.data.roomReviews[idx] = updated;
    this.save(true);
    return updated;
  }

  moderateRoomReview(id, statusOrAction, patch = {}) {
    const status = (statusOrAction === 'approve' || statusOrAction === 'approved') ? 'approved' : 'rejected';
    return this.updateRoomReview(id, { ...patch, status });
  }

  deleteRoomReview(id) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.roomReviews)) return false;
    const prevLen = this.data.roomReviews.length;
    this.data.roomReviews = this.data.roomReviews.filter(r => r && r.id !== id);
    if (this.data.roomReviews.length !== prevLen) {
      this.save(true);
      return true;
    }
    return false;
  }

  getDescriptionSuggestions({ roomId = null, includeAll = true } = {}) {
    this.reloadIfChanged();
    const list = Array.isArray(this.data.descriptionSuggestions) ? this.data.descriptionSuggestions : [];
    return list.filter(s => {
      if (!s) return false;
      if (roomId && s.roomId !== roomId) return false;
      if (!includeAll && s.status !== 'approved') return false;
      return true;
    });
  }

  addDescriptionSuggestion(payload = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.descriptionSuggestions)) this.data.descriptionSuggestions = [];
    const now = Date.now();
    const descText = String(payload.suggestedDescription || payload.description || '').trim().slice(0, 600);
    const item = {
      id: `desc_${now}_${crypto.randomBytes(3).toString('hex')}`,
      roomId: String(payload.roomId || '').trim(),
      roomName: String(payload.roomName || payload.roomId || '').trim(),
      currentDescription: String(payload.currentDescription || '').trim(),
      suggestedDescription: descText,
      description: descText,
      status: 'pending',
      authorId: String(payload.authorId || ''),
      authorName: String(payload.authorName || 'Студент'),
      createdAt: now,
      updatedAt: now
    };
    this.data.descriptionSuggestions.unshift(item);
    this.save(true);
    return item;
  }

  updateDescriptionSuggestion(id, patch = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.descriptionSuggestions)) return null;
    const idx = this.data.descriptionSuggestions.findIndex(s => s && s.id === id);
    if (idx === -1) return null;
    const cur = this.data.descriptionSuggestions[idx];
    const updated = {
      ...cur,
      ...patch,
      id: cur.id,
      updatedAt: Date.now()
    };
    this.data.descriptionSuggestions[idx] = updated;
    this.save(true);
    return updated;
  }

  moderateDescriptionSuggestion(id, statusOrAction, patch = {}) {
    const status = (statusOrAction === 'approve' || statusOrAction === 'approved') ? 'approved' : 'rejected';
    return this.updateDescriptionSuggestion(id, { ...patch, status });
  }

  deleteDescriptionSuggestion(id) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.descriptionSuggestions)) return false;
    const prevLen = this.data.descriptionSuggestions.length;
    this.data.descriptionSuggestions = this.data.descriptionSuggestions.filter(s => s && s.id !== id);
    if (this.data.descriptionSuggestions.length !== prevLen) {
      this.save(true);
      return true;
    }
    return false;
  }

  getModerationData() {
    return {
      markers: this.getMapMarkers({ includeAll: true }),
      reviews: this.getRoomReviews({ includeAll: true }),
      descriptions: this.getDescriptionSuggestions({ includeAll: true })
    };
  }

  // ================ ПОЛЬЗОВАТЕЛИ ================

  sanitizeUserInput(input = {}) {
    const role = input.role === 'lecturer' ? 'lecturer' : 'student';
    const targetName = String(input.targetName || '').trim().slice(0, 120);
    const theme = (input.theme === 'dark' || input.theme === 'light' || input.theme === 'system') ? input.theme : 'system';
    const notificationsEnabled = input.notificationsEnabled !== false;
    const firstName = String(input.firstName || '').trim().slice(0, 64);
    const username = String(input.username || '').replace(/^@/, '').trim().slice(0, 64);
    const favorites = Array.isArray(input.favorites)
      ? input.favorites.map(v => String(v || '').trim()).filter(Boolean).slice(0, 200)
      : undefined;
    const recentViews = (input.recentViews && typeof input.recentViews === 'object' && !Array.isArray(input.recentViews))
      ? input.recentViews
      : undefined;
    const lessonNotes = (input.lessonNotes && typeof input.lessonNotes === 'object' && !Array.isArray(input.lessonNotes))
      ? input.lessonNotes
      : undefined;
    return { role, targetName, theme, notificationsEnabled, firstName, username, favorites, recentViews, lessonNotes };
  }

  getUser(userId) {
    if (!userId) return null;
    this.reloadIfChanged();
    return this.data.users[String(userId)] || null;
  }

  getUserByTelegramId(telegramId) {
    if (!telegramId) return null;
    this.reloadIfChanged();
    return this.getUser(`tg_${telegramId}`) || this.getUser(String(telegramId));
  }

  findUserByUsername(username) {
    const clean = String(username || '').replace(/^@/, '').trim().toLowerCase();
    if (!clean) return null;
    this.reloadIfChanged();
    for (const u of Object.values(this.data.users)) {
      if (u && String(u.username || '').toLowerCase() === clean) return u;
    }
    return null;
  }

  upsertUser(userId, patch = {}) {
    if (!userId) throw new Error('userId is required');
    this.reloadIfChanged();
    const key = String(userId);
    const existing = this.data.users[key] || {
      id: key,
      telegramId: key.startsWith('tg_') ? Number(key.slice(3)) || null : (/^\d+$/.test(key) ? Number(key) : null),
      firstName: '',
      username: '',
      role: 'student',
      targetName: '',
      notificationsEnabled: true,
      theme: 'system',
      favorites: [],
      recentViews: {},
      lessonNotes: {},
      localMarkers: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastNotifiedSlot: null,
      notifiedSlots: []
    };

    const updated = {
      ...existing,
      updatedAt: Math.max(Date.now(), (Number(existing.updatedAt) || 0) + 1)
    };

    if (patch.telegramId !== undefined) updated.telegramId = patch.telegramId ? Number(patch.telegramId) : existing.telegramId;
    if (patch.firstName !== undefined && String(patch.firstName).trim()) updated.firstName = String(patch.firstName).trim().slice(0, 64);
    if (patch.username !== undefined && String(patch.username).trim()) updated.username = String(patch.username).replace(/^@/, '').trim().slice(0, 64);
    if (patch.role === 'student' || patch.role === 'lecturer') updated.role = patch.role;
    if (patch.targetName !== undefined) {
      const trimmedTarget = String(patch.targetName).trim().slice(0, 120);
      if (trimmedTarget || patch.explicitClear) updated.targetName = trimmedTarget;
    }
    if (patch.notificationsEnabled !== undefined) updated.notificationsEnabled = Boolean(patch.notificationsEnabled);
    if (patch.theme === 'light' || patch.theme === 'dark' || patch.theme === 'system') updated.theme = patch.theme;
    if (Array.isArray(patch.favorites)) {
      updated.favorites = Array.from(new Set(patch.favorites.map(v => String(v || '').trim()).filter(Boolean))).slice(0, 200);
    }
    if (patch.recentViews && typeof patch.recentViews === 'object' && !Array.isArray(patch.recentViews)) {
      const cleanedViews = {};
      for (const [k, v] of Object.entries(patch.recentViews)) {
        if (!k || !v || typeof v !== 'object') continue;
        cleanedViews[String(k).slice(0, 140)] = {
          count: Math.max(0, Number(v.count) || 0),
          lastViewedAt: Math.max(0, Number(v.lastViewedAt) || 0)
        };
      }
      updated.recentViews = cleanedViews;
    }
    if (patch.lessonNotes && typeof patch.lessonNotes === 'object' && !Array.isArray(patch.lessonNotes)) {
      updated.lessonNotes = { ...(updated.lessonNotes || {}), ...patch.lessonNotes };
    }
    if (Array.isArray(patch.localMarkers)) {
      updated.localMarkers = sanitizeLocalMarkers(patch.localMarkers);
    }
    if (patch.lastNotifiedSlot !== undefined) {
      updated.lastNotifiedSlot = patch.lastNotifiedSlot;
      if (patch.lastNotifiedSlot) {
        const prevList = Array.isArray(updated.notifiedSlots) ? updated.notifiedSlots : [];
        updated.notifiedSlots = Array.from(new Set([...prevList, patch.lastNotifiedSlot])).slice(-30);
      }
    }
    if (patch.resetNotifiedSlots) {
      updated.lastNotifiedSlot = null;
      updated.notifiedSlots = [];
    }

    this.data.users[key] = updated;
    this.save(true, key);
    return this.toPublicUser(updated);
  }

  getUserLocalMarkers(userId) {
    const u = this.getUser(userId);
    if (!u) return [];
    return sanitizeLocalMarkers(u.localMarkers);
  }

  addUserLocalMarker(userId, payload = {}) {
    this.reloadIfChanged();
    const key = String(userId || '').trim();
    const u = this.data.users[key];
    if (!u || (!u.telegramId && !u.username)) {
      throw new Error('Личные метки доступны только после входа через Telegram');
    }
    const existing = sanitizeLocalMarkers(u.localMarkers);
    if (existing.length >= MAX_LOCAL_MARKERS_PER_USER) {
      throw new Error(`Можно добавить не более ${MAX_LOCAL_MARKERS_PER_USER} личных меток`);
    }
    const now = Date.now();
    const item = sanitizeLocalMarkerItem({
      ...payload,
      id: `lpoi_${now}_${crypto.randomBytes(3).toString('hex')}`,
      moderationStatus: 'none',
      publicMarkerId: null,
      createdAt: now,
      updatedAt: now
    });
    if (!item) {
      throw new Error('Некорректные координаты или параметры метки');
    }
    u.localMarkers = [item, ...existing].slice(0, MAX_LOCAL_MARKERS_PER_USER);
    u.updatedAt = Math.max(now, (Number(u.updatedAt) || 0) + 1);
    this.save(true, key);
    return { marker: item, localMarkers: u.localMarkers };
  }

  deleteUserLocalMarker(userId, markerId) {
    this.reloadIfChanged();
    const key = String(userId || '').trim();
    const u = this.data.users[key];
    if (!u) throw new Error('Пользователь не найден');
    const existing = sanitizeLocalMarkers(u.localMarkers);
    const next = existing.filter(m => m.id !== String(markerId || ''));
    const deleted = next.length !== existing.length;
    if (deleted) {
      u.localMarkers = next;
      u.updatedAt = Math.max(Date.now(), (Number(u.updatedAt) || 0) + 1);
      this.save(true, key);
    }
    return { deleted, localMarkers: next };
  }

  submitLocalMarkerForModeration(userId, markerId) {
    this.reloadIfChanged();
    const key = String(userId || '').trim();
    const u = this.data.users[key];
    if (!u || (!u.telegramId && !u.username)) {
      throw new Error('Отправка на модерацию доступна только авторизованным пользователям');
    }
    const list = sanitizeLocalMarkers(u.localMarkers);
    const idx = list.findIndex(m => m.id === String(markerId || ''));
    if (idx === -1) throw new Error('Личная метка не найдена');
    const target = list[idx];
    if (target.moderationStatus === 'pending' && target.publicMarkerId) {
      const stillExists = (this.data.mapMarkers || []).some(m => m && m.id === target.publicMarkerId);
      if (stillExists) {
        return { localMarker: target, publicMarker: null, localMarkers: list, alreadyPending: true };
      }
    }
    if (target.moderationStatus === 'approved' && target.publicMarkerId) {
      const stillExists = (this.data.mapMarkers || []).some(m => m && m.id === target.publicMarkerId);
      if (stillExists) {
        return { localMarker: target, publicMarker: null, localMarkers: list, alreadyApproved: true };
      }
    }
    const publicMarker = this.addCommunityMarker({
      building: target.building,
      floor: target.floor,
      x: target.x,
      y: target.y,
      category: target.category,
      ...(target.icon ? { icon: target.icon } : {}),
      title: target.title,
      description: target.description,
      status: 'pending',
      authorId: u.id,
      authorName: u.firstName || (u.username ? `@${u.username}` : 'Студент'),
      localOwnerId: u.id,
      localMarkerId: target.id
    });
    const now = Date.now();
    list[idx] = {
      ...target,
      moderationStatus: 'pending',
      publicMarkerId: publicMarker.id,
      updatedAt: now
    };
    u.localMarkers = list;
    u.updatedAt = Math.max(now, (Number(u.updatedAt) || 0) + 1);
    this.save(true, key);
    return { localMarker: list[idx], publicMarker, localMarkers: list };
  }

  async deleteUser(userId) {
    const key = String(userId || '').trim();
    if (!key) return false;
    this.reloadIfChanged();
    const existed = Boolean(this.data.users[key]);
    delete this.data.users[key];
    for (const [token, sess] of Object.entries(this.data.authSessions)) {
      if (sess && sess.userId === key) delete this.data.authSessions[token];
    }
    this.flushSync();

    if (this._cloudConfig) {
      try {
        const baseUrl = this.getFirestoreBaseUrl();
        const apiKey = encodeURIComponent(this._cloudConfig.apiKey);
        const safeDocId = encodeURIComponent(key);
        const userUrl = `${baseUrl}/radikmap_users/${safeDocId}?key=${apiKey}`;
        const now = Date.now();
        const tombstoneBody = {
          fields: {
            appKey: { stringValue: APP_STORAGE_KEY },
            id: { stringValue: key },
            payloadJson: { stringValue: JSON.stringify({ id: key, deleted: true, updatedAt: now }) },
            updatedAt: { integerValue: String(now) }
          }
        };
        await fetch(userUrl, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tombstoneBody),
          signal: AbortSignal.timeout(5000)
        }).catch(() => {});
        await this.pushToCloud([]);
      } catch (e) {}
    }
    return existed;
  }

  deleteAuthCode(code) {
    const clean = String(code || '').trim();
    if (!clean || !this.data.authCodes[clean]) return false;
    delete this.data.authCodes[clean];
    this.save(true);
    return true;
  }

  clearAuthCodes() {
    this.data.authCodes = {};
    this.save(true);
  }

  deleteAuthSession(token) {
    const clean = String(token || '').trim();
    if (!clean || !this.data.authSessions[clean]) return false;
    delete this.data.authSessions[clean];
    this.save(true);
    return true;
  }

  clearAuthSessions() {
    this.data.authSessions = {};
    this.save(true);
  }

  async importBackupData(payload = {}, replaceAll = false) {
    if (!payload || typeof payload !== 'object') throw new Error('Некорректный формат JSON-бэкапа');
    const incomingUsers = (payload.users && typeof payload.users === 'object')
      ? payload.users
      : (!payload.authCodes && !payload.authSessions ? payload : {});

    if (replaceAll) {
      this.data.users = {};
      this.data.authCodes = {};
      this.data.authSessions = {};
      this.data.botTemplates = {};
    }

    let importedCount = 0;
    for (const [uid, u] of Object.entries(incomingUsers)) {
      if (!uid || !u || typeof u !== 'object') continue;
      this.data.users[uid] = replaceAll ? { ...u, id: uid, updatedAt: Date.now() } : mergeUserRecords(this.data.users[uid], u);
      importedCount++;
    }

    if (payload.authCodes && typeof payload.authCodes === 'object') {
      Object.assign(this.data.authCodes, payload.authCodes);
    }
    if (payload.authSessions && typeof payload.authSessions === 'object') {
      Object.assign(this.data.authSessions, payload.authSessions);
    }
    if (payload.botTemplates && typeof payload.botTemplates === 'object') {
      if (!this.data.botTemplates) this.data.botTemplates = {};
      for (const [tplId, tplText] of Object.entries(payload.botTemplates)) {
        if (DEFAULT_BOT_TEMPLATES[tplId] && typeof tplText === 'string') {
          this.data.botTemplates[tplId] = tplText;
        }
      }
    }
    if (Array.isArray(payload.mapMarkers)) {
      this.data.mapMarkers = payload.mapMarkers;
    }
    if (Array.isArray(payload.roomReviews)) {
      this.data.roomReviews = payload.roomReviews;
    }
    if (Array.isArray(payload.descriptionSuggestions)) {
      this.data.descriptionSuggestions = payload.descriptionSuggestions;
    }
    if (payload.gpsConfig && typeof payload.gpsConfig === 'object') {
      this.data.gpsConfig = normalizeGpsConfig(payload.gpsConfig);
    }
    if (payload.knowledgeBase && typeof payload.knowledgeBase === 'object') {
      this.data.knowledgeBase = normalizeKnowledgeBase(payload.knowledgeBase);
    }

    this.cleanupExpired();
    this.flushSync();
    await this.pushToCloud(Object.keys(this.data.users));
    return importedCount;
  }

  toPublicUser(u) {
    if (!u) return null;
    const isTelegramLinked = Boolean(u.telegramId || u.username);
    return {
      id: u.id,
      telegramId: u.telegramId || null,
      firstName: u.firstName || '',
      username: u.username || '',
      role: u.role || 'student',
      targetName: u.targetName || '',
      notificationsEnabled: u.notificationsEnabled !== false,
      theme: u.theme || 'system',
      favorites: Array.isArray(u.favorites) ? u.favorites : [],
      recentViews: u.recentViews && typeof u.recentViews === 'object' ? u.recentViews : {},
      lessonNotes: u.lessonNotes && typeof u.lessonNotes === 'object' ? u.lessonNotes : {},
      localMarkers: Array.isArray(u.localMarkers) ? sanitizeLocalMarkers(u.localMarkers) : [],
      isTelegramLinked,
      updatedAt: u.updatedAt
    };
  }

  createAuthCodeForTelegramUser({ telegramId, firstName = '', username = '' }) {
    if (!telegramId) throw new Error('telegramId is required');
    this.reloadIfChanged();
    const userId = `tg_${telegramId}`;
    this.upsertUser(userId, { telegramId, firstName, username });

    const code = String(crypto.randomInt(100000, 999999));
    this.data.authCodes[code] = {
      telegramId: Number(telegramId),
      firstName: String(firstName || '').slice(0, 64),
      username: String(username || '').replace(/^@/, '').slice(0, 64),
      expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes
    };
    this.save(true, userId);
    return code;
  }

  consumeAuthCode(code, mergePreferences = {}) {
    this.reloadIfChanged();
    this.cleanupExpired();
    const cleanCode = String(code || '').trim();
    const entry = this.data.authCodes[cleanCode];
    if (!entry) return null;
    delete this.data.authCodes[cleanCode];

    const userId = `tg_${entry.telegramId}`;
    const existing = this.data.users[userId];
    const patch = {
      telegramId: entry.telegramId,
      firstName: entry.firstName,
      username: entry.username
    };
    if ((!existing || !existing.targetName) && mergePreferences.targetName) {
      patch.role = mergePreferences.role || 'student';
      patch.targetName = mergePreferences.targetName;
    }
    if (mergePreferences.theme) patch.theme = mergePreferences.theme;

    const user = this.upsertUser(userId, patch);
    this.save(true, userId);
    return user;
  }

  createBrowserAuthSession() {
    this.reloadIfChanged();
    this.cleanupExpired();
    const sessionToken = crypto.randomBytes(16).toString('hex');
    this.data.authSessions[sessionToken] = {
      status: 'pending',
      userId: null,
      expiresAt: Date.now() + 10 * 60 * 1000
    };
    this.save(true);
    return sessionToken;
  }

  completeBrowserAuthSession(sessionToken, { telegramId, firstName = '', username = '' }) {
    this.reloadIfChanged();
    this.cleanupExpired();
    const cleanToken = String(sessionToken || '').replace(/^(login_|webauth_)/i, '').trim();
    const sess = this.data.authSessions[cleanToken];
    if (!sess) return false;
    const user = this.upsertUser(`tg_${telegramId}`, { telegramId, firstName, username });
    sess.status = 'verified';
    sess.userId = user.id;
    this.save(true, user.id);
    return true;
  }

  checkBrowserAuthSession(sessionToken) {
    this.reloadIfChanged();
    this.cleanupExpired();
    const cleanToken = String(sessionToken || '').replace(/^(login_|webauth_)/i, '').trim();
    const sess = this.data.authSessions[cleanToken];
    if (!sess) return { status: 'expired', user: null };
    if (sess.status === 'verified' && sess.userId) {
      const u = this.data.users[sess.userId];
      return { status: 'verified', user: this.toPublicUser(u) };
    }
    return { status: 'pending', user: null };
  }

  getUsersForNotifications() {
    this.reloadIfChanged();
    return Object.values(this.data.users).filter(
      u => u && u.telegramId && u.notificationsEnabled && u.targetName
    );
  }

  // ================ ГЛОБАЛЬНЫЙ ЧАТ КАМПУСА И РАДАР НАСТРОЕНИЯ ================

  getChatMessages() {
    this.reloadIfChanged();
    this.cleanupExpired();
    const list = Array.isArray(this.data.chatMessages) ? this.data.chatMessages : [];
    const now = Date.now();
    return list.map(m => {
      const hasActivePin = Boolean(m.pin && Number(m.pin.expiresAt || 0) > now);
      return {
        id: m.id,
        text: m.text,
        isAnonymous: Boolean(m.isAnonymous),
        authorId: m.isAnonymous ? '' : (m.authorId || ''),
        authorName: m.isAnonymous ? 'Аноним' : (m.authorName || 'Студент'),
        authorTarget: m.isAnonymous ? '' : (m.authorTarget || ''),
        ...(hasActivePin ? { pin: { ...m.pin } } : {}),
        createdAt: m.createdAt
      };
    });
  }

  addChatMessage(payload = {}) {
    this.reloadIfChanged();
    this.cleanupExpired();
    if (!Array.isArray(this.data.chatMessages)) this.data.chatMessages = [];
    const now = Date.now();
    const rawUserId = String(payload.userId || '').trim();
    const user = rawUserId ? this.data.users[rawUserId] : null;
    const isAnonymous = payload.isAnonymous !== false;

    let displayAuthorName = 'Аноним';
    let displayTarget = '';
    if (!isAnonymous && user && (user.telegramId || user.username)) {
      displayAuthorName = user.firstName || (user.username ? `@${user.username}` : 'Студент');
      displayTarget = user.targetName || '';
    } else if (!isAnonymous && payload.authorName) {
      displayAuthorName = String(payload.authorName).trim().slice(0, 64) || 'Гость';
    } else if (!isAnonymous) {
      displayAuthorName = 'Гость';
    }

    const ownerHash = rawUserId
      ? crypto.createHash('sha256').update(`chat_owner_${rawUserId}`).digest('hex').slice(0, 20)
      : '';

    let pin = null;
    if (payload.pin && typeof payload.pin === 'object') {
      const px = Math.round(Number(payload.pin.x));
      const py = Math.round(Number(payload.pin.y));
      const pFloor = Number(payload.pin.floor);
      if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pFloor)) {
        pin = {
          building: String(payload.pin.building || 'C').trim().slice(0, 10) || 'C',
          floor: pFloor,
          x: px,
          y: py,
          source: payload.pin.source === 'gps' ? 'gps' : 'map',
          label: String(payload.pin.label || '').trim().slice(0, 80),
          expiresAt: now + CHAT_PIN_TTL_MS
        };
      }
    }

    const clean = sanitizeChatMessageItem({
      id: `chat_${now}_${crypto.randomBytes(4).toString('hex')}`,
      text: payload.text,
      isAnonymous,
      authorId: isAnonymous ? '' : rawUserId,
      ownerHash,
      authorName: displayAuthorName,
      authorTarget: displayTarget,
      pin,
      createdAt: now
    });
    if (!clean) throw new Error('Сообщение не может быть пустым');

    this.data.chatMessages.push(clean);
    if (this.data.chatMessages.length > CHAT_MAX_MESSAGES) {
      this.data.chatMessages = this.data.chatMessages.slice(-CHAT_MAX_MESSAGES);
    }
    this.save(true);
    return {
      id: clean.id,
      text: clean.text,
      isAnonymous: clean.isAnonymous,
      authorId: clean.isAnonymous ? '' : (clean.authorId || ''),
      authorName: clean.authorName,
      authorTarget: clean.authorTarget || '',
      ...(clean.pin ? { pin: { ...clean.pin } } : {}),
      createdAt: clean.createdAt
    };
  }

  deleteChatMessage(id, { userId = '', isAdmin = false } = {}) {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.chatMessages)) return false;
    const msgId = String(id || '').trim();
    if (!msgId) return false;
    const target = this.data.chatMessages.find(m => m && m.id === msgId);
    if (!target) return false;
    const ownerHash = userId
      ? crypto.createHash('sha256').update(`chat_owner_${userId}`).digest('hex').slice(0, 20)
      : '';
    const isOwner = Boolean(
      (userId && target.authorId && target.authorId === userId) ||
      (ownerHash && target.ownerHash && target.ownerHash === ownerHash)
    );
    if (!isAdmin && !isOwner) return false;
    this.data.chatMessages = this.data.chatMessages.filter(m => m && m.id !== msgId);
    this.save(true);
    return true;
  }
}

const defaultUserStore = new UserStore(DEFAULT_USERS_FILE);

function verifyTelegramWebAppInitData(initDataRaw, botToken) {
  try {
    if (!initDataRaw || !botToken) return null;
    const params = new URLSearchParams(initDataRaw);
    const hash = params.get('hash');
    const userJson = params.get('user');
    if (!hash || !userJson) return null;
    params.delete('hash');

    const dataCheckString = [...params.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    if (calculatedHash !== hash) return null;

    return JSON.parse(userJson);
  } catch (e) {
    return null;
  }
}

module.exports = {
  DEFAULT_BOT_TEMPLATES,
  DEFAULT_GPS_CONFIG,
  DEFAULT_COMMUNITY_MARKERS,
  DEFAULT_SITE_GUIDE,
  escapeTelegramHtml,
  renderTelegramMarkdownToHtml,
  renderTelegramMarkdownToRichHtml,
  renderTelegramPlainText,
  splitGroupAndLecturer,
  UserStore,
  defaultUserStore,
  verifyTelegramWebAppInitData
};
