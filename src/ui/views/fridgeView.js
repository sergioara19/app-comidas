import { LOCATIONS, STOCK_STATUSES } from '../../domain/constants.js';
import { formatNumber, stripAccents } from '../../domain/normalizer.js';
import { escapeHtml, openSheet, showToast } from '../uiHelpers.js';
import { openProductScannerSheet } from './scannerSheet.js';

const FRIDGE_TABS = [
  { id: 'nevera', label: 'Nevera', icon: '🧊' },
  { id: 'despensa', label: 'Despensa', icon: '🥫' },
];

export function renderFridgeView(container, { store, uiState }) {
  const state = store.getState();
  const activeLocation = uiState.fridgeLocation === 'despensa' ? 'despensa' : 'nevera';
  const statusFilter = uiState.fridgeStatusFilter || 'todos';
  const query = uiState.fridgeSearch || '';

  const countsByLoc = {};
  FRIDGE_TABS.forEach((loc) => {
    countsByLoc[loc.id] = state.inventory.filter((i) => i.location === loc.id).length;
  });

  const qNorm = stripAccents(query).toLowerCase().trim();
  const filtered = state.inventory
    .filter((item) => item.location === activeLocation)
    .filter((item) => (statusFilter === 'todos' ? true : item.status === statusFilter))
    .filter((item) => (!qNorm ? true : stripAccents(item.name).toLowerCase().includes(qNorm)))
    .sort((a, b) => {
      const rank = { agotado: 0, poco: 1, disponible: 2 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return a.name.localeCompare(b.name, 'es');
    });

  container.innerHTML = `
    <div class="segmented" role="tablist" aria-label="Nevera o Despensa">
      ${FRIDGE_TABS.map(
        (loc) => `
        <button
          type="button"
          class="segmented__btn ${activeLocation === loc.id ? 'is-active' : ''}"
          data-action="select-loc"
          data-loc="${loc.id}"
        >
          <span>${loc.icon} ${loc.label}</span>
          <span class="pill-count">${countsByLoc[loc.id]}</span>
        </button>
      `
      ).join('')}
    </div>

    <div style="display:flex; gap:8px; align-items:center;">
      <div class="search-bar" style="flex:1 1 auto;">
        <span aria-hidden="true">🔍</span>
        <input
          type="search"
          id="fridge-search-input"
          placeholder="Buscar en ${escapeHtml(FRIDGE_TABS.find((l) => l.id === activeLocation)?.label || '')}..."
          value="${escapeHtml(query)}"
        />
      </div>
      <button type="button" class="btn btn--soft-brand btn--sm" data-action="scan-stock" title="Escanear código de barras o foto" style="min-height:44px; padding:0 11px;">
        📷
      </button>
      <button type="button" class="btn btn--primary btn--sm" data-action="add-stock" style="min-height:44px;">
        + Añadir
      </button>
    </div>

    ${
      activeLocation === 'despensa'
        ? '<div class="helper-note">🥫 Aquí puedes guardar alimentos secos y también <strong>productos de hogar, limpieza o higiene</strong> (papel, detergente, gel...). Lo que pase a <strong>Poco</strong> o <strong>Agotado</strong> se añade automáticamente a <strong>Compra</strong>.</div>'
        : ''
    }

    <div class="filter-pills" role="group" aria-label="Filtrar por estado">
      ${[
        { id: 'todos', label: 'Todos' },
        { id: 'disponible', label: '🟢 Disponible' },
        { id: 'poco', label: '🟠 Poco' },
        { id: 'agotado', label: '🔴 Agotado' },
      ]
        .map(
          (f) => `
        <button
          type="button"
          class="filter-pill ${statusFilter === f.id ? 'is-active' : ''}"
          data-action="filter-status"
          data-status="${f.id}"
        >
          ${f.label}
        </button>
      `
        )
        .join('')}
    </div>

    <div class="stock-list">
      ${
        filtered.length
          ? filtered.map((item) => renderStockRow(item)).join('')
          : `
        <div class="card empty-state">
          <div class="empty-state__icon">🧺</div>
          <h3 class="empty-state__title">Sin productos aquí</h3>
          <p class="empty-state__desc">No hay coincidencias con este filtro. Añade un producto o cambia de ubicación.</p>
          <button type="button" class="btn btn--soft-brand btn--sm" data-action="add-stock">+ Añadir producto</button>
        </div>
      `
      }
    </div>
  `;

  bindFridgeEvents(container, { store, uiState, activeLocation });
}

export function renderStockRow(item, extraMetaHtml = '') {
  const statusLabel = STOCK_STATUSES.find((s) => s.id === item.status)?.label || item.status;
  return `
    <article class="stock-row">
      <div class="stock-row__info">
        <button
          type="button"
          class="stock-row__name"
          data-action="edit-stock"
          data-id="${item.id}"
          style="text-align:left;"
          title="Toca para editar"
        >
          ${escapeHtml(item.name)}
        </button>
        <div class="stock-row__sub">
          <button
            type="button"
            class="status-btn status-btn--${item.status}"
            data-action="cycle-status"
            data-id="${item.id}"
            title="Toca para cambiar estado rápidamente"
          >
            ${escapeHtml(statusLabel)}
          </button>
          ${extraMetaHtml || '<span style="font-size:11.5px; color:var(--text-muted);">toca estado o edita</span>'}
        </div>
      </div>

      <div class="stepper" aria-label="Cantidad de ${escapeHtml(item.name)}">
        <button type="button" class="stepper__btn" data-action="dec-qty" data-id="${item.id}" aria-label="Restar">−</button>
        <span class="stepper__val" data-action="edit-stock" data-id="${item.id}">
          ${formatNumber(item.qty)} <span style="font-weight:500; font-size:11px; color:var(--text-secondary);">${escapeHtml(item.unit)}</span>
        </span>
        <button type="button" class="stepper__btn" data-action="inc-qty" data-id="${item.id}" aria-label="Sumar">+</button>
      </div>
    </article>
  `;
}

function bindFridgeEvents(container, { store, uiState, activeLocation }) {
  const searchInput = container.querySelector('#fridge-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      uiState.fridgeSearch = e.target.value;
      const pos = e.target.selectionStart;
      uiState.rerender();
      const refreshed = document.getElementById('fridge-search-input');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(pos, pos);
      }
    });
  }

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'select-loc') {
      uiState.fridgeLocation = btn.dataset.loc;
      uiState.rerender();
      return;
    }

    if (action === 'filter-status') {
      uiState.fridgeStatusFilter = btn.dataset.status;
      uiState.rerender();
      return;
    }

    if (action === 'inc-qty') {
      store.adjustInventoryQty(btn.dataset.id, 1);
      return;
    }

    if (action === 'dec-qty') {
      store.adjustInventoryQty(btn.dataset.id, -1);
      return;
    }

    if (action === 'cycle-status') {
      store.cycleInventoryStatus(btn.dataset.id);
      return;
    }

    if (action === 'scan-stock') {
      openProductScannerSheet(store, {
        defaultTab: 'barcode',
        defaultDestination: 'stock',
        defaultLocation: activeLocation,
      });
      return;
    }

    if (action === 'add-stock') {
      openStockEditorSheet(store, null, activeLocation);
      return;
    }

    if (action === 'edit-stock') {
      const item = store.getState().inventory.find((i) => i.id === btn.dataset.id);
      if (item) openStockEditorSheet(store, item, activeLocation);
    }
  });
}

export function openStockEditorSheet(store, existing, defaultLocation = 'nevera') {
  const isEdit = Boolean(existing);

  openSheet({
    title: isEdit ? `Editar · ${existing.name}` : defaultLocation === 'congelador' ? '❄️ Nuevo producto congelado' : 'Nuevo producto en inventario',
    contentHtml: `
      <form id="stock-editor-form" style="display:flex; flex-direction:column; gap:12px;">
        <div class="field">
          <label for="stock-name">Producto</label>
          <input id="stock-name" class="input" type="text" required placeholder="${
            defaultLocation === 'congelador'
              ? 'Ej. Lomos de merluza, Croquetas caseras...'
              : defaultLocation === 'despensa'
              ? 'Ej. Caldo de pollo, Papel higiénico, Detergente...'
              : 'Ej. Leche, Tomates, Yogures...'
          }" value="${escapeHtml(existing?.name || '')}" />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="stock-loc">Ubicación</label>
            <select id="stock-loc" class="select">
              ${LOCATIONS.map(
                (l) => `<option value="${l.id}" ${(existing?.location || defaultLocation) === l.id ? 'selected' : ''}>${l.icon} ${l.label}</option>`
              ).join('')}
            </select>
          </div>

          <div class="field">
            <label for="stock-status">Estado</label>
            <select id="stock-status" class="select">
              ${STOCK_STATUSES.map(
                (s) => `<option value="${s.id}" ${(existing?.status || 'disponible') === s.id ? 'selected' : ''}>${s.label}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="stock-qty">Cantidad actual</label>
            <input id="stock-qty" class="input" type="number" step="any" min="0" value="${existing ? existing.qty : 1}" />
          </div>

          <div class="field">
            <label for="stock-unit">Unidad</label>
            <input id="stock-unit" class="input" type="text" list="unit-suggestions" placeholder="uds, g, kg, L, tupper..." value="${escapeHtml(existing?.unit || 'uds')}" />
            <datalist id="unit-suggestions">
              <option value="uds"></option>
              <option value="paquetes"></option>
              <option value="cajas"></option>
              <option value="g"></option>
              <option value="kg"></option>
              <option value="L"></option>
              <option value="ml"></option>
              <option value="tupper"></option>
              <option value="bolsa"></option>
              <option value="bote"></option>
              <option value="pack"></option>
              <option value="latas"></option>
            </datalist>
          </div>
        </div>

        <div class="field">
          <label for="stock-low">Avisar "Poco" cuando quede igual o menos de:</label>
          <input id="stock-low" class="input" type="number" step="any" min="0" value="${existing ? existing.lowThreshold ?? 1 : 1}" />
        </div>

        <div class="btn-row" style="margin-top:4px;">
          ${isEdit ? '<button type="button" id="btn-del-stock" class="btn btn--ghost-danger">Eliminar</button>' : ''}
          <button type="submit" class="btn btn--primary">${isEdit ? 'Guardar cambios' : 'Añadir al stock'}</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const form = body.querySelector('#stock-editor-form');
      const delBtn = body.querySelector('#btn-del-stock');
      const qtyInput = body.querySelector('#stock-qty');
      const statusSel = body.querySelector('#stock-status');
      const lowInput = body.querySelector('#stock-low');

      qtyInput.addEventListener('input', () => {
        const val = parseFloat(qtyInput.value);
        const low = parseFloat(lowInput.value) || 1;
        if (Number.isFinite(val)) {
          statusSel.value = store.computeStatusFromQty(val, low);
        }
      });

      if (delBtn) {
        delBtn.addEventListener('click', () => {
          store.deleteInventoryItem(existing.id);
          close();
          showToast(`"${existing.name}" eliminado del stock`);
        });
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          name: body.querySelector('#stock-name').value.trim(),
          location: body.querySelector('#stock-loc').value,
          status: statusSel.value,
          qty: Math.max(0, parseFloat(qtyInput.value) || 0),
          unit: body.querySelector('#stock-unit').value.trim() || 'uds',
          lowThreshold: Math.max(0, parseFloat(lowInput.value) || 1),
        };
        if (!payload.name) return;

        if (isEdit) {
          store.updateInventoryItem(existing.id, payload);
          showToast(`Actualizado: ${payload.name}`, 'ok');
        } else {
          store.addInventoryItem(payload);
          showToast(`Añadido: ${payload.name}`, 'ok');
        }
        close();
      });
    },
  });
}
