import { stripAccents } from './normalizer.js';

const DAY_ALIASES = {
  lunes: 'lunes',
  lun: 'lunes',
  martes: 'martes',
  mar: 'martes',
  miercoles: 'miercoles',
  mie: 'miercoles',
  x: 'miercoles',
  jueves: 'jueves',
  jue: 'jueves',
  viernes: 'viernes',
  vie: 'viernes',
  sabado: 'sabado',
  sab: 'sabado',
  domingo: 'domingo',
  dom: 'domingo',
};

function resolveDay(token = '') {
  const clean = stripAccents(token).toLowerCase().trim();
  return DAY_ALIASES[clean] || null;
}

/**
 * Resuelve turno + curso:
 * "Comida 1º" / "1º" / "Primero" -> { slotId: 'comida', courseKey: 'first' }
 * "Comida 2º" / "2º" / "Segundo" -> { slotId: 'comida', courseKey: 'second' }
 * "Comida Postre" / "Postre"     -> { slotId: 'comida', courseKey: 'dessert' }
 * "Comida"                       -> { slotId: 'comida', courseKey: 'first' }
 * "Cena"                         -> { slotId: 'cena', courseKey: null }
 */
function resolveSlotAndCourse(token = '') {
  const whoMatch = String(token || '').match(/\(([^)]+)\)/);
  const forWho = whoMatch ? whoMatch[1].trim() : '';
  const withoutWho = String(token || '').replace(/\([^)]*\)/g, '');
  const clean = stripAccents(withoutWho).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  if (/^(cena|noche)/.test(clean)) {
    return { slotId: 'cena', courseKey: null, forWho };
  }
  if (/postre/.test(clean)) {
    return { slotId: 'comida', courseKey: 'dessert', forWho: '' };
  }
  if (/(2[oº°]?|segundo)/.test(clean)) {
    return { slotId: 'comida', courseKey: 'second', forWho };
  }
  if (/(1[oº°]?|primero|comida|almuerzo|mediodia)/.test(clean)) {
    return { slotId: 'comida', courseKey: 'first', forWho };
  }
  return null;
}

function inferDessertKind(name = '') {
  const n = stripAccents(name).toLowerCase();
  if (n.includes('yogur')) return 'yogures';
  if (n.includes('fruta') || n.includes('manzana') || n.includes('platano') || n.includes('naranja') || n.includes('pera') || n.includes('mandarina')) {
    return 'fruta';
  }
  return 'otro';
}

function parseIngredientList(raw = '', frozenHintSet = new Set()) {
  if (!raw || !String(raw).trim()) return [];
  return String(raw)
    .split(/[,+]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      let frozen = /\[(congelado|frozen|❄️|c)\]|❄️/i.test(part);
      let cleaned = part
        .replace(/\[(congelado|frozen|❄️|c)\]/gi, '')
        .replace(/❄️/g, '')
        .trim();

      let qty = '';
      const qtyMatch = cleaned.match(/\(([^)]+)\)\s*$/);
      if (qtyMatch) {
        qty = qtyMatch[1].trim();
        cleaned = cleaned.slice(0, qtyMatch.index).trim();
      }

      if (!frozen && frozenHintSet.size > 0) {
        const norm = stripAccents(cleaned).toLowerCase();
        frozen = Array.from(frozenHintSet).some((f) => norm.includes(f) || f.includes(norm));
      }

      return { name: cleaned, qty, frozen };
    })
    .filter((i) => i.name.length > 0);
}

export function parseImportedMenu(rawInput = '') {
  const text = String(rawInput || '').trim();
  if (!text) {
    return { format: 'empty', meals: [], warnings: ['Pega o carga un menú para analizarlo.'] };
  }

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return parseJsonMenu(text);
    } catch (err) {
      return { format: 'json', meals: [], warnings: [`JSON inválido: ${err.message}`] };
    }
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const firstLine = stripAccents(lines[0]).toLowerCase();
  if (
    firstLine.includes(';') ||
    (firstLine.includes('dia') && (firstLine.includes('plato') || firstLine.includes('turno')))
  ) {
    return parseCsvMenu(lines);
  }

  return parseStructuredTextMenu(lines);
}

function normalizeJsonIngredients(raw) {
  if (typeof raw === 'string') return parseIngredientList(raw);
  if (!Array.isArray(raw)) return [];
  return raw.map((i) =>
    typeof i === 'string'
      ? { name: i, qty: '', frozen: false }
      : {
          name: String(i.name || i.nombre || '').trim(),
          qty: String(i.qty || i.cantidad || '').trim(),
          frozen: Boolean(i.frozen ?? i.congelado),
        }
  );
}

function parseJsonMenu(text) {
  const parsed = JSON.parse(text);
  const meals = [];
  const warnings = [];

  if (!Array.isArray(parsed) && typeof parsed === 'object') {
    const root = parsed.menu && typeof parsed.menu === 'object' ? parsed.menu : parsed;
    Object.entries(root).forEach(([dayKey, slots]) => {
      const dayId = resolveDay(dayKey);
      if (!dayId || !slots || typeof slots !== 'object') return;

      Object.entries(slots).forEach(([slotKey, mealObj]) => {
        if (!mealObj) return;
        const resolved = resolveSlotAndCourse(slotKey);
        if (!resolved) return;

        // Comida multi-curso: { first/primero, second/segundo, dessert/postre }
        if (
          resolved.slotId === 'comida' &&
          typeof mealObj === 'object' &&
          ('first' in mealObj || 'second' in mealObj || 'dessert' in mealObj || 'primero' in mealObj || 'segundo' in mealObj || 'postre' in mealObj)
        ) {
          const f = mealObj.first || mealObj.primero;
          const s = mealObj.second || mealObj.segundo;
          const d = mealObj.dessert || mealObj.postre;
          meals.push({
            dayId,
            slotId: 'comida',
            courseKey: null,
            meal: {
              first: f
                ? {
                    name: typeof f === 'string' ? f : f.name || f.plato || '',
                    notes: f.notes || f.notas || '',
                    ingredients: normalizeJsonIngredients(f.ingredients || f.ingredientes),
                  }
                : null,
              second: s
                ? {
                    name: typeof s === 'string' ? s : s.name || s.plato || '',
                    notes: s.notes || s.notas || '',
                    ingredients: normalizeJsonIngredients(s.ingredients || s.ingredientes),
                  }
                : null,
              dessert: d
                ? typeof d === 'string'
                  ? { kind: inferDessertKind(d), name: d, ingredients: [] }
                  : {
                      kind: d.kind || d.tipo || inferDessertKind(d.name || d.plato || ''),
                      name: d.name || d.plato || 'Fruta de temporada',
                      ingredients: normalizeJsonIngredients(d.ingredients || d.ingredientes),
                    }
                : null,
            },
          });
          return;
        }

        const name = typeof mealObj === 'string' ? mealObj : mealObj.name || mealObj.plato;
        if (!name) return;
        meals.push({
          dayId,
          slotId: resolved.slotId,
          courseKey: resolved.courseKey,
          meal:
            resolved.courseKey === 'dessert'
              ? {
                  kind: mealObj.kind || mealObj.tipo || inferDessertKind(name),
                  name: String(name).trim(),
                  ingredients: normalizeJsonIngredients(mealObj.ingredients || mealObj.ingredientes),
                }
              : {
                  name: String(name).trim(),
                  notes: mealObj.notes || mealObj.notas || '',
                  ingredients: normalizeJsonIngredients(mealObj.ingredients || mealObj.ingredientes),
                },
        });
      });
    });
    return { format: 'JSON', meals, warnings };
  }

  if (Array.isArray(parsed)) {
    parsed.forEach((row, idx) => {
      const dayId = resolveDay(row.dia || row.day || '');
      const resolved = resolveSlotAndCourse(row.turno || row.slot || row.tipo || 'comida 1º');
      const name = String(row.plato || row.name || '').trim();
      if (!dayId || !resolved || !name) {
        warnings.push(`Elemento #${idx + 1} omitido (falta día, turno o plato).`);
        return;
      }
      const ingredients = normalizeJsonIngredients(row.ingredientes || row.ingredients);
      meals.push({
        dayId,
        slotId: resolved.slotId,
        courseKey: resolved.courseKey,
        meal:
          resolved.courseKey === 'dessert'
            ? { kind: row.tipoPostre || inferDessertKind(name), name, ingredients }
            : { name, notes: row.notas || row.notes || '', ingredients },
      });
    });
  }

  return { format: 'JSON', meals, warnings };
}

function parseCsvMenu(lines) {
  const delimiter = lines[0].includes(';') ? ';' : ',';
  const meals = [];
  const warnings = [];

  lines.forEach((line, idx) => {
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (idx === 0 && stripAccents(cols[0]).toLowerCase().includes('dia')) {
      return;
    }
    const dayId = resolveDay(cols[0] || '');
    const resolved = resolveSlotAndCourse(cols[1] || '');
    const dishName = cols[2] || '';
    const ingRaw = cols[3] || '';
    const frozenRaw = cols[4] || '';

    if (!dayId || !resolved || !dishName) {
      warnings.push(`Línea ${idx + 1} ignorada: "${line.slice(0, 48)}"`);
      return;
    }

    const frozenHints = new Set(
      frozenRaw
        .split(/[,|]/)
        .map((s) => stripAccents(s).toLowerCase().trim())
        .filter(Boolean)
    );
    const ingredients = parseIngredientList(ingRaw, frozenHints);

    meals.push({
      dayId,
      slotId: resolved.slotId,
      courseKey: resolved.courseKey,
      meal:
        resolved.courseKey === 'dessert'
          ? { kind: inferDessertKind(dishName), name: dishName, ingredients }
          : { name: dishName, forWho: resolved.forWho || '', notes: cols[5] || '', ingredients },
    });
  });

  return { format: 'CSV', meals, warnings };
}

function parseStructuredTextMenu(lines) {
  const meals = [];
  const warnings = [];
  let currentDay = null;

  lines.forEach((line, idx) => {
    const soloDay = resolveDay(line.replace(/[:\-–—]/g, '').trim());
    if (soloDay && !line.includes(' ')) {
      currentDay = soloDay;
      return;
    }

    const matchFull = line.match(
      /^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\s+((?:comida\s*(?:1[oº°]?|2[oº°]?|primero|segundo|postre)?|almuerzo\s*(?:1[oº°]?|2[oº°]?|postre)?|1[oº°]|2[oº°]|primero|segundo|postre|cena)(?:\s*\([^)]+\))?)\s*[:\-–]\s*(.+)$/i
    );
    const matchSlotOnly = line.match(
      /^((?:comida\s*(?:1[oº°]?|2[oº°]?|primero|segundo|postre)?|1[oº°]|2[oº°]|primero|segundo|postre|cena)(?:\s*\([^)]+\))?)\s*[:\-–]\s*(.+)$/i
    );

    let dayId = null;
    let resolved = null;
    let rest = '';

    if (matchFull) {
      dayId = resolveDay(matchFull[1]);
      resolved = resolveSlotAndCourse(matchFull[2]);
      rest = matchFull[3].trim();
      currentDay = dayId;
    } else if (matchSlotOnly && currentDay) {
      dayId = currentDay;
      resolved = resolveSlotAndCourse(matchSlotOnly[1]);
      rest = matchSlotOnly[2].trim();
    } else {
      warnings.push(`Línea ${idx + 1} no reconocida: "${line.slice(0, 52)}"`);
      return;
    }

    let dishName = rest;
    let ingRaw = '';
    if (rest.includes('|')) {
      const [left, ...right] = rest.split('|');
      dishName = left.trim();
      ingRaw = right.join('|').trim();
    } else if (rest.includes('(') && rest.endsWith(')') && resolved.courseKey !== 'dessert') {
      const openIdx = rest.indexOf('(');
      dishName = rest.slice(0, openIdx).trim();
      ingRaw = rest.slice(openIdx + 1, -1).trim();
    }

    if (!dishName || !resolved) {
      warnings.push(`Línea ${idx + 1} sin nombre de plato.`);
      return;
    }

    const ingredients = parseIngredientList(ingRaw);
    meals.push({
      dayId,
      slotId: resolved.slotId,
      courseKey: resolved.courseKey,
      meal:
        resolved.courseKey === 'dessert'
          ? { kind: inferDessertKind(dishName), name: dishName, ingredients }
          : { name: dishName, forWho: resolved.forWho || '', notes: '', ingredients },
    });
  });

  return { format: 'Texto estructurado', meals, warnings };
}

export const IMPORT_TEMPLATES = {
  texto: `Lunes Comida 1º: Puré de verduras | patatas (3 uds), zanahoria (3 uds), calabacín (2 uds), judías verdes (250 g)
Lunes Comida 2º: Pechuga de pollo a la plancha | pechuga de pollo (400 g) [congelado], limón (1 ud)
Lunes Comida Postre: Fruta (manzanas) | manzanas (4 uds)
Lunes Cena: Merluza al horno | lomos de merluza (4 uds) [congelado], patatas (2 uds)
Martes Comida 1º: Sopa de fideos | caldo de pollo (1 L), fideos (150 g), zanahoria (2 uds)
Martes Comida 2º: Pollo al ajillo | pechuga de pollo (450 g) [congelado], ajo (2 dientes)
Martes Comida Postre: Yogures naturales | yogures naturales (4 uds)`,

  csv: `Dia;Turno;Plato;Ingredientes;Congelados
Lunes;Comida 1º;Lentejas estofadas;lentejas (350 g), zanahoria (2 uds), patatas (2 uds), pimiento verde (1 ud);
Lunes;Comida 2º;Salmón con brócoli;lomos de salmón (4 uds), brócoli (1 ud), limón (1 ud);lomos de salmón
Lunes;Comida Postre;Fruta (plátanos);plátanos (4 uds);
Lunes;Cena;Tortilla de calabacín;huevos (4 uds), calabacín (1 ud), cebolla (1 ud);
Martes;Comida 1º;Sopa de verduras;caldo de pollo (1 L), fideos (150 g), zanahoria (2 uds);
Martes;Comida 2º;Filetes de pollo;pechuga de pollo (450 g), limón (1 ud);pechuga de pollo
Martes;Comida Postre;Yogures naturales;yogures naturales (4 uds);`,

  json: JSON.stringify(
    [
      {
        dia: 'Lunes',
        turno: 'Comida 1º',
        plato: 'Garbanzos con espinacas',
        ingredientes: [
          { nombre: 'Garbanzos cocidos', cantidad: '2 botes', congelado: false },
          { nombre: 'Espinacas', cantidad: '300 g', congelado: true },
        ],
      },
      {
        dia: 'Lunes',
        turno: 'Comida 2º',
        plato: 'Merluza en salsa verde',
        ingredientes: [
          { nombre: 'Lomos de merluza', cantidad: '4 uds', congelado: true },
          { nombre: 'Guisantes', cantidad: '200 g', congelado: true },
        ],
      },
      {
        dia: 'Lunes',
        turno: 'Comida Postre',
        plato: 'Yogures naturales',
        ingredientes: [{ nombre: 'Yogures naturales', cantidad: '4 uds', congelado: false }],
      },
    ],
    null,
    2
  ),
};
