import { DAYS, MEAL_SLOTS } from '../../domain/constants.js';
import { getMealCourses } from '../../domain/mealModel.js';
import { getDishVariations, getRecipeExternalLinks, getRecipesFromStock } from '../../domain/recipeEngine.js';
import { escapeHtml, openAssignToMenuSheet, showToast } from '../uiHelpers.js';

export function renderRecipesView(container, { store, uiState }) {
  const state = store.getState();
  const mode = uiState.recipesMode || 'vary'; // 'vary' | 'stock'

  const tabsHtml = `
    <div class="segmented" role="tablist" aria-label="Modo de recetas">
      <button type="button" class="segmented__btn ${mode === 'vary' ? 'is-active' : ''}" data-action="set-rec-mode" data-mode="vary">
        ✨ Variar un plato
      </button>
      <button type="button" class="segmented__btn ${mode === 'stock' ? 'is-active' : ''}" data-action="set-rec-mode" data-mode="stock">
        🥗 Con lo que hay
      </button>
    </div>
  `;

  if (mode === 'vary') {
    renderVaryMode(container, { store, uiState, state, tabsHtml });
  } else {
    renderStockMode(container, { store, uiState, state, tabsHtml });
  }
}

function renderExternalRecipeLinks(recipe) {
  const links = getRecipeExternalLinks(recipe);
  if (!links.length) return '';
  return `
    <div class="recipe-links-bar">
      <span class="recipe-links-label">📖 Ver elaboración paso a paso en:</span>
      <div class="recipe-links-row">
        ${links
          .map(
            (lnk) => `
          <a
            href="${escapeHtml(lnk.url)}"
            target="_blank"
            rel="noopener noreferrer"
            class="ext-link-pill ${lnk.primary ? 'ext-link-pill--primary' : ''}"
          >
            ${escapeHtml(lnk.short)} ↗
          </a>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function getAllMenuDishes(menu) {
  const list = [];
  DAYS.forEach((day) => {
    MEAL_SLOTS.forEach((slot) => {
      const meal = (menu[day.id] || {})[slot.id];
      if (!meal) return;
      getMealCourses(meal).forEach((course) => {
        if (course.courseKey === 'dessert') return;
        const whoPart = course.forWho ? ` · ${course.forWho}` : '';
        const courseSuffix =
          course.courseKey === 'first'
            ? ` (1º${whoPart})`
            : course.courseKey === 'second'
            ? ` (2º${whoPart})`
            : whoPart
            ? ` (${course.forWho})`
            : '';
        list.push({
          key: `${day.id}|${slot.id}|${course.courseKey}|${course.dishIndex || 0}`,
          label: `${day.label} ${slot.label}${courseSuffix} · ${course.name}`,
          dishName: course.name,
          ingredients: (course.ingredients || []).map((i) => i.name),
        });
      });
    });
  });
  return list;
}

function renderVaryMode(container, { store, uiState, state, tabsHtml }) {
  const menuDishes = getAllMenuDishes(state.menu);

  if (!uiState.varyIngredients || uiState.varyIngredients.length === 0) {
    if (menuDishes.length > 0) {
      uiState.varySelectedDishKey = menuDishes[0].key;
      uiState.varyDishName = menuDishes[0].dishName;
      uiState.varyIngredients = [...menuDishes[0].ingredients];
    } else {
      uiState.varyDishName = 'Puré de verduras';
      uiState.varyIngredients = ['Patatas', 'Zanahoria', 'Calabacín', 'Judías verdes'];
    }
  }

  const variations = getDishVariations({
    dishName: uiState.varyDishName || '',
    ingredients: uiState.varyIngredients || [],
  });

  container.innerHTML = `
    ${tabsHtml}

    <section class="card" style="display:flex; flex-direction:column; gap:11px;">
      <div class="field">
        <label for="vary-dish-select">Elige un plato de tu menú actual</label>
        <select id="vary-dish-select" class="select">
          <option value="__custom__" ${uiState.varySelectedDishKey === '__custom__' ? 'selected' : ''}>✍️ Ingredientes libres...</option>
          ${menuDishes
            .map(
              (d) =>
                `<option value="${escapeHtml(d.key)}" ${uiState.varySelectedDishKey === d.key ? 'selected' : ''}>${escapeHtml(d.label)}</option>`
            )
            .join('')}
        </select>
      </div>

      <div class="field">
        <label>Ingredientes base seleccionados</label>
        <div class="chip-list">
          ${(uiState.varyIngredients || [])
            .map(
              (ing, idx) => `
            <button type="button" class="chip chip--brand" data-action="remove-vary-ing" data-idx="${idx}" title="Quitar ingrediente">
              ${escapeHtml(ing)} ✕
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <form id="add-vary-ing-form" style="display:flex; gap:6px;">
        <input type="text" id="vary-ing-input" class="input" placeholder="Añadir ingrediente (ej. boniato, puerro...)" style="min-height:40px;" />
        <button type="submit" class="btn btn--soft-brand btn--sm" style="min-height:40px;">+ Añadir</button>
      </form>

      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="btn btn--xs btn--soft" data-action="preset-pure">
          🥔 Ejemplo: Patatas, zanahoria, calabacín, judías
        </button>
      </div>
    </section>

    <!-- Bloque 1: Toques y cambios de ingredientes -->
    <section>
      <div class="section-head">
        <h2 class="section-title">🔄 Toques e ingredientes alternativos</h2>
      </div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${variations.swaps
          .map(
            (s) => `
          <article class="swap-card">
            <div class="swap-card__head">💡 ${escapeHtml(s.title)}</div>
            <div class="swap-card__text">${escapeHtml(s.detail)}</div>
            <div style="margin-top:4px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <span class="chip" style="font-size:11px;">Sobre: ${escapeHtml(s.forIngredient)}</span>
              <button type="button" class="btn btn--xs btn--soft-ok" data-action="add-swap-shop" data-name="${escapeHtml(s.suggestedAdd)}">
                + Añadir "${escapeHtml(s.suggestedAdd)}" a compra
              </button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    </section>

    <!-- Bloque 2: Recetas totalmente distintas con esos mismos ingredientes -->
    <section>
      <div class="section-head">
        <h2 class="section-title">🍽️ Platos distintos con esa misma base</h2>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px;">
        ${
          variations.alternatives.length
            ? variations.alternatives
                .map(
                  (alt, idx) => `
              <article class="card recipe-card">
                <div class="recipe-header">
                  <div>
                    <h3 class="recipe-title">${escapeHtml(alt.name)}</h3>
                    <p class="recipe-desc">${escapeHtml(alt.description)}</p>
                  </div>
                  <span class="chip chip--brand" style="flex-shrink:0;">⏱ ${escapeHtml(alt.time || '25 min')}</span>
                </div>

                <div class="chip-list">
                  ${alt.style ? `<span class="chip chip--ok">${escapeHtml(alt.style)}</span>` : ''}
                  ${(alt.ingredients || [])
                    .slice(0, 6)
                    .map((i) => `<span class="chip">${escapeHtml(i.name)}</span>`)
                    .join('')}
                </div>

                ${renderExternalRecipeLinks(alt)}

                <button type="button" class="btn btn--sm btn--soft-brand" data-action="assign-alt" data-idx="${idx}">
                  📅 Usar en mi menú semanal
                </button>
              </article>
            `
                )
                .join('')
            : '<p class="helper-note">Añade al menos 1 o 2 ingredientes arriba para ver recetas alternativas.</p>'
        }
      </div>
    </section>
  `;

  const selectEl = container.querySelector('#vary-dish-select');
  selectEl.addEventListener('change', (e) => {
    const val = e.target.value;
    uiState.varySelectedDishKey = val;
    if (val === '__custom__') {
      uiState.varyDishName = 'Combinación libre';
    } else {
      const found = menuDishes.find((d) => d.key === val);
      if (found) {
        uiState.varyDishName = found.dishName;
        uiState.varyIngredients = [...found.ingredients];
      }
    }
    uiState.rerender();
  });

  container.querySelector('#add-vary-ing-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#vary-ing-input');
    const val = input.value.trim();
    if (!val) return;
    uiState.varyIngredients = [...(uiState.varyIngredients || []), val];
    uiState.varySelectedDishKey = '__custom__';
    uiState.rerender();
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'set-rec-mode') {
      uiState.recipesMode = btn.dataset.mode;
      uiState.rerender();
      return;
    }

    if (action === 'remove-vary-ing') {
      const idx = Number(btn.dataset.idx);
      uiState.varyIngredients = (uiState.varyIngredients || []).filter((_, i) => i !== idx);
      uiState.varySelectedDishKey = '__custom__';
      uiState.rerender();
      return;
    }

    if (action === 'preset-pure') {
      uiState.varySelectedDishKey = '__custom__';
      uiState.varyDishName = 'Puré de verduras';
      uiState.varyIngredients = ['Patatas', 'Zanahoria', 'Calabacín', 'Judías verdes'];
      uiState.rerender();
      return;
    }

    if (action === 'add-swap-shop') {
      const name = btn.dataset.name;
      store.addManualShoppingItem(name, '1 ud', 'nevera');
      showToast(`"${name}" añadido a la lista de la compra`, 'ok');
      return;
    }

    if (action === 'assign-alt') {
      const recipe = variations.alternatives[Number(btn.dataset.idx)];
      if (recipe) openAssignToMenuSheet(recipe, store, uiState.selectedDayId || 'lunes');
    }
  });
}

function renderStockMode(container, { store, uiState, state, tabsHtml }) {
  const onlyFridge = Boolean(uiState.recipesOnlyFridge);
  const availCount = state.inventory.filter(
    (i) => i.status === 'disponible' && i.qty > 0 && (!onlyFridge || i.location === 'nevera')
  ).length;

  const ranked = getRecipesFromStock(state.inventory, { onlyFridge });
  const readyCount = ranked.filter((r) => r.readyNow).length;

  container.innerHTML = `
    ${tabsHtml}

    <section class="card card--soft" style="display:flex; flex-direction:column; gap:9px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <span style="font-size:13.5px;">
          Tienes <strong>${availCount}</strong> ingredientes disponibles · <strong>${readyCount}</strong> recetas listas al 100%
        </span>
      </div>
      <div class="filter-pills">
        <button type="button" class="filter-pill ${!onlyFridge ? 'is-active' : ''}" data-action="stock-scope" data-scope="all">
          🧊 Todo el stock disponible
        </button>
        <button type="button" class="filter-pill ${onlyFridge ? 'is-active' : ''}" data-action="stock-scope" data-scope="fridge">
          🥬 Solo Nevera
        </button>
      </div>
    </section>

    <div style="display:flex; flex-direction:column; gap:10px;">
      ${ranked
        .slice(0, 14)
        .map(
          (rec, idx) => `
        <article class="card recipe-card">
          <div class="recipe-header">
            <div>
              <h3 class="recipe-title">${escapeHtml(rec.name)}</h3>
              <p class="recipe-desc">${escapeHtml(rec.description)}</p>
            </div>
            <span class="chip ${rec.readyNow ? 'chip--ok' : rec.matchPercent >= 70 ? 'chip--brand' : 'chip--warn'}" style="flex-shrink:0;">
              ${rec.readyNow ? '✓ 100% lista' : `${rec.matchPercent}%`}
            </span>
          </div>

          <div class="match-bar" aria-hidden="true">
            <div class="match-bar__fill" style="width:${rec.matchPercent}%; background:${
              rec.readyNow ? 'var(--ok)' : rec.matchPercent >= 65 ? 'var(--brand)' : '#d97706'
            };"></div>
          </div>

          <div class="chip-list">
            ${rec.have.map((i) => `<span class="chip chip--ok">✓ ${escapeHtml(i.name)}</span>`).join('')}
            ${rec.low.map((i) => `<span class="chip chip--warn">⚠ ${escapeHtml(i.name)} (poco)</span>`).join('')}
            ${rec.missing.map((i) => `<span class="chip chip--danger">✕ ${escapeHtml(i.name)}</span>`).join('')}
          </div>

          ${renderExternalRecipeLinks(rec)}

          <div class="btn-row">
            <button type="button" class="btn btn--sm btn--soft-brand" data-action="assign-stock-rec" data-idx="${idx}">
              📅 Añadir al menú
            </button>
            ${
              rec.missing.length > 0
                ? `<button type="button" class="btn btn--sm btn--soft-ok" data-action="add-missing-shop" data-idx="${idx}">🛒 Faltantes (${rec.missing.length})</button>`
                : ''
            }
          </div>
        </article>
      `
        )
        .join('')}
    </div>
  `;

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'set-rec-mode') {
      uiState.recipesMode = btn.dataset.mode;
      uiState.rerender();
      return;
    }

    if (action === 'stock-scope') {
      uiState.recipesOnlyFridge = btn.dataset.scope === 'fridge';
      uiState.rerender();
      return;
    }

    if (action === 'assign-stock-rec') {
      const rec = ranked[Number(btn.dataset.idx)];
      if (rec) openAssignToMenuSheet(rec, store, uiState.selectedDayId || 'lunes');
      return;
    }

    if (action === 'add-missing-shop') {
      const rec = ranked[Number(btn.dataset.idx)];
      if (!rec) return;
      rec.missing.forEach((m) => store.addManualShoppingItem(m.name, m.qty || '1 ud', 'nevera'));
      showToast(`${rec.missing.length} ingrediente${rec.missing.length > 1 ? 's' : ''} añadido${rec.missing.length > 1 ? 's' : ''} a Compra`, 'ok');
    }
  });
}
