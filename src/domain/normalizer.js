/**
 * Normalización de ingredientes en español y análisis de cantidades.
 * Permite cruzar con fiabilidad ingredientes del menú, recetas y stock.
 */

const STOP_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'al', 'a', 'fresco', 'fresca', 'frescos', 'frescas', 'casero', 'casera', 'caseras', 'caseros']);

export function stripAccents(text = '') {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function singularizeWord(word) {
  if (word.length <= 3) return word;
  if (word.endsWith('ces')) return word.slice(0, -3) + 'z';
  if (word.endsWith('es') && !word.endsWith('tes') && !word.endsWith('les') && !word.endsWith('nes') && word.length > 4) {
    // ej. tomates -> tomate, judias -> judia, limones -> limon
  }
  if (word.endsWith('ones')) return word.slice(0, -2); // limones -> limon
  if (word.endsWith('ines')) return word.slice(0, -2); // calabacines -> calabacin
  if (word.endsWith('es') && (word.endsWith('res') || word.endsWith('les') || word.endsWith('nes') || word.endsWith('ses'))) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

export function normalizeName(name = '') {
  const clean = stripAccents(name)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';

  return clean
    .split(' ')
    .map((w) => singularizeWord(w))
    .join(' ');
}

export function extractCoreTokens(name = '') {
  return normalizeName(name)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/**
 * Comprueba si dos nombres de ingrediente representan el mismo alimento.
 * Ej.: "Patatas" == "Patata", "Caldo de pollo" == "Caldo", "Lomos de merluza" == "Merluza"
 */
export function ingredientsMatch(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;

  const ta = extractCoreTokens(a);
  const tb = extractCoreTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;

  const setA = new Set(ta);
  const setB = new Set(tb);
  const common = ta.filter((t) => setB.has(t));
  const minLen = Math.min(setA.size, setB.size);

  // Si todos los tokens principales del más corto están en el más largo (ej. "pollo" en "pechuga pollo")
  // Evitar falsos positivos genéricos con "aceite", "queso", "pan" si el otro tiene especificidad distinta
  if (common.length === minLen && minLen >= 1) {
    if (minLen === 1 && ['queso', 'aceite', 'salsa', 'pan', 'carne', 'pescado'].includes(common[0])) {
      return na === nb;
    }
    return true;
  }
  return false;
}

/**
 * Encuentra el mejor artículo en el inventario que coincida con un ingrediente.
 */
export function findBestStockMatch(ingredientName, inventory = []) {
  const norm = normalizeName(ingredientName);
  if (!norm) return null;

  // 1. Coincidencia exacta normalizada
  const exact = inventory.find((item) => normalizeName(item.name) === norm);
  if (exact) return exact;

  // 2. Inclusión directa
  const included = inventory.find((item) => {
    const itemNorm = normalizeName(item.name);
    return itemNorm && (itemNorm.includes(norm) || norm.includes(itemNorm));
  });
  if (included) return included;

  // 3. Tokens compartidos
  return inventory.find((item) => ingredientsMatch(ingredientName, item.name)) || null;
}

/**
 * Parsea una cantidad textual ("2 uds", "400 g", "1,5 L", "1 bote") en estructura manipulable.
 */
export function parseQuantityText(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return { num: 1, unit: 'ud', raw: '' };

  const match = raw.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!match) return { num: 1, unit: raw, raw };

  const num = parseFloat(match[1].replace(',', '.'));
  const unit = (match[2] || 'uds').trim();
  return {
    num: Number.isFinite(num) ? num : 1,
    unit,
    raw,
  };
}

/**
 * Normaliza cantidades a una escala comparable cuando las unidades son compatibles (g/kg, ml/L).
 */
export function convertToBaseUnit(num, unit = '') {
  const u = stripAccents(unit).toLowerCase().trim();
  if (u === 'kg' || u === 'kilo' || u === 'kilos') return { value: num * 1000, dim: 'weight' };
  if (u === 'g' || u === 'gr' || u === 'gramo' || u === 'gramos') return { value: num, dim: 'weight' };
  if (u === 'l' || u === 'litro' || u === 'litros') return { value: num * 1000, dim: 'volume' };
  if (u === 'ml') return { value: num, dim: 'volume' };
  return { value: num, dim: 'count' };
}

export function formatNumber(num) {
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

export function formatQuantity(num, unit = '') {
  const n = formatNumber(num);
  return unit ? `${n} ${unit}`.trim() : n;
}

export const INGREDIENT_UNITS = [
  'uds',
  'g',
  'kg',
  'ml',
  'L',
  'paquetes',
  'cajas',
  'botes',
  'latas',
  'bolsas',
  'packs',
  'dientes',
  'rebanadas',
  'lonchas',
  'cucharadas',
  'al gusto',
];

const UNIT_ALIASES = {
  ud: 'uds',
  uds: 'uds',
  unidad: 'uds',
  unidades: 'uds',
  g: 'g',
  gr: 'g',
  gramo: 'g',
  gramos: 'g',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  ml: 'ml',
  l: 'L',
  litro: 'L',
  litros: 'L',
  paquete: 'paquetes',
  paquetes: 'paquetes',
  caja: 'cajas',
  cajas: 'cajas',
  bote: 'botes',
  botes: 'botes',
  lata: 'latas',
  latas: 'latas',
  bolsa: 'bolsas',
  bolsas: 'bolsas',
  pack: 'packs',
  packs: 'packs',
  diente: 'dientes',
  dientes: 'dientes',
  rebanada: 'rebanadas',
  rebanadas: 'rebanadas',
  loncha: 'lonchas',
  lonchas: 'lonchas',
  cda: 'cucharadas',
  cdas: 'cucharadas',
  cucharada: 'cucharadas',
  cucharadas: 'cucharadas',
  'al gusto': 'al gusto',
};

const SINGULAR_UNIT_MAP = {
  uds: 'ud',
  paquetes: 'paquete',
  cajas: 'caja',
  botes: 'bote',
  latas: 'lata',
  bolsas: 'bolsa',
  packs: 'pack',
  dientes: 'diente',
  rebanadas: 'rebanada',
  lonchas: 'loncha',
  cucharadas: 'cucharada',
};

export function normalizeUnitChoice(rawUnit = '') {
  const trimmed = String(rawUnit || '').trim();
  if (!trimmed) return 'uds';
  const key = stripAccents(trimmed).toLowerCase();
  return UNIT_ALIASES[key] || trimmed;
}

export function getSmartUnitStep(unit = '', currentNum = 0) {
  const norm = normalizeUnitChoice(unit);
  if (norm === 'ml') return currentNum > 0 && currentNum <= 50 ? 10 : 50;
  if (norm === 'g') return currentNum > 0 && currentNum <= 50 ? 10 : 50;
  if (norm === 'kg' || norm === 'L') return 0.5;
  return 1;
}

export function parseIngredientQtyParts(qtyText = '', fallbackUnit = 'uds') {
  const raw = String(qtyText || '').trim();
  if (!raw) {
    return { num: 1, unit: normalizeUnitChoice(fallbackUnit) };
  }
  if (/^al gusto$/i.test(raw)) {
    return { num: 1, unit: 'al gusto' };
  }
  const parsed = parseQuantityText(raw);
  const hasLeadingNumber = /^\d/.test(raw);
  if (!hasLeadingNumber) {
    return { num: 1, unit: normalizeUnitChoice(raw) };
  }
  return {
    num: parsed.num > 0 ? parsed.num : 1,
    unit: normalizeUnitChoice(parsed.unit || fallbackUnit),
  };
}

export function formatIngredientQtyParts(num, unit = 'uds') {
  const normUnit = normalizeUnitChoice(unit);
  if (normUnit === 'al gusto') return 'al gusto';
  const cleanNum = Number.isFinite(Number(num)) && Number(num) > 0 ? Math.round(Number(num) * 100) / 100 : 1;
  const displayUnit = cleanNum === 1 && SINGULAR_UNIT_MAP[normUnit] ? SINGULAR_UNIT_MAP[normUnit] : normUnit;
  return `${formatNumber(cleanNum)} ${displayUnit}`.trim();
}
