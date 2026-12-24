/**
 * Constantes y utilidades de calendario / ciclo mensual (4 semanas) para MesaViva
 */
export const DAYS = [
  { id: 'lunes', label: 'Lunes', short: 'L', jsDay: 1 },
  { id: 'martes', label: 'Martes', short: 'M', jsDay: 2 },
  { id: 'miercoles', label: 'Miércoles', short: 'X', jsDay: 3 },
  { id: 'jueves', label: 'Jueves', short: 'J', jsDay: 4 },
  { id: 'viernes', label: 'Viernes', short: 'V', jsDay: 5 },
  { id: 'sabado', label: 'Sábado', short: 'S', jsDay: 6 },
  { id: 'domingo', label: 'Domingo', short: 'D', jsDay: 0 },
];

export const WEEK_COUNT = 4;

export const WEEK_SLOTS = [
  { index: 0, label: 'Semana 1', short: 'Sem 1' },
  { index: 1, label: 'Semana 2', short: 'Sem 2' },
  { index: 2, label: 'Semana 3', short: 'Sem 3' },
  { index: 3, label: 'Semana 4', short: 'Sem 4' },
];

export const MEAL_SLOTS = [
  { id: 'comida', label: 'Comida', icon: '☀️' },
  { id: 'cena', label: 'Cena', icon: '🌙' },
];

export const LOCATIONS = [
  { id: 'nevera', label: 'Nevera', icon: '🧊' },
  { id: 'congelador', label: 'Congelador', icon: '❄️' },
  { id: 'despensa', label: 'Despensa', icon: '🥫' },
];

export const STOCK_STATUSES = [
  { id: 'disponible', label: 'Disponible' },
  { id: 'poco', label: 'Poco' },
  { id: 'agotado', label: 'Agotado' },
];

export function getDayById(dayId) {
  return DAYS.find((d) => d.id === dayId) || DAYS[0];
}

export function getDayIndex(dayId) {
  const idx = DAYS.findIndex((d) => d.id === dayId);
  return idx >= 0 ? idx : 0;
}

/** Devuelve el índice 0..6 (lunes..domingo) para un objeto Date */
export function getWeekIndexFromDate(date = new Date()) {
  const jsDay = date.getDay(); // 0 domingo .. 6 sábado
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function getTodayDayId(date = new Date()) {
  return DAYS[getWeekIndexFromDate(date)].id;
}

export function getTomorrowDayId(date = new Date()) {
  const idx = (getWeekIndexFromDate(date) + 1) % 7;
  return DAYS[idx].id;
}

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateKey(dateKey = '') {
  const parts = String(dateKey || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

/** Devuelve la fecha local (00:00) del lunes de la semana correspondiente a `date` */
export function getMondayDate(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - getWeekIndexFromDate(d));
  return d;
}

export function getMondayDateKey(date = new Date()) {
  return getLocalDateKey(getMondayDate(date));
}

export function clampWeekIndex(idx) {
  const n = Number(idx);
  if (!Number.isFinite(n)) return 0;
  return ((Math.trunc(n) % WEEK_COUNT) + WEEK_COUNT) % WEEK_COUNT;
}

/**
 * Calcula qué semana del ciclo mensual (0..3) corresponde vivir hoy.
 * Si `autoRotateWeeks` está activo, avanza automáticamente cada lunes respecto a `cycleAnchorMonday`.
 */
export function getEffectiveCurrentWeekIndex(settings = {}, now = new Date()) {
  const savedIdx = clampWeekIndex(settings.currentWeekIndex || 0);
  if (settings.autoRotateWeeks === false) return savedIdx;
  const anchor = parseLocalDateKey(settings.cycleAnchorMonday);
  if (!anchor) return savedIdx;
  const thisMonday = getMondayDate(now);
  const diffDays = Math.round((thisMonday.getTime() - anchor.getTime()) / 86_400_000);
  const diffWeeks = Math.floor(diffDays / 7);
  return clampWeekIndex(diffWeeks);
}

/**
 * Calcula el lunes ancla necesario para que `targetWeekIdx` sea la semana actual hoy
 * y el próximo lunes rote automáticamente a `(targetWeekIdx + 1) % 4`.
 */
export function computeAnchorForCurrentWeek(targetWeekIdx = 0, now = new Date()) {
  const idx = clampWeekIndex(targetWeekIdx);
  const monday = getMondayDate(now);
  monday.setDate(monday.getDate() - idx * 7);
  return getLocalDateKey(monday);
}

const SHORT_MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Devuelve un rango orientativo de fechas reales para una semana del ciclo (ej. "22–28 dic" o "29 dic–4 ene").
 */
export function getWeekDateRangeLabel(weekIndex, currentWeekIndex = 0, now = new Date()) {
  const offsetWeeks = clampWeekIndex(weekIndex - currentWeekIndex);
  const start = getMondayDate(now);
  start.setDate(start.getDate() + offsetWeeks * 7);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const sm = SHORT_MONTHS_ES[start.getMonth()];
  const em = SHORT_MONTHS_ES[end.getMonth()];
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${sm}`;
  }
  return `${start.getDate()} ${sm}–${end.getDate()} ${em}`;
}

export function createEmptyWeekMenu() {
  const menu = {};
  DAYS.forEach((d) => {
    menu[d.id] = { comida: null, cena: null };
  });
  return menu;
}

export function countWeekPlannedSlots(weekMenu = {}) {
  let count = 0;
  DAYS.forEach((d) => {
    const day = weekMenu[d.id];
    if (day?.comida) count += 1;
    if (day?.cena) count += 1;
  });
  return count;
}

/**
 * Devuelve el menú semanal correspondiente a `weekIndex` (o a la semana activa actual si es null).
 */
export function getWeekMenu(state, weekIndex = null, now = new Date()) {
  const resolvedIdx =
    weekIndex !== null && weekIndex !== undefined
      ? clampWeekIndex(weekIndex)
      : getEffectiveCurrentWeekIndex(state?.settings, now);
  if (Array.isArray(state?.monthlyMenus) && state.monthlyMenus[resolvedIdx]) {
    return state.monthlyMenus[resolvedIdx];
  }
  return state?.menu || createEmptyWeekMenu();
}

export function createId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
