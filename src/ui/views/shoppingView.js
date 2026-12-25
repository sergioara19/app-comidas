import { DAYS, LOCATIONS, WEEK_SLOTS, countWeekPlannedSlots, getWeekMenu } from '../../domain/constants.js';
import {
  LISTONIC_SAMPLE_TEXT,
  applySelectionForTarget,
  parseListonicText,
} from '../../domain/listonicImporter.js';
import { formatQuantity, normalizeName } from '../../domain/normalizer.js';
import {
  buildListonicAssistantText,
  buildListonicText,
  computePredictiveShoppingList,
  copyToClipboard,
  shareToListonic,
} from '../../domain/shoppingEngine.js';
import { escapeHtml, openSheet, showToast } from '../uiHelpers.js';
import { openProductScannerSheet } from './scannerSheet.js';

const LOC_ICON = {
  nevera: '🧊',
  congelador: '❄️',
  despensa: '🥫',
};

const LOC_LABEL = {
  nevera: 'Nevera',
  congelador: 'Congelador',
  despensa: 'Despensa',
};

function formatDateEs(dateKey = '') {
  if (!dateKey) return '';
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  try {
    return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  } catch {
    return dateKey;
  }
}

function buildConsolidatedHistoryProducts(history = []) {
  const map = new Map();
  history.forEach((entry) => {
    (entry.items || []).forEach((item) => {
      const key = normalizeName(item.name);
      if (!key) return;
      const qtyLabel = formatQuantity(item.qty || 1, item.unit || 'ud');
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: item.name,
          count: 1,
          location: item.location || 'nevera',
          qtyLabel,
          lastDateKey: entry.dateKey || '',
          source: entry.source || 'mesaviva',
        });
      } else {
        map.get(key).count += 1;
      }
    });
  });
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
  );
}

export function renderShoppingView(container, { store, uiState }) {
  const state = store.getState();
  const shoppingDays = state.settings.shoppingDays || ['lunes', 'jueves'];
  const includeQty = state.settings.listonicIncludeQuantities !== false;
  const autoRestockLow = state.settings.autoRestockLowInventory !== false;
  const showListonicTools = state.settings.showListonicTools !== false;

  const currentWeekIdx = store.getCurrentWeekIndex();
  const activeWeekIdx =
    uiState.selectedWeekIndex !== null && uiState.selectedWeekIndex !== undefined
      ? uiState.selectedWeekIndex
      : currentWeekIdx;

  const prediction = computePredictiveShoppingList(state, uiState.selectedShopCycleDayId, new Date(), activeWeekIdx);
  const {
    weekLabel,
    cycles,
    activeCycle,
    upcomingCycle,
    menuAutoItems,
    restockAutoItems,
    autoItems,
    dismissedCount,
    coveredOkCount,
  } = prediction;
  const manualItems = state.shoppingManualItems || [];
  const manualKeySet = new Set(manualItems.map((m) => normalizeName(m.name)));
  const visibleAutoItems = autoItems.filter((a) => !manualKeySet.has(a.key));
  const visibleMenuAutoItems = menuAutoItems.filter((a) => !manualKeySet.has(a.key));
  const visibleRestockAutoItems = restockAutoItems.filter((a) => !manualKeySet.has(a.key));
  const history = state.purchaseHistory || [];
  const historyProducts = buildConsolidatedHistoryProducts(history);
  const historySearchRaw = uiState.historySearch || '';

  const pendingKeys = new Set([
    ...visibleAutoItems.filter((i) => !i.checked).map((i) => i.key),
    ...manualItems.filter((i) => !i.checked).map((i) => normalizeName(i.name)),
  ]);

  // Lista única unificada (Anotados + Faltantes del menú + Reposición stock bajo)
  // Orden: pendientes arriba (manuales -> menú -> reposición) y ya tachados al final
  const unifiedItems = [
    ...manualItems.map((item, idx) => ({
      kind: 'manual',
      orderGroup: 0,
      orderIdx: idx,
      checked: Boolean(item.checked),
      item,
    })),
    ...visibleMenuAutoItems.map((item, idx) => ({
      kind: 'menu',
      orderGroup: 1,
      orderIdx: idx,
      checked: Boolean(item.checked),
      item,
    })),
    ...visibleRestockAutoItems.map((item, idx) => ({
      kind: 'restock',
      orderGroup: 2,
      orderIdx: idx,
      checked: Boolean(item.checked),
      item,
    })),
  ].sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    if (a.orderGroup !== b.orderGroup) return a.orderGroup - b.orderGroup;
    return a.orderIdx - b.orderIdx;
  });

  const renderHistoryListHtml = (rawQuery) => {
    const tokens = normalizeName(rawQuery.trim()).split(' ').filter(Boolean);
    const list = tokens.length
      ? historyProducts.filter((p) => {
          const norm = normalizeName(p.name);
          return tokens.every((t) => norm.includes(t));
        })
      : historyProducts;

    if (!list.length) {
      return `<p style="margin:0; font-size:12.5px; color:var(--text-muted); text-align:center;">Sin resultados para "${escapeHtml(rawQuery.trim())}".</p>`;
    }

    return `
      <div class="stock-list">
        ${list
          .map((item) => {
            const inList = pendingKeys.has(item.key);
            return `
          <div class="shop-item" style="padding:9px 10px; align-items:center;">
            <button
              type="button"
              data-action="readd-frequent"
              data-key="${escapeHtml(item.key)}"
              data-name="${escapeHtml(item.name)}"
              data-qty="${escapeHtml(item.qtyLabel)}"
              data-loc="${escapeHtml(item.location)}"
              style="flex:1 1 auto; min-width:0; display:flex; align-items:center; gap:10px; text-align:left; background:none; border:none; padding:0; cursor:pointer;"
              title="Tocar para añadir a tu lista de la compra"
            >
              <span
                class="check-circle ${inList ? 'is-checked' : ''}"
                style="border-radius:50%; ${
                  inList
                    ? ''
                    : 'border-color:var(--brand); color:var(--brand); font-weight:800; font-size:15px;'
                }"
                aria-hidden="true"
              >
                ${inList ? '✓' : '+'}
              </span>
              <div class="shop-item__body">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                  <span class="shop-item__name" style="font-size:14px;">${escapeHtml(item.name)}</span>
                  <span class="chip ${inList ? 'chip--ok' : ''}" style="font-size:11px; padding:1px 7px; flex-shrink:0;">
                    ${inList ? '✓ En lista' : escapeHtml(item.qtyLabel)}
                  </span>
                </div>
                <div class="shop-item__reason">
                  ${LOC_ICON[item.location] || '🧊'} ${LOC_LABEL[item.location] || 'Nevera'} · ${escapeHtml(
              item.qtyLabel
            )}${item.count > 1 ? ` · ×${item.count}` : ''}${
              item.lastDateKey ? ` · ${escapeHtml(formatDateEs(item.lastDateKey))}` : ''
            }
                </div>
              </div>
            </button>
            <button
              type="button"
              class="icon-btn icon-btn--sm"
              data-action="delete-history-item"
              data-key="${escapeHtml(item.key)}"
              data-name="${escapeHtml(item.name)}"
              title="Quitar ${escapeHtml(item.name)} del historial"
              aria-label="Quitar ${escapeHtml(item.name)} del historial"
            >
              ✕
            </button>
          </div>
        `;
          })
          .join('')}
      </div>
    `;
  };

  const pendingAuto = visibleAutoItems.filter((i) => !i.checked).length;
  const pendingManual = manualItems.filter((i) => !i.checked).length;
  const totalPending = pendingAuto + pendingManual;
  const totalChecked =
    visibleAutoItems.filter((i) => i.checked).length + manualItems.filter((i) => i.checked).length;

  const listonicText = buildListonicText(visibleAutoItems, manualItems, includeQty);
  const listonicAssistantText = buildListonicAssistantText(visibleAutoItems, manualItems, includeQty);

  container.innerHTML = `
    <!-- Añadir producto rápido o escanear código/foto (siempre arriba) -->
    <section class="card" style="padding:11px 12px; display:flex; flex-direction:column; gap:8px;">
      <form id="manual-shop-form" style="display:flex; gap:6px;">
        <input type="text" id="manual-shop-name" class="input" placeholder="Añadir a la compra (ej. Leche, Galletas...)" style="flex:1.6 1 0; min-height:42px;" required />
        <input type="text" id="manual-shop-qty" class="input" placeholder="Cant." style="flex:0.65 1 0; min-height:42px;" />
        <button type="submit" class="btn btn--primary btn--sm" style="min-height:42px; min-width:44px;" aria-label="Añadir">+</button>
      </form>
      <div class="btn-row">
        <button type="button" class="btn btn--xs btn--soft-brand" data-action="open-scanner-barcode">
          📊 Escanear código de barras
        </button>
        <button type="button" class="btn btn--xs btn--soft-ok" data-action="open-scanner-photo">
          📷 Foto producto / ticket
        </button>
      </div>
    </section>

    <!-- Selector de ciclo predictivo + acceso compacto opcional a Listonic -->
    <section class="cycle-banner">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <strong style="font-size:14.5px; color:var(--brand-hover);">
          📅 ${
            activeCycle.shopDayId === '__full_week__'
              ? 'Compra de toda la semana'
              : `Compra del ${escapeHtml(activeCycle.shopDayLabel)}${
                  activeCycle.shopDayId === upcomingCycle.shopDayId ? ' (próxima)' : ''
                }`
          }
        </strong>
        <div style="display:flex; align-items:center; gap:6px;">
          ${
            showListonicTools
              ? `<button type="button" class="btn btn--xs btn--soft-ok" data-action="open-listonic-hub" title="Enviar o importar con Listonic">📲 Listonic</button>`
              : ''
          }
          <span class="chip chip--brand" style="font-size:11.5px;">${totalPending} pendientes</span>
        </div>
      </div>

      <div class="filter-pills" aria-label="Semana del mes para la compra">
        ${WEEK_SLOTS.map((w) => {
          const isSel = w.index === activeWeekIdx;
          const isCurr = w.index === currentWeekIdx;
          const slots = countWeekPlannedSlots(getWeekMenu(state, w.index));
          return `
            <button
              type="button"
              class="filter-pill ${isSel ? 'is-active' : ''}"
              data-action="select-shop-week"
              data-week="${w.index}"
            >
              ${w.short}${isCurr ? ' · Actual' : ''}${slots === 0 ? ' (vacía)' : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="filter-pills">
        ${cycles
          .map(
            (c) => `
          <button
            type="button"
            class="filter-pill ${c.shopDayId === activeCycle.shopDayId ? 'is-active' : ''}"
            data-action="select-cycle"
            data-day="${c.shopDayId}"
          >
            ${c.shopDayLabel} (${c.coveredDaysLabel})
          </button>
        `
          )
          .join('')}
        <button
          type="button"
          class="filter-pill ${activeCycle.shopDayId === '__full_week__' ? 'is-active' : ''}"
          data-action="select-cycle"
          data-day="__full_week__"
        >
          📆 Toda la semana
        </button>
      </div>

      <div style="font-size:12px; color:var(--text-secondary);">
        <strong>${escapeHtml(weekLabel)}</strong> · Cubre <strong>${escapeHtml(activeCycle.coveredDaysFullLabel)}</strong> (${coveredOkCount} del menú ya cubiertos en stock).
      </div>

      <details style="font-size:12px; color:var(--text-secondary);">
        <summary style="cursor:pointer; font-weight:650; color:var(--text-primary);">⚙️ Configurar días de supermercado (${shoppingDays.length}/sem)</summary>
        <div class="shop-days-grid" role="group" aria-label="Seleccionar días de compra" style="margin-top:8px;">
          ${DAYS.map((d) => {
            const active = shoppingDays.includes(d.id);
            return `
              <button
                type="button"
                class="shop-day-btn ${active ? 'is-active' : ''}"
                data-action="toggle-shop-day"
                data-day="${d.id}"
                aria-pressed="${active}"
              >
                ${d.short}
              </button>
            `;
          }).join('')}
        </div>
      </details>
    </section>

    ${
      totalChecked > 0
        ? `
      <button type="button" class="btn btn--ok btn--block" data-action="restock-checked">
        ✅ Guardar ${totalChecked} comprado${totalChecked > 1 ? 's' : ''} en stock e historial
      </button>
    `
        : ''
    }

    <!-- Lista de la compra unificada (manuales + menú + reposición de stock bajo) -->
    <section>
      <div class="section-head" style="gap:8px; flex-wrap:wrap;">
        <h2 class="section-title">🛒 Lista de la compra (${unifiedItems.length})</h2>
        <div style="display:flex; align-items:center; gap:8px;">
          ${
            dismissedCount > 0
              ? `<button type="button" class="btn btn--xs btn--soft" data-action="restore-dismissed">Restaurar (${dismissedCount})</button>`
              : ''
          }
          <label
            title="Añadir automáticamente productos con stock bajo o agotado"
            style="display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:650; color:var(--text-secondary); cursor:pointer;"
          >
            <input type="checkbox" id="chk-auto-restock-low" ${autoRestockLow ? 'checked' : ''} style="accent-color:var(--ok);" />
            Stock bajo
          </label>
        </div>
      </div>

      <div class="stock-list">
        ${
          unifiedItems.length
            ? unifiedItems
                .map(({ kind, item }) => {
                  if (kind === 'manual') {
                    return `
            <div class="shop-item ${item.checked ? 'is-checked' : ''}" style="align-items:center;">
              <button
                type="button"
                class="check-circle ${item.checked ? 'is-checked' : ''}"
                data-action="toggle-manual"
                data-id="${item.id}"
                aria-label="Marcar ${escapeHtml(item.name)}"
              >
                ${item.checked ? '✓' : ''}
              </button>
              <div class="shop-item__body">
                <button
                  type="button"
                  class="shop-item__name"
                  data-action="edit-manual"
                  data-id="${item.id}"
                  style="text-align:left;"
                  title="Toca para editar nombre, cantidad o ubicación"
                >
                  ${escapeHtml(item.name)}
                </button>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                  ${LOC_ICON[item.location || 'nevera']} ${LOC_LABEL[item.location || 'nevera']} · toca para editar
                </div>
              </div>
              <div class="stepper" aria-label="Cantidad de ${escapeHtml(item.name)}">
                <button type="button" class="stepper__btn" data-action="dec-manual-qty" data-id="${item.id}" aria-label="Restar cantidad">−</button>
                <button type="button" class="stepper__val" data-action="edit-manual" data-id="${item.id}" style="font-size:12px; min-width:48px;">
                  ${escapeHtml(item.qty || '1 ud')}
                </button>
                <button type="button" class="stepper__btn" data-action="inc-manual-qty" data-id="${item.id}" aria-label="Sumar cantidad">+</button>
              </div>
              <button
                type="button"
                class="icon-btn icon-btn--sm"
                data-action="delete-manual"
                data-id="${item.id}"
                aria-label="Eliminar"
              >
                ✕
              </button>
            </div>
          `;
                  }

                  if (kind === 'menu') {
                    return `
            <div class="shop-item ${item.checked ? 'is-checked' : ''}">
              <button
                type="button"
                class="check-circle ${item.checked ? 'is-checked' : ''}"
                data-action="toggle-auto"
                data-key="${escapeHtml(item.key)}"
                aria-label="Marcar ${escapeHtml(item.name)}"
              >
                ${item.checked ? '✓' : ''}
              </button>
              <div class="shop-item__body">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                  <span class="shop-item__name">${escapeHtml(item.name)}</span>
                  <span class="chip ${item.severity === 'missing' ? 'chip--danger' : 'chip--warn'}" style="font-size:11px; padding:2px 8px;">
                    ${escapeHtml(item.qtyLabel)}
                  </span>
                </div>
                <div class="shop-item__reason">
                  📅 <strong>Menú</strong> · ${escapeHtml(item.reason)} · ${escapeHtml(item.mealContext)}
                </div>
              </div>
              <button
                type="button"
                class="icon-btn icon-btn--sm"
                data-action="dismiss-auto"
                data-key="${escapeHtml(item.key)}"
                title="Ocultar de esta lista"
                aria-label="Ocultar"
              >
                ✕
              </button>
            </div>
          `;
                  }

                  return `
            <div class="shop-item ${item.checked ? 'is-checked' : ''}">
              <button
                type="button"
                class="check-circle ${item.checked ? 'is-checked' : ''}"
                data-action="toggle-auto"
                data-key="${escapeHtml(item.key)}"
                aria-label="Marcar ${escapeHtml(item.name)}"
              >
                ${item.checked ? '✓' : ''}
              </button>
              <div class="shop-item__body">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                  <span class="shop-item__name">${LOC_ICON[item.location] || '🥫'} ${escapeHtml(item.name)}</span>
                  <span class="chip ${item.severity === 'missing' ? 'chip--danger' : 'chip--warn'}" style="font-size:11px; padding:2px 8px;">
                    ${escapeHtml(item.qtyLabel)}
                  </span>
                </div>
                <div class="shop-item__reason">
                  📦 <strong>${escapeHtml(item.reason)}</strong> · Reponer stock
                </div>
              </div>
              <button
                type="button"
                class="icon-btn icon-btn--sm"
                data-action="dismiss-auto"
                data-key="${escapeHtml(item.key)}"
                title="Ocultar de esta lista"
                aria-label="Ocultar"
              >
                ✕
              </button>
            </div>
          `;
                })
                .join('')
            : `
          <div class="card card--soft" style="text-align:center; padding:16px; font-size:13px; color:var(--ok);">
            🎉 ¡Lista vacía! Tienes cubierto el menú de ${escapeHtml(activeCycle.coveredDaysFullLabel)} y no hay productos pendientes.
          </div>
        `
        }
      </div>
    </section>

    <!-- Historial de compras (estilo Listonic: lista individual clicable sin borrado masivo) -->
    <section class="card" style="display:flex; flex-direction:column; gap:10px;">
      <div class="section-head" style="margin-bottom:0;">
        <h2 class="section-title">🧾 Historial de compras (${historyProducts.length})</h2>
        ${
          showListonicTools
            ? '<button type="button" class="btn btn--xs btn--soft-brand" data-action="open-import-listonic">+ Importar Listonic</button>'
            : ''
        }
      </div>

      ${
        historyProducts.length >= 6
          ? `
        <div class="search-bar" style="min-height:38px;">
          <span aria-hidden="true">🔎</span>
          <input
            type="search"
            id="history-search-input"
            placeholder="Buscar en tu historial..."
            value="${escapeHtml(historySearchRaw)}"
          />
        </div>
      `
          : ''
      }

      ${
        historyProducts.length
          ? `
        <p style="margin:0; font-size:12px; color:var(--text-secondary);">
          Ordenados alfabéticamente (A–Z). Toca cualquier producto para añadirlo a tu <strong>lista de la compra</strong> o bórralo con <strong>✕</strong>.
        </p>
        <div id="history-list-wrap">${renderHistoryListHtml(historySearchRaw)}</div>
      `
          : `
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary); line-height:1.45;">
          Aún no hay productos en tu historial. Cuando guardes una compra, escanees productos o importes de <strong>Listonic</strong>, aparecerán aquí en lista para añadirlos con un toque.
        </p>
      `
      }
    </section>
  `;

  bindShoppingEvents(container, {
    store,
    uiState,
    autoItems: visibleAutoItems,
    listonicText,
    listonicAssistantText,
    activeCycle,
    renderHistoryListHtml,
  });
}

function bindShoppingEvents(
  container,
  { store, uiState, autoItems, listonicText, listonicAssistantText, activeCycle, renderHistoryListHtml }
) {
  const qtyToggle = container.querySelector('#chk-listonic-qty');
  if (qtyToggle) {
    qtyToggle.addEventListener('change', (e) => {
      store.updateSettings({ listonicIncludeQuantities: e.target.checked });
    });
  }

  const autoRestockToggle = container.querySelector('#chk-auto-restock-low');
  if (autoRestockToggle) {
    autoRestockToggle.addEventListener('change', (e) => {
      store.updateSettings({ autoRestockLowInventory: e.target.checked });
    });
  }

  const historySearchInput = container.querySelector('#history-search-input');
  const historyListWrap = container.querySelector('#history-list-wrap');
  if (historySearchInput && historyListWrap) {
    historySearchInput.addEventListener('input', (e) => {
      uiState.historySearch = e.target.value;
      historyListWrap.innerHTML = renderHistoryListHtml(e.target.value);
    });
  }

  const manualForm = container.querySelector('#manual-shop-form');
  if (manualForm) {
    manualForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = container.querySelector('#manual-shop-name');
      const qtyInput = container.querySelector('#manual-shop-qty');
      const itemName = nameInput.value.trim();
      if (!itemName) return;
      const res = store.addManualShoppingItem(itemName, qtyInput.value.trim(), null, {
        recordInHistory: true,
      });
      showToast(
        res.addedToHistory
          ? `Añadido a la compra y al historial: ${itemName}`
          : `Añadido a la compra: ${itemName}`,
        'ok'
      );
    });
  }

  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'toggle-shop-day') {
      store.toggleShoppingDay(btn.dataset.day);
      uiState.selectedShopCycleDayId = null;
      return;
    }

    if (action === 'select-shop-week') {
      uiState.selectedWeekIndex = Number(btn.dataset.week);
      uiState.rerender();
      return;
    }

    if (action === 'select-cycle') {
      uiState.selectedShopCycleDayId = btn.dataset.day;
      uiState.rerender();
      return;
    }

    if (action === 'toggle-auto') {
      store.toggleAutoShoppingItem(btn.dataset.key);
      return;
    }

    if (action === 'dismiss-auto') {
      store.dismissAutoShoppingItem(btn.dataset.key);
      return;
    }

    if (action === 'restore-dismissed') {
      store.restoreDismissedAutoItems();
      return;
    }

    if (action === 'toggle-manual') {
      store.toggleManualShoppingItem(btn.dataset.id);
      return;
    }

    if (action === 'inc-manual-qty') {
      store.adjustManualShoppingQty(btn.dataset.id, 1);
      return;
    }

    if (action === 'dec-manual-qty') {
      store.adjustManualShoppingQty(btn.dataset.id, -1);
      return;
    }

    if (action === 'edit-manual') {
      const item = (store.getState().shoppingManualItems || []).find((i) => i.id === btn.dataset.id);
      if (item) openEditManualItemSheet(store, item);
      return;
    }

    if (action === 'delete-manual') {
      store.deleteManualShoppingItem(btn.dataset.id);
      return;
    }

    if (action === 'restock-checked') {
      const res = store.restockCheckedItems(autoItems);
      const parts = [];
      if (res.byLoc.nevera) parts.push(`${res.byLoc.nevera} Nevera`);
      if (res.byLoc.congelador) parts.push(`${res.byLoc.congelador} Congelador`);
      if (res.byLoc.despensa) parts.push(`${res.byLoc.despensa} Despensa`);
      showToast(
        `Guardado (${res.total}): ${parts.join(', ')} + Historial`,
        'ok',
        4000
      );
      return;
    }

    if (action === 'copy-listonic-assistant') {
      try {
        await copyToClipboard(listonicAssistantText);
        showToast('Copiado: abre Listonic → Asistente → Pegar y enviar', 'ok', 3800);
      } catch {
        showToast('No se pudo acceder al portapapeles', 'warn');
      }
      return;
    }

    if (action === 'copy-listonic') {
      try {
        await copyToClipboard(listonicText);
        showToast('Copiado (1 por línea). Ideal para app.listonic.com o notas', 'ok', 3400);
      } catch {
        showToast('No se pudo acceder al portapapeles', 'warn');
      }
      return;
    }

    if (action === 'share-listonic') {
      const res = await shareToListonic(listonicText, `Compra del ${activeCycle.shopDayLabel}`);
      showToast(res.message, res.method === 'empty' ? 'warn' : 'ok', 3400);
      return;
    }

    if (action === 'open-scanner-barcode') {
      openProductScannerSheet(store, { defaultTab: 'barcode', defaultDestination: 'stock' });
      return;
    }

    if (action === 'open-scanner-photo') {
      openProductScannerSheet(store, { defaultTab: 'photo', defaultDestination: 'stock' });
      return;
    }

    if (action === 'open-listonic-hub') {
      openListonicHubSheet(store, uiState);
      return;
    }

    if (action === 'open-import-listonic') {
      openListonicImportSheet(store, '', { defaultTarget: 'stock' });
      return;
    }

    if (action === 'readd-frequent') {
      const key = btn.dataset.key || normalizeName(btn.dataset.name);
      const alreadyInAuto = autoItems.some((i) => i.key === key && !i.checked);
      if (alreadyInAuto) {
        showToast(`"${btn.dataset.name}" ya está pendiente en tu lista de la compra`, 'default');
        return;
      }
      store.addManualShoppingItem(
        btn.dataset.name,
        btn.dataset.qty || '1 ud',
        btn.dataset.loc || 'nevera',
        { recordInHistory: false }
      );
      showToast(`"${btn.dataset.name}" añadido a tu lista de la compra`, 'ok');
      return;
    }

    if (action === 'delete-history-item') {
      e.preventDefault();
      e.stopPropagation();
      store.removeProductFromPurchaseHistory(btn.dataset.key || btn.dataset.name);
      showToast(`"${btn.dataset.name}" quitado del historial`);
    }
  });
}

/**
 * Hoja independiente para todas las herramientas opcionales de Listonic
 * (deja la pantalla principal de Compra 100% limpia y se puede desactivar en Ajustes).
 */
export function openListonicHubSheet(store, uiState = {}) {
  const renderHubBody = (body, close) => {
    const state = store.getState();
    const includeQty = state.settings.listonicIncludeQuantities !== false;
    const pred = computePredictiveShoppingList(state, uiState.selectedShopCycleDayId);
    const manualItems = state.shoppingManualItems || [];
    const manualKeySet = new Set(manualItems.map((m) => normalizeName(m.name)));
    const visibleAuto = pred.autoItems.filter((a) => !manualKeySet.has(a.key));
    const totalPending =
      visibleAuto.filter((i) => !i.checked).length +
      manualItems.filter((i) => !i.checked).length;

    const listonicText = buildListonicText(visibleAuto, manualItems, includeQty);
    const listonicAssistantText = buildListonicAssistantText(visibleAuto, manualItems, includeQty);

    body.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <span style="font-size:13px; color:var(--text-secondary);">
          <strong>${totalPending}</strong> producto${totalPending === 1 ? '' : 's'} pendiente${totalPending === 1 ? '' : 's'} en tu lista actual.
        </span>
        <label style="display:flex; align-items:center; gap:5px; font-size:12.5px; font-weight:650; cursor:pointer;">
          <input type="checkbox" id="hub-chk-qty" ${includeQty ? 'checked' : ''} style="accent-color:var(--ok);" />
          Incluir cantidades
        </label>
      </div>

      <section class="listonic-card">
        <strong style="font-size:14px; color:var(--ok);">📤 Enviar de MesaViva a Listonic</strong>
        <button type="button" id="hub-copy-asst" class="btn btn--ok btn--sm btn--block" ${totalPending === 0 ? 'disabled' : ''}>
          🤖 Copiar para Asistente de Listonic (1 a 1)
        </button>
        <div class="btn-row">
          <button type="button" id="hub-copy-lines" class="btn btn--soft-ok btn--sm" ${totalPending === 0 ? 'disabled' : ''}>
            📋 Copiar 1 por línea
          </button>
          <button type="button" id="hub-share" class="btn btn--soft-ok btn--sm" ${totalPending === 0 ? 'disabled' : ''}>
            📤 Compartir
          </button>
        </div>
        <div class="helper-note" style="background:rgba(255,255,255,0.82); font-size:11.5px; color:#224c3a; padding:8px 10px;">
          • <strong>App móvil Listonic:</strong> pulsa <em>Copiar para Asistente</em> → en Listonic toca <strong>Asistente</strong> → <strong>Pegar y enviar</strong>.<br/>
          • <strong>Web Listonic:</strong> copia <em>1 por línea</em> y pega en <a href="https://app.listonic.com" target="_blank" rel="noopener noreferrer" style="color:var(--ok); font-weight:700;">app.listonic.com ↗</a>.
        </div>
        ${
          totalPending > 0
            ? `
          <details style="font-size:12px; color:#2b5c47;">
            <summary style="cursor:pointer; font-weight:650;">Ver texto generado</summary>
            <pre style="margin:6px 0 0; padding:8px; background:rgba(255,255,255,0.9); border-radius:8px; border:1px solid var(--ok-border); font-family:ui-monospace,monospace; font-size:12px; white-space:pre-wrap; user-select:all;">${escapeHtml(listonicText)}</pre>
          </details>
        `
            : ''
        }
      </section>

      <section class="card card--soft" style="display:flex; flex-direction:column; gap:8px;">
        <strong style="font-size:14px;">📥 Traer de Listonic a MesaViva</strong>
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Importa pendientes a <em>Compra</em> o guarda lo ya comprado directamente en <em>Nevera / Congelador / Despensa</em>.
        </p>
        <button type="button" id="hub-open-import" class="btn btn--primary btn--sm btn--block">
          📥 Importar lista desde Listonic
        </button>
      </section>

      <div class="helper-note">
        Cuando ya no necesites Listonic, puedes ocultar este botón desde <strong>⚙️ Ajustes → Integración con Listonic</strong>.
      </div>
    `;

    body.querySelector('#hub-chk-qty').addEventListener('change', (e) => {
      store.updateSettings({ listonicIncludeQuantities: e.target.checked });
      renderHubBody(body, close);
    });

    body.querySelector('#hub-copy-asst').addEventListener('click', async () => {
      try {
        await copyToClipboard(listonicAssistantText);
        showToast('Copiado: abre Listonic → Asistente → Pegar y enviar', 'ok', 3800);
      } catch {
        showToast('No se pudo acceder al portapapeles', 'warn');
      }
    });

    body.querySelector('#hub-copy-lines').addEventListener('click', async () => {
      try {
        await copyToClipboard(listonicText);
        showToast('Copiado (1 producto por línea)', 'ok', 3000);
      } catch {
        showToast('No se pudo acceder al portapapeles', 'warn');
      }
    });

    body.querySelector('#hub-share').addEventListener('click', async () => {
      const res = await shareToListonic(listonicText, `Compra del ${pred.activeCycle.shopDayLabel}`);
      showToast(res.message, res.method === 'empty' ? 'warn' : 'ok', 3400);
    });

    body.querySelector('#hub-open-import').addEventListener('click', () => {
      openListonicImportSheet(store, '');
    });
  };

  openSheet({
    title: '📲 Herramientas de Listonic',
    contentHtml: '',
    onMount: (body, close) => renderHubBody(body, close),
  });
}

function openEditManualItemSheet(store, item) {
  openSheet({
    title: `Editar · ${item.name}`,
    contentHtml: `
      <form id="edit-manual-shop-form" style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          <label for="em-name">Producto</label>
          <input id="em-name" class="input" type="text" required value="${escapeHtml(item.name)}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="em-qty">Cantidad y unidad</label>
            <input id="em-qty" class="input" type="text" placeholder="Ej. 4 paquetes, 2 L, 500 g" value="${escapeHtml(item.qty || '1 ud')}" />
          </div>
          <div class="field">
            <label for="em-loc">Al comprarlo, guardar en:</label>
            <select id="em-loc" class="select">
              ${LOCATIONS.map(
                (l) => `<option value="${l.id}" ${(item.location || 'nevera') === l.id ? 'selected' : ''}>${l.icon} ${l.label}</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="btn-row">
          <button type="button" id="btn-em-delete" class="btn btn--ghost-danger">Eliminar</button>
          <button type="submit" class="btn btn--primary">Guardar cambios</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      body.querySelector('#btn-em-delete').addEventListener('click', () => {
        store.deleteManualShoppingItem(item.id);
        close();
        showToast(`"${item.name}" eliminado de Compra`);
      });
      body.querySelector('#edit-manual-shop-form').addEventListener('submit', (e) => {
        e.preventDefault();
        store.updateManualShoppingItem(item.id, {
          name: body.querySelector('#em-name').value.trim(),
          qty: body.querySelector('#em-qty').value.trim() || '1 ud',
          location: body.querySelector('#em-loc').value,
        });
        close();
        showToast('Producto actualizado', 'ok');
      });
    },
  });
}

/**
 * Hoja inferior para importar una lista de Listonic (pegada o recibida por Share Target):
 * - Modo 'shopping' (por defecto): selecciona SOLO los productos NO marcados y los añade a Compra.
 * - Modo 'stock': selecciona los productos marcados/comprados y los guarda en Stock e Historial.
 */
export function openListonicImportSheet(store, initialText = '', { defaultTarget = 'shopping' } = {}) {
  let targetMode = defaultTarget === 'stock' ? 'stock' : 'shopping';
  let parsedMeta = { hasExplicitMarks: false, pendingCount: 0, boughtCount: 0, onlyLinkShared: false };
  let draftItems = [];

  openSheet({
    title: '📥 Importar desde Listonic',
    contentHtml: `
      <div class="segmented" role="tablist" aria-label="Destino de importación">
        <button type="button" class="segmented__btn ${targetMode === 'shopping' ? 'is-active' : ''}" data-li-target="shopping">
          🛒 Añadir a Compra
        </button>
        <button type="button" class="segmented__btn ${targetMode === 'stock' ? 'is-active' : ''}" data-li-target="stock">
          🧾 Historial y Stock
        </button>
      </div>

      <p id="listonic-mode-help" class="helper-note" style="margin:0;"></p>

      <div class="btn-row">
        <button type="button" id="btn-paste-listonic" class="btn btn--xs btn--soft-ok">📋 Pegar portapapeles</button>
        <button type="button" id="btn-sample-listonic" class="btn btn--xs btn--soft">✨ Cargar ejemplo Listonic</button>
      </div>

      <div class="field">
        <label for="listonic-import-text">Texto recibido / copiado de Listonic</label>
        <textarea id="listonic-import-text" class="textarea" placeholder="Pega aquí tu lista de Listonic (1 producto por línea). Los marcados con [x] o ✓ se omiten al importar a Compra...">${escapeHtml(initialText)}</textarea>
      </div>

      <div id="listonic-review-wrap" style="display:flex; flex-direction:column; gap:8px;"></div>

      <label id="listonic-update-stock-row" style="display:${targetMode === 'stock' ? 'flex' : 'none'}; align-items:center; gap:9px; font-size:13px; font-weight:650; cursor:pointer;">
        <input id="chk-listonic-update-stock" type="checkbox" checked style="width:18px; height:18px; accent-color:var(--ok);" />
        Sumar cantidades y poner como Disponible en stock
      </label>

      <button type="button" id="btn-save-listonic-import" class="btn btn--primary btn--block" disabled>
        🛒 Añadir a mi Lista de la Compra
      </button>
    `,
    onMount: (body, close) => {
      const textarea = body.querySelector('#listonic-import-text');
      const reviewWrap = body.querySelector('#listonic-review-wrap');
      const saveBtn = body.querySelector('#btn-save-listonic-import');
      const updateStockRow = body.querySelector('#listonic-update-stock-row');
      const updateStockChk = body.querySelector('#chk-listonic-update-stock');
      const modeHelpEl = body.querySelector('#listonic-mode-help');
      const pasteBtn = body.querySelector('#btn-paste-listonic');
      const sampleBtn = body.querySelector('#btn-sample-listonic');

      const locOrder = LOCATIONS.map((l) => l.id);
      let showSkippedDetails = false;

      const getSavedHistoryKeys = () => {
        const set = new Set();
        (store.getState().purchaseHistory || []).forEach((entry) => {
          (entry.items || []).forEach((it) => {
            const k = normalizeName(it.name);
            if (k) set.add(k);
          });
        });
        return set;
      };

      const getPendingShoppingKeys = () => {
        const st = store.getState();
        const set = new Set();
        const pred = computePredictiveShoppingList(st);
        (pred.autoItems || []).forEach((it) => {
          if (!it.checked && it.key) set.add(it.key);
        });
        (st.shoppingManualItems || []).forEach((it) => {
          if (!it.checked) {
            const k = normalizeName(it.name);
            if (k) set.add(k);
          }
        });
        return set;
      };

      const applyTargetSelectionAndSkipSaved = (items) => {
        const withSelection = applySelectionForTarget(items, targetMode, parsedMeta.hasExplicitMarks);
        const savedKeys = targetMode === 'stock' ? getSavedHistoryKeys() : getPendingShoppingKeys();
        const seenInPaste = new Set();

        return withSelection.map((item) => {
          const normName = normalizeName(item.name);
          const normRaw = normalizeName(item.rawName || item.name);
          const alreadySaved = Boolean(
            (normName && savedKeys.has(normName)) || (normRaw && savedKeys.has(normRaw))
          );
          const duplicateInPaste = Boolean(
            !alreadySaved &&
              ((normName && seenInPaste.has(normName)) || (normRaw && seenInPaste.has(normRaw)))
          );
          if (normName) seenInPaste.add(normName);
          if (normRaw) seenInPaste.add(normRaw);

          return {
            ...item,
            alreadySaved,
            duplicateInPaste,
            selected: alreadySaved || duplicateInPaste ? false : item.selected,
          };
        });
      };

      const updateModeUi = () => {
        body.querySelectorAll('[data-li-target]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.liTarget === targetMode);
        });
        updateStockRow.style.display = targetMode === 'stock' ? 'flex' : 'none';
        if (targetMode === 'shopping') {
          modeHelpEl.innerHTML =
            '<strong>Modo Lista de la Compra:</strong> se marcan <strong>solo los productos NO tachados</strong> que aún no estén en <em>Compra</em> (los ya añadidos se omiten automáticamente).';
          saveBtn.classList.remove('btn--ok');
          saveBtn.classList.add('btn--primary');
        } else {
          modeHelpEl.innerHTML =
            '<strong>Modo Historial de compras y Stock:</strong> añade a tu <em>Historial (A–Z)</em> solo los productos <strong>nuevos</strong> — los que ya tienes guardados en el historial se omiten automáticamente.';
          saveBtn.classList.remove('btn--primary');
          saveBtn.classList.add('btn--ok');
        }
      };

      const renderDraftRow = (item, idx) => `
        <div class="stock-row" style="padding:9px 10px; ${item.selected ? '' : 'opacity:0.55;'}">
          <input type="checkbox" data-li-check="${idx}" ${item.selected ? 'checked' : ''} style="width:19px; height:19px; accent-color:var(--ok); flex-shrink:0;" />
          <div class="stock-row__info">
            <div class="stock-row__name" style="font-size:13.5px; ${item.isBought && targetMode === 'shopping' ? 'text-decoration:line-through;' : ''}">
              ${escapeHtml(item.name)}
            </div>
            <div class="stock-row__sub">
              ${
                item.alreadySaved
                  ? `<span class="chip chip--ok" style="font-size:10.5px; padding:1px 7px;">${
                      targetMode === 'stock' ? '✓ Ya en historial (omitido)' : '✓ Ya en compra (omitido)'
                    }</span>`
                  : item.duplicateInPaste
                  ? '<span class="chip" style="font-size:10.5px; padding:1px 7px;">Repetido (omitido)</span>'
                  : item.isBought
                  ? '<span class="chip chip--ok" style="font-size:10.5px; padding:1px 7px;">✓ Ya marcado</span>'
                  : '<span class="chip chip--brand" style="font-size:10.5px; padding:1px 7px;">Nuevo</span>'
              }
              <button
                type="button"
                class="chip ${item.location === 'congelador' ? 'chip--ice' : item.location === 'despensa' ? 'chip--warn' : ''}"
                data-li-action="cycle-loc"
                data-idx="${idx}"
                style="font-size:10.5px; padding:1px 7px;"
              >
                ${LOC_ICON[item.location]} ${LOC_LABEL[item.location]}
              </button>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:3px; flex-shrink:0;">
            <button type="button" class="stepper__btn" data-li-action="dec-qty" data-idx="${idx}" aria-label="Restar" style="width:28px; height:32px; font-size:15px;">−</button>
            <input
              type="number"
              step="any"
              min="0.1"
              class="input"
              data-li-qty="${idx}"
              value="${item.qty}"
              style="width:46px; min-height:32px; padding:3px 4px; text-align:center; font-size:12.5px;"
            />
            <button type="button" class="stepper__btn" data-li-action="inc-qty" data-idx="${idx}" aria-label="Sumar" style="width:28px; height:32px; font-size:15px;">+</button>
            <input
              type="text"
              class="input"
              list="li-unit-list"
              data-li-unit="${idx}"
              value="${escapeHtml(item.unit)}"
              aria-label="Unidad"
              style="width:48px; min-height:32px; padding:3px 5px; text-align:center; font-size:11.5px;"
            />
          </div>
        </div>
      `;

      const renderReview = () => {
        const selectedCount = draftItems.filter((i) => i.selected).length;
        const newEntries = [];
        const skippedEntries = [];
        draftItems.forEach((item, idx) => {
          if (item.alreadySaved || item.duplicateInPaste) {
            skippedEntries.push({ item, idx });
          } else {
            newEntries.push({ item, idx });
          }
        });
        const skippedSavedCount = draftItems.filter((i) => i.alreadySaved).length;
        const duplicatePasteCount = draftItems.filter((i) => i.duplicateInPaste).length;
        const allNewSelected = newEntries.length > 0 && newEntries.every((e) => e.item.selected);

        saveBtn.disabled = selectedCount === 0;
        if (targetMode === 'shopping') {
          saveBtn.textContent =
            selectedCount > 0
              ? `🛒 Añadir ${selectedCount} producto${selectedCount > 1 ? 's' : ''} a Compra`
              : skippedSavedCount > 0 && newEntries.length === 0
              ? '✓ Todos ya están en tu Compra'
              : '🛒 Añadir a mi Lista de la Compra';
        } else {
          saveBtn.textContent =
            selectedCount > 0
              ? `✅ Guardar ${selectedCount} producto${selectedCount > 1 ? 's' : ''} en stock e historial`
              : skippedSavedCount > 0 && newEntries.length === 0
              ? '✓ Todos ya están en tu Historial'
              : '✅ Guardar compra en stock e historial';
        }

        if (parsedMeta.onlyLinkShared) {
          reviewWrap.innerHTML = `
            <div class="card" style="background:var(--warn-soft); border-color:var(--warn-border); font-size:12.5px; color:#78350f; line-height:1.45;">
              <strong>⚠️ Listonic ha compartido un enlace en lugar del texto de los productos.</strong><br/>
              Por seguridad de Listonic, una web externa no puede leer un enlace privado. En Listonic pulsa <strong>Compartir → Enviar como texto</strong> (o copia los productos) y vuelve a enviarlo aquí.
            </div>
          `;
          return;
        }

        if (!draftItems.length) {
          reviewWrap.innerHTML =
            '<div class="card card--soft" style="font-size:12.5px; color:var(--text-secondary);">Pega o comparte tu lista arriba para revisar los productos antes de guardar.</div>';
          return;
        }

        let summaryNote = '';
        if (newEntries.length === 0 && skippedSavedCount > 0) {
          summaryNote =
            targetMode === 'stock'
              ? `✓ Todos los productos (${skippedSavedCount}) ya están en tu historial`
              : `✓ Todos los productos (${skippedSavedCount}) ya están en tu Compra`;
        } else {
          const parts = [
            `${selectedCount} nuevo${selectedCount === 1 ? '' : 's'} seleccionado${selectedCount === 1 ? '' : 's'}`,
          ];
          if (skippedSavedCount > 0) {
            parts.push(
              `${skippedSavedCount} ya guardado${skippedSavedCount === 1 ? '' : 's'} omitido${
                skippedSavedCount === 1 ? '' : 's'
              }`
            );
          }
          if (duplicatePasteCount > 0) {
            parts.push(
              `${duplicatePasteCount} repetido${duplicatePasteCount === 1 ? '' : 's'} en el texto`
            );
          }
          if (targetMode === 'shopping' && parsedMeta.boughtCount > 0) {
            parts.push(`${parsedMeta.boughtCount} ya tachado${parsedMeta.boughtCount === 1 ? '' : 's'}`);
          }
          summaryNote = `✓ ${parts.join(' · ')}`;
        }

        const skippedNamesPreview = skippedEntries
          .slice(0, 3)
          .map((e) => e.item.name)
          .join(', ');
        const skippedExtra = skippedEntries.length > 3 ? ` y ${skippedEntries.length - 3} más` : '';

        reviewWrap.innerHTML = `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:12.5px; font-weight:700; color:var(--ok);">
            <span>${escapeHtml(summaryNote)}</span>
            ${
              newEntries.length > 0
                ? `<button type="button" class="btn btn--xs btn--soft" data-li-action="toggle-all">
                    ${allNewSelected ? 'Desmarcar nuevos' : 'Marcar nuevos'}
                  </button>`
                : ''
            }
          </div>
          ${
            newEntries.length > 0
              ? newEntries.map((e) => renderDraftRow(e.item, e.idx)).join('')
              : `<div class="card card--soft" style="font-size:12.5px; color:var(--text-secondary); line-height:1.45;">
                  No hay productos nuevos para importar${
                    targetMode === 'stock'
                      ? ' en tu historial'
                      : ' en tu lista de la compra'
                  }. Si quieres volver a añadir alguno igualmente, ábrelo abajo y márcalo.
                </div>`
          }
          ${
            skippedEntries.length > 0
              ? `
            <details id="li-skipped-details" class="card card--soft" style="padding:8px 10px;" ${
              showSkippedDetails || newEntries.length === 0 ? 'open' : ''
            }>
              <summary style="cursor:pointer; font-size:12px; font-weight:700; color:var(--text-secondary); line-height:1.4;">
                ⏭️ ${skippedEntries.length} ya guardado${skippedEntries.length === 1 ? '' : 's'} omitido${
                  skippedEntries.length === 1 ? '' : 's'
                } (${escapeHtml(skippedNamesPreview)}${escapeHtml(skippedExtra)})
              </summary>
              <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
                ${skippedEntries.map((e) => renderDraftRow(e.item, e.idx)).join('')}
              </div>
            </details>
          `
              : ''
          }
          <datalist id="li-unit-list">
            <option value="uds"></option>
            <option value="paquetes"></option>
            <option value="cajas"></option>
            <option value="g"></option>
            <option value="kg"></option>
            <option value="L"></option>
            <option value="ml"></option>
            <option value="pack"></option>
            <option value="bote"></option>
            <option value="bolsa"></option>
            <option value="tupper"></option>
          </datalist>
        `;

        const skippedDetailsEl = reviewWrap.querySelector('#li-skipped-details');
        if (skippedDetailsEl) {
          skippedDetailsEl.addEventListener('toggle', () => {
            showSkippedDetails = skippedDetailsEl.open;
          });
        }
      };

      const parseFromTextarea = () => {
        showSkippedDetails = false;
        const res = parseListonicText(textarea.value, store.getState().inventory);
        parsedMeta = {
          hasExplicitMarks: res.hasExplicitMarks,
          pendingCount: res.pendingCount,
          boughtCount: res.boughtCount,
          onlyLinkShared: res.onlyLinkShared,
        };
        draftItems = applyTargetSelectionAndSkipSaved(res.items);
        renderReview();
      };

      body.querySelectorAll('[data-li-target]').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          targetMode = tabBtn.dataset.liTarget;
          showSkippedDetails = false;
          updateModeUi();
          draftItems = applyTargetSelectionAndSkipSaved(draftItems);
          renderReview();
        });
      });

      textarea.addEventListener('input', parseFromTextarea);

      pasteBtn.addEventListener('click', async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.readText) {
            const clip = await navigator.clipboard.readText();
            if (clip) {
              textarea.value = clip;
              parseFromTextarea();
              showToast('Lista pegada desde el portapapeles', 'ok');
              return;
            }
          }
          showToast('Pega el texto directamente en el recuadro', 'warn');
        } catch {
          showToast('Mantén pulsado en el recuadro y elige Pegar', 'warn');
        }
      });

      sampleBtn.addEventListener('click', () => {
        textarea.value = LISTONIC_SAMPLE_TEXT;
        parseFromTextarea();
      });

      reviewWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-li-action]');
        if (!btn) return;
        const action = btn.dataset.liAction;

        if (action === 'toggle-all') {
          const eligible = draftItems.filter((i) => !i.alreadySaved && !i.duplicateInPaste);
          const allChecked = eligible.length > 0 && eligible.every((i) => i.selected);
          eligible.forEach((i) => {
            i.selected = !allChecked;
          });
          renderReview();
          return;
        }

        if (action === 'cycle-loc') {
          const idx = Number(btn.dataset.idx);
          const item = draftItems[idx];
          if (!item) return;
          const nextIdx = (locOrder.indexOf(item.location) + 1) % locOrder.length;
          item.location = locOrder[nextIdx];
          renderReview();
          return;
        }

        if (action === 'inc-qty' || action === 'dec-qty') {
          const idx = Number(btn.dataset.idx);
          const item = draftItems[idx];
          if (!item) return;
          const u = String(item.unit || '').toLowerCase().trim();
          const step = u === 'g' || u === 'gr' || u === 'ml' ? 50 : u === 'kg' || u === 'l' ? 0.5 : 1;
          const delta = action === 'inc-qty' ? 1 : -1;
          item.qty = Math.max(step < 1 ? 0.5 : 1, Math.round((item.qty + delta * step) * 100) / 100);
          renderReview();
        }
      });

      const handleReviewFieldEdit = (e) => {
        if (e.target.dataset.liQty !== undefined) {
          const idx = Number(e.target.dataset.liQty);
          const val = parseFloat(e.target.value);
          if (draftItems[idx] && Number.isFinite(val) && val > 0) {
            draftItems[idx].qty = val;
          }
        }
        if (e.target.dataset.liUnit !== undefined) {
          const idx = Number(e.target.dataset.liUnit);
          if (draftItems[idx]) {
            draftItems[idx].unit = e.target.value.trim() || 'ud';
          }
        }
      };

      reviewWrap.addEventListener('input', handleReviewFieldEdit);
      reviewWrap.addEventListener('change', (e) => {
        if (e.target.dataset.liCheck !== undefined) {
          const idx = Number(e.target.dataset.liCheck);
          if (draftItems[idx]) {
            draftItems[idx].selected = e.target.checked;
            renderReview();
          }
          return;
        }
        handleReviewFieldEdit(e);
      });

      saveBtn.addEventListener('click', () => {
        const chosen = draftItems.filter((i) => i.selected);
        if (!chosen.length) return;

        if (targetMode === 'shopping') {
          const added = store.importPendingToShoppingList(chosen);
          close();
          showToast(
            `${added} producto${added > 1 ? 's' : ''} pendiente${added > 1 ? 's' : ''} añadido${added > 1 ? 's' : ''} a Compra`,
            'ok',
            3400
          );
        } else {
          const updateStock = updateStockChk.checked;
          const res = store.importPurchaseFromListonic(chosen, {
            updateInventory: updateStock,
            clearFromShopping: updateStock,
            source: 'listonic',
          });
          const parts = [];
          if (res.byLoc.nevera) parts.push(`${res.byLoc.nevera} Nevera`);
          if (res.byLoc.congelador) parts.push(`${res.byLoc.congelador} Congelador`);
          if (res.byLoc.despensa) parts.push(`${res.byLoc.despensa} Despensa`);
          close();
          showToast(
            updateStock
              ? `Guardado en Historial + Stock (${res.total}): ${parts.join(', ')}`
              : `${res.total} producto${res.total > 1 ? 's' : ''} añadido${res.total > 1 ? 's' : ''} al Historial de compras`,
            'ok',
            4200
          );
        }
      });

      updateModeUi();
      if (initialText.trim()) {
        parseFromTextarea();
      } else {
        renderReview();
      }
    },
  });
}
