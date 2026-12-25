import { createSeedState } from '../data/seedData.js';
import {
  DAYS,
  WEEK_COUNT,
  clampWeekIndex,
  computeAnchorForCurrentWeek,
  createEmptyWeekMenu,
  createId,
  getEffectiveCurrentWeekIndex,
  getLocalDateKey,
} from '../domain/constants.js';
import {
  DESSERT_PRESETS,
  ensureLunchStructure,
  getCourseDishes,
  getDinnerStructure,
  isMultiCourseMeal,
  normalizeCourseObj,
  normalizeDessertObj,
  normalizeDinnerValue,
  packCourseDishes,
  packDinnerStructure,
} from '../domain/mealModel.js';
import { inferLocationFromText } from '../domain/listonicImporter.js';
import { convertToBaseUnit, findBestStockMatch, normalizeName, parseQuantityText } from '../domain/normalizer.js';
import { syncAdapter } from '../services/syncAdapter.js';

const STORAGE_KEY = 'mesaviva_state_v1';

class AppStore {
  constructor() {
    this.state = this._load();
    this.listeners = new Set();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed = JSON.parse(raw);
      const migrated = this._mergeWithDefaults(parsed);
      if ((parsed.version || 1) < 3) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      }
      return migrated;
    } catch (err) {
      console.warn('Error cargando estado local, restaurando datos iniciales:', err);
      const seed = createSeedState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
  }

  _normalizeSingleWeekMenu(rawWeek, { isV1 = false, seedWeek = null } = {}) {
    const normalized = {};
    DAYS.forEach((day) => {
      const incoming = (rawWeek && rawWeek[day.id]) || {};
      const seedDay = seedWeek && seedWeek[day.id];
      let comida = incoming.comida ?? null;

      if (comida && !isMultiCourseMeal(comida)) {
        if (isV1 && seedDay && comida.id && comida.id === seedDay.comida?.id) {
          comida = seedDay.comida;
        } else {
          comida = ensureLunchStructure(comida);
        }
      } else if (comida) {
        comida = ensureLunchStructure(comida);
      }

      normalized[day.id] = {
        comida,
        cena: incoming.cena ? normalizeDinnerValue(incoming.cena) : null,
      };
    });
    return normalized;
  }

  _mergeWithDefaults(parsed) {
    const base = createSeedState();
    const isV1 = !parsed.version || parsed.version < 2;
    const mergedSettings = { ...base.settings, ...(parsed.settings || {}) };

    if (!mergedSettings.cycleAnchorMonday) {
      mergedSettings.cycleAnchorMonday = computeAnchorForCurrentWeek(mergedSettings.currentWeekIndex || 0);
    }
    const activeWeekIdx = getEffectiveCurrentWeekIndex(mergedSettings);

    let monthlyMenus;
    if (Array.isArray(parsed.monthlyMenus) && parsed.monthlyMenus.length > 0) {
      monthlyMenus = Array.from({ length: WEEK_COUNT }, (_, idx) =>
        this._normalizeSingleWeekMenu(parsed.monthlyMenus[idx] || createEmptyWeekMenu(), {
          isV1: false,
          seedWeek: idx === 0 ? base.menu : null,
        })
      );
    } else {
      const migratedWeek0 = this._normalizeSingleWeekMenu(
        parsed.menu ? { ...base.menu, ...parsed.menu } : base.menu,
        { isV1, seedWeek: base.menu }
      );
      monthlyMenus = [
        migratedWeek0,
        createEmptyWeekMenu(),
        createEmptyWeekMenu(),
        createEmptyWeekMenu(),
      ];
    }

    // Asegurar frutas en el inventario si migramos desde v1
    let inventory = Array.isArray(parsed.inventory) ? [...parsed.inventory] : base.inventory;
    if (isV1) {
      ['Manzanas', 'Plátanos', 'Naranjas'].forEach((fruitName) => {
        if (!findBestStockMatch(fruitName, inventory)) {
          const seedFruit = base.inventory.find((i) => i.name === fruitName);
          if (seedFruit) inventory.push({ ...seedFruit });
        }
      });
    }

    return {
      ...base,
      ...parsed,
      version: 3,
      settings: mergedSettings,
      monthlyMenus,
      menu: monthlyMenus[activeWeekIdx],
      inventory,
      defrostDoneByDate: parsed.defrostDoneByDate || {},
      cookedLog: parsed.cookedLog || {},
      shoppingManualItems: Array.isArray(parsed.shoppingManualItems) ? parsed.shoppingManualItems : [],
      shoppingCheckedAuto: parsed.shoppingCheckedAuto || {},
      shoppingDismissedAuto: parsed.shoppingDismissedAuto || {},
      purchaseHistory: Array.isArray(parsed.purchaseHistory) ? parsed.purchaseHistory : [],
      customRecipes: Array.isArray(parsed.customRecipes) ? parsed.customRecipes : [],
      barcodeCatalog:
        parsed.barcodeCatalog && typeof parsed.barcodeCatalog === 'object' && !Array.isArray(parsed.barcodeCatalog)
          ? { ...parsed.barcodeCatalog }
          : {},
    };
  }

  _syncActiveMenuMirror() {
    if (!Array.isArray(this.state.monthlyMenus) || this.state.monthlyMenus.length < WEEK_COUNT) {
      this.state.monthlyMenus = Array.from(
        { length: WEEK_COUNT },
        (_, i) => (this.state.monthlyMenus && this.state.monthlyMenus[i]) || (i === 0 ? this.state.menu : createEmptyWeekMenu())
      );
    }
    this.state.menu = this.state.monthlyMenus[this.getCurrentWeekIndex()];
  }

  _resolveTargetWeek(weekIndex = null) {
    const idx =
      weekIndex !== null && weekIndex !== undefined
        ? clampWeekIndex(weekIndex)
        : this.getCurrentWeekIndex();
    if (!Array.isArray(this.state.monthlyMenus)) {
      this._syncActiveMenuMirror();
    }
    if (!this.state.monthlyMenus[idx]) {
      this.state.monthlyMenus[idx] = createEmptyWeekMenu();
    }
    return { idx, weekMenu: this.state.monthlyMenus[idx] };
  }

  getCurrentWeekIndex(now = new Date()) {
    return getEffectiveCurrentWeekIndex(this.state.settings, now);
  }

  getWeekMenu(weekIndex = null) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    return weekMenu;
  }

  setCurrentWeek(weekIndex) {
    const idx = clampWeekIndex(weekIndex);
    this.state.settings.currentWeekIndex = idx;
    this.state.settings.cycleAnchorMonday = computeAnchorForCurrentWeek(idx);
    this._syncActiveMenuMirror();
    this._emit(['settings', 'menu']);
  }

  setAutoRotateWeeks(enabled) {
    const currentIdx = this.getCurrentWeekIndex();
    this.state.settings.autoRotateWeeks = Boolean(enabled);
    this.state.settings.currentWeekIndex = currentIdx;
    this.state.settings.cycleAnchorMonday = computeAnchorForCurrentWeek(currentIdx);
    this._syncActiveMenuMirror();
    this._emit(['settings']);
  }

  /**
   * Copia el menú completo de una semana origen a una o varias semanas destino del ciclo mensual.
   * mode: 'replace' (reemplaza todo) | 'fill_empty' (solo rellena huecos vacíos).
   */
  copyWeekMenu(fromWeekIndex, targetWeekIndices = [], { mode = 'replace' } = {}) {
    const { idx: srcIdx, weekMenu: srcWeek } = this._resolveTargetWeek(fromWeekIndex);
    const targets = Array.from(
      new Set((targetWeekIndices || []).map((i) => clampWeekIndex(i)))
    ).filter((i) => i !== srcIdx);
    if (!targets.length) return 0;

    const cloneVal = (val) => (val ? JSON.parse(JSON.stringify(val)) : null);

    targets.forEach((dstIdx) => {
      const { weekMenu: dstWeek } = this._resolveTargetWeek(dstIdx);
      DAYS.forEach((day) => {
        const srcDay = srcWeek[day.id] || { comida: null, cena: null };
        const dstDay = dstWeek[day.id] || { comida: null, cena: null };
        if (mode === 'fill_empty') {
          dstWeek[day.id] = {
            comida: dstDay.comida ? dstDay.comida : cloneVal(srcDay.comida),
            cena: dstDay.cena ? dstDay.cena : cloneVal(srcDay.cena),
          };
        } else {
          dstWeek[day.id] = {
            comida: cloneVal(srcDay.comida),
            cena: cloneVal(srcDay.cena),
          };
        }
      });
    });

    this._syncActiveMenuMirror();
    this._emit(['menu']);
    return targets.length;
  }

  clearWeekMenu(weekIndex) {
    const { idx } = this._resolveTargetWeek(weekIndex);
    this.state.monthlyMenus[idx] = createEmptyWeekMenu();
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  _persist(changedSections = null, { skipCloud = false } = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      if (!skipCloud) {
        syncAdapter.scheduleSync(this.state, changedSections);
      }
    } catch (err) {
      console.error('No se pudo guardar en LocalStorage:', err);
    }
  }

  getState() {
    return this.state;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _emit(changedSections = null, opts = {}) {
    this._persist(changedSections, opts);
    this.listeners.forEach((fn) => fn(this.state));
  }

  /**
   * Aplica cambios recibidos en tiempo real desde otro móvil familiar sin re-subir eco.
   */
  applyRemoteSection(_sectionName, sectionData) {
    if (!sectionData || typeof sectionData !== 'object') return;
    const patched = { ...this.state, ...sectionData };
    this.state = this._mergeWithDefaults(patched);
    this._emit(null, { skipCloud: true });
  }

  // -------------------- MENÚ --------------------

  /**
   * Guarda una comida completa (first, second, dessert) o una cena (name, notes, ingredients).
   */
  setMeal(dayId, slotId, mealData, weekIndex = null) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (!weekMenu[dayId]) {
      weekMenu[dayId] = { comida: null, cena: null };
    }

    if (!mealData) {
      weekMenu[dayId][slotId] = null;
      this._syncActiveMenuMirror();
      this._emit(['menu']);
      return;
    }

    if (slotId === 'comida') {
      if (isMultiCourseMeal(mealData)) {
        weekMenu[dayId].comida = ensureLunchStructure({
          id: mealData.id || createId('meal'),
          first: mealData.first,
          second: mealData.second,
          dessert: mealData.dessert,
        });
      } else {
        this.setLunchCourse(dayId, 'first', mealData, { weekIndex });
        return;
      }
    } else {
      const normalized = normalizeCourseObj(mealData);
      weekMenu[dayId][slotId] = normalized
        ? { id: mealData.id || createId('meal'), ...normalized }
        : null;
    }
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  /**
   * Actualiza, añade o elimina un plato concreto de la Comida ('first' | 'second' | 'dessert').
   * - mode = 'replace': reemplaza el plato en `dishIndex` (si `courseData` es null, lo elimina)
   * - mode = 'add': añade un plato adicional (ej. segundo plato para Niños / Adultos)
   */
  setLunchCourse(dayId, courseKey, courseData, { dishIndex = 0, mode = 'replace', weekIndex = null } = {}) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (!weekMenu[dayId]) {
      weekMenu[dayId] = { comida: null, cena: null };
    }
    const current = ensureLunchStructure(weekMenu[dayId].comida) || {
      id: createId('meal'),
      first: null,
      second: null,
      dessert: normalizeDessertObj({ kind: 'fruta', name: 'Fruta de temporada' }),
    };

    if (courseKey === 'dessert') {
      current.dessert = courseData ? normalizeDessertObj(courseData) : null;
    } else if (courseKey === 'first' || courseKey === 'second') {
      const list = getCourseDishes(current[courseKey]);
      if (mode === 'add' && courseData) {
        const clean = normalizeCourseObj(courseData);
        if (clean) list.push(clean);
      } else if (!courseData) {
        if (dishIndex >= 0 && dishIndex < list.length) list.splice(dishIndex, 1);
      } else {
        const clean = normalizeCourseObj(courseData);
        if (clean) {
          if (dishIndex >= 0 && dishIndex < list.length) list[dishIndex] = clean;
          else list.push(clean);
        }
      }
      current[courseKey] = packCourseDishes(list);
    }

    weekMenu[dayId].comida =
      current.first || current.second || current.dessert ? current : null;
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  /**
   * Actualiza, añade o elimina un plato concreto de la Cena (permite múltiples platos, ej. Adultos/Niños)
   * conservando el postre de la cena si existía.
   */
  setDinnerDish(dayId, dishData, { dishIndex = 0, mode = 'replace', weekIndex = null } = {}) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (!weekMenu[dayId]) {
      weekMenu[dayId] = { comida: null, cena: null };
    }
    const { dishes: list, dessert } = getDinnerStructure(weekMenu[dayId].cena);
    if (mode === 'add' && dishData) {
      const clean = normalizeCourseObj(dishData);
      if (clean) list.push(clean);
    } else if (!dishData) {
      if (dishIndex >= 0 && dishIndex < list.length) list.splice(dishIndex, 1);
    } else {
      const clean = normalizeCourseObj(dishData);
      if (clean) {
        if (dishIndex >= 0 && dishIndex < list.length) list[dishIndex] = clean;
        else list.push(clean);
      }
    }
    weekMenu[dayId].cena = packDinnerStructure(list, dessert);
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  /**
   * Actualiza o elimina un ingrediente concreto dentro de un plato de Comida (1º/2º) o Cena.
   * Si `patch` es null, quita ese ingrediente del plato.
   */
  updateDishIngredient(
    dayId,
    slotId,
    { courseKey = null, dishIndex = 0, ingIndex = 0, patch = null, weekIndex = null } = {}
  ) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (!weekMenu[dayId]) return;

    const applyOnDish = (dish) => {
      if (!dish || !Array.isArray(dish.ingredients)) return dish;
      if (ingIndex < 0 || ingIndex >= dish.ingredients.length) return dish;
      const nextIngs = dish.ingredients.map((i) => ({ ...i }));
      if (!patch) {
        nextIngs.splice(ingIndex, 1);
      } else {
        const prev = nextIngs[ingIndex];
        nextIngs[ingIndex] = {
          name: patch.name !== undefined ? String(patch.name).trim() || prev.name : prev.name,
          qty: patch.qty !== undefined ? String(patch.qty).trim() : prev.qty,
          frozen: patch.frozen !== undefined ? Boolean(patch.frozen) : Boolean(prev.frozen),
        };
      }
      return { ...dish, ingredients: nextIngs };
    };

    if (slotId === 'comida' && (courseKey === 'first' || courseKey === 'second')) {
      const current = ensureLunchStructure(weekMenu[dayId].comida);
      if (!current) return;
      const list = getCourseDishes(current[courseKey]);
      if (dishIndex < 0 || dishIndex >= list.length) return;
      list[dishIndex] = applyOnDish(list[dishIndex]);
      current[courseKey] = packCourseDishes(list);
      weekMenu[dayId].comida = current;
      this._syncActiveMenuMirror();
      this._emit(['menu']);
      return;
    }

    if (slotId === 'cena') {
      const { dishes, dessert } = getDinnerStructure(weekMenu[dayId].cena);
      if (dishIndex < 0 || dishIndex >= dishes.length) return;
      dishes[dishIndex] = applyOnDish(dishes[dishIndex]);
      weekMenu[dayId].cena = packDinnerStructure(dishes, dessert);
      this._syncActiveMenuMirror();
      this._emit(['menu']);
    }
  }

  /**
   * Guarda o quita el postre de Comida o de Cena (admite varios productos para descontar del stock).
   */
  setDessert(dayId, slotId, dessertData, weekIndex = null) {
    if (slotId === 'comida') {
      this.setLunchCourse(dayId, 'dessert', dessertData, { weekIndex });
      return;
    }
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (!weekMenu[dayId]) {
      weekMenu[dayId] = { comida: null, cena: null };
    }
    const { dishes } = getDinnerStructure(weekMenu[dayId].cena);
    const cleanDessert = dessertData ? normalizeDessertObj(dessertData) : null;
    weekMenu[dayId].cena = packDinnerStructure(dishes, cleanDessert);
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  /**
   * Cambio rápido en 1 toque del postre de Comida o Cena: Fruta <-> Yogures.
   */
  quickSetDessertKind(dayId, slotId, kind, weekIndex = null) {
    const preset = DESSERT_PRESETS[kind];
    if (!preset) return;
    this.setDessert(
      dayId,
      slotId,
      {
        kind: preset.kind,
        name: preset.defaultName,
        ingredients: preset.defaultIngredient ? [{ ...preset.defaultIngredient }] : [],
      },
      weekIndex
    );
  }

  quickSetLunchDessertKind(dayId, kind, weekIndex = null) {
    this.quickSetDessertKind(dayId, 'comida', kind, weekIndex);
  }

  importMeals(parsedMeals, mode = 'merge', weekIndex = null) {
    const { weekMenu } = this._resolveTargetWeek(weekIndex);
    if (mode === 'replace') {
      Object.keys(weekMenu).forEach((dayId) => {
        weekMenu[dayId] = { comida: null, cena: null };
      });
    }

    const seenTargets = new Set();

    parsedMeals.forEach(({ dayId, slotId, courseKey, meal }) => {
      if (!weekMenu[dayId]) {
        weekMenu[dayId] = { comida: null, cena: null };
      }
      const targetSig = `${dayId}|${slotId}|${courseKey || 'root'}`;
      const isAdditionalInSameImport = seenTargets.has(targetSig);
      seenTargets.add(targetSig);

      if (slotId === 'comida') {
        if (courseKey === 'first' || courseKey === 'second') {
          const current = ensureLunchStructure(weekMenu[dayId].comida) || {
            id: createId('meal'),
            first: null,
            second: null,
            dessert: normalizeDessertObj({ kind: 'fruta', name: 'Fruta de temporada' }),
          };
          const clean = normalizeCourseObj(meal);
          if (clean) {
            if (isAdditionalInSameImport) {
              const list = getCourseDishes(current[courseKey]);
              list.push(clean);
              current[courseKey] = packCourseDishes(list);
            } else {
              current[courseKey] = clean;
            }
          }
          weekMenu[dayId].comida = current;
        } else if (courseKey === 'dessert') {
          const current = ensureLunchStructure(weekMenu[dayId].comida) || {
            id: createId('meal'),
            first: null,
            second: null,
            dessert: null,
          };
          current.dessert = normalizeDessertObj(meal);
          weekMenu[dayId].comida = current;
        } else if (isMultiCourseMeal(meal)) {
          weekMenu[dayId].comida = ensureLunchStructure(meal);
        } else {
          const current = ensureLunchStructure(weekMenu[dayId].comida) || {
            id: createId('meal'),
            first: null,
            second: null,
            dessert: normalizeDessertObj({ kind: 'fruta', name: 'Fruta de temporada' }),
          };
          current.first = normalizeCourseObj(meal);
          weekMenu[dayId].comida = current;
        }
      } else {
        const clean = normalizeCourseObj(meal);
        if (clean) {
          if (isAdditionalInSameImport) {
            const { dishes: list, dessert } = getDinnerStructure(weekMenu[dayId][slotId]);
            list.push(clean);
            weekMenu[dayId][slotId] = packDinnerStructure(list, dessert);
          } else {
            const { dessert } = getDinnerStructure(weekMenu[dayId][slotId]);
            weekMenu[dayId][slotId] = packDinnerStructure([clean], dessert);
          }
        }
      }
    });
    this._syncActiveMenuMirror();
    this._emit(['menu']);
  }

  // -------------------- DESCONGELACIÓN --------------------

  toggleDefrostItem(itemKey, dateKey = getLocalDateKey()) {
    if (!this.state.defrostDoneByDate[dateKey]) {
      this.state.defrostDoneByDate[dateKey] = {};
    }
    const current = Boolean(this.state.defrostDoneByDate[dateKey][itemKey]);
    this.state.defrostDoneByDate[dateKey][itemKey] = !current;
    this._emit(['daily']);
  }

  markDefrostNotified(dateKey = getLocalDateKey()) {
    this.state.lastDefrostNotifiedDate = dateKey;
    this._emit(['daily']);
  }

  markDefrostWhatsAppSent(dateKey = getLocalDateKey()) {
    this.state.lastDefrostWaSentDate = dateKey;
    this._emit(['daily']);
  }

  // -------------------- INVENTARIO --------------------

  computeStatusFromQty(qty, lowThreshold = 1) {
    if (qty <= 0) return 'agotado';
    if (qty <= lowThreshold) return 'poco';
    return 'disponible';
  }

  addInventoryItem(item) {
    const qty = Math.max(0, Number(item.qty) || 0);
    const lowThreshold = Math.max(0, Number(item.lowThreshold) || 1);
    const status = item.status || this.computeStatusFromQty(qty, lowThreshold);
    this.state.inventory.unshift({
      id: createId('inv'),
      name: item.name.trim(),
      location: item.location || 'nevera',
      qty,
      unit: (item.unit || 'uds').trim(),
      status,
      lowThreshold,
    });
    this._emit();
  }

  updateInventoryItem(id, patch) {
    const idx = this.state.inventory.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const item = { ...this.state.inventory[idx], ...patch };
    item.qty = Math.max(0, Number(item.qty) || 0);
    if (!patch.status && patch.qty !== undefined) {
      item.status = this.computeStatusFromQty(item.qty, item.lowThreshold ?? 1);
    }
    this.state.inventory[idx] = item;
    this._emit();
  }

  adjustInventoryQty(id, delta) {
    const item = this.state.inventory.find((i) => i.id === id);
    if (!item) return;
    const step = this._smartStep(item.unit);
    const nextQty = Math.max(0, Math.round((item.qty + delta * step) * 100) / 100);
    item.qty = nextQty;
    item.status = this.computeStatusFromQty(nextQty, item.lowThreshold ?? 1);
    this._emit();
  }

  _smartStep(unit = '') {
    const u = unit.toLowerCase().trim();
    if (u === 'g' || u === 'gr' || u === 'ml') return 50;
    if (u === 'kg' || u === 'l') return 0.5;
    return 1;
  }

  cycleInventoryStatus(id) {
    const item = this.state.inventory.find((i) => i.id === id);
    if (!item) return;
    const order = ['disponible', 'poco', 'agotado'];
    const next = order[(order.indexOf(item.status) + 1) % order.length];
    item.status = next;
    if (next === 'agotado') {
      item.qty = 0;
    } else if (next === 'poco' && item.qty === 0) {
      item.qty = Math.max(1, item.lowThreshold || 1);
    } else if (next === 'disponible' && item.qty === 0) {
      item.qty = Math.max(2, (item.lowThreshold || 1) * 2);
    }
    this._emit();
  }

  deleteInventoryItem(id) {
    this.state.inventory = this.state.inventory.filter((i) => i.id !== id);
    this._emit();
  }

  _applyStockDeductions(deductions = []) {
    let applied = 0;
    deductions.forEach(({ stockId, deductQty, deductUnit }) => {
      const stock = this.state.inventory.find((i) => i.id === stockId);
      if (!stock || !deductQty || deductQty <= 0) return;

      const stockBase = convertToBaseUnit(stock.qty, stock.unit);
      const dedBase = convertToBaseUnit(deductQty, deductUnit || stock.unit);

      let nextQty = stock.qty;
      if (stockBase.dim === dedBase.dim && stockBase.dim !== 'count') {
        const remainingBase = Math.max(0, stockBase.value - dedBase.value);
        const unitNorm = stock.unit.toLowerCase().trim();
        nextQty =
          unitNorm === 'kg' || unitNorm === 'l'
            ? Math.round((remainingBase / 1000) * 100) / 100
            : Math.round(remainingBase);
      } else {
        nextQty = Math.max(0, Math.round((stock.qty - deductQty) * 100) / 100);
      }

      stock.qty = nextQty;
      stock.status = this.computeStatusFromQty(nextQty, stock.lowThreshold ?? 1);
      applied += 1;
    });
    return applied;
  }

  markMealCooked(dayId, slotId, deductions = [], dateKey = getLocalDateKey(), { includedDessert = false } = {}) {
    this._applyStockDeductions(deductions);

    if (!this.state.cookedLog[dateKey]) {
      this.state.cookedLog[dateKey] = {};
    }
    this.state.cookedLog[dateKey][`${dayId}|${slotId}`] = true;
    if (includedDessert) {
      this.state.cookedLog[dateKey][`${dayId}|${slotId}|dessert`] = true;
    }
    this._emit();
  }

  /**
   * Descuenta del stock los productos comidos de postre (Comida o Cena)
   * y marca el postre como descontado hoy para evitar descuentos duplicados.
   */
  markDessertConsumed(dayId, slotId, deductions = [], dateKey = getLocalDateKey()) {
    const applied = this._applyStockDeductions(deductions);

    if (!this.state.cookedLog[dateKey]) {
      this.state.cookedLog[dateKey] = {};
    }
    this.state.cookedLog[dateKey][`${dayId}|${slotId}|dessert`] = true;
    this._emit();
    return applied;
  }

  // -------------------- LISTA DE LA COMPRA --------------------

  toggleShoppingDay(dayId) {
    const set = new Set(this.state.settings.shoppingDays || []);
    if (set.has(dayId)) {
      if (set.size > 1) set.delete(dayId);
    } else {
      set.add(dayId);
    }
    this.state.settings.shoppingDays = Array.from(set);
    this._emit(['settings']);
  }

  addManualShoppingItem(name, qty = '1 ud', location = null, { recordInHistory = true } = {}) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return { addedToHistory: false };
    const norm = normalizeName(trimmed);
    const stockMatch = findBestStockMatch(trimmed, this.state.inventory);
    const resolvedLocation =
      location || (stockMatch ? stockMatch.location : inferLocationFromText(trimmed, 'nevera'));
    const cleanQty = String(qty || '').trim();

    const exists = this.state.shoppingManualItems.find((i) => normalizeName(i.name) === norm);
    if (exists) {
      exists.checked = false;
      if (cleanQty) exists.qty = cleanQty;
      if (location) exists.location = resolvedLocation;
    } else {
      this.state.shoppingManualItems.unshift({
        id: createId('shop'),
        name: trimmed,
        qty: cleanQty,
        checked: false,
        location: resolvedLocation,
      });
    }

    let addedToHistory = false;
    if (recordInHistory) {
      addedToHistory = this._ensureProductInPurchaseHistory(
        trimmed,
        cleanQty || '1 ud',
        resolvedLocation
      );
    }

    this._emit(addedToHistory ? ['shopping', 'history'] : ['shopping']);
    return { addedToHistory };
  }

  toggleManualShoppingItem(id) {
    const item = this.state.shoppingManualItems.find((i) => i.id === id);
    if (!item) return;
    item.checked = !item.checked;
    this._emit(['shopping']);
  }

  deleteManualShoppingItem(id) {
    this.state.shoppingManualItems = this.state.shoppingManualItems.filter((i) => i.id !== id);
    this._emit(['shopping']);
  }

  /**
   * Ajusta rápidamente (+/-) la cantidad de un producto en la Lista de la Compra (Extras manuales).
   */
  adjustManualShoppingQty(id, delta) {
    const item = this.state.shoppingManualItems.find((i) => i.id === id);
    if (!item) return;
    const parsed = parseQuantityText(item.qty || '1 ud');
    const step = this._smartStep(parsed.unit);
    const nextNum = Math.max(step < 1 ? 0.5 : 1, Math.round((parsed.num + delta * step) * 100) / 100);
    const unit = parsed.unit || 'uds';
    item.qty = `${String(nextNum).replace('.', ',')} ${unit}`.trim();
    this._emit(['shopping']);
  }

  /**
   * Edita nombre, cantidad/unidad o ubicación destino de un producto en Extras manuales.
   */
  updateManualShoppingItem(id, { name, qty, location }) {
    const item = this.state.shoppingManualItems.find((i) => i.id === id);
    if (!item) return;
    if (name !== undefined && String(name).trim()) item.name = String(name).trim();
    if (qty !== undefined) item.qty = String(qty).trim();
    if (location) item.location = location;
    this._emit(['shopping']);
  }

  toggleAutoShoppingItem(key) {
    this.state.shoppingCheckedAuto[key] = !this.state.shoppingCheckedAuto[key];
    this._emit(['shopping']);
  }

  dismissAutoShoppingItem(key) {
    this.state.shoppingDismissedAuto[key] = true;
    this._emit(['shopping']);
  }

  restoreDismissedAutoItems() {
    this.state.shoppingDismissedAuto = {};
    this._emit(['shopping']);
  }

  restockCheckedItems(autoItems = []) {
    const boughtLog = [];

    autoItems.forEach((item) => {
      if (!this.state.shoppingCheckedAuto[item.key]) return;
      const existing = findBestStockMatch(item.name, this.state.inventory);
      const parsed = parseQuantityText(item.qtyLabel || '1 ud');
      const qtyVal = Math.max(1, parsed.num || 1);
      const unitVal = parsed.unit || 'uds';
      const loc = existing ? existing.location : item.frozen ? 'congelador' : 'nevera';

      this._upsertStockPurchase(item.name, qtyVal, unitVal, loc);
      boughtLog.push({ name: existing ? existing.name : item.name, qty: qtyVal, unit: unitVal, location: loc });
      delete this.state.shoppingCheckedAuto[item.key];
    });

    const remainingManual = [];
    this.state.shoppingManualItems.forEach((item) => {
      if (!item.checked) {
        remainingManual.push(item);
        return;
      }
      const existing = findBestStockMatch(item.name, this.state.inventory);
      const parsed = parseQuantityText(item.qty || '1 ud');
      const qtyVal = Math.max(1, parsed.num || 1);
      const unitVal = parsed.unit || 'uds';
      const loc = existing ? existing.location : item.location || 'nevera';

      this._upsertStockPurchase(item.name, qtyVal, unitVal, loc);
      boughtLog.push({ name: existing ? existing.name : item.name, qty: qtyVal, unit: unitVal, location: loc });
    });
    this.state.shoppingManualItems = remainingManual;

    if (boughtLog.length > 0) {
      this._recordPurchaseHistory(boughtLog, 'app');
      this._emit();
    }
    const byLoc = { nevera: 0, congelador: 0, despensa: 0 };
    boughtLog.forEach((b) => {
      if (byLoc[b.location] !== undefined) byLoc[b.location] += 1;
    });
    return { total: boughtLog.length, byLoc };
  }

  /**
   * Importa una compra realizada (desde Listonic, escáner de código de barras o foto IA):
   * - Actualiza el stock en Nevera / Congelador / Despensa (si `updateInventory` está activo)
   * - Limpia coincidencias de la lista de la compra
   * - Registra la compra en el historial semanal (purchaseHistory)
   */
  importPurchaseFromListonic(
    items = [],
    { updateInventory = true, clearFromShopping = true, source = 'listonic' } = {}
  ) {
    const valid = items.filter((i) => i && String(i.name || '').trim());
    if (!valid.length) return { total: 0, byLoc: { nevera: 0, congelador: 0, despensa: 0 } };

    const boughtLog = [];

    valid.forEach((item) => {
      const name = String(item.name).trim();
      const qtyVal = Math.max(0.1, Number(item.qty) || 1);
      const unitVal = String(item.unit || 'uds').trim();
      const loc = item.location || 'nevera';

      if (updateInventory) {
        this._upsertStockPurchase(name, qtyVal, unitVal, loc);
      }

      if (clearFromShopping) {
        const norm = normalizeName(name);
        delete this.state.shoppingCheckedAuto[norm];
        this.state.shoppingManualItems = this.state.shoppingManualItems.filter(
          (m) => normalizeName(m.name) !== norm
        );
      }

      boughtLog.push({ name, qty: qtyVal, unit: unitVal, location: loc });
    });

    this._recordPurchaseHistory(boughtLog, source);
    this._emit();

    const byLoc = { nevera: 0, congelador: 0, despensa: 0 };
    boughtLog.forEach((b) => {
      if (byLoc[b.location] !== undefined) byLoc[b.location] += 1;
    });
    return { total: boughtLog.length, byLoc };
  }

  // -------------------- MEMORIA LOCAL DE CÓDIGOS DE BARRAS --------------------

  getLearnedBarcode(rawCode = '') {
    const code = String(rawCode || '').replace(/[^\d]/g, '').trim();
    if (!code || !this.state.barcodeCatalog) return null;
    return this.state.barcodeCatalog[code] || null;
  }

  saveLearnedBarcode(rawCode, { name, qty = 1, unit = 'uds', location = 'despensa' } = {}) {
    const code = String(rawCode || '').replace(/[^\d]/g, '').trim();
    const cleanName = String(name || '').trim();
    if (!code || !cleanName) return;
    if (!this.state.barcodeCatalog || typeof this.state.barcodeCatalog !== 'object') {
      this.state.barcodeCatalog = {};
    }
    this.state.barcodeCatalog[code] = {
      name: cleanName,
      qty: Math.max(0.1, Number(qty) || 1),
      unit: String(unit || 'uds').trim(),
      location: location || 'despensa',
      updatedAt: new Date().toISOString(),
    };
    this._emit(['inventory']);
  }

  /**
   * Añade productos pendientes (NO marcados en Listonic) directamente a la Lista de la Compra.
   */
  importPendingToShoppingList(items = []) {
    const valid = items.filter((i) => i && String(i.name || '').trim());
    if (!valid.length) return 0;

    let added = 0;
    valid.forEach((item) => {
      const name = String(item.name).trim();
      const norm = normalizeName(name);
      if (!norm) return;

      const qtyText = item.qty ? `${item.qty} ${item.unit || 'ud'}`.trim() : '1 ud';
      const loc = item.location || 'nevera';

      // Si estaba oculto o marcado en los predictivos, lo volvemos a activar como pendiente
      delete this.state.shoppingDismissedAuto[norm];
      delete this.state.shoppingCheckedAuto[norm];

      const existsManual = this.state.shoppingManualItems.find(
        (m) => normalizeName(m.name) === norm
      );
      if (existsManual) {
        existsManual.checked = false;
        existsManual.qty = qtyText;
        existsManual.location = loc;
      } else {
        this.state.shoppingManualItems.unshift({
          id: createId('shop'),
          name,
          qty: qtyText,
          checked: false,
          location: loc,
        });
      }
      added += 1;
    });

    if (added > 0) this._emit();
    return added;
  }

  _upsertStockPurchase(name, addAmt, unitVal, location) {
    const existing = findBestStockMatch(name, this.state.inventory);
    if (existing) {
      const stockBase = convertToBaseUnit(existing.qty, existing.unit);
      const addBase = convertToBaseUnit(addAmt, unitVal);
      if (stockBase.dim === addBase.dim && stockBase.dim !== 'count') {
        const totalBase = stockBase.value + addBase.value;
        const u = existing.unit.toLowerCase().trim();
        existing.qty =
          u === 'kg' || u === 'l'
            ? Math.round((totalBase / 1000) * 100) / 100
            : Math.round(totalBase);
      } else {
        existing.qty = Math.max(
          Math.round((existing.qty + addAmt) * 100) / 100,
          (existing.lowThreshold || 1) + 1
        );
      }
      existing.status = 'disponible';
      if (location) existing.location = location;
    } else {
      this.state.inventory.unshift({
        id: createId('inv'),
        name,
        location: location || 'nevera',
        qty: Math.round(addAmt * 100) / 100,
        unit: unitVal || 'uds',
        status: 'disponible',
        lowThreshold: 1,
      });
    }
  }

  _recordPurchaseHistory(items, source = 'listonic') {
    if (!Array.isArray(this.state.purchaseHistory)) {
      this.state.purchaseHistory = [];
    }
    this.state.purchaseHistory.unshift({
      id: createId('buy'),
      dateKey: getLocalDateKey(),
      createdAt: new Date().toISOString(),
      source,
      items,
    });
    // Conservar las últimas 60 compras semanales
    if (this.state.purchaseHistory.length > 60) {
      this.state.purchaseHistory = this.state.purchaseHistory.slice(0, 60);
    }
  }

  /**
   * Añade un producto al Historial de compras SOLO si aún no existe en él
   * (sin duplicar ni desplazar compras anteriores del límite de historial).
   */
  _ensureProductInPurchaseHistory(name, qtyText = '1 ud', location = 'nevera') {
    const trimmed = String(name || '').trim();
    const norm = normalizeName(trimmed);
    if (!norm) return false;

    if (!Array.isArray(this.state.purchaseHistory)) {
      this.state.purchaseHistory = [];
    }

    const alreadyExists = this.state.purchaseHistory.some((entry) =>
      (entry.items || []).some((it) => normalizeName(it.name) === norm)
    );
    if (alreadyExists) return false;

    const parsed = parseQuantityText(qtyText || '1 ud');
    const itemRecord = {
      name: trimmed,
      qty: Math.max(0.1, Number(parsed.num) || 1),
      unit: (parsed.unit || 'ud').trim() || 'ud',
      location: location || 'nevera',
    };

    let manualCatalogEntry = this.state.purchaseHistory.find((e) => e.source === 'manual');
    if (!manualCatalogEntry) {
      manualCatalogEntry = {
        id: 'buy_manual_catalog',
        dateKey: getLocalDateKey(),
        createdAt: new Date().toISOString(),
        source: 'manual',
        items: [],
      };
      this.state.purchaseHistory.push(manualCatalogEntry);
    }
    manualCatalogEntry.dateKey = getLocalDateKey();
    manualCatalogEntry.items.push(itemRecord);
    return true;
  }

  deletePurchaseHistoryEntry(id) {
    this.state.purchaseHistory = (this.state.purchaseHistory || []).filter((e) => e.id !== id);
    this._emit(['history']);
  }

  /**
   * Elimina un único producto concreto del Historial de compras (sin borrar el resto de la lista).
   */
  removeProductFromPurchaseHistory(productKey = '') {
    const norm = normalizeName(productKey);
    if (!norm || !Array.isArray(this.state.purchaseHistory)) return;
    this.state.purchaseHistory = this.state.purchaseHistory
      .map((entry) => ({
        ...entry,
        items: (entry.items || []).filter((it) => normalizeName(it.name) !== norm),
      }))
      .filter((entry) => entry.items.length > 0);
    this._emit(['history']);
  }

  // -------------------- RECETAS PROPIAS (GUARDADAS DE LA WEB) --------------------

  addCustomRecipe(recipe) {
    const clean = {
      id: createId('crec'),
      name: String(recipe.name || '').trim(),
      url: String(recipe.url || '').trim(),
      time: String(recipe.time || '').trim() || '30 min',
      description: String(recipe.description || '').trim(),
      ingredients: (recipe.ingredients || [])
        .filter((i) => i && String(i.name || '').trim())
        .map((i) => ({
          name: String(i.name).trim(),
          qty: String(i.qty || '').trim(),
          frozen: Boolean(i.frozen),
        })),
      createdAt: new Date().toISOString(),
    };
    if (!clean.name) return null;
    if (!Array.isArray(this.state.customRecipes)) this.state.customRecipes = [];
    this.state.customRecipes.unshift(clean);
    this._emit(['recipes']);
    return clean;
  }

  updateCustomRecipe(id, patch) {
    if (!Array.isArray(this.state.customRecipes)) return;
    const idx = this.state.customRecipes.findIndex((r) => r.id === id);
    if (idx === -1) return;
    const prev = this.state.customRecipes[idx];
    this.state.customRecipes[idx] = {
      ...prev,
      name: patch.name !== undefined ? String(patch.name).trim() : prev.name,
      url: patch.url !== undefined ? String(patch.url).trim() : prev.url,
      time: patch.time !== undefined ? String(patch.time).trim() || '30 min' : prev.time,
      description: patch.description !== undefined ? String(patch.description).trim() : prev.description,
      ingredients: Array.isArray(patch.ingredients)
        ? patch.ingredients
            .filter((i) => i && String(i.name || '').trim())
            .map((i) => ({
              name: String(i.name).trim(),
              qty: String(i.qty || '').trim(),
              frozen: Boolean(i.frozen),
            }))
        : prev.ingredients,
    };
    this._emit(['recipes']);
  }

  deleteCustomRecipe(id) {
    this.state.customRecipes = (this.state.customRecipes || []).filter((r) => r.id !== id);
    this._emit(['recipes']);
  }

  // -------------------- AJUSTES Y BACKUP --------------------

  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this._emit(['settings']);
  }

  exportBackupJson() {
    return JSON.stringify(
      {
        app: 'MesaViva',
        exportedAt: new Date().toISOString(),
        data: this.state,
      },
      null,
      2
    );
  }

  importBackupJson(rawText) {
    const parsed = JSON.parse(rawText);
    const payload = parsed && parsed.data ? parsed.data : parsed;
    if (!payload || typeof payload !== 'object' || !payload.menu || !Array.isArray(payload.inventory)) {
      throw new Error('El archivo JSON no corresponde a una copia válida de MesaViva.');
    }
    this.state = this._mergeWithDefaults(payload);
    this._emit();
  }

  resetDemoData() {
    this.state = createSeedState();
    this._emit();
  }
}

export const store = new AppStore();
