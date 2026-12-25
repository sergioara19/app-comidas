import { LOCATIONS } from '../../domain/constants.js';
import { getSmartUnitStep, normalizeName } from '../../domain/normalizer.js';
import {
  analyzePhotoWithGemini,
  decodeBarcodeFromFile,
  getGeminiApiKey,
  isGeminiConfigured,
  lookupBarcodeProduct,
  setGeminiApiKey,
  startLiveBarcodeCamera,
} from '../../services/productScanService.js';
import { escapeHtml, openSheet, showToast } from '../uiHelpers.js';

const LOC_ICON = { nevera: '🧊', congelador: '❄️', despensa: '🥫' };
const LOC_LABEL = { nevera: 'Nevera', congelador: 'Congelador', despensa: 'Despensa' };

/**
 * Hoja unificada de escaneo de productos:
 * - Pestaña 1: 📊 Código de barras (cámara en directo + foto + entrada manual -> Memoria local / Open Food Facts / Open Products Facts)
 * - Pestaña 2: 📷 Foto con IA (Google Gemini Vision -> foto de 1 o varios productos o ticket completo del supermercado)
 */
export function openProductScannerSheet(
  store,
  { defaultTab = 'barcode', defaultDestination = 'stock', defaultLocation = null } = {}
) {
  let activeTab = defaultTab === 'photo' ? 'photo' : 'barcode';
  let destination = ['stock', 'shopping', 'history'].includes(defaultDestination)
    ? defaultDestination
    : 'stock';
  let scannedItems = []; // [{ id, name, qty, unit, location, barcode, sourceLabel, stockMatchName, selected }]
  let activeCamera = null;
  let lastSourceKind = 'scan'; // 'scan' | 'photo'

  const stopCamera = () => {
    if (activeCamera && typeof activeCamera.stop === 'function') {
      activeCamera.stop();
    }
    activeCamera = null;
  };

  openSheet({
    title: '📷 Escanear productos',
    contentHtml: `
      <div class="segmented" role="tablist" aria-label="Modo de escaneo">
        <button type="button" class="segmented__btn ${activeTab === 'barcode' ? 'is-active' : ''}" data-scan-tab="barcode">
          📊 Código de barras
        </button>
        <button type="button" class="segmented__btn ${activeTab === 'photo' ? 'is-active' : ''}" data-scan-tab="photo">
          📷 Foto con IA
        </button>
      </div>

      <!-- PANEL 1: CÓDIGO DE BARRAS -->
      <div id="scan-panel-barcode" style="display:${activeTab === 'barcode' ? 'flex' : 'none'}; flex-direction:column; gap:10px;">
        <div id="scan-video-box" hidden style="position:relative; border-radius:12px; overflow:hidden; background:#111; border:1px solid var(--border-strong);">
          <video id="scan-video-el" playsinline muted style="width:100%; max-height:220px; object-fit:cover; display:block;"></video>
          <div style="position:absolute; inset:0; pointer-events:none; display:flex; align-items:center; justify-content:center;">
            <div style="width:78%; height:56px; border:2px solid #22c55e; border-radius:10px; box-shadow:0 0 0 9999px rgba(0,0,0,0.32);"></div>
          </div>
          <button
            type="button"
            id="btn-stop-cam"
            class="btn btn--xs"
            style="position:absolute; top:8px; right:8px; background:rgba(0,0,0,0.72); color:#fff;"
          >
            ⏹ Parar
          </button>
        </div>

        <div class="btn-row">
          <button type="button" id="btn-start-cam" class="btn btn--primary btn--sm">
            📹 Cámara en directo
          </button>
          <label class="btn btn--soft-brand btn--sm" style="cursor:pointer;">
            📸 Foto al código
            <input id="inp-barcode-photo" type="file" accept="image/*" capture="environment" hidden />
          </label>
        </div>

        <form id="form-manual-ean" style="display:flex; gap:6px;">
          <input
            id="inp-manual-ean"
            type="text"
            inputmode="numeric"
            class="input"
            placeholder="O escribe el código EAN (ej. 8480000...)"
            style="flex:1 1 auto; min-height:40px; font-size:13.5px;"
          />
          <button type="submit" class="btn btn--soft btn--sm" style="min-height:40px;">🔍 Buscar</button>
        </form>

        <div id="scan-barcode-status" class="helper-note" style="margin:0;">
          Apunta al código de barras de cualquier producto envasado (consulta <strong>Open Food Facts</strong> y recuerda tus correcciones para siempre).
        </div>
      </div>

      <!-- PANEL 2: FOTO CON IA (PRODUCTO O TICKET) -->
      <div id="scan-panel-photo" style="display:${activeTab === 'photo' ? 'flex' : 'none'}; flex-direction:column; gap:10px;">
        <div id="scan-ai-key-box" class="card card--soft" style="display:${isGeminiConfigured() ? 'none' : 'flex'}; flex-direction:column; gap:8px; border:1px dashed var(--brand-border);">
          <strong style="font-size:13.5px;">✨ Activa el escáner por foto con IA (gratis)</strong>
          <p style="margin:0; font-size:12px; color:var(--text-secondary); line-height:1.45;">
            Para reconocer fruta a granel, etiquetas sin código o el <strong>ticket entero del súper</strong>, pega una clave gratuita de Google AI Studio (se guarda solo en tu móvil):
          </p>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            class="ext-link-pill ext-link-pill--primary"
            style="align-self:flex-start;"
          >
            🔑 Obtener clave gratis en Google AI Studio ↗
          </a>
          <div style="display:flex; gap:6px;">
            <input
              id="inp-inline-gemini-key"
              type="password"
              class="input"
              placeholder="Pega tu clave AIza..."
              style="flex:1 1 auto; min-height:40px; font-size:13px;"
            />
            <button type="button" id="btn-save-inline-gemini" class="btn btn--ok btn--sm" style="min-height:40px;">
              Guardar
            </button>
          </div>
        </div>

        <div id="scan-ai-capture-box" style="display:${isGeminiConfigured() ? 'flex' : 'none'}; flex-direction:column; gap:9px;">
          <div class="btn-row">
            <label class="btn btn--primary btn--sm" style="cursor:pointer;">
              📦 Foto de producto(s)
              <input id="inp-ai-product-photo" type="file" accept="image/*" capture="environment" hidden />
            </label>
            <label class="btn btn--ok btn--sm" style="cursor:pointer;">
              🧾 Foto de ticket súper
              <input id="inp-ai-receipt-photo" type="file" accept="image/*" capture="environment" hidden />
            </label>
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11.5px; color:var(--text-secondary);">
            <span>🟢 Clave Gemini guardada en este móvil</span>
            <button type="button" id="btn-change-inline-gemini" class="btn btn--xs btn--soft">Cambiar clave</button>
          </div>
        </div>

        <div id="scan-photo-status" class="helper-note" style="margin:0;">
          Haz foto a uno o varios productos (fruta, carne, garrafas, cajas) o directamente al <strong>ticket del supermercado</strong> para extraer todo de golpe.
        </div>
      </div>

      <!-- CARRITO DE PRODUCTOS DETECTADOS -->
      <div id="scan-cart-section" style="display:none; flex-direction:column; gap:10px; border-top:1px solid var(--border-subtle); padding-top:10px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <strong id="scan-cart-title" style="font-size:13.5px; color:var(--text-primary);">Productos detectados</strong>
          <button type="button" id="btn-scan-clear-cart" class="btn btn--xs btn--soft">Limpiar</button>
        </div>

        <div id="scan-cart-rows" style="display:flex; flex-direction:column; gap:8px;"></div>

        <div class="field">
          <label>Dónde guardarlos</label>
          <div class="segmented">
            <button type="button" class="segmented__btn ${destination === 'stock' ? 'is-active' : ''}" data-scan-dest="stock" style="font-size:11.5px;">
              🧊 Stock + Hist.
            </button>
            <button type="button" class="segmented__btn ${destination === 'shopping' ? 'is-active' : ''}" data-scan-dest="shopping" style="font-size:11.5px;">
              🛒 Compra
            </button>
            <button type="button" class="segmented__btn ${destination === 'history' ? 'is-active' : ''}" data-scan-dest="history" style="font-size:11.5px;">
              🧾 Solo Hist.
            </button>
          </div>
        </div>

        <button type="button" id="btn-scan-save-all" class="btn btn--ok btn--block">
          ✅ Guardar productos
        </button>
      </div>

      <datalist id="scan-unit-datalist">
        <option value="uds"></option>
        <option value="paquetes"></option>
        <option value="cajas"></option>
        <option value="g"></option>
        <option value="kg"></option>
        <option value="L"></option>
        <option value="ml"></option>
        <option value="packs"></option>
        <option value="botes"></option>
        <option value="latas"></option>
        <option value="bolsas"></option>
      </datalist>
    `,
    onClose: () => {
      stopCamera();
    },
    onMount: (body, close) => {
      const panelBarcode = body.querySelector('#scan-panel-barcode');
      const panelPhoto = body.querySelector('#scan-panel-photo');
      const videoBox = body.querySelector('#scan-video-box');
      const videoEl = body.querySelector('#scan-video-el');
      const startCamBtn = body.querySelector('#btn-start-cam');
      const stopCamBtn = body.querySelector('#btn-stop-cam');
      const barcodePhotoInput = body.querySelector('#inp-barcode-photo');
      const manualEanForm = body.querySelector('#form-manual-ean');
      const manualEanInput = body.querySelector('#inp-manual-ean');
      const barcodeStatusEl = body.querySelector('#scan-barcode-status');

      const aiKeyBox = body.querySelector('#scan-ai-key-box');
      const aiCaptureBox = body.querySelector('#scan-ai-capture-box');
      const inlineKeyInput = body.querySelector('#inp-inline-gemini-key');
      const saveInlineKeyBtn = body.querySelector('#btn-save-inline-gemini');
      const changeInlineKeyBtn = body.querySelector('#btn-change-inline-gemini');
      const aiProductInput = body.querySelector('#inp-ai-product-photo');
      const aiReceiptInput = body.querySelector('#inp-ai-receipt-photo');
      const photoStatusEl = body.querySelector('#scan-photo-status');

      const cartSection = body.querySelector('#scan-cart-section');
      const cartTitle = body.querySelector('#scan-cart-title');
      const cartRows = body.querySelector('#scan-cart-rows');
      const clearCartBtn = body.querySelector('#btn-scan-clear-cart');
      const saveAllBtn = body.querySelector('#btn-scan-save-all');

      const locOrder = LOCATIONS.map((l) => l.id);

      const syncTabUi = () => {
        body.querySelectorAll('[data-scan-tab]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.scanTab === activeTab);
        });
        panelBarcode.style.display = activeTab === 'barcode' ? 'flex' : 'none';
        panelPhoto.style.display = activeTab === 'photo' ? 'flex' : 'none';
        if (activeTab !== 'barcode') {
          stopCamera();
          videoBox.hidden = true;
          startCamBtn.textContent = '📹 Cámara en directo';
        }
      };

      const syncDestUi = () => {
        body.querySelectorAll('[data-scan-dest]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.scanDest === destination);
        });
        const count = scannedItems.filter((i) => i.selected && i.name.trim()).length;
        saveAllBtn.disabled = count === 0;
        if (destination === 'shopping') {
          saveAllBtn.classList.remove('btn--ok');
          saveAllBtn.classList.add('btn--primary');
          saveAllBtn.textContent =
            count > 0
              ? `🛒 Añadir ${count} producto${count > 1 ? 's' : ''} a Compra`
              : '🛒 Añadir a Lista de la Compra';
        } else if (destination === 'history') {
          saveAllBtn.classList.remove('btn--primary');
          saveAllBtn.classList.add('btn--ok');
          saveAllBtn.textContent =
            count > 0
              ? `🧾 Guardar ${count} producto${count > 1 ? 's' : ''} en Historial`
              : '🧾 Guardar en Historial de compras';
        } else {
          saveAllBtn.classList.remove('btn--primary');
          saveAllBtn.classList.add('btn--ok');
          saveAllBtn.textContent =
            count > 0
              ? `✅ Guardar ${count} en Stock + Historial`
              : '✅ Guardar en Stock + Historial';
        }
      };

      const renderCart = () => {
        if (!scannedItems.length) {
          cartSection.style.display = 'none';
          return;
        }
        cartSection.style.display = 'flex';
        cartTitle.textContent = `Productos detectados (${scannedItems.length})`;

        cartRows.innerHTML = scannedItems
          .map(
            (item, idx) => `
          <div class="card card--soft" data-srow-idx="${idx}" style="padding:9px 10px; display:flex; flex-direction:column; gap:7px; ${
              item.selected ? '' : 'opacity:0.5;'
            }">
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" data-scheck="${idx}" ${item.selected ? 'checked' : ''} style="width:19px; height:19px; accent-color:var(--ok); flex-shrink:0;" />
              <input
                type="text"
                class="input"
                data-sname="${idx}"
                placeholder="Nombre del producto (obligatorio)"
                value="${escapeHtml(item.name)}"
                style="min-height:36px; padding:5px 8px; font-size:13.5px; flex:1 1 auto;"
              />
              <button type="button" class="icon-btn icon-btn--sm" data-sact="remove" data-idx="${idx}" aria-label="Quitar">✕</button>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                <button
                  type="button"
                  class="chip ${item.location === 'congelador' ? 'chip--ice' : item.location === 'despensa' ? 'chip--warn' : ''}"
                  data-sact="cycle-loc"
                  data-idx="${idx}"
                  style="font-size:11px; padding:2px 8px; cursor:pointer;"
                >
                  ${LOC_ICON[item.location] || '🧊'} ${LOC_LABEL[item.location] || 'Nevera'}
                </button>
                ${
                  item.sourceLabel
                    ? `<span class="chip" style="font-size:10.5px; padding:1px 7px;">${escapeHtml(item.sourceLabel)}</span>`
                    : ''
                }
                ${
                  item.barcode
                    ? `<span style="font-size:10.5px; color:var(--text-muted); font-family:monospace;">#${escapeHtml(item.barcode)}</span>`
                    : ''
                }
              </div>

              <div style="display:flex; align-items:center; gap:3px; flex-shrink:0;">
                <button type="button" class="stepper__btn" data-sact="dec" data-idx="${idx}" aria-label="Restar" style="width:28px; height:32px; font-size:15px;">−</button>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  class="input"
                  data-sqty="${idx}"
                  value="${item.qty}"
                  aria-label="Cantidad"
                  style="width:50px; min-height:32px; padding:3px 4px; text-align:center; font-size:12.5px;"
                />
                <button type="button" class="stepper__btn" data-sact="inc" data-idx="${idx}" aria-label="Sumar" style="width:28px; height:32px; font-size:15px;">+</button>
                <input
                  type="text"
                  class="input"
                  list="scan-unit-datalist"
                  data-sunit="${idx}"
                  value="${escapeHtml(item.unit)}"
                  aria-label="Unidad"
                  style="width:58px; min-height:32px; padding:3px 5px; text-align:center; font-size:11.5px;"
                />
              </div>
            </div>
          </div>
        `
          )
          .join('');

        syncDestUi();
      };

      const addItemToCart = (entry) => {
        const existingIdx = scannedItems.findIndex(
          (it) =>
            (entry.barcode && it.barcode === entry.barcode) ||
            (entry.name && normalizeName(it.name) === normalizeName(entry.name) && it.unit === entry.unit)
        );
        if (existingIdx >= 0 && entry.name) {
          scannedItems[existingIdx].qty =
            Math.round((scannedItems[existingIdx].qty + (Number(entry.qty) || 1)) * 100) / 100;
          scannedItems[existingIdx].selected = true;
        } else {
          scannedItems.unshift({
            name: entry.name || '',
            qty: Math.max(0.1, Number(entry.qty) || 1),
            unit: entry.unit || 'uds',
            location: defaultLocation || entry.location || 'despensa',
            barcode: entry.barcode || null,
            sourceLabel: entry.sourceLabel || '',
            stockMatchName: entry.stockMatchName || null,
            selected: true,
          });
        }
        renderCart();
      };

      const processBarcodeCode = async (rawCode) => {
        const clean = String(rawCode || '').replace(/[^\d]/g, '').trim();
        if (!clean) return;
        barcodeStatusEl.innerHTML = `⏳ Buscando código <strong>${escapeHtml(clean)}</strong>...`;
        const res = await lookupBarcodeProduct(clean, store);
        if (res.invalid) {
          barcodeStatusEl.innerHTML = `<span style="color:var(--warn);">⚠️ ${escapeHtml(res.message)}</span>`;
          return;
        }
        lastSourceKind = 'scan';
        if (res.found) {
          barcodeStatusEl.innerHTML = `<span style="color:var(--ok);">✅ <strong>${escapeHtml(
            res.item.name
          )}</strong> (${res.item.qty} ${escapeHtml(res.item.unit)}) · ${escapeHtml(res.sourceLabel)}</span>`;
          addItemToCart({ ...res.item, sourceLabel: res.sourceLabel });
          showToast(`Detectado: ${res.item.name}`, 'ok');
        } else {
          barcodeStatusEl.innerHTML = `<span style="color:var(--warn);">⚠️ Código <strong>${escapeHtml(
            clean
          )}</strong> no está en la base pública. Escribe su nombre abajo una vez y MesaViva lo recordará para siempre.</span>`;
          addItemToCart({
            ...res.item,
            sourceLabel: 'Nuevo · se recordará',
          });
          const firstNameInput = cartRows.querySelector('[data-sname="0"]');
          if (firstNameInput) firstNameInput.focus();
        }
      };

      // --- Eventos pestañas y destino ---
      body.querySelectorAll('[data-scan-tab]').forEach((tBtn) => {
        tBtn.addEventListener('click', () => {
          activeTab = tBtn.dataset.scanTab;
          syncTabUi();
        });
      });

      body.querySelectorAll('[data-scan-dest]').forEach((dBtn) => {
        dBtn.addEventListener('click', () => {
          destination = dBtn.dataset.scanDest;
          syncDestUi();
        });
      });

      // --- Eventos código de barras ---
      startCamBtn.addEventListener('click', async () => {
        if (activeCamera) {
          stopCamera();
          videoBox.hidden = true;
          startCamBtn.textContent = '📹 Cámara en directo';
          return;
        }
        barcodeStatusEl.textContent = '📹 Iniciando cámara trasera...';
        videoBox.hidden = false;
        try {
          activeCamera = await startLiveBarcodeCamera(videoEl, {
            onDetected: (code) => {
              processBarcodeCode(code);
            },
            onError: (msg) => {
              barcodeStatusEl.innerHTML = `<span style="color:var(--danger);">⚠️ ${escapeHtml(msg)}</span>`;
            },
          });
          startCamBtn.textContent = '⏹ Detener cámara';
          barcodeStatusEl.textContent = '🟢 Cámara activa · enfoca el código de barras dentro del recuadro verde.';
        } catch (err) {
          videoBox.hidden = true;
          barcodeStatusEl.innerHTML = `<span style="color:var(--danger);">⚠️ ${escapeHtml(
            err.message || 'No se pudo abrir la cámara.'
          )}</span>`;
        }
      });

      stopCamBtn.addEventListener('click', () => {
        stopCamera();
        videoBox.hidden = true;
        startCamBtn.textContent = '📹 Cámara en directo';
      });

      barcodePhotoInput.addEventListener('change', async () => {
        const file = barcodePhotoInput.files && barcodePhotoInput.files[0];
        barcodePhotoInput.value = '';
        if (!file) return;
        barcodeStatusEl.textContent = '⏳ Leyendo código de barras de la foto...';
        const code = await decodeBarcodeFromFile(file);
        if (code) {
          await processBarcodeCode(code);
        } else {
          barcodeStatusEl.innerHTML =
            '<span style="color:var(--warn);">⚠️ No se detectó ningún código de barras nítido en esa foto. Acércate un poco más o usa <strong>📷 Foto con IA</strong>.</span>';
        }
      });

      manualEanForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = manualEanInput.value.trim();
        if (!code) return;
        await processBarcodeCode(code);
        manualEanInput.value = '';
      });

      // --- Eventos Foto IA (Gemini) ---
      saveInlineKeyBtn.addEventListener('click', () => {
        const key = inlineKeyInput.value.trim();
        if (key.length < 15) {
          showToast('Pega una clave API válida de Google AI Studio (empieza por AIza...)', 'warn');
          return;
        }
        setGeminiApiKey(key);
        aiKeyBox.style.display = 'none';
        aiCaptureBox.style.display = 'flex';
        showToast('Clave de Google Gemini guardada en tu móvil', 'ok');
      });

      changeInlineKeyBtn.addEventListener('click', () => {
        inlineKeyInput.value = getGeminiApiKey();
        aiKeyBox.style.display = 'flex';
        aiCaptureBox.style.display = 'none';
      });

      const handleAiPhotoFile = async (file, mode) => {
        if (!file) return;
        photoStatusEl.innerHTML =
          mode === 'receipt'
            ? '⏳ Analizando el ticket del supermercado con IA (unos segundos)...'
            : '⏳ Identificando productos y cantidades en la foto con IA...';
        try {
          const { items } = await analyzePhotoWithGemini(file, {
            mode,
            inventory: store.getState().inventory,
          });
          lastSourceKind = 'photo';
          items.forEach((it) => {
            addItemToCart({
              ...it,
              sourceLabel: mode === 'receipt' ? '🧾 Ticket IA' : '📷 Foto IA',
            });
          });
          photoStatusEl.innerHTML = `<span style="color:var(--ok);">✅ ¡Listo! Detectado${
            items.length > 1 ? 's' : ''
          } <strong>${items.length} producto${items.length > 1 ? 's' : ''}</strong>. Revisa abajo y pulsa Guardar.</span>`;
          showToast(`${items.length} producto${items.length > 1 ? 's' : ''} detectado${items.length > 1 ? 's' : ''}`, 'ok');
        } catch (err) {
          photoStatusEl.innerHTML = `<span style="color:var(--danger);">⚠️ ${escapeHtml(
            err.message || 'No se pudo analizar la foto.'
          )}</span>`;
        }
      };

      aiProductInput.addEventListener('change', () => {
        const file = aiProductInput.files && aiProductInput.files[0];
        aiProductInput.value = '';
        handleAiPhotoFile(file, 'product');
      });

      aiReceiptInput.addEventListener('change', () => {
        const file = aiReceiptInput.files && aiReceiptInput.files[0];
        aiReceiptInput.value = '';
        handleAiPhotoFile(file, 'receipt');
      });

      // --- Eventos del carrito de revisión ---
      clearCartBtn.addEventListener('click', () => {
        scannedItems = [];
        renderCart();
      });

      cartRows.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sact]');
        if (!btn) return;
        const idx = Number(btn.dataset.idx);
        const item = scannedItems[idx];
        if (!item) return;
        const act = btn.dataset.sact;

        if (act === 'remove') {
          scannedItems.splice(idx, 1);
          renderCart();
          return;
        }
        if (act === 'cycle-loc') {
          const nextIdx = (locOrder.indexOf(item.location) + 1) % locOrder.length;
          item.location = locOrder[nextIdx];
          renderCart();
          return;
        }
        if (act === 'inc' || act === 'dec') {
          const step = getSmartUnitStep(item.unit, item.qty);
          const delta = act === 'inc' ? step : -step;
          item.qty = Math.max(step < 1 ? 0.5 : 1, Math.round((item.qty + delta) * 100) / 100);
          renderCart();
        }
      });

      cartRows.addEventListener('input', (e) => {
        if (e.target.dataset.sname !== undefined) {
          const idx = Number(e.target.dataset.sname);
          if (scannedItems[idx]) {
            scannedItems[idx].name = e.target.value;
            syncDestUi();
          }
        }
        if (e.target.dataset.sqty !== undefined) {
          const idx = Number(e.target.dataset.sqty);
          const val = parseFloat(e.target.value);
          if (scannedItems[idx] && Number.isFinite(val) && val > 0) {
            scannedItems[idx].qty = val;
          }
        }
        if (e.target.dataset.sunit !== undefined) {
          const idx = Number(e.target.dataset.sunit);
          if (scannedItems[idx]) {
            scannedItems[idx].unit = e.target.value.trim() || 'uds';
          }
        }
      });

      cartRows.addEventListener('change', (e) => {
        if (e.target.dataset.scheck !== undefined) {
          const idx = Number(e.target.dataset.scheck);
          if (scannedItems[idx]) {
            scannedItems[idx].selected = e.target.checked;
            renderCart();
          }
        }
      });

      // --- Guardar carrito final ---
      saveAllBtn.addEventListener('click', () => {
        const chosen = scannedItems.filter((i) => i.selected && i.name.trim());
        if (!chosen.length) {
          showToast('Pon nombre al menos a un producto para guardar', 'warn');
          return;
        }

        // Aprender en memoria local cualquier código de barras escaneado (para futuras compras instantáneas)
        chosen.forEach((item) => {
          if (item.barcode) {
            store.saveLearnedBarcode(item.barcode, {
              name: item.name.trim(),
              qty: item.qty,
              unit: item.unit,
              location: item.location,
            });
          }
        });

        if (destination === 'shopping') {
          const added = store.importPendingToShoppingList(chosen);
          close();
          showToast(
            `${added} producto${added > 1 ? 's' : ''} añadido${added > 1 ? 's' : ''} a Compra`,
            'ok'
          );
          return;
        }

        const updateInventory = destination === 'stock';
        const res = store.importPurchaseFromListonic(chosen, {
          updateInventory,
          clearFromShopping: updateInventory,
          source: lastSourceKind,
        });

        close();
        if (updateInventory) {
          const parts = [];
          if (res.byLoc.nevera) parts.push(`${res.byLoc.nevera} Nevera`);
          if (res.byLoc.congelador) parts.push(`${res.byLoc.congelador} Congelador`);
          if (res.byLoc.despensa) parts.push(`${res.byLoc.despensa} Despensa`);
          showToast(`Guardado (${res.total}): ${parts.join(', ')} + Historial`, 'ok', 4200);
        } else {
          showToast(
            `${res.total} producto${res.total > 1 ? 's' : ''} guardado${res.total > 1 ? 's' : ''} en Historial de compras`,
            'ok',
            3600
          );
        }
      });
    },
  });
}
