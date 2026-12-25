import { findBestStockMatch, normalizeUnitChoice, stripAccents } from '../domain/normalizer.js';

const GEMINI_KEY_STORAGE = 'mesaviva_gemini_api_key_v1';
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const ZXING_CDN_URL = 'https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm';

let cachedZxing = null;

// -------------------- CONFIGURACIÓN CLAVE GEMINI (LOCAL EN EL MÓVIL) --------------------

export function getGeminiApiKey() {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setGeminiApiKey(key = '') {
  try {
    const clean = String(key || '').trim();
    if (!clean) localStorage.removeItem(GEMINI_KEY_STORAGE);
    else localStorage.setItem(GEMINI_KEY_STORAGE, clean);
  } catch {
    /* ignore storage errors */
  }
}

export function isGeminiConfigured() {
  return getGeminiApiKey().length >= 15;
}

// -------------------- INFERENCIA DE UBICACIÓN Y CANTIDADES --------------------

export function inferScanLocation(name = '', categoriesTags = [], fallback = 'despensa') {
  const catJoined = (categoriesTags || []).join(' ').toLowerCase();
  const cleanName = stripAccents(name).toLowerCase();

  if (
    /frozen|ice-cream|congelad|helad|ultracon/.test(catJoined) ||
    /congelad|helad|hielo|croqueta|nugget|merluza|salmon|langostino|gamba|guisante.*cong|empanadilla/.test(cleanName)
  ) {
    return 'congelador';
  }

  if (
    /dairies|yogurt|cheese|milk|meat|poultry|fish|seafood|fresh-fruit|fresh-vegetable|egg|charcuter|refrigerated/.test(
      catJoined
    ) ||
    /leche fresca|yogur|queso|mantequilla|nata|kefir|huevo|pollo|pechuga|pavo|jamon|chorizo|lomo|ternera|cerdo|carne|salchicha|tomate(?! frito)|lechuga|zanahoria|calabacin|brocoli|aguacate|pimiento|judia|pepino|espinaca|champinon|manzana|platano|naranja|pera|fresa|uva|kiwi|mandarina|limon|mozzarella|masa de pizza|hummus|natilla|flan/.test(
      cleanName
    )
  ) {
    return 'nevera';
  }

  if (
    /beverage|water|biscuit|cookie|cereal|pasta|rice|legume|canned|oil|sauce|coffee|snack|clean|detergent|hygiene|paper|soap/.test(
      catJoined
    ) ||
    /agua|galleta|arroz|pasta|macarron|espagueti|fideo|lenteja|garbanzo|alubia|caldo|aceite|vinagre|sal|azucar|harina|cafe|cacao|cereal|pan|tomate frito|atun|conserva|papel|detergente|suavizante|lavavajillas|lejia|fregasuelos|champu|gel|jabon|dentifrico|patata|cebolla|ajo|zumo|vino|cerveza/.test(
      cleanName
    )
  ) {
    return 'despensa';
  }

  return fallback;
}

/**
 * Parsea cadenas habituales de envases españoles de Open Food Facts:
 * - "8 L" -> { qty: 8, unit: 'L' }
 * - "6 x 1,5 L" -> { qty: 9, unit: 'L' }
 * - "4 x 125 g" (yogures / natillas / packs) -> { qty: 4, unit: 'uds' } si es lácteo/individual, o { qty: 500, unit: 'g' }
 * - "4 paquetes" / "4 packs" -> { qty: 4, unit: 'paquetes' }
 * - "500 g" -> { qty: 500, unit: 'g' }
 */
export function parsePackagingQuantity(quantityStr = '', productQty = null, productQtyUnit = '', name = '') {
  const raw = String(quantityStr || '').trim();
  const cleanName = stripAccents(name).toLowerCase();
  const isCountablePack = /yogur|natilla|flan|cuajada|petit|danonino|actimel|huevo|galleta|lata|atun|brik|botellin|zumo|batido/.test(
    cleanName
  );

  // 1. Formato multipack "4 x 125 g", "6 x 1 L", "4 x 140 g"
  const multi = raw.match(/(\d+)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|l|uds?|unidades?|paquetes?)?/i);
  if (multi) {
    const count = parseInt(multi[1], 10);
    const eachVal = parseFloat(multi[2].replace(',', '.'));
    const eachUnit = (multi[3] || '').toLowerCase();

    if (/galleta/.test(cleanName) && count >= 2 && count <= 12) {
      return { qty: count, unit: 'paquetes' };
    }
    if (isCountablePack && count >= 2 && count <= 24 && (eachUnit === 'g' || eachUnit === 'gr' || eachUnit === 'ml' || eachUnit === 'cl')) {
      return { qty: count, unit: 'uds' };
    }
    if (eachUnit === 'l') {
      return { qty: Math.round(count * eachVal * 100) / 100, unit: 'L' };
    }
    if (eachUnit === 'ml') {
      const totalMl = count * eachVal;
      return totalMl >= 1000
        ? { qty: Math.round((totalMl / 1000) * 100) / 100, unit: 'L' }
        : { qty: Math.round(totalMl), unit: 'ml' };
    }
    if (eachUnit === 'cl') {
      const totalMl = count * eachVal * 10;
      return totalMl >= 1000
        ? { qty: Math.round((totalMl / 1000) * 100) / 100, unit: 'L' }
        : { qty: Math.round(totalMl), unit: 'ml' };
    }
    if (eachUnit === 'kg') {
      return { qty: Math.round(count * eachVal * 100) / 100, unit: 'kg' };
    }
    if (eachUnit === 'g' || eachUnit === 'gr') {
      const totalG = count * eachVal;
      return totalG >= 1000
        ? { qty: Math.round((totalG / 1000) * 100) / 100, unit: 'kg' }
        : { qty: Math.round(totalG), unit: 'g' };
    }
    return { qty: count, unit: 'uds' };
  }

  // 2. Formato explícito en texto "8 L", "500 g", "4 paquetes", "12 uds", "1,5 kg", "75 cl"
  const single = raw.match(
    /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|cl|uds?|unidades?|paquetes?|cajas?|botes?|latas?|bolsas?|packs?)\b/i
  );
  if (single) {
    let val = parseFloat(single[1].replace(',', '.'));
    let unit = single[2].toLowerCase();
    if (unit === 'cl') {
      val = val * 10;
      unit = 'ml';
    }
    if (unit === 'ml' && val >= 1000) {
      return { qty: Math.round((val / 1000) * 100) / 100, unit: 'L' };
    }
    return {
      qty: Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 1,
      unit: normalizeUnitChoice(unit),
    };
  }

  // 3. Campos numéricos directos de Open Food Facts
  const numFallback = Number(productQty);
  if (Number.isFinite(numFallback) && numFallback > 0) {
    const u = String(productQtyUnit || 'g').toLowerCase();
    if (u === 'ml' && numFallback >= 1000) {
      return { qty: Math.round((numFallback / 1000) * 100) / 100, unit: 'L' };
    }
    return {
      qty: Math.round(numFallback * 100) / 100,
      unit: normalizeUnitChoice(u || 'uds'),
    };
  }

  return { qty: 1, unit: 'uds' };
}

// -------------------- CONSULTA DE CÓDIGO DE BARRAS (MEMORIA -> OFF -> OPF) --------------------

async function fetchOpenFactsProduct(baseUrl, code) {
  const url = `${baseUrl}/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_es,generic_name_es,brands,quantity,product_quantity,product_quantity_unit,categories_tags`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.status !== 1 || !data.product) return null;
    const p = data.product;
    const rawName = (p.product_name_es || p.product_name || p.generic_name_es || '').trim();
    if (!rawName) return null;
    const primaryBrand = String(p.brands || '')
      .split(',')[0]
      .trim();
    return {
      rawName,
      brand: primaryBrand,
      quantity: p.quantity || '',
      productQty: p.product_quantity,
      productQtyUnit: p.product_quantity_unit || '',
      categoriesTags: Array.isArray(p.categories_tags) ? p.categories_tags : [],
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function lookupBarcodeProduct(rawCode, store) {
  const code = String(rawCode || '').replace(/[^\d]/g, '').trim();
  if (code.length < 7 || code.length > 14) {
    return {
      found: false,
      invalid: true,
      code,
      source: 'invalid',
      message: 'El código de barras debe tener entre 7 y 14 dígitos.',
    };
  }

  const inventory = store.getState().inventory || [];

  // 1. Memoria local aprendida (instantánea y 100% offline)
  const learned = store.getLearnedBarcode(code);
  if (learned) {
    const stockMatch = findBestStockMatch(learned.name, inventory);
    return {
      found: true,
      code,
      source: 'memoria',
      sourceLabel: 'Memoria local',
      item: {
        name: learned.name,
        qty: learned.qty || 1,
        unit: learned.unit || 'uds',
        location: learned.location || stockMatch?.location || 'despensa',
        barcode: code,
        stockMatchName: stockMatch ? stockMatch.name : null,
      },
    };
  }

  // 2. Open Food Facts (alimentación)
  let remote = await fetchOpenFactsProduct('https://world.openfoodfacts.org', code);
  let source = 'off';
  let sourceLabel = 'Open Food Facts';
  let defaultLoc = 'despensa';

  // 3. Open Products Facts (hogar, limpieza, higiene)
  if (!remote) {
    remote = await fetchOpenFactsProduct('https://world.openproductsfacts.org', code);
    source = 'opf';
    sourceLabel = 'Open Products Facts';
    defaultLoc = 'despensa';
  }

  if (remote) {
    const nameWithBrand =
      remote.brand && !stripAccents(remote.rawName).toLowerCase().includes(stripAccents(remote.brand).toLowerCase())
        ? `${remote.rawName} (${remote.brand})`
        : remote.rawName;

    const parsedQty = parsePackagingQuantity(
      remote.quantity,
      remote.productQty,
      remote.productQtyUnit,
      remote.rawName
    );
    const stockMatch = findBestStockMatch(remote.rawName, inventory);
    const location = stockMatch
      ? stockMatch.location
      : inferScanLocation(remote.rawName, remote.categoriesTags, defaultLoc);

    return {
      found: true,
      code,
      source,
      sourceLabel,
      rawQuantity: remote.quantity,
      item: {
        name: nameWithBrand,
        qty: parsedQty.qty,
        unit: parsedQty.unit,
        location,
        barcode: code,
        stockMatchName: stockMatch ? stockMatch.name : null,
      },
    };
  }

  return {
    found: false,
    code,
    source: 'manual',
    sourceLabel: 'No registrado aún',
    item: {
      name: '',
      qty: 1,
      unit: 'uds',
      location: 'despensa',
      barcode: code,
      stockMatchName: null,
    },
  };
}

// -------------------- LECTURA DE CÓDIGO DE BARRAS POR CÁMARA O FOTO --------------------

async function loadZxingFallback() {
  if (cachedZxing) return cachedZxing;
  cachedZxing = await import(ZXING_CDN_URL);
  return cachedZxing;
}

export async function startLiveBarcodeCamera(videoEl, { onDetected, onError } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Tu navegador no permite abrir la cámara en directo. Usa el botón de foto o escribe el código.');
  }

  let stopped = false;
  let stream = null;
  let rafTimer = null;
  let zxingControls = null;
  let lastCode = '';
  let lastTime = 0;

  const emitCode = (rawVal) => {
    const clean = String(rawVal || '').replace(/[^\d]/g, '').trim();
    if (clean.length < 7) return;
    const now = Date.now();
    if (clean === lastCode && now - lastTime < 2600) return;
    lastCode = clean;
    lastTime = now;
    if (navigator.vibrate) {
      try {
        navigator.vibrate(60);
      } catch {
        /* ignore */
      }
    }
    if (typeof onDetected === 'function') onDetected(clean);
  };

  const stop = () => {
    stopped = true;
    if (rafTimer) {
      window.clearTimeout(rafTimer);
      rafTimer = null;
    }
    if (zxingControls && typeof zxingControls.stop === 'function') {
      try {
        zxingControls.stop();
      } catch {
        /* ignore */
      }
      zxingControls = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
  };

  // 1. Nativo (Android Chrome): rápido, hardware-accelerated, sin dependencias
  if ('BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
      });
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      if (stopped) {
        stop();
        return { stop };
      }
      videoEl.srcObject = stream;
      videoEl.setAttribute('playsinline', 'true');
      await videoEl.play();

      const scanLoop = async () => {
        if (stopped) return;
        try {
          if (videoEl.readyState >= 2) {
            const barcodes = await detector.detect(videoEl);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              emitCode(barcodes[0].rawValue);
            }
          }
        } catch {
          /* frame skipped */
        }
        if (!stopped) {
          rafTimer = window.setTimeout(scanLoop, 220);
        }
      };
      scanLoop();
      return { stop, engine: 'native' };
    } catch (err) {
      stop();
      if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        throw new Error('Permiso de cámara denegado. Actívalo en el navegador o usa la foto / entrada manual.');
      }
      // Si falla BarcodeDetector por otro motivo, caemos al fallback ZXing
    }
  }

  // 2. Fallback universal (@zxing/browser vía CDN ESM — Safari iOS / Firefox / escritorio)
  try {
    const zxing = await loadZxingFallback();
    const reader = new zxing.BrowserMultiFormatReader();
    zxingControls = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      videoEl,
      (result) => {
        if (stopped) return;
        if (result && typeof result.getText === 'function') {
          emitCode(result.getText());
        }
      }
    );
    return { stop, engine: 'zxing' };
  } catch (err) {
    stop();
    const msg =
      err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
        ? 'Permiso de cámara denegado. Puedes usar el botón de foto o escribir el código a mano.'
        : err?.message || 'No se pudo iniciar la cámara para escanear códigos de barras.';
    if (typeof onError === 'function') onError(msg);
    throw new Error(msg);
  }
}

export async function decodeBarcodeFromFile(file) {
  if (!file) return null;

  if ('BarcodeDetector' in window && typeof createImageBitmap === 'function') {
    try {
      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
      });
      const bmp = await createImageBitmap(file);
      const res = await detector.detect(bmp);
      if (bmp.close) bmp.close();
      if (res && res.length > 0 && res[0].rawValue) {
        return String(res[0].rawValue).replace(/[^\d]/g, '').trim();
      }
    } catch {
      /* fallback below */
    }
  }

  try {
    const zxing = await loadZxingFallback();
    const reader = new zxing.BrowserMultiFormatReader();
    const objUrl = URL.createObjectURL(file);
    try {
      const res = await reader.decodeFromImageUrl(objUrl);
      if (res && typeof res.getText === 'function') {
        return String(res.getText()).replace(/[^\d]/g, '').trim();
      }
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
  return null;
}

// -------------------- FOTO CON IA (GOOGLE GEMINI VISION: PRODUCTO O TICKET) --------------------

export async function compressImageToBase64(file, maxDim = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la foto seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mimeType: 'image/jpeg' });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function buildGeminiPrompt(mode) {
  if (mode === 'receipt') {
    return `Analiza esta foto de un TICKET DE SUPERMERCADO en español.
Extrae TODOS los productos comprados (alimentación y productos de hogar/limpieza/higiene).
Traduce abreviaturas del ticket a nombres claros y naturales en español (por ejemplo: "PECH POLLO FIL" -> "Pechuga de pollo", "YOG NAT X4" -> "Yogures naturales", "AGUA 8L" -> "Agua mineral", "GALLETAS TOSTA" -> "Galletas Tosta Rica").
Ignora totales, subtotales, IVA, descuentos, cupones, bolsas de plástico, tarjetas o líneas administrativas.
Para cada producto deduce:
- "name": nombre limpio en español
- "qty": número positivo (cantidad o peso/volumen real que se compró; si pone 2 x 1L devuelve qty 2 y unit "L"; si es un pack de 4 paquetes devuelve qty 4 y unit "paquetes")
- "unit": una de ["uds", "g", "kg", "ml", "L", "paquetes", "cajas", "botes", "latas", "bolsas", "packs"]
- "location": una de ["nevera", "congelador", "despensa"]

Devuelve ÚNICAMENTE un JSON válido con esta forma exacta:
{"items":[{"name":"...","qty":1,"unit":"uds","location":"nevera"}]}`;
  }

  return `Analiza esta foto de uno o varios PRODUCTOS DE SUPERMERCADO / ALIMENTOS.
Identifica cada producto visible y lee sus etiquetas, envases o peso si aparecen (ej. garrafa de 8 L, caja con 4 paquetes, bandeja de 450 g, 6 huevos, 1 kg de manzanas).
Si es fruta o verdura sin etiqueta, cuenta las piezas visibles (ej. 4 manzanas -> qty 4, unit "uds") o estima el peso razonable.
Para cada producto devuelve:
- "name": nombre claro en español (con marca breve solo si ayuda, ej. "Galletas Tosta Rica")
- "qty": número positivo
- "unit": una de ["uds", "g", "kg", "ml", "L", "paquetes", "cajas", "botes", "latas", "bolsas", "packs"]
- "location": una de ["nevera", "congelador", "despensa"]

Devuelve ÚNICAMENTE un JSON válido con esta forma exacta:
{"items":[{"name":"...","qty":1,"unit":"uds","location":"despensa"}]}`;
}

function parseGeminiJsonItems(rawText = '', inventory = []) {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];

  return list
    .filter((i) => i && String(i.name || '').trim().length >= 2)
    .map((i) => {
      const cleanName = String(i.name).trim();
      const stockMatch = findBestStockMatch(cleanName, inventory);
      const rawLoc = String(i.location || '').toLowerCase().trim();
      const validLoc = ['nevera', 'congelador', 'despensa'].includes(rawLoc)
        ? rawLoc
        : stockMatch?.location || inferScanLocation(cleanName);
      const qtyNum = Number(String(i.qty ?? 1).replace(',', '.'));
      return {
        name: cleanName,
        qty: Number.isFinite(qtyNum) && qtyNum > 0 ? Math.round(qtyNum * 100) / 100 : 1,
        unit: normalizeUnitChoice(i.unit || stockMatch?.unit || 'uds'),
        location: validLoc,
        barcode: null,
        stockMatchName: stockMatch ? stockMatch.name : null,
      };
    });
}

export async function analyzePhotoWithGemini(file, { mode = 'product', inventory = [] } = {}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Falta tu clave gratuita de Google Gemini. Añádela arriba o en ⚙️ Ajustes.');
  }

  const { base64, mimeType } = await compressImageToBase64(file);
  const prompt = buildGeminiPrompt(mode);

  const payload = {
    contents: [
      {
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const apiMsg = data?.error?.message || `Error HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new Error(`Clave de Gemini no válida o sin permisos: ${apiMsg}`);
        }
        lastError = new Error(apiMsg);
        continue;
      }

      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (!text.trim()) {
        lastError = new Error('La IA no pudo identificar productos claros en esa foto.');
        continue;
      }

      const items = parseGeminiJsonItems(text, inventory);
      if (!items.length) {
        throw new Error('No se detectaron productos en la foto. Prueba con mejor luz o más cerca.');
      }
      return { items, model };
    } catch (err) {
      if (err.message && /Clave de Gemini|No se detectaron/.test(err.message)) throw err;
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo conectar con Google Gemini. Comprueba tu conexión.');
}
