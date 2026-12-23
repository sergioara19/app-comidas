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
export function getDishVariations({ dishName = '', ingredients = [], customRecipes = [] }) {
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

  // 2. Buscar recetas alternativas en catálogo + recetas guardadas + transformaciones dinámicas
  const dishNorm = normalizeName(dishName);
  const fullCatalog = [...(customRecipes || []), ...RECIPE_CATALOG];
  const scoredCatalog = fullCatalog.map((rec) => {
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
 * Enlaces directos verificados a artículos paso a paso reales en portales españoles
 * de referencia (Recetas de Rechupete / ABC y RecetasGratis / El Periódico).
 */
const DIRECT_RECIPE_LINKS = {
  rec_pure_clasico: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/pure-de-verduras-receta-sana-facil-y-deliciosa/51083/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-pure-de-verduras-facil-y-sabroso-72356.html',
      primary: false,
    },
  ],
  rec_salteado_verduras: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/wok-de-verduras-crujientes-receta-facil-sana-y-rapida-lo-tiene-todo/171100/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-wok-de-verduras-53332.html',
      primary: false,
    },
  ],
  rec_tortilla_verduras: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/como-preparar-una-tortilla-vegetal-o-con-verduras/9967/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-tortilla-de-verduras-73984.html',
      primary: false,
    },
  ],
  rec_crema_especiada: [
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-crema-de-calabaza-y-zanahoria-con-jengibre-66352.html',
      primary: true,
    },
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/cremas-saludables-para-disfrutar-de-las-verduras-las-mejores-recetas-para-todo-el-ano/175411/',
      primary: false,
    },
  ],
  rec_verduras_asadas: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/como-hacer-verduras-asadas-o-al-horno-consejos-para-que-queden-perfectas/27244/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-verduras-asadas-al-horno-con-patatas-64547.html',
      primary: false,
    },
  ],
  rec_tortitas_verdura: [
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-tortitas-de-calabacin-y-zanahoria-una-idea-de-cena-facil-sana-y-buenisima-78854.html',
      primary: true,
    },
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/tortitas-de-brocoli-tres-recetas-distintas-para-que-no-te-aburras-del-brocoli/155672/',
      primary: false,
    },
  ],
  rec_pisto_huevos: [
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-pisto-manchego-con-huevo-frito-el-guiso-con-verduras-de-la-huerta-mas-facil-y-sabroso-78769.html',
      primary: true,
    },
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/pisto-riojano-una-receta-de-verduras-con-huevo-cremosa-y-muy-facil/169903/',
      primary: false,
    },
  ],
  rec_tortilla_patata: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/tortilla-de-patatas-espanola-receta-paso-a-paso/5182/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-tortilla-de-patatas-espanola-75075.html',
      primary: false,
    },
  ],
  rec_pollo_limon_arroz: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/pollo-al-limon/18726/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-pechuga-de-pollo-al-limon-50936.html',
      primary: false,
    },
  ],
  rec_arroz_cubana: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/arroz-a-la-cubana/14140/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-arroz-a-la-cubana-con-platano-51629.html',
      primary: false,
    },
  ],
  rec_garbanzos_atun: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/ensalada-de-garbanzos/11459/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-ensalada-de-garbanzos-con-atun-y-huevo-duro-61520.html',
      primary: false,
    },
  ],
  rec_macarrones_atun: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/macarrones-con-atun-y-tomate/33440/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-macarrones-con-atun-y-tomate-72442.html',
      primary: false,
    },
  ],
  rec_lentejas_arroz: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/lentejas-con-arroz-una-receta-perfecta-y-muy-nutritiva/112329/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-lentejas-con-arroz-73629.html',
      primary: false,
    },
  ],
  rec_merluza_salsa_verde: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/merluza-en-salsa-verde-a-la-vasca-receta/4445/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-merluza-en-salsa-verde-de-la-abuela-75073.html',
      primary: false,
    },
  ],
  rec_guisantes_jamon_huevo: [
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-guisantes-encebollados-con-huevo-66306.html',
      primary: true,
    },
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/receta-de-ensalada-de-guisantes-manzana-y-huevos-escalfados/1880/',
      primary: false,
    },
  ],
  rec_salmon_horno_patata: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/salmon-en-papillote-al-horno-una-receta-facil-y-deliciosa/106496/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-salmon-en-papillote-al-horno-66745.html',
      primary: false,
    },
  ],
  rec_arroz_tres_delicias: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/arroz-frito-tres-delicias-receta-paso-a-paso/8163/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-arroz-tres-delicias-con-verduras-78399.html',
      primary: false,
    },
  ],
  rec_patatas_guisadas_pollo: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/guiso-de-pollo-con-patatas-con-salsa-melosa-sin-harina/176723/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-pollo-guisado-con-patatas-51512.html',
      primary: false,
    },
  ],
  rec_garbanzos_espinacas_huevo: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/potaje-garbanzos-verduras/18346/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-potaje-de-garbanzos-andaluz-74306.html',
      primary: false,
    },
  ],
  rec_fajitas_pollo: [
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: 'https://www.abc.es/recetasderechupete/fajitas-mexicanas-de-pollo-con-verduras-chicken-fajitas/10046/',
      primary: true,
    },
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: 'https://recetas.elperiodico.com/receta-de-fajitas-de-pollo-con-chipotle-76606.html',
      primary: false,
    },
  ],
};

// Alias para las variaciones dinámicas de verduras
DIRECT_RECIPE_LINKS.dyn_salteado = DIRECT_RECIPE_LINKS.rec_salteado_verduras;
DIRECT_RECIPE_LINKS.dyn_tortilla = DIRECT_RECIPE_LINKS.rec_tortilla_verduras;
DIRECT_RECIPE_LINKS.dyn_crema_especiada = DIRECT_RECIPE_LINKS.rec_crema_especiada;
DIRECT_RECIPE_LINKS.dyn_asado = DIRECT_RECIPE_LINKS.rec_verduras_asadas;

/**
 * Devuelve un nombre corto y legible de dominio a partir de una URL (ej. "abc.es", "bonviveur.es").
 */
export function getHostnameLabel(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return 'Web externa';
  }
}

/**
 * Parsea un bloque de ingredientes pegado desde cualquier web de recetas:
 * ej.: "- 400 g de pechuga de pollo", "2 patatas medianas", "Caldo de pollo (1 L)", "Merluza (4 uds) [congelado]"
 */
export function parsePastedIngredientsBlock(rawText = '') {
  return String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      let frozen = /\[(congelado|frozen|❄️|c)\]|❄️|\bcongelad[oa]s?\b/i.test(line);
      let cleaned = line
        .replace(/^(?:[-•*·▪▸]|\d+[.)])\s+/, '')
        .replace(/\[(congelado|frozen|❄️|c)\]/gi, '')
        .replace(/❄️/g, '')
        .trim();

      let result = { name: cleaned, qty: '', frozen };

      // 1. Formato paréntesis final: "Patatas (3 uds)"
      const paren = cleaned.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (paren) {
        result = { name: paren[1].trim(), qty: paren[2].trim(), frozen };
      } else {
        // 2. Formato habitual de webs de recetas: "400 g de pechuga de pollo", "2 cucharadas de aceite", "3 zanahorias"
        const leadUnit = cleaned.match(
          /^(\d+(?:[.,/]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|cl|uds?|unidades?|paquetes?|packs?|botes?|bolsas?|latas?|cucharadas?|cdas?\.?|cucharaditas?|cdtas?\.?|dientes?|ramas?|hojas?|pizcas?|chorros?|tazas?|vasos?|rebanadas?|lonchas?|filetes?|lomos?|rodajas?)\s+(?:de\s+)?(.+)$/i
        );
        if (leadUnit) {
          result = {
            name: leadUnit[3].trim(),
            qty: `${leadUnit[1]} ${leadUnit[2]}`.trim(),
            frozen,
          };
        } else {
          const leadNum = cleaned.match(/^(\d+(?:[.,/]\d+)?)\s+([a-zA-ZáéíóúñÁÉÍÓÚÑ].+)$/);
          if (leadNum) {
            result = {
              name: leadNum[2].trim(),
              qty: `${leadNum[1]} uds`,
              frozen,
            };
          }
        }
      }

      if (result.name) {
        result.name = result.name.charAt(0).toUpperCase() + result.name.slice(1);
      }
      return result;
    })
    .filter((i) => i.name.length >= 2);
}

/**
 * Devuelve enlaces DIRECTOS al artículo paso a paso de cada receta
 * (priorizando la URL guardada por el usuario si es una receta propia).
 */
export function getRecipeExternalLinks(recipe) {
  if (recipe && typeof recipe === 'object' && recipe.url) {
    const host = getHostnameLabel(recipe.url);
    return [
      {
        site: host,
        short: `Abrir receta (${host})`,
        url: recipe.url,
        primary: true,
      },
    ];
  }

  const id = typeof recipe === 'object' && recipe ? recipe.id : null;
  if (id && DIRECT_RECIPE_LINKS[id]) {
    return DIRECT_RECIPE_LINKS[id];
  }

  const rawName = typeof recipe === 'string' ? recipe : recipe?.searchQuery || recipe?.name || '';
  const query = rawName
    .replace(/\([^)]*\)/g, '')
    .replace(/estilo\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!query) return [];
  const encodedQuery = encodeURIComponent(query);

  return [
    {
      site: 'RecetasGratis',
      short: 'RecetasGratis',
      url: `https://www.recetasgratis.net/busqueda?q=${encodedQuery}`,
      primary: true,
    },
    {
      site: 'Recetas de Rechupete',
      short: 'Recetas de Rechupete',
      url: `https://www.recetasderechupete.com/?s=${encodedQuery}`,
      primary: false,
    },
  ];
}

/**
 * MODO 2: Cocinar con lo que hay (basado en ingredientes con stock "Disponible").
 * Incluye tanto el catálogo base como las recetas propias guardadas por la familia.
 */
export function getRecipesFromStock(inventory = [], { onlyFridge = false, customRecipes = [] } = {}) {
  const availablePool = inventory.filter((item) => {
    if (item.status !== 'disponible' || item.qty <= 0) return false;
    if (onlyFridge) return item.location === 'nevera';
    return true;
  });

  const allRecipes = [
    ...(customRecipes || [])
      .filter((r) => Array.isArray(r.ingredients) && r.ingredients.length > 0)
      .map((r) => ({ ...r, isCustom: true })),
    ...RECIPE_CATALOG,
  ];

  const results = allRecipes.map((rec) => {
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
    if (Boolean(a.isCustom) !== Boolean(b.isCustom)) return a.isCustom ? -1 : 1;
    return a.missing.length - b.missing.length;
  });
}
