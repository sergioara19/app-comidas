import { findBestStockMatch, parseQuantityText, stripAccents } from './normalizer.js';

const CATEGORY_TO_LOCATION = [
  { pattern: /congelad|helad|hielo|frozen/i, location: 'congelador' },
  {
    pattern: /fruta|verdura|hortaliza|carne|pollo|pescad|marisco|lacteo|leche|queso|yogur|embutido|charcut|fiambre|fresco|refrigerad|huevo/i,
    location: 'nevera',
  },
  {
    pattern: /despensa|conserva|pasta|arroz|legumbre|panader|cereal|aceite|salsa|especia|bebida|limpieza|hogar|higiene|droguer|bebe|mascota|seco/i,
    location: 'despensa',
  },
];

const KEYWORD_TO_LOCATION = [
  {
    pattern: /congelad|helad|hielo|croqueta|nugget|merluza|salmon|langostino|gamba|guisante|espinaca.*cong|san jacobo|empanadilla/i,
    location: 'congelador',
  },
  {
    pattern: /leche|yogur|queso|mantequilla|nata|kefir|huevo|pollo|pechuga|pavo|jamon|chorizo|lomo|ternera|cerdo|carne|salchicha|tomate(?! frito)|lechuga|zanahoria|calabacin|brocoli|aguacate|pimiento|judia|pepino|espinaca|champinon|manzana|platano|naranja|pera|fresa|uva|kiwi|mandarina|limon|fruta|mozzarella|masa de pizza|tofu|hummus/i,
    location: 'nevera',
  },
  {
    pattern: /arroz|pasta|macarron|espagueti|fideo|lenteja|garbanzo|alubia|caldo|aceite|vinagre|sal|azucar|harina|cafe|cacao|galleta|cereal|pan|tostada|tomate frito|atun|conserva|lata|bote|papel|detergente|servilleta|patata|cebolla|ajo|agua|zumo|vino|cerveza|fruto seco|nuez|almendra/i,
    location: 'despensa',
  },
];

const IGNORE_LINE_PATTERNS = [
  /^https?:\/\//i,
  /listonic\.com/i,
  /^enviado desde/i,
  /^compartido desde/i,
  /^lista de la compra\b/i,
  /^mi lista\b/i,
  /^[-_=*•]{3,}$/,
];

function inferLocationFromText(text, fallback = 'nevera') {
  const clean = stripAccents(text).toLowerCase();
  for (const rule of KEYWORD_TO_LOCATION) {
    if (rule.pattern.test(clean)) return rule.location;
  }
  return fallback;
}

function detectCategoryHeader(line) {
  const clean = stripAccents(line).toLowerCase().trim();
  // Cabeceras típicas de Listonic: "Frutas y verduras:", "--- Lácteos ---", "CONGELADOS"
  const isHeadingShape =
    line.endsWith(':') ||
    (/^[-–—*#]+\s*.+\s*[-–—*#]+$/.test(line)) ||
    (line === line.toUpperCase() && line.length >= 4 && line.length <= 32 && !/\d/.test(line));

  if (!isHeadingShape) return null;

  for (const rule of CATEGORY_TO_LOCATION) {
    if (rule.pattern.test(clean)) return rule.location;
  }
  return 'unknown_header';
}

function splitNameAndQuantity(rawText) {
  let text = rawText.trim();

  // 1. Paréntesis final: "Caldo de pollo (1 L)"
  const parenMatch = text.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const parsed = parseQuantityText(parenMatch[2]);
    return { name: parenMatch[1].trim(), qty: parsed.num || 1, unit: parsed.unit || 'uds' };
  }

  // 2. Separador explícito " - ", ", ", ": " seguido de número: "Leche - 2 L", "Huevos, 12 uds"
  const sepMatch = text.match(/^(.+?)\s*(?:-|,|:|x)\s*(\d+(?:[.,]\d+)?\s*[a-zA-ZáéíóúñÁÉÍÓÚÑ.]*)\s*$/i);
  if (sepMatch) {
    const parsed = parseQuantityText(sepMatch[2]);
    return { name: sepMatch[1].trim(), qty: parsed.num || 1, unit: parsed.unit || 'uds' };
  }

  // 3. Cantidad al principio: "2 L Leche", "500 g Pechuga de pollo", "4x Yogures", "3 manzanas"
  const leadUnitMatch = text.match(
    /^(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|uds?|unidades?|packs?|botes?|bolsas?|latas?|bandejas?|cajas?|docenas?|tuppers?|x)\s+(?:de\s+)?(.+)$/i
  );
  if (leadUnitMatch) {
    const num = parseFloat(leadUnitMatch[1].replace(',', '.'));
    const unit = leadUnitMatch[2].toLowerCase() === 'x' ? 'uds' : leadUnitMatch[2];
    return { name: leadUnitMatch[3].trim(), qty: Number.isFinite(num) ? num : 1, unit };
  }

  const leadNumMatch = text.match(/^(\d+(?:[.,]\d+)?)\s+([a-zA-ZáéíóúñÁÉÍÓÚÑ].+)$/);
  if (leadNumMatch) {
    const num = parseFloat(leadNumMatch[1].replace(',', '.'));
    return { name: leadNumMatch[2].trim(), qty: Number.isFinite(num) ? num : 1, unit: 'uds' };
  }

  // 4. Cantidad al final sin separador: "Tomates 500 g", "Leche 2 L"
  const trailUnitMatch = text.match(
    /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|uds?|unidades?|packs?|botes?|bolsas?|latas?|bandejas?|cajas?|tuppers?)$/i
  );
  if (trailUnitMatch) {
    const num = parseFloat(trailUnitMatch[2].replace(',', '.'));
    return { name: trailUnitMatch[1].trim(), qty: Number.isFinite(num) ? num : 1, unit: trailUnitMatch[3] };
  }

  return { name: text, qty: 1, unit: 'ud' };
}

function capitalizeFirst(str = '') {
  const s = str.trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/**
 * Analiza texto pegado o compartido desde Listonic y devuelve artículos listos
 * para revisar y guardar en stock + historial semanal.
 */
export function parseListonicText(rawText = '', inventory = []) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let activeCategoryLocation = null;
  const rawItems = [];
  let hasExplicitBoughtMarkers = false;

  lines.forEach((originalLine) => {
    if (IGNORE_LINE_PATTERNS.some((re) => re.test(originalLine))) return;

    const catLoc = detectCategoryHeader(originalLine);
    if (catLoc) {
      if (catLoc !== 'unknown_header') activeCategoryLocation = catLoc;
      return;
    }

    let line = originalLine;
    let markedBought = null; // true | false | null

    // Detectar marcas de comprado / pendiente típicas de Listonic y notas
    if (/^(\[x\]|✓|✔|☑|✅)/i.test(line)) {
      markedBought = true;
      hasExplicitBoughtMarkers = true;
      line = line.replace(/^(\[x\]|✓|✔|☑|✅)\s*/i, '');
    } else if (/^(\[\s*\]|☐|○|⬜)/.test(line)) {
      markedBought = false;
      line = line.replace(/^(\[\s*\]|☐|○|⬜)\s*/, '');
    } else {
      // Quitar viñetas o numeración simple ("- ", "• ", "* ", "1. ")
      line = line.replace(/^(?:[-•*·]|\d+[.)])\s+/, '');
    }

    // Quitar emojis decorativos iniciales si los hubiera
    line = line.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/u, '').trim();
    if (!line || line.length < 2) return;

    const { name, qty, unit } = splitNameAndQuantity(line);
    const cleanName = capitalizeFirst(name);
    if (!cleanName || cleanName.length < 2) return;

    const existingStock = findBestStockMatch(cleanName, inventory);
    const location = existingStock
      ? existingStock.location
      : activeCategoryLocation || inferLocationFromText(cleanName, 'nevera');

    rawItems.push({
      name: existingStock ? existingStock.name : cleanName,
      rawName: cleanName,
      qty: Math.max(0.1, Number(qty) || 1),
      unit: unit || (existingStock ? existingStock.unit : 'ud'),
      location,
      existingStockId: existingStock ? existingStock.id : null,
      existingQtyLabel: existingStock ? `${existingStock.qty} ${existingStock.unit}` : null,
      markedBought,
    });
  });

  // Si la lista mezcla marcados [x] y sin marcar [ ], preseleccionamos los marcados como comprados.
  // Si es una lista plana sin marcas, preseleccionamos todos.
  const items = rawItems.map((item, idx) => ({
    ...item,
    tempId: `li_${idx}`,
    selected: hasExplicitBoughtMarkers ? item.markedBought === true : true,
  }));

  return {
    items,
    hasExplicitBoughtMarkers,
  };
}

export const LISTONIC_SAMPLE_TEXT = `Frutas y verduras:
- Brócoli (1 ud)
- Lechuga (1 bolsa)
- Aguacate (2 uds)
- Manzanas (6 uds)

Carnes y congelados:
- Pechuga de pollo (500 g)
- Lomos de merluza (4 uds)

Despensa:
- Caldo de pollo (2 L)
- Tomate frito (2 botes)
- Leche (2 L)`;
