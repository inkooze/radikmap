const { CRON_TICK_MIN_INTERVAL_MS } = require('./config.js');
const {
  findUpcomingLessonRemindersForUser,
  findNextDayScheduleReminderForUser
} = require('../../js/graph-utils.js');
const { resolveUserNotificationFlags } = require('../../js/user-store.js');

function createNotificationsService({ scheduleService, userStore, getBotModule }) {
  let lastCronTickAt = 0;

  async function computeUpcomingNotificationsPayload({ markSentImmediately = true, forceNextDay = false } = {}) {
    await userStore.init().catch(() => {});
    const {
      todayISO,
      todayDayName,
      todayMondayISO,
      nowMin,
      tomorrowISO,
      tomorrowDayName,
      tomorrowDateLabel,
      tomorrowMondayISO
    } = scheduleService.getMoscowClockNow();

    const botCfg = userStore.getBotConfig();
    const rawEveningTime = String((botCfg && botCfg.nextDayReminderTime) || '18:00').trim();
    const tm = rawEveningTime.match(/^(\d{1,2}):(\d{2})$/);
    const eveningStartMin = tm ? (parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10)) : 18 * 60;
    const isEveningWindow = forceNextDay || (nowMin >= eveningStartMin && nowMin <= 23 * 60 + 30);

    const lessonReminderEnabled = userStore.isBotTemplateEnabled('lesson_reminder');
    const nextDayReminderEnabled = userStore.isBotTemplateEnabled('next_day_reminder');

    const candidates = userStore.getUsersForNotifications();
    const notifications = [];
    const nextDayNotifications = [];

    const CONCURRENCY = 5;
    for (let i = 0; i < candidates.length; i += CONCURRENCY) {
      const chunk = candidates.slice(i, i + CONCURRENCY);
      const chunkResults = await Promise.all(chunk.map(async (u) => {
        const flags = resolveUserNotificationFlags(u);
        const resolved = scheduleService.resolveNotificationEntityForUser(u);
        if (!resolved) return { lessonItems: [], nextDayItem: null, u };
        const { entityType, entityObj } = resolved;

        let lessonItems = [];
        if (lessonReminderEnabled && flags.lessonRemindersEnabled) {
          const daysForToday = await scheduleService.resolveFreshDaysForExactDate(
            entityType,
            entityObj,
            todayISO,
            todayMondayISO
          ).catch(() => null);
          if (Array.isArray(daysForToday) && daysForToday.length > 0) {
            lessonItems = findUpcomingLessonRemindersForUser({
              user: u,
              days: daysForToday,
              todayISO,
              todayDayName,
              nowMin,
              strictDateMatch: true
            });
          }
        }

        let nextDayItem = null;
        if (nextDayReminderEnabled && flags.nextDayRemindersEnabled && isEveningWindow && tomorrowISO && tomorrowDayName !== 'Воскресенье') {
          const tomorrowDaysSource = await scheduleService.resolveFreshDaysForExactDate(
            entityType,
            entityObj,
            tomorrowISO,
            tomorrowMondayISO
          ).catch(() => null);
          if (Array.isArray(tomorrowDaysSource) && tomorrowDaysSource.length > 0) {
            nextDayItem = findNextDayScheduleReminderForUser({
              user: u,
              days: tomorrowDaysSource,
              tomorrowISO,
              tomorrowDayName,
              strictDateMatch: true
            });
          }
        }
        return { lessonItems, nextDayItem, u };
      }));

      for (const { lessonItems, nextDayItem, u } of chunkResults) {
        for (const item of lessonItems) {
          if (markSentImmediately) {
            userStore.upsertUser(u.id, { lastNotifiedSlot: item.slotKey });
          }
          notifications.push({
            userId: u.id,
            telegramId: u.telegramId,
            role: u.role,
            targetName: u.targetName,
            slotKey: item.slotKey,
            minutesLeft: item.minutesLeft,
            lesson: item.lesson
          });
        }

        if (nextDayItem) {
          if (markSentImmediately) {
            userStore.upsertUser(u.id, { lastNotifiedSlot: nextDayItem.slotKey });
          }
          nextDayNotifications.push({
            userId: u.id,
            telegramId: u.telegramId,
            role: u.role,
            targetName: u.targetName,
            slotKey: nextDayItem.slotKey,
            date: nextDayItem.date,
            dateLabel: nextDayItem.dateLabel || tomorrowDateLabel || nextDayItem.date,
            dayName: nextDayItem.dayName || tomorrowDayName,
            lessons: nextDayItem.lessons
          });
        }
      }
    }

    return { notifications, nextDayNotifications };
  }

  async function handleCronTick({ force = false } = {}) {
    const now = Date.now();
    if (!force && now - lastCronTickAt < CRON_TICK_MIN_INTERVAL_MS) {
      return { ok: true, throttled: true, checkedAt: lastCronTickAt };
    }
    lastCronTickAt = now;
    await userStore.init().catch(() => {});
    const botMod = typeof getBotModule === 'function' ? getBotModule() : {};
    // Проверяем и отправляем срочные уведомления немедленно, не блокируясь прогревом rasp.rsreu.ru
    const stats = typeof botMod.checkUpcomingLessonNotifications === 'function'
      ? await botMod.checkUpcomingLessonNotifications({ source: 'cron-tick' })
      : { skipped: true, sentLessonCount: 0, sentNextDayCount: 0 };
    if (Date.now() - scheduleService.getLastSubscribedWarmupAt() > 3 * 60 * 60 * 1000) {
      Promise.resolve(scheduleService.warmUpSubscribedUsersSchedules()).catch(() => {});
    }
    const clock = scheduleService.getMoscowClockNow();
    return {
      ok: true,
      throttled: false,
      moscowTime: clock.timeStr,
      todayISO: clock.todayISO,
      checkedAt: lastCronTickAt,
      candidatesCount: userStore.getUsersForNotifications().length,
      botRunning: typeof botMod.isBotRunning === 'function' ? botMod.isBotRunning() : false,
      ...(stats || {})
    };
  }

  return {
    computeUpcomingNotificationsPayload,
    handleCronTick
  };
}

module.exports = { createNotificationsService };
