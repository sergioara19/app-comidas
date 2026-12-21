/**
 * Helpers de modelo de platos:
 * - Comida: estructura de 3 partes -> 1º plato (first), 2º plato (second) y Postre (dessert: Fruta / Yogures / Otro)
 * - Cena: plato único clásico (name, notes, ingredients)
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

export function isMultiCourseMeal(meal) {
  return Boolean(meal && typeof meal === 'object' && ('first' in meal || 'second' in meal || 'dessert' in meal));
}

export function normalizeCourseObj(course) {
  if (!course || !String(course.name || '').trim()) return null;
  return {
    name: String(course.name).trim(),
    notes: String(course.notes || '').trim(),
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
    const first = normalizeCourseObj(meal.first);
    const second = normalizeCourseObj(meal.second);
    const dessert = normalizeDessertObj(meal.dessert);
    if (!first && !second && !dessert) return null;
    return {
      id: meal.id || `meal_${Date.now().toString(36)}`,
      first,
      second,
      dessert,
    };
  }
  // Migración compatible desde plato único antiguo -> pasa a 1º plato + postre Fruta por defecto
  return {
    id: meal.id || `meal_${Date.now().toString(36)}`,
    first: normalizeCourseObj(meal),
    second: null,
    dessert: normalizeDessertObj({ kind: 'fruta', name: 'Fruta de temporada' }),
  };
}

/**
 * Devuelve una lista uniforme de platos/partes de una comida o cena.
 * Cada entrada: { courseKey: 'first'|'second'|'dessert'|'single', badge, label, name, notes, ingredients, kind? }
 */
export function getMealCourses(meal) {
  if (!meal) return [];
  if (isMultiCourseMeal(meal)) {
    const parts = [];
    if (meal.first && meal.first.name) {
      parts.push({
        courseKey: 'first',
        badge: '1º',
        label: '1º plato',
        name: meal.first.name,
        notes: meal.first.notes || '',
        ingredients: meal.first.ingredients || [],
      });
    }
    if (meal.second && meal.second.name) {
      parts.push({
        courseKey: 'second',
        badge: '2º',
        label: '2º plato',
        name: meal.second.name,
        notes: meal.second.notes || '',
        ingredients: meal.second.ingredients || [],
      });
    }
    if (meal.dessert && meal.dessert.name) {
      const preset = DESSERT_PRESETS[meal.dessert.kind] || DESSERT_PRESETS.otro;
      parts.push({
        courseKey: 'dessert',
        badge: preset.icon,
        label: 'Postre',
        kind: meal.dessert.kind || 'fruta',
        name: meal.dessert.name,
        notes: '',
        ingredients: meal.dessert.ingredients || [],
      });
    }
    return parts;
  }

  return meal.name
    ? [
        {
          courseKey: 'single',
          badge: '',
          label: 'Plato',
          name: meal.name,
          notes: meal.notes || '',
          ingredients: meal.ingredients || [],
        },
      ]
    : [];
}

/**
 * Devuelve todos los ingredientes de la comida (1º + 2º + Postre) o de la cena,
 * etiquetados con su plato origen.
 */
export function getAllMealIngredients(meal) {
  const result = [];
  getMealCourses(meal).forEach((course) => {
    (course.ingredients || []).forEach((ing) => {
      result.push({
        ...ing,
        courseKey: course.courseKey,
        courseBadge: course.badge,
        courseLabel: course.label,
        dishName: course.name,
      });
    });
  });
  return result;
}

export function getMealSummaryTitle(meal) {
  if (!meal) return '';
  if (!isMultiCourseMeal(meal)) return meal.name || '';
  const parts = [];
  if (meal.first?.name) parts.push(`1º ${meal.first.name}`);
  if (meal.second?.name) parts.push(`2º ${meal.second.name}`);
  if (meal.dessert?.name) parts.push(meal.dessert.name);
  return parts.join(' · ');
}
