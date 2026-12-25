import { DAYS, MEAL_SLOTS } from '../../domain/constants.js';
import { getMealCourses } from '../../domain/mealModel.js';
import { findBestStockMatch, normalizeName } from '../../domain/normalizer.js';
import {
  getDishVariations,
  getHostnameLabel,
  getRecipeExternalLinks,
  getRecipesFromStock,
  parsePastedIngredientsBlock,
} from '../../domain/recipeEngine.js';
import {
  escapeHtml,
  normalizeExternalUrl,
  openAssignToMenuSheet,
  openSheet,
  showToast,
} from '../uiHelpers.js';

export function renderRecipesView(container, { store, uiState }) {
  const state = store.getState();
  const mode = uiState.recipesMode || 'vary'; // 'vary' | 'stock' | 'mine'
  const customRecipes = state.customRecipes || [];

  const tabsHtml = `
    <div class="segmented" role="tablist" aria-label="Modo de recetas">
      <button type="button" class="segmented__btn ${mode === 'vary' ? 'is-active' : ''}" data-action="set-rec-mode" data-mode="vary">
        ✨ Variar
      </button>
      <button type="button" class="segmented__btn ${mode === 'stock' ? 'is-active' : ''}" data-action="set-rec-mode" data-mode="stock">
        🥗 Con stock
      </button>
      <button type="button" class="segmented__btn ${mode === 'mine' ? 'is-active' : ''}" data-action="set-rec-mode" data-mode="mine">
        ⭐ Mías${customRecipes.length ? ` <span class="pill-count">${customRecipes.length}</span>` : ''}
      </button>
    </div>
  `;

  // Manejador compartido para cambio de pestaña y alta rápida de receta web
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'set-rec-mode') {
      uiState.recipesMode = btn.dataset.mode;
      uiState.rerender();
      return;
    }
    if (btn.dataset.action === 'new-custom-recipe') {
      openCustomRecipeSheet(store, null, {
        onSaved: () => {
          uiState.recipesMode = 'mine';
          uiState.rerender();
        },
      });
    }
  });

  if (mode === 'vary') {
    renderVaryMode(container, { store, uiState, state, tabsHtml });
  } else if (mode === 'stock') {
    renderStockMode(container, { store, uiState, state, tabsHtml });
  } else {
    renderMyRecipesMode(container, { store, uiState, state, tabsHtml });
  }
}

function renderExternalRecipeLinks(recipe) {
  const links = getRecipeExternalLinks(recipe);
  if (!links.length) return '';
  const isUserUrl = Boolean(recipe && typeof recipe === 'object' && recipe.url);
  return `
    <div class="recipe-links-bar">
      <span class="recipe-links-label">${
        isUserUrl ? '🌐 Receta web guardada:' : '📖 Ver elaboración paso a paso en:'
      }</span>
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
  const activeWeekIdx =
    uiState.selectedWeekIndex !== null && uiState.selectedWeekIndex !== undefined
      ? uiState.selectedWeekIndex
      : store.getCurrentWeekIndex();
  const weekDishes = getAllMenuDishes(store.getWeekMenu(activeWeekIdx));
  const menuDishes = weekDishes.length ? weekDishes : getAllMenuDishes(state.menu);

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
    customRecipes: state.customRecipes || [],
  });

  container.innerHTML = `
    ${tabsHtml}

    <button type="button" class="btn btn--sm btn--soft-brand btn--block" data-action="new-custom-recipe">
      🌐 + Guardar receta encontrada en internet
    </button>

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
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <h3 class="recipe-title">${escapeHtml(alt.name)}</h3>
                      ${String(alt.id || '').startsWith('crec_') ? '<span class="chip chip--brand" style="padding:1px 7px; font-size:10.5px;">⭐ Tuya</span>' : ''}
                    </div>
                    ${alt.description ? `<p class="recipe-desc">${escapeHtml(alt.description)}</p>` : ''}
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
      if (recipe) {
        openAssignToMenuSheet(recipe, store, uiState.selectedDayId || 'lunes', {
          defaultWeekIndex: activeWeekIdx,
        });
      }
    }
  });
}

function renderStockMode(container, { store, uiState, state, tabsHtml }) {
  const onlyFridge = Boolean(uiState.recipesOnlyFridge);
  const availCount = state.inventory.filter(
    (i) => i.status === 'disponible' && i.qty > 0 && (!onlyFridge || i.location === 'nevera')
  ).length;

  const ranked = getRecipesFromStock(state.inventory, {
    onlyFridge,
    customRecipes: state.customRecipes || [],
  });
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
        .map(
          (rec, idx) => `
        <article class="card recipe-card">
          <div class="recipe-header">
            <div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <h3 class="recipe-title">${escapeHtml(rec.name)}</h3>
                ${rec.isCustom ? '<span class="chip chip--brand" style="padding:1px 7px; font-size:10.5px;">⭐ Tuya</span>' : ''}
              </div>
              ${rec.description ? `<p class="recipe-desc">${escapeHtml(rec.description)}</p>` : ''}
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

    if (action === 'stock-scope') {
      uiState.recipesOnlyFridge = btn.dataset.scope === 'fridge';
      uiState.rerender();
      return;
    }

    if (action === 'assign-stock-rec') {
      const rec = ranked[Number(btn.dataset.idx)];
      if (rec) {
        openAssignToMenuSheet(rec, store, uiState.selectedDayId || 'lunes', {
          defaultWeekIndex: uiState.selectedWeekIndex ?? store.getCurrentWeekIndex(),
        });
      }
      return;
    }

    if (action === 'add-missing-shop') {
      const rec = ranked[Number(btn.dataset.idx)];
      if (!rec) return;
      rec.missing.forEach((m) =>
        store.addManualShoppingItem(m.name, m.qty || '1 ud', m.frozen ? 'congelador' : 'nevera')
      );
      showToast(
        `${rec.missing.length} ingrediente${rec.missing.length > 1 ? 's' : ''} añadido${rec.missing.length > 1 ? 's' : ''} a Compra`,
        'ok'
      );
    }
  });
}

function renderMyRecipesMode(container, { store, uiState, state, tabsHtml }) {
  const customRecipes = state.customRecipes || [];
  const searchRaw = uiState.myRecipesSearch || '';
  const search = searchRaw.trim();
  const normSearch = normalizeName(search);

  const filtered = normSearch
    ? customRecipes.filter((r) => {
        if (normalizeName(r.name).includes(normSearch)) return true;
        if (normalizeName(r.description || '').includes(normSearch)) return true;
        return (r.ingredients || []).some((i) => normalizeName(i.name).includes(normSearch));
      })
    : customRecipes;

  const evalRecipeStock = (rec) => {
    const ings = rec.ingredients || [];
    const annotated = ings.map((ing) => {
      const stock = findBestStockMatch(ing.name, state.inventory);
      const isOk = Boolean(stock && stock.status === 'disponible' && stock.qty > 0);
      const isLow = Boolean(!isOk && stock && stock.status === 'poco' && stock.qty > 0);
      const dotClass = isOk ? 'dot--ok' : isLow ? 'dot--warn' : 'dot--danger';
      const targetLocation = ing.frozen ? 'congelador' : stock?.location || 'nevera';
      return { ing, stock, isOk, isLow, dotClass, targetLocation };
    });
    const toBuy = annotated.filter((a) => !a.isOk);
    return { annotated, toBuy };
  };

  container.innerHTML = `
    ${tabsHtml}

    <button type="button" class="btn btn--primary btn--block" data-action="new-custom-recipe">
      🌐 + Guardar receta de la web
    </button>

    ${
      customRecipes.length >= 4
        ? `
      <div class="search-bar">
        <span>🔎</span>
        <input
          type="search"
          id="my-recipes-search"
          placeholder="Buscar en tus recetas o ingredientes..."
          value="${escapeHtml(searchRaw)}"
        />
      </div>
    `
        : ''
    }

    ${
      customRecipes.length === 0
        ? `
      <section class="card empty-state">
        <div class="empty-state__icon">📖</div>
        <h3 class="empty-state__title">Tu recetario web personal</h3>
        <p class="empty-state__desc">
          Guarda cualquier receta que encuentres en internet con su enlace directo y sus ingredientes para pasarla a <strong>Compra</strong> o al <strong>Menú</strong> en un toque.
        </p>
        <div class="helper-note" style="text-align:left; width:100%; margin-top:4px;">
          💡 <strong>Truco en el móvil:</strong> cuando veas una receta en Chrome o en tu navegador, pulsa <strong>Compartir → MesaViva</strong> y se abrirá aquí directamente con el título y enlace rellenados.
        </div>
      </section>
    `
        : filtered.length === 0
        ? `
      <section class="card empty-state">
        <div class="empty-state__icon">🔎</div>
        <h3 class="empty-state__title">Sin coincidencias</h3>
        <p class="empty-state__desc">No hay recetas guardadas que coincidan con "${escapeHtml(search)}".</p>
      </section>
    `
        : `
      <div style="display:flex; flex-direction:column; gap:10px;">
        ${filtered
          .map((rec) => {
            const { annotated, toBuy } = evalRecipeStock(rec);
            const totalIngs = annotated.length;
            const host = rec.url ? getHostnameLabel(rec.url) : '';
            return `
          <article class="card recipe-card">
            <div class="recipe-header">
              <div style="min-width:0;">
                <h3 class="recipe-title">${escapeHtml(rec.name)}</h3>
                ${
                  rec.description
                    ? `<p class="recipe-desc" style="white-space:pre-line;">${escapeHtml(rec.description)}</p>`
                    : ''
                }
              </div>
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                ${rec.time ? `<span class="chip chip--brand">⏱ ${escapeHtml(rec.time)}</span>` : ''}
                <button
                  type="button"
                  class="course-mini-btn"
                  data-action="edit-custom-rec"
                  data-id="${escapeHtml(rec.id)}"
                  title="Editar receta"
                  aria-label="Editar receta"
                >✏️</button>
              </div>
            </div>

            ${
              totalIngs > 0
                ? `
              <div class="chip-list">
                ${annotated
                  .map(
                    ({ ing, dotClass, stock }) => `
                  <span class="chip ${ing.frozen ? 'chip--ice' : ''}" title="${escapeHtml(
                      stock ? `${stock.status} (${stock.qty} ${stock.unit})` : 'Sin stock registrado'
                    )}">
                    <span class="dot ${dotClass}"></span>
                    ${ing.frozen ? '❄️ ' : ''}${escapeHtml(ing.name)}${
                      ing.qty ? ` <span style="opacity:0.72;">(${escapeHtml(ing.qty)})</span>` : ''
                    }
                  </span>
                `
                  )
                  .join('')}
              </div>
            `
                : '<p style="margin:0; font-size:12.5px; color:var(--text-muted);">Sin ingredientes aún · pulsa ✏️ para pegarlos de la web.</p>'
            }

            ${
              rec.url
                ? `
              <div class="recipe-links-bar">
                <span class="recipe-links-label">🌐 Ver elaboración original:</span>
                <div class="recipe-links-row">
                  <a
                    href="${escapeHtml(rec.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="ext-link-pill ext-link-pill--primary"
                  >
                    📖 Abrir receta (${escapeHtml(host)}) ↗
                  </a>
                </div>
              </div>
            `
                : ''
            }

            <div class="btn-row">
              <button
                type="button"
                class="btn btn--sm btn--soft-brand"
                data-action="assign-custom-rec"
                data-id="${escapeHtml(rec.id)}"
              >
                📅 Al menú
              </button>
              ${
                totalIngs > 0
                  ? toBuy.length > 0
                    ? `
                  <button
                    type="button"
                    class="btn btn--sm btn--soft-ok"
                    data-action="add-custom-missing"
                    data-id="${escapeHtml(rec.id)}"
                  >
                    🛒 ${toBuy.length === totalIngs ? `A Compra (${totalIngs})` : `Faltantes (${toBuy.length})`}
                  </button>
                  ${
                    toBuy.length < totalIngs
                      ? `<button type="button" class="btn btn--sm btn--soft" data-action="add-custom-all" data-id="${escapeHtml(rec.id)}" style="flex:0 0 auto;">+ Todos (${totalIngs})</button>`
                      : ''
                  }
                `
                    : `
                  <button
                    type="button"
                    class="btn btn--sm btn--soft-ok"
                    data-action="add-custom-all"
                    data-id="${escapeHtml(rec.id)}"
                  >
                    ✓ Tienes todo · 🛒 Comprar igual
                  </button>
                `
                  : ''
              }
            </div>
          </article>
        `;
          })
          .join('')}
      </div>

      <div class="helper-note">
        💡 <strong>Truco:</strong> al compartir cualquier receta desde Chrome en el móvil eligiendo <strong>MesaViva</strong>, se abrirá directamente aquí lista para guardar.
      </div>
    `
    }
  `;

  const searchInput = container.querySelector('#my-recipes-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      uiState.myRecipesSearch = e.target.value;
      const pos = e.target.selectionStart;
      uiState.rerender();
      const restored = document.querySelector('#my-recipes-search');
      if (restored) {
        restored.focus();
        if (typeof pos === 'number') restored.setSelectionRange(pos, pos);
      }
    });
  }

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const rec = customRecipes.find((r) => r.id === id);

    if (action === 'edit-custom-rec' && rec) {
      openCustomRecipeSheet(store, rec);
      return;
    }

    if (action === 'assign-custom-rec' && rec) {
      openAssignToMenuSheet(rec, store, uiState.selectedDayId || 'lunes', {
        defaultWeekIndex: uiState.selectedWeekIndex ?? store.getCurrentWeekIndex(),
      });
      return;
    }

    if ((action === 'add-custom-missing' || action === 'add-custom-all') && rec) {
      const { annotated, toBuy } = evalRecipeStock(rec);
      const list = action === 'add-custom-missing' ? toBuy : annotated;
      if (!list.length) {
        showToast('Esta receta no tiene ingredientes para añadir', 'warn');
        return;
      }
      list.forEach(({ ing, targetLocation }) => {
        store.addManualShoppingItem(ing.name, ing.qty || '1 ud', targetLocation);
      });
      showToast(
        `${list.length} ingrediente${list.length === 1 ? '' : 's'} de "${rec.name}" añadido${list.length === 1 ? '' : 's'} a Compra`,
        'ok'
      );
    }
  });
}

/**
 * Hoja modal para guardar o editar una receta encontrada en internet (con pegado rápido de ingredientes).
 * También se abre automáticamente al compartir un enlace web desde el navegador del móvil hacia MesaViva.
 */
export function openCustomRecipeSheet(store, existingOrPrefill = null, { onSaved } = {}) {
  const isEditing = Boolean(existingOrPrefill && existingOrPrefill.id);
  const isPrefilled = Boolean(existingOrPrefill && !existingOrPrefill.id);

  const draftIngredients =
    existingOrPrefill && Array.isArray(existingOrPrefill.ingredients) && existingOrPrefill.ingredients.length
      ? existingOrPrefill.ingredients.map((i) => ({
          name: i.name || '',
          qty: i.qty || '',
          frozen: Boolean(i.frozen),
        }))
      : [{ name: '', qty: '', frozen: false }];

  const buildRowsHtml = (rows) =>
    rows
      .map(
        (ing, idx) => `
      <div class="ing-editor-row" data-row-idx="${idx}">
        <input type="text" class="input" data-field="name" placeholder="Ingrediente (ej. Carne picada)" value="${escapeHtml(ing.name)}" />
        <input type="text" class="input" data-field="qty" placeholder="Cant. (400 g)" value="${escapeHtml(ing.qty)}" />
        <button type="button" class="freeze-toggle ${ing.frozen ? 'is-frozen' : ''}" data-action="toggle-frozen" title="Marcar como Congelado" aria-pressed="${ing.frozen}">
          ❄️
        </button>
        <button type="button" class="icon-btn icon-btn--sm" data-action="remove-row" aria-label="Quitar ingrediente">✕</button>
      </div>
    `
      )
      .join('');

  openSheet({
    title: isEditing ? 'Editar receta guardada' : 'Guardar receta de la web',
    contentHtml: `
      ${
        isPrefilled
          ? `
        <div class="helper-note" style="background:var(--ok-soft); border:1px solid var(--ok-border); color:var(--ok);">
          🌐 <strong>¡Enlace recibido desde tu navegador!</strong> Comprueba el nombre y pega abajo los ingredientes si quieres llevarlos a tu compra y nevera.
        </div>
      `
          : ''
      }

      <form id="custom-recipe-form" style="display:flex; flex-direction:column; gap:13px;">
        <div class="field">
          <label for="crec-name">Nombre de la receta</label>
          <input
            id="crec-name"
            class="input"
            type="text"
            required
            placeholder="Ej. Albóndigas en salsa de la abuela"
            value="${escapeHtml(existingOrPrefill?.name || '')}"
          />
        </div>

        <div class="field">
          <label for="crec-url">Enlace de la web (URL)</label>
          <input
            id="crec-url"
            class="input"
            type="text"
            inputmode="url"
            placeholder="https://www.abc.es/recetasderechupete/..."
            value="${escapeHtml(existingOrPrefill?.url || '')}"
          />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="crec-time">Tiempo estimado</label>
            <input
              id="crec-time"
              class="input"
              type="text"
              placeholder="30 min"
              value="${escapeHtml(existingOrPrefill?.time || '30 min')}"
            />
          </div>
          <div class="field" style="justify-content:flex-end;">
            ${
              existingOrPrefill?.url
                ? `<a href="${escapeHtml(existingOrPrefill.url)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--soft" style="text-decoration:none;">📖 Abrir enlace ↗</a>`
                : '<span style="font-size:11.5px; color:var(--text-muted); padding-bottom:8px;">Podrás abrir la web en 1 toque desde Recetas y Menú.</span>'
            }
          </div>
        </div>

        <div class="field">
          <label for="crec-desc">Notas o pasos clave (opcional)</label>
          <textarea
            id="crec-desc"
            class="textarea"
            style="min-height:66px; font-family:inherit; font-size:13.5px;"
            placeholder="Ej. 4 raciones · Sofreír cebolla y zanahoria 10 min, triturar la salsa..."
          >${escapeHtml(existingOrPrefill?.description || '')}</textarea>
        </div>

        <!-- Pegado rápido desde cualquier web de recetas -->
        <details class="card card--soft" style="padding:10px 12px;" ${isEditing ? '' : 'open'}>
          <summary style="cursor:pointer; font-weight:700; font-size:13px; color:var(--brand-hover);">
            📋 Pegar lista de ingredientes de la web (rápido)
          </summary>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:9px;">
            <textarea
              id="crec-paste-box"
              class="textarea"
              style="min-height:92px;"
              placeholder="Copia los ingredientes de la página web y pégalos aquí (uno por línea):&#10;500 g de carne picada&#10;1 cebolla&#10;2 zanahorias&#10;Guisantes (200 g) [congelado]"
            ></textarea>
            <button type="button" class="btn btn--sm btn--soft-ok" id="btn-parse-paste">
              ✨ Extraer y añadir a la lista
            </button>
          </div>
        </details>

        <div class="field">
          <div style="display:flex; align-items:center; justify-content:space-between;">
            <label>Ingredientes <span style="font-weight:500; color:var(--ice-deep);">(toca ❄️ si es congelado)</span></label>
            <button type="button" class="btn btn--xs btn--soft-brand" id="btn-crec-add-row">+ Fila</button>
          </div>
          <div id="crec-ing-wrap" style="display:flex; flex-direction:column; gap:7px;">
            ${buildRowsHtml(draftIngredients)}
          </div>
        </div>

        <div class="btn-row" style="margin-top:4px;">
          ${isEditing ? '<button type="button" class="btn btn--ghost-danger" id="btn-delete-crec">Eliminar</button>' : ''}
          <button type="submit" class="btn btn--primary">${isEditing ? 'Guardar cambios' : 'Guardar receta'}</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const wrap = body.querySelector('#crec-ing-wrap');
      const form = body.querySelector('#custom-recipe-form');
      const pasteBox = body.querySelector('#crec-paste-box');
      const parseBtn = body.querySelector('#btn-parse-paste');
      const addRowBtn = body.querySelector('#btn-crec-add-row');
      const delBtn = body.querySelector('#btn-delete-crec');

      const syncDomToDraft = () => {
        const rows = Array.from(wrap.querySelectorAll('.ing-editor-row'));
        draftIngredients.length = 0;
        rows.forEach((row) => {
          draftIngredients.push({
            name: row.querySelector('[data-field="name"]').value,
            qty: row.querySelector('[data-field="qty"]').value,
            frozen: row.querySelector('[data-action="toggle-frozen"]').classList.contains('is-frozen'),
          });
        });
      };

      const rerenderRows = () => {
        wrap.innerHTML = buildRowsHtml(draftIngredients);
      };

      parseBtn.addEventListener('click', () => {
        const parsed = parsePastedIngredientsBlock(pasteBox.value);
        if (!parsed.length) {
          showToast('Pega al menos un ingrediente (uno por línea)', 'warn');
          pasteBox.focus();
          return;
        }
        syncDomToDraft();
        const cleanedExisting = draftIngredients.filter((i) => i.name.trim());
        const existingSet = new Set(cleanedExisting.map((i) => normalizeName(i.name)));
        let addedCount = 0;
        parsed.forEach((item) => {
          const norm = normalizeName(item.name);
          if (!norm || existingSet.has(norm)) return;
          existingSet.add(norm);
          cleanedExisting.push(item);
          addedCount += 1;
        });
        draftIngredients.length = 0;
        draftIngredients.push(...(cleanedExisting.length ? cleanedExisting : [{ name: '', qty: '', frozen: false }]));
        rerenderRows();
        pasteBox.value = '';
        showToast(
          addedCount > 0
            ? `${addedCount} ingrediente${addedCount === 1 ? '' : 's'} extraído${addedCount === 1 ? '' : 's'}`
            : 'Esos ingredientes ya estaban en la lista',
          addedCount > 0 ? 'ok' : 'default'
        );
      });

      addRowBtn.addEventListener('click', () => {
        syncDomToDraft();
        draftIngredients.push({ name: '', qty: '', frozen: false });
        rerenderRows();
        const inputs = wrap.querySelectorAll('[data-field="name"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      });

      wrap.addEventListener('click', (e) => {
        const toggleBtn = e.target.closest('[data-action="toggle-frozen"]');
        if (toggleBtn) {
          toggleBtn.classList.toggle('is-frozen');
          toggleBtn.setAttribute('aria-pressed', toggleBtn.classList.contains('is-frozen'));
          return;
        }
        const remBtn = e.target.closest('[data-action="remove-row"]');
        if (remBtn) {
          syncDomToDraft();
          const idx = Number(remBtn.closest('.ing-editor-row').dataset.rowIdx);
          draftIngredients.splice(idx, 1);
          if (draftIngredients.length === 0) draftIngredients.push({ name: '', qty: '', frozen: false });
          rerenderRows();
        }
      });

      if (delBtn) {
        delBtn.addEventListener('click', () => {
          store.deleteCustomRecipe(existingOrPrefill.id);
          close();
          showToast('Receta eliminada');
        });
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        syncDomToDraft();
        const name = body.querySelector('#crec-name').value.trim();
        const rawUrl = body.querySelector('#crec-url').value.trim();
        const url = rawUrl ? normalizeExternalUrl(rawUrl) : '';
        const time = body.querySelector('#crec-time').value.trim() || '30 min';
        const description = body.querySelector('#crec-desc').value.trim();

        if (!name) return;
        if (rawUrl && !url) {
          showToast('El enlace web no parece una URL válida (usa https://...)', 'warn');
          body.querySelector('#crec-url').focus();
          return;
        }

        // Si el usuario pegó texto en la caja rápida pero olvidó darle a "Extraer", lo extraemos automáticamente
        if (pasteBox.value.trim()) {
          const autoParsed = parsePastedIngredientsBlock(pasteBox.value);
          const existingSet = new Set(draftIngredients.map((i) => normalizeName(i.name)).filter(Boolean));
          autoParsed.forEach((item) => {
            const norm = normalizeName(item.name);
            if (norm && !existingSet.has(norm)) {
              existingSet.add(norm);
              draftIngredients.push(item);
            }
          });
        }

        const payload = {
          name,
          url,
          time,
          description,
          ingredients: draftIngredients.filter((i) => i.name.trim()),
        };

        let saved = null;
        if (isEditing) {
          store.updateCustomRecipe(existingOrPrefill.id, payload);
          saved = { ...existingOrPrefill, ...payload };
          showToast(`Receta actualizada: ${name}`, 'ok');
        } else {
          saved = store.addCustomRecipe(payload);
          showToast(`"${name}" guardada en ⭐ Mías`, 'ok');
        }
        close();
        if (typeof onSaved === 'function') onSaved(saved);
      });
    },
  });
}
