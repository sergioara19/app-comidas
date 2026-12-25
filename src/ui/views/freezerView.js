import { DAYS, MEAL_SLOTS, getTomorrowDayId } from '../../domain/constants.js';
import { buildDefrostWhatsAppUrl, getTomorrowDefrostPlan } from '../../domain/defrostEngine.js';
import { getAllMealIngredients } from '../../domain/mealModel.js';
import { ingredientsMatch, stripAccents } from '../../domain/normalizer.js';
import { escapeHtml } from '../uiHelpers.js';
import { openStockEditorSheet, renderStockRow } from './fridgeView.js';
import { openProductScannerSheet } from './scannerSheet.js';

/**
 * Encuentra en qué días del menú semanal se usa un producto congelado concreto.
 */
function getPlannedDaysForFrozenItem(itemName, menu) {
  const daysFound = [];
  DAYS.forEach((day) => {
    const dayMenu = menu[day.id] || {};
    const used = MEAL_SLOTS.some((slot) => {
      const meal = dayMenu[slot.id];
      if (!meal) return false;
      return getAllMealIngredients(meal).some((ing) => ing.frozen && ingredientsMatch(ing.name, itemName));
    });
    if (used) daysFound.push(day);
  });
  return daysFound;
}

export function renderFreezerView(container, { store, uiState }) {
  const state = store.getState();
  const statusFilter = uiState.freezerStatusFilter || 'todos';
  const query = uiState.freezerSearch || '';
  const tomorrowId = getTomorrowDayId();
  const defrostPlan = getTomorrowDefrostPlan(state);
  const activeWeekIdx =
    uiState.selectedWeekIndex !== null && uiState.selectedWeekIndex !== undefined
      ? uiState.selectedWeekIndex
      : store.getCurrentWeekIndex();
  const activeWeekMenu = store.getWeekMenu(activeWeekIdx);
  const tomorrowNames = new Set(defrostPlan.items.map((i) => i.name.toLowerCase().trim()));

  const allFrozen = state.inventory.filter((i) => i.location === 'congelador');
  const availableCount = allFrozen.filter((i) => i.status === 'disponible' && i.qty > 0).length;
  const lowOrOutCount = allFrozen.length - availableCount;

  const qNorm = stripAccents(query).toLowerCase().trim();
  const filtered = allFrozen
    .filter((item) => (statusFilter === 'todos' ? true : item.status === statusFilter))
    .filter((item) => (!qNorm ? true : stripAccents(item.name).toLowerCase().includes(qNorm)))
    .sort((a, b) => {
      const rank = { agotado: 0, poco: 1, disponible: 2 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return a.name.localeCompare(b.name, 'es');
    });

  const defrostWaUrl = buildDefrostWhatsAppUrl(defrostPlan, state.settings.defrostWhatsAppPhone);
  const defrostBoxHtml = defrostPlan.items.length
    ? `
      <section class="defrost-banner ${defrostPlan.allDone ? 'defrost-banner--done' : ''}">
        <div class="defrost-head">
          <div>
            <h2 class="defrost-title">
              ${defrostPlan.allDone ? '✅ Ya sacado para mañana' : `❄️ Sacar hoy para mañana (${escapeHtml(defrostPlan.tomorrowLabel)})`}
            </h2>
            <p class="defrost-sub">
              ${allFrozen.length} productos en congelador · ${availableCount} disponibles${lowOrOutCount ? ` · ${lowOrOutCount} bajo/agotado` : ''}
            </p>
          </div>
          <a
            href="${escapeHtml(defrostWaUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn--xs btn--soft-ok"
            style="text-decoration:none; flex-shrink:0;"
          >
            💬 WhatsApp
          </a>
        </div>
        <div class="defrost-list">
          ${defrostPlan.items
            .map(
              (item) => `
            <button
              type="button"
              class="defrost-item ${item.done ? 'is-done' : ''}"
              data-action="toggle-defrost"
              data-key="${escapeHtml(item.key)}"
            >
              <span class="check-circle ${item.done ? 'is-checked' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>
              <span class="defrost-item-info" style="text-align:left;">
                <span class="defrost-item-name">${escapeHtml(item.name)}${item.qty ? ` · ${escapeHtml(item.qty)}` : ''}</span>
                <span class="defrost-item-meta" style="display:block;">${item.slotIcon} ${escapeHtml(item.slotLabel)}: ${escapeHtml(item.mealName)}</span>
              </span>
              <span class="chip ${item.done ? 'chip--ok' : 'chip--ice'}" style="font-size:11px;">${item.done ? 'Sacado' : 'Sacar'}</span>
            </button>
          `
            )
            .join('')}
        </div>
      </section>
    `
    : `
      <section class="defrost-banner defrost-banner--done" style="background:linear-gradient(135deg,#e0f2fe 0%,#f8fafc 100%); border-color:var(--ice-border);">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <div>
            <h2 class="defrost-title" style="color:var(--ice-deep);">❄️ Tu congelador al día</h2>
            <p class="defrost-sub">
              ${allFrozen.length} productos guardados · ${availableCount} disponibles · mañana no hace falta descongelar nada.
            </p>
          </div>
        </div>
      </section>
    `;

  container.innerHTML = `
    ${defrostBoxHtml}

    <div style="display:flex; gap:8px; align-items:center;">
      <div class="search-bar" style="flex:1 1 auto;">
        <span aria-hidden="true">🔍</span>
        <input
          type="search"
          id="freezer-search-input"
          placeholder="Buscar en Congelador..."
          value="${escapeHtml(query)}"
        />
      </div>
      <button type="button" class="btn btn--soft-ice btn--sm" data-action="scan-frozen" title="Escanear producto congelado" style="min-height:44px; padding:0 11px;">
        📷
      </button>
      <button type="button" class="btn btn--ice btn--sm" data-action="add-frozen" style="min-height:44px;">
        + Añadir
      </button>
    </div>

    <div class="filter-pills" role="group" aria-label="Filtrar congelados por estado">
      ${[
        { id: 'todos', label: `Todos (${allFrozen.length})` },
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
          ? filtered
              .map((item) => {
                const plannedDays = getPlannedDaysForFrozenItem(item.name, activeWeekMenu);
                const isTomorrow =
                  plannedDays.some((d) => d.id === tomorrowId) ||
                  tomorrowNames.has(item.name.toLowerCase().trim());
                const metaHtml = plannedDays.length
                  ? `<span class="chip ${isTomorrow ? 'chip--ice' : ''}" style="font-size:11px; padding:2px 7px;">
                      ${isTomorrow ? '❄️ Mañana · ' : '📅 '}${plannedDays.map((d) => d.label.slice(0, 3)).join(', ')}
                    </span>`
                  : '<span style="font-size:11.5px; color:var(--text-muted);">Libre esta semana</span>';
                return renderStockRow(item, metaHtml);
              })
              .join('')
          : `
        <div class="card empty-state">
          <div class="empty-state__icon">❄️</div>
          <h3 class="empty-state__title">Sin congelados con este filtro</h3>
          <p class="empty-state__desc">Añade carnes, pescados, verduras o tuppers congelados para tener controlado tu stock.</p>
          <button type="button" class="btn btn--soft-ice btn--sm" data-action="add-frozen">+ Añadir al congelador</button>
        </div>
      `
      }
    </div>
  `;

  bindFreezerEvents(container, { store, uiState });
}

function bindFreezerEvents(container, { store, uiState }) {
  const searchInput = container.querySelector('#freezer-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      uiState.freezerSearch = e.target.value;
      const pos = e.target.selectionStart;
      uiState.rerender();
      const refreshed = document.getElementById('freezer-search-input');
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

    if (action === 'toggle-defrost') {
      store.toggleDefrostItem(btn.dataset.key);
      return;
    }

    if (action === 'filter-status') {
      uiState.freezerStatusFilter = btn.dataset.status;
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

    if (action === 'scan-frozen') {
      openProductScannerSheet(store, {
        defaultTab: 'barcode',
        defaultDestination: 'stock',
        defaultLocation: 'congelador',
      });
      return;
    }

    if (action === 'add-frozen') {
      openStockEditorSheet(store, null, 'congelador');
      return;
    }

    if (action === 'edit-stock') {
      const item = store.getState().inventory.find((i) => i.id === btn.dataset.id);
      if (item) openStockEditorSheet(store, item, 'congelador');
    }
  });
}
