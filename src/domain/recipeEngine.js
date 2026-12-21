import { RECIPE_CATALOG } from '../data/seedData.js';
import { findBestStockMatch, ingredientsMatch, normalizeName } from './normalizer.js';

/**
 * Reglas culinarias de sustitución y toques creativos por ingrediente.
 */
const INGREDIENT_SWAPS = [
  {
    match: ['patata', 'patatas'],
    title: 'Cambia la patata por boniato o chirivía',
    detail: 'El boniato aporta un punto dulce y aterciopelado increíble en purés, guisos y horneados; la coliflor cocida aligera el plato.',
    suggestedAdd: 'Boniato',
  },
  {
    match: ['zanahoria', 'zanahorias'],
    title: 'Añade calabaza o puerro a la base',
    detail: 'Sustituir parte de la zanahoria por calabaza asada y sumar puerro pochado multiplica el sabor y la cremosidad.',
    suggestedAdd: 'Calabaza o puerro',
  },
  {
    match: ['calabacin', 'calabacines'],
    title: 'Prueba con berenjena, puerro o brócoli',
    detail: 'El puerro da un fondo aromático más suave; el brócoli aporta textura y color verde intenso.',
    suggestedAdd: 'Puerro',
  },
  {
    match: ['judia verde', 'judias verdes'],
    title: 'Alterna judías verdes con guisantes o espárragos',
    detail: 'Los guisantes endulzan cremas y salteados; las espinacas frescas al final del cocinado dan un toque más fresco.',
    suggestedAdd: 'Guisantes o espinacas',
  },
  {
    match: ['pollo', 'pechuga de pollo', 'contramuslos de pollo'],
    title: 'Dale un giro al pollo con marinado o pavo',
    detail: 'Marina 15 min con limón, ajo y pimentón ahumado (o curry suave + yogur), o sustituye por solomillo de pavo o garbanzos especiados.',
    suggestedAdd: 'Curry suave y yogur',
  },
  {
    match: ['merluza', 'lomos de merluza', 'salmon', 'lomos de salmon'],
    title: 'Cambia la técnica: papillote o costra cítrica',
    detail: 'En lugar de plancha clásica, hazlo al papillote con verduras en juliana o con una mezcla crujiente de pan rallado, ajo y ralladura de limón.',
    suggestedAdd: 'Eneldo o ralladura de limón',
  },
  {
    match: ['macarrones', 'pasta', 'espaguetis', 'fideos'],
    title: 'Prueba pasta de legumbres o salsa verde de calabacín',
    detail: 'Triturar calabacín salteado con queso y albahaca crea una salsa cremosa distinta al tomate frito habitual.',
    suggestedAdd: 'Albahaca y queso crema',
  },
  {
    match: ['lentejas', 'garbanzos'],
    title: 'Aromatiza las legumbres con comino y jengibre',
    detail: 'Un toque de comino molido, cúrcuma y un chorrito de limón al servir transforma el guiso tradicional en un plato más ligero.',
    suggestedAdd: 'Comino y pimentón ahumado',
  },
  {
    match: ['arroz'],
    title: 'Sustituye arroz por cuscús, quinoa o arroz salteado',
    detail: 'El cuscús se hidrata en 5 minutos con caldo caliente; si usas arroz cocido frío de la nevera, saltéalo a fuego fuerte con huevo.',
    suggestedAdd: 'Salsa de soja y sésamo',
  },
  {
    match: ['huevo', 'huevos'],
    title: 'Pasa de tortilla clásica a frittata al horno o shakshuka',
    detail: 'Cuajar los huevos sobre un sofrito de tomate y pimiento (shakshuka) o al horno con verduras cambia completamente la cena.',
    suggestedAdd: 'Pimentón y queso feta',
  },
  {
    match: ['carne picada', 'albondigas'],
    title: 'Mezcla mitad carne y mitad champiñón o lenteja cocida',
    detail: 'Queda más jugosa, más ligera y combina genial con especias italianas (orégano, albahaca) o un toque de mostaza antigua.',
    suggestedAdd: 'Champiñones picados',
  },
];

/**
 * Transformaciones culinarias dinámicas cuando el usuario selecciona un grupo de ingredientes.
 */
function buildDynamicTransformations(ingredientNames = [], dishName = '') {
  const normList = ingredientNames.map((n) => normalizeName(n));
  const hasVegBase = normList.filter((n) =>
    ['patata', 'zanahoria', 'calabacin', 'judia verde', 'cebolla', 'pimiento verde', 'brocoli', 'puerro'].some((v) =>
      n.includes(v)
    )
  ).length >= 2;

  const isPureeLike = /pure|crema|sopa/i.test(normalizeName(dishName));
  const ideas = [];

  if (hasVegBase) {
    ideas.push({
      id: 'dyn_salteado',
      name: 'Salteado crujiente al wok con soja y sésamo',
      time: '18 min',
      style: 'De cuchara a sartén rápida',
      description:
        'Corta tus mismas verduras en bastones finos, saltéalas 8 min a fuego alto y termina con salsa de soja, jengibre o semillas de sésamo.',
      ingredients: [
        ...ingredientNames.slice(0, 4).map((name) => ({ name, qty: 'al gusto', frozen: false })),
        { name: 'Aceite de oliva', qty: '20 ml', frozen: false },
      ],
    });

    ideas.push({
      id: 'dyn_tortilla',
      name: 'Tortilla jugosa o frittata de verduras',
      time: '25 min',
      style: 'Mismos ingredientes, formato cena',
      description:
        'Pocha las verduras picadas en dados pequeños hasta que estén tiernas y cuájalas con 4-5 huevos batidos en sartén u horno.',
      ingredients: [
        ...ingredientNames.slice(0, 4).map((name) => ({ name, qty: 'al gusto', frozen: false })),
        { name: 'Huevos', qty: '5 uds', frozen: false },
      ],
    });

    ideas.push({
      id: 'dyn_crema_especiada',
      name: isPureeLike
        ? 'Crema especiada al curry suave y leche de coco'
        : 'Crema aterciopelada especiada con picatostes',
      time: '28 min',
      style: 'Misma base, sabor totalmente nuevo',
      description:
        'Rehoga primero las verduras con cebolla, 1 cdta de curry suave y comino; añade un chorrito de leche de coco o queso crema al triturar.',
      ingredients: [
        ...ingredientNames.slice(0, 4).map((name) => ({ name, qty: 'al gusto', frozen: false })),
        { name: 'Cebolla', qty: '1 ud', frozen: false },
      ],
    });

    ideas.push({
      id: 'dyn_asado',
      name: 'Verduras asadas al horno con hierbas provenzales',
      time: '35 min',
      style: 'Crujiente y sin vigilar la sartén',
      description:
        'Hornea a 200 °C con aceite de oliva, ajo, romero y pimentón. Sírvelas con huevo poché, queso feta o salsa de yogur y limón.',
      ingredients: [
        ...ingredientNames.slice(0, 4).map((name) => ({ name, qty: 'al gusto', frozen: false })),
        { name: 'Ajo', qty: '2 dientes', frozen: false },
      ],
    });
  }

  return ideas;
}

/**
 * MODO 1: Variar un plato habitual o un grupo de ingredientes.
 * Devuelve:
 *  - swaps: propuestas de cambio/toque sobre los ingredientes
 *  - alternatives: recetas distintas aprovechando esos mismos ingredientes
 */
export function getDishVariations({ dishName = '', ingredients = [] }) {
  const cleanIngs = ingredients
    .map((i) => (typeof i === 'string' ? i.trim() : String(i.name || '').trim()))
    .filter(Boolean);

  // 1. Buscar swaps de ingredientes aplicables
  const swaps = [];
  const usedTitles = new Set();

  cleanIngs.forEach((ing) => {
    const norm = normalizeName(ing);
    INGREDIENT_SWAPS.forEach((rule) => {
      if (usedTitles.has(rule.title)) return;
      const hit = rule.match.some((m) => norm.includes(m) || m.includes(norm));
      if (hit) {
        usedTitles.add(rule.title);
        swaps.push({
          forIngredient: ing,
          title: rule.title,
          detail: rule.detail,
          suggestedAdd: rule.suggestedAdd,
        });
      }
    });
  });

  if (swaps.length === 0 && cleanIngs.length > 0) {
    swaps.push({
      forIngredient: cleanIngs[0],
      title: 'Cambia especias y acabado final',
      detail:
        'Un sofrito previo más dorado, hierbas frescas al final (albahaca, perejil, cilantro), ralladura de limón o frutos secos tostados renuevan el plato sin cambiar tu compra.',
      suggestedAdd: 'Limón y hierbas frescas',
    });
  }

  // 2. Buscar recetas alternativas en catálogo + transformaciones dinámicas
  const dishNorm = normalizeName(dishName);
  const scoredCatalog = RECIPE_CATALOG.map((rec) => {
    if (dishNorm && normalizeName(rec.name) === dishNorm) return null;
    const shared = rec.ingredients.filter((ri) =>
      cleanIngs.some((ci) => ingredientsMatch(ci, ri.name))
    );
    if (shared.length === 0) return null;
    const coverage = shared.length / Math.max(1, Math.min(cleanIngs.length, rec.ingredients.length));
    return {
      ...rec,
      sharedCount: shared.length,
      sharedNames: shared.map((s) => s.name),
      score: shared.length * 10 + coverage * 20,
      style: `${shared.length} ingrediente${shared.length === 1 ? '' : 's'} en común`,
    };
  })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const dynamic = buildDynamicTransformations(cleanIngs, dishName);

  // Mezclar evitando duplicados por nombre similar
  const alternatives = [];
  const seenNames = new Set();
  [...dynamic, ...scoredCatalog].forEach((alt) => {
    const key = normalizeName(alt.name).split(' ').slice(0, 2).join(' ');
    if (seenNames.has(key)) return;
    seenNames.add(key);
    alternatives.push(alt);
  });

  return {
    ingredients: cleanIngs,
    swaps: swaps.slice(0, 5),
    alternatives: alternatives.slice(0, 6),
  };
}

/**
 * Construye enlaces verificados a portales gastronómicos españoles de referencia
 * para ver la elaboración paso a paso de cualquier receta o variación.
 */
export function getRecipeExternalLinks(recipe) {
  const rawName = typeof recipe === 'string' ? recipe : recipe?.searchQuery || recipe?.name || '';
  const query = rawName
    .replace(/\([^)]*\)/g, '')
    .replace(/estilo\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!query) return [];
  const encodedPath = encodeURIComponent(query);
  const encodedQuery = encodeURIComponent(query);

  return [
    {
      site: 'Directo al Paladar',
      short: 'Directo al Paladar',
      url: `https://www.directoalpaladar.com/buscar/${encodedPath}`,
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: `https://www.recetasgratis.net/busqueda?q=${encodedQuery}`,
      primary: false,
    },
    {
      site: 'Cookpad',
      short: 'Cookpad',
      url: `https://cookpad.com/es/buscar/${encodedPath}`,
      primary: false,
    },
  ];
}

/**
 * MODO 2: Cocinar con lo que hay (basado en ingredientes con stock "Disponible").
 */
export function getRecipesFromStock(inventory = [], { onlyFridge = false } = {}) {
  const availablePool = inventory.filter((item) => {
    if (item.status !== 'disponible' || item.qty <= 0) return false;
    if (onlyFridge) return item.location === 'nevera';
    return true;
  });

  // Incluir también "poco" como semi-disponible solo para indicar estado
  const results = RECIPE_CATALOG.map((rec) => {
    const have = [];
    const low = [];
    const missing = [];

    rec.ingredients.forEach((ing) => {
      const avail = findBestStockMatch(ing.name, availablePool);
      if (avail) {
        have.push({ ...ing, stockLocation: avail.location });
        return;
      }
      const anyStock = findBestStockMatch(ing.name, inventory);
      if (!onlyFridge && anyStock && anyStock.status === 'poco' && anyStock.qty > 0) {
        low.push({ ...ing, stockLocation: anyStock.location });
      } else {
        missing.push(ing);
      }
    });

    const total = rec.ingredients.length;
    const matchPercent = Math.round(((have.length + low.length * 0.5) / Math.max(1, total)) * 100);

    return {
      ...rec,
      have,
      low,
      missing,
      matchPercent,
      readyNow: missing.length === 0 && low.length === 0,
    };
  });

  return results.sort((a, b) => {
    if (a.readyNow !== b.readyNow) return a.readyNow ? -1 : 1;
    if (a.matchPercent !== b.matchPercent) return b.matchPercent - a.matchPercent;
    return a.missing.length - b.missing.length;
  });
}
