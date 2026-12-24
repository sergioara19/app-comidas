import {
  DAYS,
  MEAL_SLOTS,
  WEEK_SLOTS,
  clampWeekIndex,
  getDayById,
  getDayIndex,
  getEffectiveCurrentWeekIndex,
  getWeekIndexFromDate,
  getWeekMenu,
} from './constants.js';
import { getAllMealIngredients } from './mealModel.js';
import {
  convertToBaseUnit,
  findBestStockMatch,
  formatNumber,
  formatQuantity,
  normalizeName,
  parseQuantityText,
} from './normalizer.js';

/**
 * Calcula los ciclos de compra semanales según los días de supermercado elegidos.
 */
export function computeShoppingCycles(shoppingDays = ['lunes', 'jueves']) {
  const sortedIndices = Array.from(
    new Set(
      (shoppingDays && shoppingDays.length ? shoppingDays : ['lunes']).map((id) => getDayIndex(id))
    )
  ).sort((a, b) => a - b);

  return sortedIndices.map((startIdx, pos) => {
    const nextIdx = sortedIndices[(pos + 1) % sortedIndices.length];
    const coveredIndices = [];
    let cursor = startIdx;
    for (let step = 0; step < 7; step += 1) {
      coveredIndices.push(cursor);
      cursor = (cursor + 1) % 7;
      if (sortedIndices.length > 1 && cursor === nextIdx) break;
    }

    const startDay = DAYS[startIdx];
    const nextDay = DAYS[nextIdx];
    const coveredDays = coveredIndices.map((idx) => DAYS[idx]);

    return {
      shopDayId: startDay.id,
      shopDayLabel: startDay.label,
      nextShopDayId: nextDay.id,
      nextShopDayLabel: nextDay.label,
      coveredDayIds: coveredDays.map((d) => d.id),
      coveredDaysLabel:
        coveredDays.length === 7
          ? 'Toda la semana (Lun–Dom)'
          : coveredDays.map((d) => d.short).join(' · '),
      coveredDaysFullLabel:
        coveredDays.length === 1
          ? coveredDays[0].label
          : `${coveredDays[0].label} a ${coveredDays[coveredDays.length - 1].label}`,
    };
  });
}

export function getNextShoppingCycle(shoppingDays, now = new Date()) {
  const cycles = computeShoppingCycles(shoppingDays);
  const todayIdx = getWeekIndexFromDate(now);
  const upcoming =
    cycles.find((c) => getDayIndex(c.shopDayId) >= todayIdx) || cycles[0];
  return { cycles, upcoming };
}

/**
 * Motor predictivo: analiza 1º, 2º, Postre de Comidas y Cenas en el ciclo seleccionado
 * (o la semana completa si selectedShopDayId === '__full_week__') y los cruza contra el stock actual.
 * Además añade automáticamente los productos en estado "Agotado" o "Poco" de Despensa, Nevera
 * y Congelador que no figuren ya en los platos del menú (ej. detergente, papel, café, básicos).
 */
export function computePredictiveShoppingList(
  state,
  selectedShopDayId = null,
  now = new Date(),
  weekIndex = null
) {
  const targetWeekIdx =
    weekIndex !== null && weekIndex !== undefined
      ? clampWeekIndex(weekIndex)
      : getEffectiveCurrentWeekIndex(state.settings, now);
  const weekMenu = getWeekMenu(state, targetWeekIdx, now);

  const { cycles, upcoming } = getNextShoppingCycle(state.settings.shoppingDays, now);
  const fullWeekCycle = {
    shopDayId: '__full_week__',
    shopDayLabel: 'Semana completa',
    nextShopDayId: upcoming.shopDayId,
    nextShopDayLabel: upcoming.shopDayLabel,
    coveredDayIds: DAYS.map((d) => d.id),
    coveredDaysLabel: 'Lun–Dom',
    coveredDaysFullLabel: 'Toda la semana (Lunes a Domingo)',
  };

  const activeCycle =
    selectedShopDayId === '__full_week__'
      ? fullWeekCycle
      : cycles.find((c) => c.shopDayId === selectedShopDayId) || upcoming;

  const aggregated = new Map();

  activeCycle.coveredDayIds.forEach((dayId) => {
    const dayObj = getDayById(dayId);
    const dayMenu = weekMenu[dayId] || {};

    MEAL_SLOTS.forEach((slot) => {
      const meal = dayMenu[slot.id];
      if (!meal) return;

      getAllMealIngredients(meal).forEach((ing) => {
        const key = normalizeName(ing.name);
        if (!key) return;
        const parsed = parseQuantityText(ing.qty || '1 ud');

        if (!aggregated.has(key)) {
          aggregated.set(key, {
            key,
            name: ing.name,
            frozen: Boolean(ing.frozen),
            usages: [],
            qtyParts: [],
          });
        }
        const entry = aggregated.get(key);
        if (ing.frozen) entry.frozen = true;

        const whoTag = ing.forWho ? ` (${ing.forWho})` : '';
        const courseTag =
          ing.courseKey === 'first'
            ? ` 1º${whoTag}`
            : ing.courseKey === 'second'
            ? ` 2º${whoTag}`
            : ing.courseKey === 'dessert'
            ? ' Postre'
            : whoTag;

        entry.usages.push({
          dayId,
          dayShort: dayObj.label.slice(0, 3),
          dayLabel: dayObj.label,
          slotLabel: `${slot.label}${courseTag}`,
          mealName: ing.dishName,
          qty: ing.qty || '',
        });
        entry.qtyParts.push(parsed);
      });
    });
  });

  const autoItems = [];
  const coveredOkItems = [];

  aggregated.forEach((entry) => {
    const stock = findBestStockMatch(entry.name, state.inventory);
    const combinedNeed = combineQuantities(entry.qtyParts);

    let needToBuy = false;
    let reason = '';
    let severity = 'ok';

    if (!stock) {
      needToBuy = true;
      severity = 'missing';
      reason = 'No está en inventario';
    } else if (stock.status === 'agotado' || stock.qty <= 0) {
      needToBuy = true;
      severity = 'missing';
      reason = `Stock 0 (${stock.location})`;
    } else if (stock.status === 'poco') {
      needToBuy = true;
      severity = 'low';
      reason = `Queda poco (${formatQuantity(stock.qty, stock.unit)} en ${stock.location})`;
    } else {
      const stockBase = convertToBaseUnit(stock.qty, stock.unit);
      const needBase = convertToBaseUnit(combinedNeed.num, combinedNeed.unit);
      if (stockBase.dim === needBase.dim && needBase.value > stockBase.value) {
        needToBuy = true;
        severity = 'low';
        reason = `Necesitas ${combinedNeed.label} y tienes ${formatQuantity(stock.qty, stock.unit)}`;
      }
    }

    const firstUsage = entry.usages[0];
    const mealContext =
      entry.usages.length === 1
        ? `${firstUsage.dayShort} ${firstUsage.slotLabel}: ${firstUsage.mealName}`
        : `${entry.usages.length} platos (${Array.from(new Set(entry.usages.map((u) => u.dayShort))).join(', ')})`;

    const record = {
      key: entry.key,
      name: entry.name,
      qtyLabel: combinedNeed.label,
      frozen: entry.frozen,
      severity,
      reason,
      mealContext,
      usages: entry.usages,
      checked: Boolean(state.shoppingCheckedAuto[entry.key]),
      dismissed: Boolean(state.shoppingDismissedAuto[entry.key]),
    };

    if (needToBuy) {
      autoItems.push(record);
    } else {
      coveredOkItems.push(record);
    }
  });

  autoItems.sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    if (a.severity !== b.severity) return a.severity === 'missing' ? -1 : 1;
    return a.name.localeCompare(b.name, 'es');
  });

  // 3. Reposición automática de stock bajo o agotado (Despensa —incluidos no alimentarios—, Nevera y Congelador)
  const includeLowStock = state.settings.autoRestockLowInventory !== false;
  const menuKeys = new Set(autoItems.map((i) => i.key));
  const restockItems = [];

  if (includeLowStock) {
    (state.inventory || []).forEach((stock) => {
      const isOut = stock.status === 'agotado' || stock.qty <= 0;
      const isLow = stock.status === 'poco';
      if (!isOut && !isLow) return;

      const key = normalizeName(stock.name);
      if (!key || menuKeys.has(key)) return;
      // Evitar duplicados por si el usuario tuviera dos registros parecidos
      if (restockItems.some((r) => r.key === key)) return;

      const restockQty = Math.max(1, (stock.lowThreshold || 1) * 2);
      const qtyLabel = formatQuantity(restockQty, stock.unit || 'ud');
      const locName =
        stock.location === 'despensa'
          ? 'Despensa'
          : stock.location === 'congelador'
          ? 'Congelador'
          : 'Nevera';

      restockItems.push({
        key,
        name: stock.name,
        qtyLabel,
        frozen: stock.location === 'congelador',
        location: stock.location || 'despensa',
        source: 'restock',
        severity: isOut ? 'missing' : 'low',
        reason: isOut
          ? `Agotado en ${locName}`
          : `Queda poco en ${locName} (${formatQuantity(stock.qty, stock.unit)})`,
        mealContext: `Reposición de ${locName}`,
        usages: [],
        checked: Boolean(state.shoppingCheckedAuto[key]),
        dismissed: Boolean(state.shoppingDismissedAuto[key]),
      });
    });

    restockItems.sort((a, b) => {
      if (a.checked !== b.checked) return a.checked ? 1 : -1;
      // Priorizar Despensa y productos agotados
      if (a.severity !== b.severity) return a.severity === 'missing' ? -1 : 1;
      if (a.location !== b.location) {
        if (a.location === 'despensa') return -1;
        if (b.location === 'despensa') return 1;
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }

  const visibleMenuItems = autoItems.filter((i) => !i.dismissed);
  const visibleRestockItems = restockItems.filter((i) => !i.dismissed);
  const allVisibleAutoItems = [...visibleMenuItems, ...visibleRestockItems];
  const dismissedCount =
    autoItems.length - visibleMenuItems.length + (restockItems.length - visibleRestockItems.length);

  return {
    weekIndex: targetWeekIdx,
    weekLabel: WEEK_SLOTS[targetWeekIdx]?.label || `Semana ${targetWeekIdx + 1}`,
    cycles,
    fullWeekCycle,
    activeCycle,
    upcomingCycle: upcoming,
    menuAutoItems: visibleMenuItems,
    restockAutoItems: visibleRestockItems,
    autoItems: allVisibleAutoItems,
    dismissedCount,
    coveredOkCount: coveredOkItems.length,
  };
}

function combineQuantities(parts = []) {
  if (!parts.length) return { num: 1, unit: 'ud', label: '1 ud' };
  if (parts.length === 1) {
    const p = parts[0];
    return { num: p.num, unit: p.unit, label: p.raw || formatQuantity(p.num, p.unit) };
  }

  const firstDim = convertToBaseUnit(parts[0].num, parts[0].unit).dim;
  const allSameDim = parts.every((p) => convertToBaseUnit(p.num, p.unit).dim === firstDim);

  if (allSameDim && firstDim === 'weight') {
    const totalG = parts.reduce((acc, p) => acc + convertToBaseUnit(p.num, p.unit).value, 0);
    if (totalG >= 1000) {
      return { num: totalG / 1000, unit: 'kg', label: `${formatNumber(totalG / 1000)} kg` };
    }
    return { num: totalG, unit: 'g', label: `${formatNumber(totalG)} g` };
  }

  if (allSameDim && firstDim === 'volume') {
    const totalMl = parts.reduce((acc, p) => acc + convertToBaseUnit(p.num, p.unit).value, 0);
    if (totalMl >= 1000) {
      return { num: totalMl / 1000, unit: 'L', label: `${formatNumber(totalMl / 1000)} L` };
    }
    return { num: totalMl, unit: 'ml', label: `${formatNumber(totalMl)} ml` };
  }

  const u0 = normalizeName(parts[0].unit);
  if (parts.every((p) => normalizeName(p.unit) === u0)) {
    const sum = parts.reduce((acc, p) => acc + (p.num || 1), 0);
    return { num: sum, unit: parts[0].unit, label: formatQuantity(sum, parts[0].unit) };
  }

  return {
    num: parts.length,
    unit: 'uds',
    label: parts.map((p) => p.raw).filter(Boolean).join(' + '),
  };
}

export function buildListonicText(autoItems = [], manualItems = [], includeQuantities = true) {
  const lines = [];
  const seen = new Set();

  const pushLine = (name, qty) => {
    const key = normalizeName(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const cleanQty = String(qty || '').trim();
    lines.push(includeQuantities && cleanQty ? `${name} (${cleanQty})` : name);
  };

  autoItems.filter((i) => !i.checked).forEach((i) => pushLine(i.name, i.qtyLabel));
  manualItems.filter((i) => !i.checked).forEach((i) => pushLine(i.name, i.qty));

  return lines.join('\n');
}

/**
 * Formato listo para pegar directamente en el "Asistente" de la app Listonic
 * y que separe cada producto como un artículo independiente.
 */
export function buildListonicAssistantText(autoItems = [], manualItems = [], includeQuantities = true) {
  const raw = buildListonicText(autoItems, manualItems, includeQuantities);
  if (!raw) return '';
  const bullets = raw
    .split('\n')
    .map((line) => `- ${line}`)
    .join('\n');
  return `Añade estos productos por separado a mi lista de la compra:\n${bullets}`;
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

export async function shareToListonic(text, cycleLabel = '') {
  if (!text.trim()) {
    return { method: 'empty', message: 'No hay productos pendientes para enviar.' };
  }

  let copied = false;
  try {
    copied = await copyToClipboard(text);
  } catch {
    copied = false;
  }

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: cycleLabel ? `Lista de la compra · ${cycleLabel}` : 'Lista de la compra MesaViva',
        text,
      });
      return {
        method: 'share',
        message: 'Lista enviada mediante el menú compartir (y copiada al portapapeles).',
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return {
          method: 'clipboard',
          message: copied
            ? 'Compartir cancelado. La lista sigue copiada en el portapapeles para pegar en Listonic.'
            : 'Compartir cancelado.',
        };
      }
    }
  }

  return {
    method: 'clipboard',
    message: copied
      ? 'Lista copiada en formato limpio (1 producto por línea). Pégala directamente en Listonic.'
      : 'No se pudo copiar automáticamente; selecciona el texto manualmente.',
  };
}
