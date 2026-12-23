/**
 * Helpers de modelo de platos:
 * - Comida: estructura de 3 partes -> 1º plato (first), 2º plato (second) y Postre (dessert)
 * - Cena: uno o varios platos (ej. Adultos + Niños)
 * - Tanto 1º, 2º como Cena admiten 1 plato (objeto) o varios platos (array de objetos)
 *   con etiqueta opcional `forWho` (ej. 'Adultos', 'Niños').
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
    label: 'Otro postre',
    icon: '🍮',
    defaultName: 'Postre casero',
    defaultIngredient: null,
  },
};

export const FOR_WHO_PRESETS = [
  { value: '', label: 'Todos', icon: '🍽️' },
  { value: 'Adultos', label: 'Adultos', icon: '👨‍👩‍👧' },
  { value: 'Niños', label: 'Niños', icon: '🧒' },
];

export function isMultiCourseMeal(meal) {
  return Boolean(
    meal &&
      typeof meal === 'object' &&
      !Array.isArray(meal) &&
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
  const rawList = Array.isArray(courseVal) ? courseVal : [courseVal];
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

export function normalizeDessertObj(dessert) {
  if (!dessert) return null;
  const kind = DESSERT_PRESETS[dessert.kind] ? dessert.kind : 'fruta';
  const preset = DESSERT_PRESETS[kind];
  const name = String(dessert.name || preset.defaultName).trim();
  if (!name) return null;

  let ingredients = Array.isArray(dessert.ingredients)
    ? dessert.ingredients
        .filter((i) => i && String(i.name || '').trim())
        .map((i) => ({
          name: String(i.name).trim(),
          qty: String(i.qty || '').trim(),
          frozen: Boolean(i.frozen),
        }))
    : [];

  if (ingredients.length === 0 && preset.defaultIngredient) {
    ingredients = [{ ...preset.defaultIngredient }];
  }

  return { kind, name, ingredients };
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
 * (incluyendo múltiples opciones en 1º, 2º o Cena, ej. Adultos y Niños).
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
 * o de la cena (todos los platos), etiquetados con su plato y destinatario.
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
