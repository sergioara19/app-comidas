import {
  DAYS,
  MEAL_SLOTS,
  WEEK_SLOTS,
  clampWeekIndex,
  countWeekPlannedSlots,
  getDayById,
  getEffectiveCurrentWeekIndex,
  getLocalDateKey,
  getTodayDayId,
  getTomorrowDayId,
  getWeekMenu,
} from './constants.js';
import { getAllMealIngredients } from './mealModel.js';
import { sendDefrostWhatsAppAuto } from '../services/whatsappAlertService.js';

/**
 * Revisa el menú del día siguiente (1º, 2º, Postre de Comida y Cena) en la semana en curso
 * (y el domingo por la noche mira el lunes de la siguiente semana del ciclo de 4 semanas si tiene platos).
 */
export function getTomorrowDefrostPlan(state, now = new Date()) {
  const todayId = getTodayDayId(now);
  const tomorrowId = getTomorrowDayId(now);
  const tomorrowDay = getDayById(tomorrowId);
  const dateKey = getLocalDateKey(now);
  const doneMap = (state.defrostDoneByDate && state.defrostDoneByDate[dateKey]) || {};

  const currentWeekIdx = getEffectiveCurrentWeekIndex(state.settings, now);
  let targetWeekIdx = currentWeekIdx;
  if (todayId === 'domingo') {
    const nextWeekIdx = clampWeekIndex(currentWeekIdx + 1);
    if (countWeekPlannedSlots(getWeekMenu(state, nextWeekIdx, now)) > 0) {
      targetWeekIdx = nextWeekIdx;
    }
  }

  const weekMenu = getWeekMenu(state, targetWeekIdx, now);
  const dayMenu = weekMenu[tomorrowId] || {};
  const items = [];

  MEAL_SLOTS.forEach((slot) => {
    const meal = dayMenu[slot.id];
    if (!meal) return;
    getAllMealIngredients(meal).forEach((ing) => {
      if (!ing.frozen) return;
      const coursePart = ing.courseKey && ing.courseKey !== 'single' ? `|${ing.courseKey}` : '';
      const idxPart = ing.dishIndex ? `|${ing.dishIndex}` : '';
      const key = `${tomorrowId}|${slot.id}${coursePart}${idxPart}|${ing.name.toLowerCase().trim()}`;
      const whoTag = ing.forWho ? ` (${ing.forWho})` : '';
      const slotDesc =
        ing.courseKey === 'first'
          ? `${slot.label} · 1º${whoTag}`
          : ing.courseKey === 'second'
          ? `${slot.label} · 2º${whoTag}`
          : ing.courseKey === 'dessert'
          ? `${slot.label} · Postre`
          : `${slot.label}${whoTag}`;

      items.push({
        key,
        name: ing.name,
        qty: ing.qty || '',
        mealName: ing.dishName,
        slotId: slot.id,
        slotLabel: slotDesc,
        slotIcon: slot.icon,
        done: Boolean(doneMap[key]),
      });
    });
  });

  const pendingCount = items.filter((i) => !i.done).length;

  return {
    dateKey,
    tomorrowId,
    tomorrowLabel: tomorrowDay.label,
    tomorrowWeekIndex: targetWeekIdx,
    tomorrowWeekLabel: WEEK_SLOTS[targetWeekIdx]?.short || `Sem ${targetWeekIdx + 1}`,
    crossesWeek: targetWeekIdx !== currentWeekIdx,
    items,
    pendingCount,
    allDone: items.length > 0 && pendingCount === 0,
  };
}

/**
 * Comprueba si un día concreto tiene al menos un ingrediente congelado.
 */
export function dayHasFrozenIngredients(menu, dayId) {
  const dayMenu = menu[dayId];
  if (!dayMenu) return false;
  return MEAL_SLOTS.some((slot) => {
    const meal = dayMenu[slot.id];
    return Boolean(meal && getAllMealIngredients(meal).some((i) => i.frozen));
  });
}

/**
 * Envía una notificación PWA/navegador (vía Service Worker si está activo, o API Notification).
 */
export async function sendDefrostNotification(plan, { isTest = false } = {}) {
  if (!('Notification' in window)) {
    return { ok: false, reason: 'Este navegador no soporta notificaciones del sistema.' };
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, reason: 'Activa primero el permiso de notificaciones.' };
  }

  const pending = plan.items.filter((i) => !i.done);
  const targetList = pending.length > 0 ? pending : plan.items;

  const title = isTest
    ? `❄️ Prueba de alerta · Sacar hoy para el ${plan.tomorrowLabel}`
    : `❄️ Recuerda sacar del congelador para mañana (${plan.tomorrowLabel})`;

  const body =
    targetList.length > 0
      ? targetList
          .map((i) => `• ${i.name}${i.qty ? ` (${i.qty})` : ''} — ${i.slotLabel}: ${i.mealName}`)
          .join('\n')
      : `Mañana (${plan.tomorrowLabel}) no tienes ingredientes congelados pendientes.`;

  const options = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: isTest ? 'mesaviva-defrost-test' : `mesaviva-defrost-${plan.dateKey}`,
    renotify: isTest,
    data: { url: './index.html#menu' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return { ok: true };
      }
    }
    new Notification(title, options);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message || 'No se pudo mostrar la notificación.' };
  }
}

export async function checkScheduledDefrostAlert(store, now = new Date()) {
  const state = store.getState();
  const plan = getTomorrowDefrostPlan(state, now);
  if (plan.pendingCount === 0) return false;

  const [hh, mm] = String(state.settings.defrostTime || '20:00').split(':').map(Number);
  const targetMinutes = (Number.isFinite(hh) ? hh : 20) * 60 + (Number.isFinite(mm) ? mm : 0);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (nowMinutes < targetMinutes) return false;

  let triggered = false;

  // 1. WhatsApp automático (CallMeBot) cuando la app está abierta a partir de la hora configurada
  const hasCallMeBot = Boolean(
    state.settings.defrostCallMeBotEnabled &&
      state.settings.defrostWhatsAppPhone &&
      state.settings.defrostCallMeBotApiKey
  );
  if (hasCallMeBot && state.lastDefrostWaSentDate !== plan.dateKey) {
    const waRes = await sendDefrostWhatsAppAuto(buildDefrostWhatsAppMessage(plan), state.settings, {
      isTest: false,
    });
    if (waRes.ok) {
      store.markDefrostWhatsAppSent(plan.dateKey);
      triggered = true;
    }
  }

  // 2. Notificación PWA del navegador (opcional)
  if (
    state.settings.defrostNotificationsEnabled &&
    'Notification' in window &&
    Notification.permission === 'granted' &&
    state.lastDefrostNotifiedDate !== plan.dateKey
  ) {
    const res = await sendDefrostNotification(plan, { isTest: false });
    if (res.ok) {
      store.markDefrostNotified(plan.dateKey);
      triggered = true;
    }
  }

  return triggered;
}

export function getDayFrozenSummary(menu) {
  const map = {};
  DAYS.forEach((d) => {
    map[d.id] = dayHasFrozenIngredients(menu, d.id);
  });
  return map;
}

/**
 * Genera el texto formateado para enviar por WhatsApp el recordatorio de descongelación.
 */
export function buildDefrostWhatsAppMessage(plan) {
  if (!plan || !Array.isArray(plan.items) || !plan.items.length) {
    return `❄️ *MesaViva · Congelador*\nMañana (${plan?.tomorrowLabel || 'mañana'}) no hace falta sacar nada del congelador.`;
  }

  const pending = plan.items.filter((i) => !i.done);
  const list = pending.length > 0 ? pending : plan.items;
  const weekSuffix = plan.crossesWeek && plan.tomorrowWeekLabel ? ` · ${plan.tomorrowWeekLabel}` : '';
  const header =
    pending.length > 0
      ? `❄️ *Sacar hoy del congelador para mañana (${plan.tomorrowLabel}${weekSuffix}):*`
      : `✅ *Descongelación para mañana (${plan.tomorrowLabel}${weekSuffix}) ya sacada:*`;

  const lines = list.map(
    (i) => `• *${i.name}*${i.qty ? ` (${i.qty})` : ''} — ${i.slotLabel}: ${i.mealName}`
  );
  return `${header}\n${lines.join('\n')}`;
}

/**
 * Construye el enlace directo a WhatsApp (`wa.me`) con el mensaje listo para enviar.
 * Si se configura un teléfono (ej. móvil de la pareja), abre directamente ese chat;
 * si se deja vacío, WhatsApp permite elegir el contacto o grupo familiar.
 */
export function buildDefrostWhatsAppUrl(plan, rawPhone = '') {
  const text = buildDefrostWhatsAppMessage(plan);
  let digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Si es un móvil español de 9 dígitos sin prefijo, añadir 34 automáticamente
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    digits = `34${digits}`;
  }
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
