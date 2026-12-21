import { DAYS } from '../../domain/constants.js';
import {
  buildListonicText,
  computePredictiveShoppingList,
  copyToClipboard,
  shareToListonic,
} from '../../domain/shoppingEngine.js';
import { escapeHtml, showToast } from '../uiHelpers.js';

export function renderShoppingView(container, { store, uiState }) {
  const state = store.getState();
  const shoppingDays = state.settings.shoppingDays || ['lunes', 'jueves'];
  const includeQty = state.settings.listonicIncludeQuantities !== false;

  const prediction = computePredictiveShoppingList(state, uiState.selectedShopCycleDayId);
  const { cycles, activeCycle, upcomingCycle, autoItems, dismissedCount, coveredOkCount } = prediction;
  const manualItems = state.shoppingManualItems || [];

  const pendingAuto = autoItems.filter((i) => !i.checked).length;
  const pendingManual = manualItems.filter((i) => !i.checked).length;
  const totalPending = pendingAuto + pendingManual;
  const totalChecked =
    autoItems.filter((i) => i.checked).length + manualItems.filter((i) => i.checked).length;

  const listonicText = buildListonicText(autoItems, manualItems, includeQty);

  container.innerHTML = `
    <!-- Configuración de días de supermercado -->
    <section class="card">
      <div class="section-head">
        <h2 class="section-title">🛒 Días de supermercado</h2>
        <span style="font-size:12px; color:var(--ok); font-weight:650;">${shoppingDays.length} día${shoppingDays.length > 1 ? 's' : ''}/sem</span>
      </div>
      <div class="shop-days-grid" role="group" aria-label="Seleccionar días de compra">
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
      <p style="margin:8px 0 0; font-size:12px; color:var(--text-secondary);">
        Toca los días en los que vas a comprar. La app calcula automáticamente qué falta para cubrir hasta la siguiente compra.
      </p>
    </section>

    <!-- Selector de ciclo predictivo -->
    <section class="cycle-banner">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <strong style="font-size:14.5px; color:var(--brand-hover);">
          📅 Compra del ${escapeHtml(activeCycle.shopDayLabel)}
          ${activeCycle.shopDayId === upcomingCycle.shopDayId ? ' (próxima)' : ''}
        </strong>
        <span class="chip chip--brand" style="font-size:11.5px;">Cubre: ${escapeHtml(activeCycle.coveredDaysFullLabel)}</span>
      </div>

      ${
        cycles.length > 1
          ? `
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
        </div>
      `
          : ''
      }

      <div style="font-size:12.5px; color:var(--text-secondary);">
        Detectados <strong>${autoItems.length}</strong> ingredientes necesarios del menú (${coveredOkCount} ingredientes ya cubiertos en tu stock).
      </div>
    </section>

    <!-- Exportación / Compartir a Listonic -->
    <section class="listonic-card">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div>
          <strong style="font-size:14.5px; color:var(--ok);">📲 Exportar a Listonic</strong>
          <div style="font-size:12px; color:#2b5c47;">
            ${totalPending} producto${totalPending === 1 ? '' : 's'} pendiente${totalPending === 1 ? '' : 's'} en formato limpio (1 por línea)
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:5px; font-size:12px; font-weight:600; color:#2b5c47; cursor:pointer;">
          <input type="checkbox" id="chk-listonic-qty" ${includeQty ? 'checked' : ''} style="accent-color:var(--ok);" />
          Cantidades
        </label>
      </div>

      <div class="btn-row">
        <button type="button" class="btn btn--ok btn--sm" data-action="share-listonic" ${totalPending === 0 ? 'disabled' : ''}>
          📤 Enviar / Compartir a Listonic
        </button>
        <button type="button" class="btn btn--soft-ok btn--sm" data-action="copy-listonic" ${totalPending === 0 ? 'disabled' : ''}>
          📋 Copiar texto
        </button>
      </div>

      ${
        totalPending > 0
          ? `
        <details style="font-size:12px; color:#2b5c47;">
          <summary style="cursor:pointer; font-weight:650;">Ver texto limpio para Listonic</summary>
          <pre style="margin:7px 0 0; padding:9px 10px; background:rgba(255,255,255,0.85); border-radius:9px; border:1px solid var(--ok-border); font-family:ui-monospace,monospace; font-size:12px; white-space:pre-wrap; user-select:all;">${escapeHtml(listonicText)}</pre>
        </details>
      `
          : ''
      }
    </section>

    ${
      totalChecked > 0
        ? `
      <button type="button" class="btn btn--primary btn--block" data-action="restock-checked">
        ✅ Guardar ${totalChecked} comprado${totalChecked > 1 ? 's' : ''} en Nevera / Despensa
      </button>
    `
        : ''
    }

    <!-- Lista automática predictiva -->
    <section>
      <div class="section-head">
        <h2 class="section-title">🤖 Faltantes del menú (${autoItems.length})</h2>
        ${
          dismissedCount > 0
            ? `<button type="button" class="btn btn--xs btn--soft" data-action="restore-dismissed">Restaurar ${dismissedCount} oculto${dismissedCount > 1 ? 's' : ''}</button>`
            : ''
        }
      </div>

      <div class="stock-list">
        ${
          autoItems.length
            ? autoItems
                .map(
                  (item) => `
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
                    <strong>${escapeHtml(item.reason)}</strong> · Para ${escapeHtml(item.mealContext)}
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
            `
                )
                .join('')
            : `
          <div class="card card--soft" style="text-align:center; padding:16px; font-size:13px; color:var(--ok);">
            🎉 ¡Tienes todo cubierto en casa para los platos de ${escapeHtml(activeCycle.coveredDaysFullLabel)}!
          </div>
        `
        }
      </div>
    </section>

    <!-- Productos extra / manuales -->
    <section>
      <div class="section-head">
        <h2 class="section-title">✍️ Extras manuales (${manualItems.length})</h2>
      </div>

      <form id="manual-shop-form" style="display:flex; gap:6px; margin-bottom:10px;">
        <input type="text" id="manual-shop-name" class="input" placeholder="Añadir producto (ej. Leche, Pan...)" style="flex:1.5 1 0; min-height:42px;" required />
        <input type="text" id="manual-shop-qty" class="input" placeholder="Cant." style="flex:0.7 1 0; min-height:42px;" />
        <button type="submit" class="btn btn--primary btn--sm" style="min-height:42px;">+</button>
      </form>

      <div class="stock-list">
        ${
          manualItems.length
            ? manualItems
                .map(
                  (item) => `
              <div class="shop-item ${item.checked ? 'is-checked' : ''}">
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
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                    <span class="shop-item__name">${escapeHtml(item.name)}</span>
                    ${item.qty ? `<span class="chip" style="font-size:11px; padding:2px 8px;">${escapeHtml(item.qty)}</span>` : ''}
                  </div>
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
            `
                )
                .join('')
            : '<p style="margin:0; font-size:12.5px; color:var(--text-muted); text-align:center;">No has añadido productos manuales extra.</p>'
        }
      </div>
    </section>
  `;

  bindShoppingEvents(container, { store, uiState, autoItems, listonicText, activeCycle });
}

function bindShoppingEvents(container, { store, uiState, autoItems, listonicText, activeCycle }) {
  const qtyToggle = container.querySelector('#chk-listonic-qty');
  if (qtyToggle) {
    qtyToggle.addEventListener('change', (e) => {
      store.updateSettings({ listonicIncludeQuantities: e.target.checked });
    });
  }

  const manualForm = container.querySelector('#manual-shop-form');
  if (manualForm) {
    manualForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = container.querySelector('#manual-shop-name');
      const qtyInput = container.querySelector('#manual-shop-qty');
      if (!nameInput.value.trim()) return;
      store.addManualShoppingItem(nameInput.value.trim(), qtyInput.value.trim());
      showToast(`Añadido a la compra: ${nameInput.value.trim()}`, 'ok');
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

    if (action === 'delete-manual') {
      store.deleteManualShoppingItem(btn.dataset.id);
      return;
    }

    if (action === 'restock-checked') {
      const moved = store.restockCheckedItems(autoItems);
      showToast(`${moved} producto${moved > 1 ? 's' : ''} guardado${moved > 1 ? 's' : ''} en tu inventario`, 'ok');
      return;
    }

    if (action === 'copy-listonic') {
      try {
        await copyToClipboard(listonicText);
        showToast('Copiado en formato limpio para pegar en Listonic', 'ok');
      } catch {
        showToast('No se pudo acceder al portapapeles', 'warn');
      }
      return;
    }

    if (action === 'share-listonic') {
      const res = await shareToListonic(listonicText, `Compra del ${activeCycle.shopDayLabel}`);
      showToast(res.message, res.method === 'empty' ? 'warn' : 'ok', 3400);
    }
  });
}
