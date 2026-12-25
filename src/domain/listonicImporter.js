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
    pattern: /arroz|pasta|macarron|espagueti|fideo|lenteja|garbanzo|alubia|caldo|aceite|vinagre|sal|azucar|harina|cafe|cacao|galleta|cereal|pan|tostada|tomate frito|atun|conserva|lata|bote|papel|detergente|suavizante|lavavajillas|fairy|lejia|fregasuelos|limpiacristales|estropajo|bayeta|basura|servilleta|champu|gel|jabon|dentifrico|pasta de dientes|cepillo|desodorante|panal|toallita|aluminio|film|pila|patata|cebolla|ajo|agua|zumo|vino|cerveza|fruto seco|nuez|almendra/i,
    location: 'despensa',
  },
];

const IGNORE_LINE_PATTERNS = [
  /^https?:\/\//i,
  /listonic\.com/i,
  /^enviado desde/i,
  /^compartido desde/i,
  /^descarga listonic/i,
  /^lista de la compra\s*:?$/i,
  /^mi lista(?:\s+de la compra)?\s*:?$/i,
  /^[-_=*•]{3,}$/,
];

const BOUGHT_SECTION_RE = /^(?:comprad[oa]s?|en el carrito|tachad[oa]s?|ya comprad[oa]s?|completad[oa]s?|bought|checked|in cart|purchased)\s*:?$/i;
const PENDING_SECTION_RE = /^(?:por comprar|pendientes?|falta|faltantes?|para comprar|to buy|needed)\s*:?$/i;

export function inferLocationFromText(text, fallback = 'nevera') {
  const clean = stripAccents(text).toLowerCase();
  for (const rule of KEYWORD_TO_LOCATION) {
    if (rule.pattern.test(clean)) return rule.location;
  }
  return fallback;
}

function detectCategoryHeader(line) {
  const clean = stripAccents(line).toLowerCase().trim();
  const isHeadingShape =
    line.endsWith(':') ||
    /^[-–—*#]+\s*.+\s*[-–—*#]+$/.test(line) ||
    (line === line.toUpperCase() && line.length >= 4 && line.length <= 32 && !/\d/.test(line));

  if (!isHeadingShape) return null;

  for (const rule of CATEGORY_TO_LOCATION) {
    if (rule.pattern.test(clean)) return rule.location;
  }
  return 'unknown_header';
}

function splitNameAndQuantity(rawText) {
  const text = rawText.trim();

  // 1. Paréntesis final: "Caldo de pollo (1 L)"
  const parenMatch = text.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const parsed = parseQuantityText(parenMatch[2]);
    return { name: parenMatch[1].trim(), qty: parsed.num || 1, unit: parsed.unit || 'uds', hasExplicitQty: true };
  }

  // 2. Separador explícito " - ", ", ", ": " seguido de número: "Leche - 2 L", "Huevos, 12 uds"
  const sepMatch = text.match(/^(.+?)\s*(?:-|,|:|x)\s*(\d+(?:[.,]\d+)?\s*[a-zA-ZáéíóúñÁÉÍÓÚÑ.]*)\s*$/i);
  if (sepMatch) {
    const parsed = parseQuantityText(sepMatch[2]);
    return { name: sepMatch[1].trim(), qty: parsed.num || 1, unit: parsed.unit || 'uds', hasExplicitQty: true };
  }

  // 3. Cantidad al principio: "2 L Leche", "4 paquetes galletas", "500 g Pechuga de pollo"
  const leadUnitMatch = text.match(
    /^(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|uds?|unidades?|paquetes?|paq\.?|packs?|botes?|bolsas?|latas?|bandejas?|cajas?|docenas?|tuppers?|x)\s+(?:de\s+)?(.+)$/i
  );
  if (leadUnitMatch) {
    const num = parseFloat(leadUnitMatch[1].replace(',', '.'));
    const unit = leadUnitMatch[2].toLowerCase() === 'x' ? 'uds' : leadUnitMatch[2];
    return { name: leadUnitMatch[3].trim(), qty: Number.isFinite(num) ? num : 1, unit, hasExplicitQty: true };
  }

  const leadNumMatch = text.match(/^(\d+(?:[.,]\d+)?)\s+([a-zA-ZáéíóúñÁÉÍÓÚÑ].+)$/);
  if (leadNumMatch) {
    const num = parseFloat(leadNumMatch[1].replace(',', '.'));
    return { name: leadNumMatch[2].trim(), qty: Number.isFinite(num) ? num : 1, unit: 'uds', hasExplicitQty: true };
  }

  // 4. Cantidad al final sin separador: "Tomates 500 g", "Galletas 4 paquetes", "Leche 2 L"
  const trailUnitMatch = text.match(
    /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|uds?|unidades?|paquetes?|paq\.?|packs?|botes?|bolsas?|latas?|bandejas?|cajas?|tuppers?)$/i
  );
  if (trailUnitMatch) {
    const num = parseFloat(trailUnitMatch[2].replace(',', '.'));
    return {
      name: trailUnitMatch[1].trim(),
      qty: Number.isFinite(num) ? num : 1,
      unit: trailUnitMatch[3],
      hasExplicitQty: true,
    };
  }

  return { name: text, qty: 1, unit: 'ud', hasExplicitQty: false };
}

function capitalizeFirst(str = '') {
  const s = str.trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/**
 * Analiza texto pegado o compartido desde Listonic distinguiendo entre:
 *  - Artículos NO marcados (pendientes por comprar): isBought = false
 *  - Artículos marcados / tachados / en sección "Comprados:": isBought = true
 */
export function parseListonicText(rawText = '', inventory = []) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let activeCategoryLocation = null;
  let inBoughtSection = false;
  let hasExplicitMarks = false;
  let onlyLinkShared = false;

  const nonEmptyUrls = lines.filter((l) => /^https?:\/\//i.test(l) || /listonic\.com/i.test(l));
  const rawItems = [];

  lines.forEach((originalLine) => {
    const cleanNoAccents = stripAccents(originalLine).replace(/^[-–—*#]+\s*|\s*[-–—*#]+$/g, '').trim();

    if (BOUGHT_SECTION_RE.test(cleanNoAccents)) {
      inBoughtSection = true;
      hasExplicitMarks = true;
      return;
    }
    if (PENDING_SECTION_RE.test(cleanNoAccents)) {
      inBoughtSection = false;
      return;
    }

    if (IGNORE_LINE_PATTERNS.some((re) => re.test(originalLine))) return;

    const catLoc = detectCategoryHeader(originalLine);
    if (catLoc) {
      if (catLoc !== 'unknown_header') activeCategoryLocation = catLoc;
      return;
    }

    let line = originalLine;
    let isBought = inBoughtSection;

    // Detectar marcas explícitas de comprado / tachado vs sin marcar
    if (/^(\[x\]|✓|✔|☑|✅|✗|✘)/i.test(line) || /^~~.+~~$/.test(line) || /^~.+~$/.test(line)) {
      isBought = true;
      hasExplicitMarks = true;
      line = line
        .replace(/^(\[x\]|✓|✔|☑|✅|✗|✘)\s*/i, '')
        .replace(/^~+|~+$/g, '');
    } else if (/^(\[\s*\]|☐|○|⬜|⭕)/.test(line)) {
      isBought = false;
      hasExplicitMarks = true;
      line = line.replace(/^(\[\s*\]|☐|○|⬜|⭕)\s*/, '');
    } else {
      line = line.replace(/^(?:[-•*·]|\d+[.)])\s+/, '');
    }

    // Detectar sufijo "(comprado)" / "✓" al final
    if (/\s*(?:✓|✔|✅|\(comprad[oa]\))$/i.test(line)) {
      isBought = true;
      hasExplicitMarks = true;
      line = line.replace(/\s*(?:✓|✔|✅|\(comprad[oa]\))$/i, '');
    }

    // Quitar emojis decorativos iniciales
    line = line.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/u, '').trim();
    if (!line || line.length < 2) return;

    const { name, qty, unit, hasExplicitQty } = splitNameAndQuantity(line);
    const cleanName = capitalizeFirst(name);
    if (!cleanName || cleanName.length < 2) return;

    const existingStock = findBestStockMatch(cleanName, inventory);
    const location = existingStock
      ? existingStock.location
      : activeCategoryLocation || inferLocationFromText(cleanName, 'nevera');

    rawItems.push({
      tempId: `li_${rawItems.length}`,
      name: existingStock ? existingStock.name : cleanName,
      rawName: cleanName,
      qty: Math.max(0.1, Number(qty) || 1),
      unit: hasExplicitQty ? unit : existingStock ? existingStock.unit : 'ud',
      location,
      existingStockId: existingStock ? existingStock.id : null,
      existingQtyLabel: existingStock ? `${existingStock.qty} ${existingStock.unit}` : null,
      isBought,
      selected: !isBought, // Por defecto seleccionamos los NO marcados (los que faltan por comprar)
    });
  });

  if (rawItems.length === 0 && nonEmptyUrls.length > 0) {
    onlyLinkShared = true;
  }

  return {
    items: rawItems,
    hasExplicitMarks,
    pendingCount: rawItems.filter((i) => !i.isBought).length,
    boughtCount: rawItems.filter((i) => i.isBought).length,
    onlyLinkShared,
  };
}

/**
 * Aplica la selección inteligente según el destino elegido:
 * - 'shopping': selecciona SOLO los NO marcados (los que hay que comprar)
 * - 'stock': selecciona los marcados como comprados (o todos si no había marcas)
 */
export function applySelectionForTarget(items = [], targetMode = 'shopping', hasExplicitMarks = false) {
  return items.map((item) => {
    if (targetMode === 'shopping') {
      return { ...item, selected: !item.isBought };
    }
    return { ...item, selected: hasExplicitMarks ? item.isBought : true };
  });
}

export const LISTONIC_SAMPLE_TEXT = `Frutas y verduras:
[ ] Brócoli (1 ud)
[ ] Lechuga (1 bolsa)
[ ] Aguacate (2 uds)
[x] Manzanas (6 uds)

Despensa:
[ ] Caldo de pollo (2 L)
[ ] Tomate frito (2 botes)
[x] Leche (2 L)

Comprados:
- Pechuga de pollo (500 g)`;
