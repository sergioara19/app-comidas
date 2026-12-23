/**
 * Helpers de modelo de platos:
 * - Comida: estructura de 3 partes -> 1º plato (first), 2º plato (second) y Postre (dessert)
 * - Cena: uno o varios platos (ej. Adultos + Niños) + postre opcional ({ dishes, dessert })
 * - Tanto 1º, 2º como Cena admiten 1 plato (objeto) o varios platos (array de objetos)
 *   con etiqueta opcional `forWho` (ej. 'Adultos', 'Niños').
 * - El Postre admite múltiples productos/cantidades (ej. 2 Manzanas + 2 Yogures naturales).
 */

export const DESSERT_PRESETS = {
  fruta: {
    kind: 'fruta',
    label: 'Fruta',
    icon: '🍎',
    defaultName: 'Fruta de temporada',
    defaultIngredient: { name: 'Manzanas', qty: '4 uds', frozen: false },
  },
  yogures: {
    kind: 'yogures',
    label: 'Yogures',
    icon: '🥛',
    defaultName: 'Yogures naturales',
    defaultIngredient: { name: 'Yogures naturales', qty: '4 uds', frozen: false },
  },
  otro: {
    kind: 'otro',
    label: 'Variado / otro',
    icon: '🍮',
    defaultName: 'Postre variado',
    defaultIngredient: null,
  },
};

export const FOR_WHO_PRESETS = [
  { value: '', label: 'Todos', icon: '🍽️' },
  { value: 'Adultos', label: 'Adultos', icon: '👨‍👩‍👧' },
  { value: 'Niños', label: 'Niños', icon: '🧒' },
];

export function isStructuredDinner(meal) {
  return Boolean(
    meal && typeof meal === 'object' && !Array.isArray(meal) && 'dishes' in meal
  );
}

export function isMultiCourseMeal(meal) {
  return Boolean(
    meal &&
      typeof meal === 'object' &&
      !Array.isArray(meal) &&
      !('dishes' in meal) &&
      ('first' in meal || 'second' in meal || 'dessert' in meal)
  );
}

export function normalizeCourseObj(course) {
  if (!course || !String(course.name || '').trim()) return null;
  return {
    name: String(course.name).trim(),
    forWho: String(course.forWho || '').trim(),
    notes: String(course.notes || '').trim(),
    recipeUrl: String(course.recipeUrl || '').trim(),
    ingredients: Array.isArray(course.ingredients)
      ? course.ingredients
          .filter((i) => i && String(i.name || '').trim())
          .map((i) => ({
            name: String(i.name).trim(),
            qty: String(i.qty || '').trim(),
            frozen: Boolean(i.frozen),
          }))
      : [],
  };
}

/**
 * Devuelve siempre un array normalizado de platos para un hueco (first, second o cena).
 */
export function getCourseDishes(courseVal) {
  if (!courseVal) return [];
  const source = isStructuredDinner(courseVal) ? courseVal.dishes : courseVal;
  if (!source) return [];
  const rawList = Array.isArray(source) ? source : [source];
  return rawList.map((item) => normalizeCourseObj(item)).filter(Boolean);
}

/**
 * Empaqueta un array de platos de forma retrocompatible:
 * 0 -> null, 1 -> objeto único, 2+ -> array de objetos.
 */
export function packCourseDishes(dishes = []) {
  const clean = dishes.map((d) => normalizeCourseObj(d)).filter(Boolean);
  if (clean.length === 0) return null;
  if (clean.length === 1) return clean[0];
  return clean;
}

const FRUIT_PATTERN =
  /manzana|pl[aá]tano|naranja|pera|mandarina|fresa|kiwi|mel[oó]n|sand[ií]a|uva|melocot[oó]n|ciruela|cereza|pi[ñn]a|mango|fruta|ar[aá]ndano|frambuesa|mora|granada|caqui|nectarina|albaricoque|chirimoya|papaya/i;

const YOGURT_PATTERN = /yogur|k[eé]fir|cuajada|actimel|petit|danonino|b[ií]fidus|griego/i;

export function inferDessertKindFromItems(ingredients = [], fallbackKind = 'fruta') {
  const valid = (ingredients || []).filter((i) => i && String(i.name || '').trim());
  if (!valid.length) return DESSERT_PRESETS[fallbackKind] ? fallbackKind : 'otro';
  const allYogurt = valid.every((i) => YOGURT_PATTERN.test(i.name));
  if (allYogurt) return 'yogures';
  const allFruit = valid.every((i) => FRUIT_PATTERN.test(i.name));
  if (allFruit) return 'fruta';
  return 'otro';
}

export function buildDessertSummaryName(ingredients = [], fallbackName = '') {
  const valid = (ingredients || []).filter((i) => i && String(i.name || '').trim());
  if (!valid.length) return fallbackName || 'Postre';
  if (valid.length === 1) {
    const it = valid[0];
    return it.qty ? `${it.name} (${it.qty})` : it.name;
  }
  return valid
    .map((it) => {
      const m = String(it.qty || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:uds?|unidades?)?$/i);
      if (m) return `${m[1]} ${it.name}`;
      return it.qty ? `${it.name} (${it.qty})` : it.name;
    })
    .join(' + ');
}

export function normalizeDessertObj(dessert) {
  if (!dessert) return null;
  let ingredients = Array.isArray(dessert.ingredients)
    ? dessert.ingredients
        .filter((i) => i && String(i.name || '').trim())
        .map((i) => ({
          name: String(i.name).trim(),
          qty: String(i.qty || '').trim(),
          frozen: Boolean(i.frozen),
        }))
    : [];

  const kind = DESSERT_PRESETS[dessert.kind]
    ? dessert.kind
    : inferDessertKindFromItems(ingredients, 'fruta');
  const preset = DESSERT_PRESETS[kind];

  if (ingredients.length === 0 && !dessert.explicitEmpty && preset.defaultIngredient) {
    ingredients = [{ ...preset.defaultIngredient }];
  }

  const name =
    String(dessert.name || '').trim() ||
    (ingredients.length ? buildDessertSummaryName(ingredients) : preset.defaultName);
  if (!name) return null;

  return { kind, name, ingredients };
}

/**
 * Normaliza una cena a estructura uniforme { dishes, dessert }.
 */
export function getDinnerStructure(rawDinner) {
  if (!rawDinner) return { dishes: [], dessert: null };
  if (isStructuredDinner(rawDinner)) {
    return {
      dishes: getCourseDishes(rawDinner.dishes),
      dessert: normalizeDessertObj(rawDinner.dessert),
    };
  }
  return {
    dishes: getCourseDishes(rawDinner),
    dessert: null,
  };
}

/**
 * Empaqueta la cena de forma retrocompatible:
 * - Si no tiene postre, guarda exactamente igual que antes (null, objeto único o array).
 * - Si tiene postre, guarda { dishes, dessert }.
 */
export function packDinnerStructure(dishes = [], dessert = null) {
  const cleanDishes = getCourseDishes(dishes);
  const cleanDessert = normalizeDessertObj(dessert);
  if (!cleanDessert) {
    return packCourseDishes(cleanDishes);
  }
  return {
    dishes: cleanDishes,
    dessert: cleanDessert,
  };
}

export function normalizeDinnerValue(rawDinner) {
  if (!rawDinner) return null;
  const { dishes, dessert } = getDinnerStructure(rawDinner);
  return packDinnerStructure(dishes, dessert);
}

/**
 * Normaliza un objeto de comida (slotId === 'comida') al formato 1º / 2º / Postre.
 */
export function ensureLunchStructure(meal) {
  if (!meal) return null;
  if (isMultiCourseMeal(meal)) {
    const first = packCourseDishes(getCourseDishes(meal.first));
    const second = packCourseDishes(getCourseDishes(meal.second));
    const dessert = normalizeDessertObj(meal.dessert);
    if (!first && !second && !dessert) return null;
    return {
      id: meal.id || `meal_${Date.now().toString(36)}`,
      first,
      second,
      dessert,
    };
  }
  return {
    id: meal.id || `meal_${Date.now().toString(36)}`,
    first: packCourseDishes(getCourseDishes(meal)),
    second: null,
    dessert: normalizeDessertObj({ kind: 'fruta', name: 'Fruta de temporada' }),
  };
}

/**
 * Devuelve una lista uniforme de TODOS los platos/partes de una comida o cena
 * (incluyendo múltiples opciones en 1º, 2º o Cena, ej. Adultos y Niños, y Postre).
 */
export function getMealCourses(meal) {
  if (!meal) return [];
  if (isMultiCourseMeal(meal)) {
    const parts = [];
    getCourseDishes(meal.first).forEach((dish, dishIndex) => {
      parts.push({
        courseKey: 'first',
        dishIndex,
        badge: dish.forWho ? `1º · ${dish.forWho}` : '1º',
        label: dish.forWho ? `1º (${dish.forWho})` : '1º plato',
        forWho: dish.forWho || '',
        name: dish.name,
        notes: dish.notes || '',
        ingredients: dish.ingredients || [],
      });
    });
    getCourseDishes(meal.second).forEach((dish, dishIndex) => {
      parts.push({
        courseKey: 'second',
        dishIndex,
        badge: dish.forWho ? `2º · ${dish.forWho}` : '2º',
        label: dish.forWho ? `2º (${dish.forWho})` : '2º plato',
        forWho: dish.forWho || '',
        name: dish.name,
        notes: dish.notes || '',
        ingredients: dish.ingredients || [],
      });
    });
    if (meal.dessert && meal.dessert.name) {
      const preset = DESSERT_PRESETS[meal.dessert.kind] || DESSERT_PRESETS.otro;
      parts.push({
        courseKey: 'dessert',
        dishIndex: 0,
        badge: preset.icon,
        label: 'Postre',
        forWho: '',
        kind: meal.dessert.kind || 'fruta',
        name: meal.dessert.name,
        notes: '',
        ingredients: meal.dessert.ingredients || [],
      });
    }
    return parts;
  }

  if (isStructuredDinner(meal)) {
    const parts = getCourseDishes(meal.dishes).map((dish, dishIndex) => ({
      courseKey: 'single',
      dishIndex,
      badge: dish.forWho || '',
      label: dish.forWho ? `Cena (${dish.forWho})` : 'Plato',
      forWho: dish.forWho || '',
      name: dish.name,
      notes: dish.notes || '',
      ingredients: dish.ingredients || [],
    }));
    if (meal.dessert && meal.dessert.name) {
      const preset = DESSERT_PRESETS[meal.dessert.kind] || DESSERT_PRESETS.otro;
      parts.push({
        courseKey: 'dessert',
        dishIndex: 0,
        badge: preset.icon,
        label: 'Postre',
        forWho: '',
        kind: meal.dessert.kind || 'fruta',
        name: meal.dessert.name,
        notes: '',
        ingredients: meal.dessert.ingredients || [],
      });
    }
    return parts;
  }

  return getCourseDishes(meal).map((dish, dishIndex) => ({
    courseKey: 'single',
    dishIndex,
    badge: dish.forWho || '',
    label: dish.forWho ? `Cena (${dish.forWho})` : 'Plato',
    forWho: dish.forWho || '',
    name: dish.name,
    notes: dish.notes || '',
    ingredients: dish.ingredients || [],
  }));
}

/**
 * Devuelve todos los ingredientes de la comida (todos los 1º + todos los 2º + Postre)
 * o de la cena (todos los platos + Postre opcional), etiquetados con su plato y destinatario.
 */
export function getAllMealIngredients(meal) {
  const result = [];
  getMealCourses(meal).forEach((course) => {
    (course.ingredients || []).forEach((ing) => {
      result.push({
        ...ing,
        courseKey: course.courseKey,
        dishIndex: course.dishIndex,
        courseBadge: course.badge,
        courseLabel: course.label,
        forWho: course.forWho || '',
        dishName: course.name,
      });
    });
  });
  return result;
}

export function formatDishesCompact(courseVal) {
  const dishes = getCourseDishes(courseVal);
  if (!dishes.length) return '—';
  return dishes.map((d) => (d.forWho ? `${d.name} (${d.forWho})` : d.name)).join(' + ');
}
