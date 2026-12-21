/**
 * Constantes de dominio para MesaViva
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

export function createId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
