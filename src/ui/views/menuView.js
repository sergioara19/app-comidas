import { DAYS, MEAL_SLOTS, getDayById, getLocalDateKey, getTodayDayId } from '../../domain/constants.js';
import { dayHasFrozenIngredients, getTomorrowDefrostPlan, sendDefrostNotification } from '../../domain/defrostEngine.js';
import { IMPORT_TEMPLATES, parseImportedMenu } from '../../domain/importParser.js';
import {
  DESSERT_PRESETS,
  FOR_WHO_PRESETS,
  buildDessertSummaryName,
  ensureLunchStructure,
  formatDishesCompact,
  getAllMealIngredients,
  getCourseDishes,
  getDinnerStructure,
  getMealCourses,
  inferDessertKindFromItems,
} from '../../domain/mealModel.js';
import {
  INGREDIENT_UNITS,
  findBestStockMatch,
  formatIngredientQtyParts,
  formatNumber,
  getSmartUnitStep,
  normalizeName,
  normalizeUnitChoice,
  parseIngredientQtyParts,
  parseQuantityText,
} from '../../domain/normalizer.js';
import { escapeHtml, normalizeExternalUrl, openAssignToMenuSheet, openSheet, showToast } from '../uiHelpers.js';

export function renderMenuView(container, { store, uiState, onNavigateToRecipes, onOpenSettings }) {
  const state = store.getState();
  const todayId = getTodayDayId();
  const dateKey = getLocalDateKey();
  const selectedDayId = uiState.selectedDayId || todayId;
  const viewMode = uiState.menuViewMode || 'day';
  const defrostPlan = getTomorrowDefrostPlan(state);
  const cookedToday = (state.cookedLog && state.cookedLog[dateKey]) || {};

  const defrostBannerHtml = renderDefrostBanner(defrostPlan, state.settings);

  const dayStripHtml = `
    <div class="day-strip" role="tablist" aria-label="Días de la semana">
      ${DAYS.map((d) => {
        const dayMenu = state.menu[d.id] || {};
        const hasMeals = Boolean(dayMenu.comida || dayMenu.cena);
        const hasFrozen = dayHasFrozenIngredients(state.menu, d.id);
        const isToday = d.id === todayId;
        const isSelected = d.id === selectedDayId && viewMode === 'day';
        return `
          <button
            type="button"
            class="day-pill ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}"
            data-action="select-day"
            data-day="${d.id}"
            aria-selected="${isSelected}"
          >
            <span class="day-pill__short">${d.short}</span>
            <span class="day-pill__dots">
              ${hasMeals ? '<span class="dot dot--warn" title="Con platos"></span>' : ''}
              ${hasFrozen ? '<span class="dot dot--ice" title="Contiene congelados"></span>' : ''}
            </span>
            ${isToday ? '<span class="day-pill__tag">Hoy</span>' : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;

  const toolbarHtml = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
      <div class="segmented" style="flex: 1 1 auto;">
        <button type="button" class="segmented__btn ${viewMode === 'day' ? 'is-active' : ''}" data-action="set-mode" data-mode="day">
          Por día
        </button>
        <button type="button" class="segmented__btn ${viewMode === 'week' ? 'is-active' : ''}" data-action="set-mode" data-mode="week">
          Toda la semana
        </button>
      </div>
      <button type="button" class="btn btn--soft-brand btn--sm" data-action="open-import" style="min-height:44px;">
        📥 Importar
      </button>
    </div>
  `;

  const bodyHtml =
    viewMode === 'day'
      ? renderSingleDayContent(selectedDayId, state, cookedToday, todayId)
      : renderFullWeekContent(state, todayId);

  container.innerHTML = `
    ${defrostBannerHtml}
    ${toolbarHtml}
    ${viewMode === 'day' ? dayStripHtml : ''}
    ${bodyHtml}
  `;

  bindMenuEvents(container, { store, uiState, defrostPlan, onNavigateToRecipes, onOpenSettings });
}

function renderDefrostBanner(plan, settings) {
  if (!plan.items.length) {
    return `
      <section class="card card--soft" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 13px;">
        <div style="font-size:13px; color:var(--text-secondary);">
          ❄️ <strong>Descongelación:</strong> mañana (${escapeHtml(plan.tomorrowLabel)}) no necesitas sacar nada del congelador.
        </div>
        <button type="button" class="btn btn--xs btn--soft" data-action="open-defrost-settings">
          🔔 ${escapeHtml(settings.defrostTime || '20:00')}
        </button>
      </section>
    `;
  }

  return `
    <section class="defrost-banner ${plan.allDone ? 'defrost-banner--done' : ''}" aria-label="Aviso de descongelación">
      <div class="defrost-head">
        <div>
          <h2 class="defrost-title">
            ${plan.allDone ? '✅ ¡Todo sacado para mañana!' : '❄️ Sacar hoy del congelador'}
          </h2>
          <p class="defrost-sub">
            ${
              plan.allDone
                ? `Los ingredientes de mañana (${escapeHtml(plan.tomorrowLabel)}) ya están descongelándose.`
                : `Para el menú de mañana (${escapeHtml(plan.tomorrowLabel)}) tienes ${plan.pendingCount} ${
                    plan.pendingCount === 1 ? 'ingrediente pendiente' : 'ingredientes pendientes'
                  }:`
            }
          </p>
        </div>
        <button type="button" class="btn btn--xs btn--soft-ice" data-action="test-defrost-notif" title="Probar notificación">
          🔔 ${escapeHtml(settings.defrostTime || '20:00')}
        </button>
      </div>

      <div class="defrost-list">
        ${plan.items
          .map(
            (item) => `
          <button
            type="button"
            class="defrost-item ${item.done ? 'is-done' : ''}"
            data-action="toggle-defrost"
            data-key="${escapeHtml(item.key)}"
          >
            <span class="check-circle ${item.done ? 'is-checked' : ''}" aria-hidden="true">
              ${item.done ? '✓' : ''}
            </span>
            <span class="defrost-item-info" style="text-align:left;">
              <span class="defrost-item-name">${escapeHtml(item.name)}${item.qty ? ` · ${escapeHtml(item.qty)}` : ''}</span>
              <span class="defrost-item-meta" style="display:block;">
                ${item.slotIcon} ${escapeHtml(item.slotLabel)} (${escapeHtml(plan.tomorrowLabel)}): ${escapeHtml(item.mealName)}
              </span>
            </span>
            <span class="chip ${item.done ? 'chip--ok' : 'chip--ice'}" style="font-size:11px;">
              ${item.done ? 'Sacado' : 'Sacar'}
            </span>
          </button>
        `
          )
          .join('')}
      </div>

      <div class="defrost-foot">
        <span>Aviso automático diario a las <strong>${escapeHtml(settings.defrostTime || '20:00')} h</strong></span>
        <button type="button" class="btn btn--xs btn--soft" data-action="open-defrost-settings">Configurar hora</button>
      </div>
    </section>
  `;
}

function renderWhoBadge(forWho = '') {
  if (!forWho) return '';
  const isKids = /ni[ñn]/i.test(forWho);
  const icon = isKids ? '🧒' : /adult/i.test(forWho) ? '👨‍👩‍👧' : '🏷️';
  return `<span class="who-badge ${isKids ? 'who-badge--kids' : ''}">${icon} ${escapeHtml(forWho)}</span>`;
}

function buildUnitOptionsHtml(selectedUnit = 'uds') {
  const norm = normalizeUnitChoice(selectedUnit);
  const options = INGREDIENT_UNITS.includes(norm) ? INGREDIENT_UNITS : [norm, ...INGREDIENT_UNITS];
  return options
    .map(
      (u) =>
        `<option value="${escapeHtml(u)}" ${u === norm ? 'selected' : ''}>${escapeHtml(u)}</option>`
    )
    .join('');
}

function getQuickPresetsForUnit(unit = 'uds') {
  const norm = normalizeUnitChoice(unit);
  if (norm === 'al gusto') return [];
  if (norm === 'g') return [100, 200, 250, 300, 400, 500];
  if (norm === 'kg') return [0.25, 0.5, 1, 1.5, 2];
  if (norm === 'ml') return [20, 50, 100, 200, 250, 500];
  if (norm === 'L') return [0.5, 1, 1.5, 2];
  return [1, 2, 3, 4, 5, 6];
}

function renderIngredientChips(ingredients, inventory, context = null) {
  if (!ingredients || !ingredients.length) {
    return '<span style="font-size:12px; color:var(--text-muted);">Sin ingredientes detallados</span>';
  }
  return `
    <div class="chip-list">
      ${ingredients
        .map((ing, ingIdx) => {
          const stock = findBestStockMatch(ing.name, inventory);
          const dotClass =
            !stock || stock.status === 'agotado' || stock.qty <= 0
              ? 'dot--danger'
              : stock.status === 'poco'
              ? 'dot--warn'
              : 'dot--ok';
          const stockHint = !stock
            ? 'Sin stock registrado'
            : `${stock.status} (${stock.qty} ${stock.unit})`;
          const inner = `
            <span class="dot ${dotClass}"></span>
            ${ing.frozen ? '❄️ ' : ''}${escapeHtml(ing.name)}${
            ing.qty ? ` <span style="opacity:0.72;">(${escapeHtml(ing.qty)})</span>` : ''
          }
          `;
          if (context) {
            return `
              <button
                type="button"
                class="chip chip--interactive ${ing.frozen ? 'chip--ice' : ''}"
                data-action="quick-edit-ing"
                data-day="${context.dayId}"
                data-slot="${context.slotId}"
                data-course="${context.courseKey || ''}"
                data-dish-idx="${context.dishIndex ?? 0}"
                data-ing-idx="${ingIdx}"
                title="Toca para ajustar cantidad · ${escapeHtml(stockHint)}"
              >
                ${inner}
              </button>
            `;
          }
          return `
            <span class="chip ${ing.frozen ? 'chip--ice' : ''}" title="${escapeHtml(stockHint)}">
              ${inner}
            </span>
          `;
        })
        .join('')}
    </div>
  `;
}

const DESSERT_STOCK_REGEX =
  /manzana|pl[aá]tano|naranja|pera|mandarina|fresa|kiwi|mel[oó]n|sand[ií]a|uva|melocot[oó]n|ciruela|cereza|pi[ñn]a|mango|fruta|ar[aá]ndano|frambuesa|mora|granada|caqui|nectarina|albaricoque|chirimoya|papaya|yogur|k[eé]fir|cuajada|natilla|flan|arroz con leche|gelatina|helado|compota|queso fresco|batido|galleta|bizcocho|magdalena|chocolate|nuez|nueces|almendra|d[aá]til|pasa|petit|danonino|actimel|mousse|tarta|pudding/i;

function getDessertEmoji(name = '') {
  const n = normalizeName(name);
  if (n.includes('manzana')) return '🍎';
  if (n.includes('platano')) return '🍌';
  if (n.includes('naranja') || n.includes('mandarina')) return '🍊';
  if (n.includes('pera')) return '🍐';
  if (n.includes('fresa') || n.includes('arandano') || n.includes('frambuesa')) return '🍓';
  if (n.includes('kiwi')) return '🥝';
  if (n.includes('sandia')) return '🍉';
  if (n.includes('melon')) return '🍈';
  if (n.includes('uva')) return '🍇';
  if (n.includes('melocoton') || n.includes('nectarina')) return '🍑';
  if (n.includes('yogur') || n.includes('kefir') || n.includes('cuajada') || n.includes('actimel')) return '🥛';
  if (n.includes('helado')) return '🍨';
  if (n.includes('galleta') || n.includes('bizcocho') || n.includes('magdalena')) return '🍪';
  if (n.includes('chocolate')) return '🍫';
  return '🍮';
}

function getDessertStockSuggestions(inventory = []) {
  return (inventory || [])
    .filter((item) => item && item.qty > 0 && item.status !== 'agotado' && DESSERT_STOCK_REGEX.test(item.name || ''))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'disponible' ? -1 : 1;
      return a.name.localeCompare(b.name, 'es');
    })
    .slice(0, 12);
}

function renderDessertSection(dayId, slotId, dessert, inventory, cookedToday) {
  const dessertKind = dessert?.kind || '';
  const isDeducted = Boolean(cookedToday[`${dayId}|${slotId}|dessert`]);
  const hasItems = Boolean(dessert && Array.isArray(dessert.ingredients) && dessert.ingredients.length > 0);

  return `
    <div class="dessert-row" style="flex-direction:column; align-items:stretch; gap:8px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:7px; min-width:0; flex-wrap:wrap;">
          <span class="course-badge course-badge--dessert">Postre</span>
          <span style="font-size:13.5px; font-weight:700; color:var(--text-primary);">
            ${dessert ? escapeHtml(dessert.name) : '<em style="color:var(--text-muted); font-weight:500;">Sin postre</em>'}
          </span>
          ${isDeducted ? '<span class="cooked-pill" style="padding:2px 8px; font-size:11px;">✓ Descontado</span>' : ''}
        </div>

        <div class="dessert-quick-toggle" role="group" aria-label="Elegir postre rápido">
          <button
            type="button"
            class="dessert-pill ${dessertKind === 'fruta' ? 'is-active' : ''}"
            data-action="quick-dessert"
            data-day="${dayId}"
            data-slot="${slotId}"
            data-kind="fruta"
          >
            🍎 Fruta
          </button>
          <button
            type="button"
            class="dessert-pill ${dessertKind === 'yogures' ? 'is-active' : ''}"
            data-action="quick-dessert"
            data-day="${dayId}"
            data-slot="${slotId}"
            data-kind="yogures"
          >
            🥛 Yogures
          </button>
        </div>
      </div>

      ${hasItems ? renderIngredientChips(dessert.ingredients, inventory) : ''}

      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
        <button
          type="button"
          class="btn btn--xs ${isDeducted ? 'btn--soft' : 'btn--soft-ok'}"
          data-action="edit-dessert"
          data-day="${dayId}"
          data-slot="${slotId}"
        >
          ${isDeducted ? '✏️ Editar / descontar más postre' : '📝 Apuntar qué hemos comido (descontar)'}
        </button>
      </div>
    </div>
  `;
}

function renderSingleDayContent(dayId, state, cookedToday, todayId) {
  const day = getDayById(dayId);
  const dayMenu = state.menu[dayId] || {};

  return `
    <div class="section-head" style="margin-bottom:0;">
      <h2 class="section-title">${escapeHtml(day.label)} ${dayId === todayId ? '· Hoy' : ''}</h2>
      <span style="font-size:12px; color:var(--text-muted);">Comida (1º, 2º y Postre) + Cena</span>
    </div>
    ${renderLunchCard(dayId, dayMenu.comida, state.inventory, cookedToday)}
    ${renderDinnerCard(dayId, dayMenu.cena, state.inventory, cookedToday)}
  `;
}

function renderLunchCard(dayId, rawLunch, inventory, cookedToday) {
  const lunch = rawLunch ? ensureLunchStructure(rawLunch) : null;
  const isCooked = Boolean(cookedToday[`${dayId}|comida`]);

  if (!lunch) {
    return `
      <article class="card meal-empty">
        <div>
          <span class="meal-slot-badge">☀️ Comida · 1º, 2º y Postre</span>
          <p style="margin:6px 0 0; font-size:13.5px; color:var(--text-secondary);">Sin comida planificada todavía</p>
        </div>
        <button type="button" class="btn btn--primary btn--sm" data-action="edit-course" data-day="${dayId}" data-course="first" data-idx="0">
          + Planificar
        </button>
      </article>
    `;
  }

  const allIngs = getAllMealIngredients(lunch);
  const frozenCount = allIngs.filter((i) => i.frozen).length;

  const renderCourseBlock = (courseKey, badgeLabel, badgeMod, courseVal) => {
    const dishes = getCourseDishes(courseVal);
    if (!dishes.length) {
      return `
        <div class="course-block" style="border-style:dashed; background:transparent;">
          <div class="course-block__head" style="align-items:center;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="course-badge ${badgeMod}">${badgeLabel}</span>
              <span style="font-size:13px; color:var(--text-muted);">Sin ${badgeLabel} plato añadido</span>
            </div>
            <button type="button" class="btn btn--xs btn--soft-brand" data-action="edit-course" data-day="${dayId}" data-course="${courseKey}" data-idx="0">
              + Añadir ${badgeLabel}
            </button>
          </div>
        </div>
      `;
    }

    return `
      <div class="course-block">
        ${dishes
          .map(
            (dish, idx) => `
          <div class="${idx > 0 ? 'course-subdish' : ''}" style="display:flex; flex-direction:column; gap:7px;">
            <div class="course-block__head">
              <div style="display:flex; align-items:flex-start; gap:8px; min-width:0;">
                <span class="course-badge ${badgeMod}" style="margin-top:1px;">${badgeLabel}</span>
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <h3 class="course-title">${escapeHtml(dish.name)}</h3>
                    ${renderWhoBadge(dish.forWho)}
                  </div>
                  ${
                    dish.notes
                      ? `<p style="margin:2px 0 0; font-size:12px; color:var(--text-secondary);">${escapeHtml(dish.notes)}</p>`
                      : ''
                  }
                </div>
              </div>
              <div class="course-mini-actions">
                ${
                  dish.recipeUrl
                    ? `<a
                  href="${escapeHtml(dish.recipeUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="course-mini-btn"
                  title="Ver receta paso a paso"
                  aria-label="Ver receta paso a paso"
                  style="text-decoration:none;"
                >📖</a>`
                    : ''
                }
                <button
                  type="button"
                  class="course-mini-btn"
                  data-action="copy-course"
                  data-day="${dayId}"
                  data-course="${courseKey}"
                  data-idx="${idx}"
                  title="Copiar a otro día"
                  aria-label="Copiar a otro día"
                >📋</button>
                <button
                  type="button"
                  class="course-mini-btn"
                  data-action="vary-course"
                  data-day="${dayId}"
                  data-course="${courseKey}"
                  data-idx="${idx}"
                  title="Variar este plato"
                  aria-label="Variar plato"
                >✨</button>
                <button
                  type="button"
                  class="course-mini-btn"
                  data-action="edit-course"
                  data-day="${dayId}"
                  data-course="${courseKey}"
                  data-idx="${idx}"
                  title="Editar plato"
                  aria-label="Editar plato"
                >✏️</button>
              </div>
            </div>
            ${renderIngredientChips(dish.ingredients, inventory, {
              dayId,
              slotId: 'comida',
              courseKey,
              dishIndex: idx,
            })}
          </div>
        `
          )
          .join('')}

        <button
          type="button"
          class="add-alt-btn"
          data-action="add-alt-course"
          data-day="${dayId}"
          data-course="${courseKey}"
        >
          + Añadir otro ${badgeLabel} plato (ej. Niños / Adultos)
        </button>
      </div>
    `;
  };

  return `
    <article class="card meal-card">
      <div class="meal-card__top" style="align-items:center;">
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span class="meal-slot-badge">☀️ Comida</span>
          ${frozenCount > 0 ? `<span class="chip chip--ice" style="padding:2px 8px; font-size:11px;">❄️ ${frozenCount} congelado${frozenCount > 1 ? 's' : ''}</span>` : ''}
          ${isCooked ? '<span class="cooked-pill">✓ Cocinada hoy</span>' : ''}
        </div>
        <button
          type="button"
          class="btn btn--xs btn--soft"
          data-action="edit-course"
          data-day="${dayId}"
          data-course="first"
          data-idx="0"
        >
          ✏️ Editar
        </button>
      </div>

      ${renderCourseBlock('first', '1º', 'course-badge--first', lunch.first)}
      ${renderCourseBlock('second', '2º', 'course-badge--second', lunch.second)}

      <!-- Postre multiproduto con descuento rápido de stock -->
      ${renderDessertSection(dayId, 'comida', lunch.dessert, inventory, cookedToday)}

      <div class="meal-actions">
        <button
          type="button"
          class="btn btn--sm ${isCooked ? 'btn--soft-ok' : 'btn--ok'}"
          data-action="cook-meal"
          data-day="${dayId}"
          data-slot="comida"
        >
          ${isCooked ? '✓ Descontar otra vez' : '🍳 Comida cocinada (descontar stock)'}
        </button>
      </div>
    </article>
  `;
}

function renderDinnerCard(dayId, rawDinner, inventory, cookedToday) {
  const { dishes, dessert } = getDinnerStructure(rawDinner);
  if (!dishes.length && !dessert) {
    return `
      <article class="card meal-empty">
        <div>
          <span class="meal-slot-badge meal-slot-badge--cena">🌙 Cena</span>
          <p style="margin:6px 0 0; font-size:13.5px; color:var(--text-secondary);">Sin cena planificada todavía</p>
        </div>
        <button type="button" class="btn btn--primary btn--sm" data-action="edit-dinner" data-day="${dayId}" data-idx="0">
          + Añadir
        </button>
      </article>
    `;
  }

  const isCooked = Boolean(cookedToday[`${dayId}|cena`]);
  const frozenCount = getAllMealIngredients(rawDinner).filter((i) => i.frozen).length;

  return `
    <article class="card meal-card">
      <div class="meal-card__top" style="align-items:center;">
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span class="meal-slot-badge meal-slot-badge--cena">🌙 Cena</span>
          ${frozenCount > 0 ? `<span class="chip chip--ice" style="padding:2px 8px; font-size:11px;">❄️ ${frozenCount} congelado${frozenCount > 1 ? 's' : ''}</span>` : ''}
          ${isCooked ? '<span class="cooked-pill">✓ Cocinada hoy</span>' : ''}
        </div>
        <button type="button" class="add-alt-btn" data-action="add-alt-dinner" data-day="${dayId}">
          + Otra opción
        </button>
      </div>

      ${dishes
        .map(
          (dish, idx) => `
        <div class="${idx > 0 ? 'course-subdish' : ''}" style="display:flex; flex-direction:column; gap:8px;">
          <div class="course-block__head">
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <h3 class="meal-title" style="margin:0; font-size:${dishes.length > 1 ? '15.5px' : '17px'};">${escapeHtml(dish.name)}</h3>
                ${renderWhoBadge(dish.forWho)}
              </div>
              ${dish.notes ? `<p style="margin:3px 0 0; font-size:12.5px; color:var(--text-secondary);">${escapeHtml(dish.notes)}</p>` : ''}
            </div>
            <div class="course-mini-actions">
              ${
                dish.recipeUrl
                  ? `<a href="${escapeHtml(dish.recipeUrl)}" target="_blank" rel="noopener noreferrer" class="course-mini-btn" title="Ver receta paso a paso" aria-label="Ver receta paso a paso" style="text-decoration:none;">📖</a>`
                  : ''
              }
              <button type="button" class="course-mini-btn" data-action="copy-dinner" data-day="${dayId}" data-idx="${idx}" title="Copiar a otro día" aria-label="Copiar a otro día">📋</button>
              <button type="button" class="course-mini-btn" data-action="vary-dinner" data-day="${dayId}" data-idx="${idx}" title="Variar plato" aria-label="Variar plato">✨</button>
              <button type="button" class="course-mini-btn" data-action="edit-dinner" data-day="${dayId}" data-idx="${idx}" title="Editar cena" aria-label="Editar cena">✏️</button>
            </div>
          </div>
          ${renderIngredientChips(dish.ingredients, inventory, {
            dayId,
            slotId: 'cena',
            courseKey: '',
            dishIndex: idx,
          })}
        </div>
      `
        )
        .join('')}

      ${
        dessert
          ? renderDessertSection(dayId, 'cena', dessert, inventory, cookedToday)
          : `<button type="button" class="add-alt-btn" data-action="edit-dessert" data-day="${dayId}" data-slot="cena">🍎 + Apuntar postre de la cena</button>`
      }

      <div class="meal-actions">
        <button
          type="button"
          class="btn btn--sm ${isCooked ? 'btn--soft-ok' : 'btn--ok'}"
          data-action="cook-meal"
          data-day="${dayId}"
          data-slot="cena"
        >
          ${isCooked ? '✓ Descontar otra vez' : '🍳 Cena cocinada (descontar stock)'}
        </button>
      </div>
    </article>
  `;
}

function renderFullWeekContent(state, todayId) {
  return `
    <div style="display:flex; flex-direction:column; gap:12px;">
      ${DAYS.map((day) => {
        const dayMenu = state.menu[day.id] || {};
        const lunch = dayMenu.comida ? ensureLunchStructure(dayMenu.comida) : null;
        const dinnerStruct = getDinnerStructure(dayMenu.cena);
        const dinnerDishes = dinnerStruct.dishes;
        const lunchFrozen = lunch && getAllMealIngredients(lunch).some((i) => i.frozen);
        const dinnerFrozen = Boolean(dayMenu.cena && getAllMealIngredients(dayMenu.cena).some((i) => i.frozen));
        const dIcon = lunch?.dessert?.kind === 'yogures' ? '🥛' : lunch?.dessert?.kind === 'fruta' ? '🍎' : '🍮';
        const cIcon =
          dinnerStruct.dessert?.kind === 'yogures'
            ? '🥛'
            : dinnerStruct.dessert?.kind === 'fruta'
            ? '🍎'
            : '🍮';

        return `
          <section class="week-day-group">
            <button
              type="button"
              class="week-day-label"
              data-action="open-week-day"
              data-day="${day.id}"
              style="width:100%; justify-content:space-between; cursor:pointer; padding:2px 2px;"
            >
              <span style="display:inline-flex; align-items:center; gap:6px;">
                <span>${day.label}</span>
                ${day.id === todayId ? '<span class="chip chip--brand" style="padding:1px 7px; font-size:10.5px;">Hoy</span>' : ''}
              </span>
              <span style="font-size:11.5px; font-weight:650; color:var(--brand-hover);">Ver día ›</span>
            </button>
            <div class="week-mini-row">
              <button type="button" class="week-mini-card" data-action="week-edit-meal" data-day="${day.id}" data-slot="comida">
                <span class="week-mini-slot">
                  <span>☀️ Comida</span>
                  ${lunchFrozen ? '<span title="Lleva congelados">❄️</span>' : ''}
                </span>
                ${
                  lunch
                    ? `
                  <span class="week-course-line"><strong>1º</strong> ${escapeHtml(formatDishesCompact(lunch.first))}</span>
                  <span class="week-course-line"><strong style="color:var(--ok);">2º</strong> ${escapeHtml(formatDishesCompact(lunch.second))}</span>
                  <span class="week-mini-meta">${lunch.dessert ? `${dIcon} ${escapeHtml(lunch.dessert.name)}` : 'Sin postre'}</span>
                `
                    : '<span class="week-mini-name"><em style="color:var(--text-muted); font-weight:500;">+ Planificar</em></span>'
                }
              </button>

              <button type="button" class="week-mini-card" data-action="week-edit-meal" data-day="${day.id}" data-slot="cena">
                <span class="week-mini-slot">
                  <span>🌙 Cena</span>
                  ${dinnerFrozen ? '<span title="Lleva congelados">❄️</span>' : ''}
                </span>
                <span class="week-mini-name">${
                  dinnerDishes.length
                    ? escapeHtml(formatDishesCompact(dayMenu.cena))
                    : '<em style="color:var(--text-muted); font-weight:500;">+ Añadir</em>'
                }</span>
                <span class="week-mini-meta">${
                  dinnerStruct.dessert
                    ? `${cIcon} ${escapeHtml(dinnerStruct.dessert.name)}`
                    : dinnerDishes.length
                    ? `${dinnerDishes.reduce((s, d) => s + (d.ingredients || []).length, 0)} ingr.`
                    : 'Toca para planificar'
                }</span>
              </button>
            </div>
          </section>
        `;
      }).join('')}
    </div>
  `;
}

function bindMenuEvents(container, { store, uiState, defrostPlan, onNavigateToRecipes, onOpenSettings }) {
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'select-day') {
      uiState.selectedDayId = btn.dataset.day;
      uiState.menuViewMode = 'day';
      uiState.rerender();
      return;
    }

    if (action === 'set-mode') {
      uiState.menuViewMode = btn.dataset.mode;
      uiState.rerender();
      return;
    }

    if (action === 'open-week-day') {
      uiState.selectedDayId = btn.dataset.day;
      uiState.menuViewMode = 'day';
      uiState.rerender();
      return;
    }

    if (action === 'week-edit-meal') {
      const targetDay = btn.dataset.day;
      const targetSlot = btn.dataset.slot;
      if (targetSlot === 'comida') {
        openSingleDishEditorSheet(store, {
          dayId: targetDay,
          slotId: 'comida',
          courseKey: 'first',
          dishIndex: 0,
          mode: 'replace',
        });
      } else {
        openSingleDishEditorSheet(store, {
          dayId: targetDay,
          slotId: 'cena',
          courseKey: null,
          dishIndex: 0,
          mode: 'replace',
        });
      }
      return;
    }

    if (action === 'toggle-defrost') {
      store.toggleDefrostItem(btn.dataset.key);
      return;
    }

    if (action === 'open-defrost-settings') {
      onOpenSettings();
      return;
    }

    if (action === 'test-defrost-notif') {
      if (!('Notification' in window)) {
        showToast('Este navegador no soporta notificaciones del sistema.', 'warn');
        return;
      }
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          store.updateSettings({ defrostNotificationsEnabled: true });
        }
      }
      const res = await sendDefrostNotification(defrostPlan, { isTest: true });
      showToast(res.ok ? 'Notificación de descongelación enviada' : res.reason, res.ok ? 'ice' : 'warn');
      return;
    }

    if (action === 'quick-dessert') {
      const slotId = btn.dataset.slot || 'comida';
      store.quickSetDessertKind(btn.dataset.day, slotId, btn.dataset.kind);
      const label = btn.dataset.kind === 'yogures' ? 'Yogures naturales' : 'Fruta de temporada';
      showToast(`Postre cambiado a: ${label}`, 'ok');
      return;
    }

    if (action === 'edit-course') {
      openSingleDishEditorSheet(store, {
        dayId: btn.dataset.day,
        slotId: 'comida',
        courseKey: btn.dataset.course,
        dishIndex: Number(btn.dataset.idx) || 0,
        mode: 'replace',
      });
      return;
    }

    if (action === 'add-alt-course') {
      openSingleDishEditorSheet(store, {
        dayId: btn.dataset.day,
        slotId: 'comida',
        courseKey: btn.dataset.course,
        dishIndex: -1,
        mode: 'add',
        defaultForWho: 'Niños',
      });
      return;
    }

    if (action === 'edit-dessert') {
      openDessertEditorSheet(store, btn.dataset.day, btn.dataset.slot || 'comida');
      return;
    }

    if (action === 'edit-dinner') {
      openSingleDishEditorSheet(store, {
        dayId: btn.dataset.day,
        slotId: 'cena',
        courseKey: null,
        dishIndex: Number(btn.dataset.idx) || 0,
        mode: 'replace',
      });
      return;
    }

    if (action === 'add-alt-dinner') {
      openSingleDishEditorSheet(store, {
        dayId: btn.dataset.day,
        slotId: 'cena',
        courseKey: null,
        dishIndex: -1,
        mode: 'add',
        defaultForWho: 'Niños',
      });
      return;
    }

    if (action === 'cook-meal') {
      openCookedDeductionSheet(store, btn.dataset.day, btn.dataset.slot);
      return;
    }

    if (action === 'copy-course') {
      const lunch = ensureLunchStructure((store.getState().menu[btn.dataset.day] || {}).comida);
      const dishes = lunch ? getCourseDishes(lunch[btn.dataset.course]) : [];
      const idx = Number(btn.dataset.idx) || 0;
      const dish = dishes[idx];
      if (dish) {
        const dayIdx = DAYS.findIndex((d) => d.id === btn.dataset.day);
        const nextDayId = DAYS[(dayIdx + 1) % DAYS.length].id;
        const sourceLabel = getDayById(btn.dataset.day)?.label || '';
        openAssignToMenuSheet(dish, store, nextDayId, {
          title: 'Copiar plato a otro día',
          submitLabel: 'Copiar al menú',
          defaultTarget: btn.dataset.course === 'second' ? 'comida|second' : 'comida|first',
          defaultForWho: dish.forWho || '',
          sourceLabel,
          allowLeftoverMode: true,
        });
      }
      return;
    }

    if (action === 'copy-dinner') {
      const dishes = getCourseDishes((store.getState().menu[btn.dataset.day] || {}).cena);
      const idx = Number(btn.dataset.idx) || 0;
      const dish = dishes[idx];
      if (dish) {
        const dayIdx = DAYS.findIndex((d) => d.id === btn.dataset.day);
        const nextDayId = DAYS[(dayIdx + 1) % DAYS.length].id;
        const sourceLabel = getDayById(btn.dataset.day)?.label || '';
        openAssignToMenuSheet(dish, store, nextDayId, {
          title: 'Copiar plato a otro día',
          submitLabel: 'Copiar al menú',
          defaultTarget: 'cena|single',
          defaultForWho: dish.forWho || '',
          sourceLabel,
          allowLeftoverMode: true,
        });
      }
      return;
    }

    if (action === 'vary-course') {
      const lunch = ensureLunchStructure((store.getState().menu[btn.dataset.day] || {}).comida);
      const dishes = lunch ? getCourseDishes(lunch[btn.dataset.course]) : [];
      const idx = Number(btn.dataset.idx) || 0;
      const dish = dishes[idx];
      if (dish) {
        onNavigateToRecipes({
          mode: 'vary',
          dishKey: `${btn.dataset.day}|comida|${btn.dataset.course}|${idx}`,
          dishName: dish.name,
          ingredients: (dish.ingredients || []).map((i) => i.name),
        });
      }
      return;
    }

    if (action === 'vary-dinner') {
      const dishes = getCourseDishes((store.getState().menu[btn.dataset.day] || {}).cena);
      const idx = Number(btn.dataset.idx) || 0;
      const dish = dishes[idx];
      if (dish) {
        onNavigateToRecipes({
          mode: 'vary',
          dishKey: `${btn.dataset.day}|cena|single|${idx}`,
          dishName: dish.name,
          ingredients: (dish.ingredients || []).map((i) => i.name),
        });
      }
      return;
    }

    if (action === 'quick-edit-ing') {
      openQuickIngredientAdjustSheet(store, {
        dayId: btn.dataset.day,
        slotId: btn.dataset.slot,
        courseKey: btn.dataset.course || null,
        dishIndex: Number(btn.dataset.dishIdx) || 0,
        ingIndex: Number(btn.dataset.ingIdx) || 0,
      });
      return;
    }

    if (action === 'open-import') {
      openImportMenuSheet(store);
    }
  });
}

function openQuickIngredientAdjustSheet(
  store,
  { dayId, slotId, courseKey, dishIndex = 0, ingIndex = 0 }
) {
  const state = store.getState();
  const day = getDayById(dayId);
  const dish =
    slotId === 'comida'
      ? getCourseDishes(ensureLunchStructure((state.menu[dayId] || {}).comida)?.[courseKey])[dishIndex]
      : getDinnerStructure((state.menu[dayId] || {}).cena).dishes[dishIndex];

  if (!dish || !Array.isArray(dish.ingredients) || !dish.ingredients[ingIndex]) return;
  const ing = dish.ingredients[ingIndex];
  const stock = findBestStockMatch(ing.name, state.inventory);
  const parsed = parseIngredientQtyParts(ing.qty || '', stock?.unit || 'uds');

  let currentNum = parsed.num;
  let currentUnit = parsed.unit;
  const currentFrozen = Boolean(ing.frozen);

  const renderPresetsHtml = () => {
    const presets = getQuickPresetsForUnit(currentUnit);
    if (!presets.length) return '';
    return `
      <div class="field">
        <label>Atajos rápidos</label>
        <div class="chip-list">
          ${presets
            .map(
              (val) => `
            <button
              type="button"
              class="filter-pill ${Math.abs(currentNum - val) < 0.001 ? 'is-active' : ''}"
              data-quick-preset="${val}"
            >
              ${escapeHtml(formatNumber(val))}${
                currentUnit === 'g' || currentUnit === 'ml' || currentUnit === 'kg' || currentUnit === 'L'
                  ? ` ${escapeHtml(currentUnit)}`
                  : ''
              }
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  };

  openSheet({
    title: `Ajustar · ${ing.name}`,
    contentHtml: `
      <div class="card card--soft" style="display:flex; flex-direction:column; gap:4px;">
        <strong>${escapeHtml(dish.name)}</strong>
        <span style="font-size:12px; color:var(--text-secondary);">
          ${escapeHtml(day.label)} · ${slotId === 'comida' ? (courseKey === 'second' ? 'Comida 2º' : 'Comida 1º') : 'Cena'}
          ${
            stock
              ? ` · Stock actual: <strong>${stock.qty} ${escapeHtml(stock.unit)}</strong> (${escapeHtml(stock.location)})`
              : ' · No está en inventario'
          }
        </span>
      </div>

      <form id="quick-ing-form" style="display:flex; flex-direction:column; gap:13px;">
        <div class="field">
          <label>Cantidad y unidad</label>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <div class="stepper" id="qi-stepper-wrap" ${currentUnit === 'al gusto' ? 'style="opacity:0.45; pointer-events:none;"' : ''}>
              <button type="button" class="stepper__btn" id="qi-dec" aria-label="Restar cantidad">−</button>
              <input
                type="number"
                step="any"
                min="0.1"
                id="qi-num"
                value="${currentNum}"
                aria-label="Cantidad"
                style="width:62px; text-align:center; border:none; background:transparent; font-size:16px; font-weight:800;"
              />
              <button type="button" class="stepper__btn" id="qi-inc" aria-label="Sumar cantidad">+</button>
            </div>
            <select id="qi-unit" class="select" style="flex:1 1 120px; min-height:42px;">
              ${buildUnitOptionsHtml(currentUnit)}
            </select>
          </div>
        </div>

        <div id="qi-presets-wrap">${renderPresetsHtml()}</div>

        <label style="display:flex; align-items:center; gap:9px; font-size:13px; background:var(--ice-soft); border:1px solid var(--ice-border); color:var(--ice-deep); padding:9px 11px; border-radius:10px; cursor:pointer; font-weight:650;">
          <input type="checkbox" id="qi-frozen" ${currentFrozen ? 'checked' : ''} style="width:18px; height:18px; accent-color:var(--ice);" />
          <span>❄️ Ingrediente congelado (aviso de descongelación)</span>
        </label>

        <div class="btn-row" style="margin-top:2px;">
          <button type="button" class="btn btn--ghost-danger" id="qi-remove">Quitar del plato</button>
          <button type="submit" class="btn btn--primary">Guardar cambio</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const numInput = body.querySelector('#qi-num');
      const unitSelect = body.querySelector('#qi-unit');
      const stepperWrap = body.querySelector('#qi-stepper-wrap');
      const presetsWrap = body.querySelector('#qi-presets-wrap');
      const frozenChk = body.querySelector('#qi-frozen');

      const refreshPresets = () => {
        const isFree = currentUnit === 'al gusto';
        stepperWrap.style.opacity = isFree ? '0.45' : '';
        stepperWrap.style.pointerEvents = isFree ? 'none' : '';
        presetsWrap.innerHTML = renderPresetsHtml();
      };

      body.querySelector('#qi-dec').addEventListener('click', () => {
        const step = getSmartUnitStep(currentUnit, currentNum);
        const minVal =
          currentUnit === 'kg' || currentUnit === 'L'
            ? 0.25
            : currentUnit === 'g' || currentUnit === 'ml'
            ? 10
            : 1;
        currentNum = Math.max(minVal, Math.round((currentNum - step) * 100) / 100);
        numInput.value = currentNum;
        refreshPresets();
      });

      body.querySelector('#qi-inc').addEventListener('click', () => {
        const step = getSmartUnitStep(currentUnit, currentNum);
        currentNum = Math.round((currentNum + step) * 100) / 100;
        numInput.value = currentNum;
        refreshPresets();
      });

      numInput.addEventListener('input', () => {
        const val = parseFloat(numInput.value);
        if (Number.isFinite(val) && val > 0) {
          currentNum = val;
          refreshPresets();
        }
      });

      unitSelect.addEventListener('change', () => {
        currentUnit = unitSelect.value;
        refreshPresets();
      });

      presetsWrap.addEventListener('click', (e) => {
        const pBtn = e.target.closest('[data-quick-preset]');
        if (!pBtn) return;
        currentNum = parseFloat(pBtn.dataset.quickPreset);
        numInput.value = currentNum;
        refreshPresets();
      });

      body.querySelector('#qi-remove').addEventListener('click', () => {
        store.updateDishIngredient(dayId, slotId, {
          courseKey,
          dishIndex,
          ingIndex,
          patch: null,
        });
        close();
        showToast(`"${ing.name}" quitado del plato`);
      });

      body.querySelector('#quick-ing-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const parsedNum = parseFloat(numInput.value);
        const finalNum = Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : currentNum;
        const formattedQty = formatIngredientQtyParts(finalNum, unitSelect.value);
        store.updateDishIngredient(dayId, slotId, {
          courseKey,
          dishIndex,
          ingIndex,
          patch: {
            qty: formattedQty,
            frozen: frozenChk.checked,
          },
        });
        close();
        showToast(`${ing.name}: ${formattedQty}`, 'ok');
      });
    },
  });
}

function openSingleDishEditorSheet(
  store,
  { dayId, slotId, courseKey, dishIndex = 0, mode = 'replace', defaultForWho = '' }
) {
  const day = getDayById(dayId);
  const state = store.getState();
  const isLunch = slotId === 'comida';
  const lunch = isLunch ? ensureLunchStructure((state.menu[dayId] || {}).comida) : null;
  const currentList = isLunch
    ? getCourseDishes(lunch?.[courseKey])
    : getCourseDishes((state.menu[dayId] || {}).cena);

  const isAddingExtra = mode === 'add';
  const existing = !isAddingExtra ? currentList[dishIndex] || null : null;

  const titlePrefix = isLunch
    ? `☀️ Comida · ${courseKey === 'first' ? '1º plato' : '2º plato'}${isAddingExtra ? ' (adicional)' : ''}`
    : `🌙 Cena${isAddingExtra ? ' (opción adicional)' : ''}`;

  const allStockNames = Array.from(new Set((state.inventory || []).map((i) => i.name).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'es')
  );

  const draftIngredients =
    existing && existing.ingredients && existing.ingredients.length
      ? existing.ingredients.map((i) => {
          const stock = findBestStockMatch(i.name, state.inventory);
          const parts = parseIngredientQtyParts(i.qty || '', stock?.unit || 'uds');
          return {
            name: i.name || '',
            num: parts.num,
            unit: parts.unit,
            frozen: Boolean(i.frozen),
            unitTouched: true,
          };
        })
      : [{ name: '', num: 1, unit: 'uds', frozen: false, unitTouched: false }];

  const initialWho = existing ? existing.forWho || '' : defaultForWho;

  const buildRowsHtml = (rows) =>
    rows
      .map((ing, idx) => {
        const isFree = ing.unit === 'al gusto';
        return `
      <div class="ing-editor-card" data-row-idx="${idx}">
        <div class="ing-editor-card__top">
          <input
            type="text"
            class="input"
            list="menu-stock-datalist"
            data-field="name"
            placeholder="Ingrediente (ej. Patatas, Pollo...)"
            value="${escapeHtml(ing.name)}"
          />
          <button type="button" class="freeze-toggle ${ing.frozen ? 'is-frozen' : ''}" data-action="toggle-frozen" title="Marcar como Congelado" aria-pressed="${ing.frozen}">
            ❄️
          </button>
          <button type="button" class="icon-btn icon-btn--sm" data-action="remove-row" aria-label="Quitar ingrediente">✕</button>
        </div>
        <div class="ing-editor-card__bottom">
          <div class="stepper stepper--compact" ${isFree ? 'style="opacity:0.45; pointer-events:none;"' : ''}>
            <button type="button" class="stepper__btn" data-action="step-dec" aria-label="Restar cantidad">−</button>
            <input
              type="number"
              step="any"
              min="0.1"
              data-field="num"
              value="${ing.num}"
              aria-label="Cantidad"
              style="width:52px; text-align:center; border:none; background:transparent; font-size:13.5px; font-weight:750;"
            />
            <button type="button" class="stepper__btn" data-action="step-inc" aria-label="Sumar cantidad">+</button>
          </div>
          <select class="select" data-field="unit" aria-label="Unidad" style="flex:1 1 110px; max-width:165px;">
            ${buildUnitOptionsHtml(ing.unit)}
          </select>
        </div>
      </div>
    `;
      })
      .join('');

  const courseSwitchHtml = !isAddingExtra
    ? isLunch
      ? `
      <div class="segmented">
        <button type="button" class="segmented__btn ${courseKey === 'first' ? 'is-active' : ''}" data-switch-course="first">1º plato</button>
        <button type="button" class="segmented__btn ${courseKey === 'second' ? 'is-active' : ''}" data-switch-course="second">2º plato</button>
        <button type="button" class="segmented__btn" data-switch-course="dessert">🍎 Postre</button>
      </div>
    `
      : `
      <div class="segmented">
        <button type="button" class="segmented__btn is-active" data-switch-course="dinner-dish">🌙 Cena</button>
        <button type="button" class="segmented__btn" data-switch-course="dinner-dessert">🍎 Postre</button>
      </div>
    `
    : '';

  const multiDishSwitchHtml =
    !isAddingExtra && currentList.length > 1
      ? `
      <div class="filter-pills" style="margin-top:-4px;">
        ${currentList
          .map(
            (d, i) => `
          <button
            type="button"
            class="filter-pill ${i === dishIndex ? 'is-active' : ''}"
            data-switch-dish-idx="${i}"
          >
            ${d.forWho ? `${escapeHtml(d.forWho)}: ` : `Plato ${i + 1}: `}${escapeHtml(d.name)}
          </button>
        `
          )
          .join('')}
      </div>
    `
      : '';

  openSheet({
    title: `${day.label} · ${titlePrefix}`,
    contentHtml: `
      ${courseSwitchHtml}
      ${multiDishSwitchHtml}
      <datalist id="menu-stock-datalist">
        ${allStockNames.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('')}
      </datalist>
      <form id="meal-editor-form" style="display:flex; flex-direction:column; gap:13px;">
        <div class="field">
          <label for="meal-name-input">Nombre del plato</label>
          <input id="meal-name-input" class="input" type="text" required placeholder="${
            isAddingExtra ? 'Ej. Hamburguesas caseras / Bacalao al horno' : 'Ej. Puré de verduras / Bacalao al horno'
          }" value="${escapeHtml(existing?.name || '')}" />
        </div>

        <div class="field">
          <label>¿Para quién es este plato? <span style="font-weight:500; color:var(--text-muted);">(opcional, útil si hay 2 platos)</span></label>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
            ${FOR_WHO_PRESETS.map(
              (p) => `
              <button
                type="button"
                class="filter-pill ${initialWho === p.value ? 'is-active' : ''}"
                data-pick-who="${escapeHtml(p.value)}"
              >
                ${p.icon} ${p.label}
              </button>
            `
            ).join('')}
          </div>
          <input id="meal-who-input" class="input" type="text" placeholder="Todos (dejar vacío) o escribe ej. Adultos, Niños, Sin gluten..." value="${escapeHtml(initialWho)}" style="min-height:38px; font-size:13.5px;" />
        </div>

        <div class="field">
          <label for="meal-notes-input">Notas rápidas (opcional)</label>
          <input id="meal-notes-input" class="input" type="text" placeholder="Ej. Hornear 18 min o a la plancha" value="${escapeHtml(existing?.notes || '')}" />
        </div>

        <div class="field">
          <label for="meal-url-input">Enlace a la receta web (opcional)</label>
          <input id="meal-url-input" class="input" type="text" inputmode="url" placeholder="https://... (para abrir la receta 📖 desde el menú)" value="${escapeHtml(existing?.recipeUrl || '')}" />
        </div>

        <div class="field">
          <div style="display:flex; align-items:center; justify-content:space-between;">
            <label>Ingredientes <span style="font-weight:500; color:var(--ice-deep);">(toca ❄️ si está congelado)</span></label>
            <button type="button" class="btn btn--xs btn--soft-brand" id="btn-add-ing-row">+ Añadir</button>
          </div>
          <div id="ing-rows-wrap" style="display:flex; flex-direction:column; gap:7px;">
            ${buildRowsHtml(draftIngredients)}
          </div>
        </div>

        ${
          existing
            ? `<button type="button" class="btn btn--sm btn--soft btn--block" id="btn-copy-meal">📋 Copiar este plato a otro día</button>`
            : ''
        }

        <div class="btn-row" style="margin-top:4px;">
          ${existing ? '<button type="button" class="btn btn--ghost-danger" id="btn-delete-meal">Quitar plato</button>' : ''}
          <button type="submit" class="btn btn--primary">${isAddingExtra ? 'Añadir plato adicional' : 'Guardar plato'}</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const wrap = body.querySelector('#ing-rows-wrap');
      const addBtn = body.querySelector('#btn-add-ing-row');
      const form = body.querySelector('#meal-editor-form');
      const delBtn = body.querySelector('#btn-delete-meal');
      const copyBtn = body.querySelector('#btn-copy-meal');
      const whoInput = body.querySelector('#meal-who-input');

      body.querySelectorAll('[data-pick-who]').forEach((pBtn) => {
        pBtn.addEventListener('click', () => {
          whoInput.value = pBtn.dataset.pickWho;
          body.querySelectorAll('[data-pick-who]').forEach((b) => b.classList.toggle('is-active', b === pBtn));
        });
      });

      whoInput.addEventListener('input', () => {
        const val = whoInput.value.trim();
        body.querySelectorAll('[data-pick-who]').forEach((b) => b.classList.toggle('is-active', b.dataset.pickWho === val));
      });

      body.querySelectorAll('[data-switch-course]').forEach((swBtn) => {
        swBtn.addEventListener('click', () => {
          const next = swBtn.dataset.switchCourse;
          if (next === 'dinner-dish' || next === courseKey) return;
          if (next === 'dessert') {
            openDessertEditorSheet(store, dayId, 'comida');
          } else if (next === 'dinner-dessert') {
            openDessertEditorSheet(store, dayId, 'cena');
          } else {
            openSingleDishEditorSheet(store, { dayId, slotId: 'comida', courseKey: next, dishIndex: 0 });
          }
        });
      });

      body.querySelectorAll('[data-switch-dish-idx]').forEach((dBtn) => {
        dBtn.addEventListener('click', () => {
          const nextIdx = Number(dBtn.dataset.switchDishIdx);
          if (nextIdx === dishIndex) return;
          openSingleDishEditorSheet(store, {
            dayId,
            slotId,
            courseKey,
            dishIndex: nextIdx,
            mode: 'replace',
          });
        });
      });

      const syncDomToDraft = () => {
        const rows = Array.from(wrap.querySelectorAll('.ing-editor-card'));
        const prevTouched = draftIngredients.map((i) => Boolean(i.unitTouched));
        draftIngredients.length = 0;
        rows.forEach((row, idx) => {
          const rawNum = parseFloat(row.querySelector('[data-field="num"]').value);
          draftIngredients.push({
            name: row.querySelector('[data-field="name"]').value,
            num: Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 1,
            unit: row.querySelector('[data-field="unit"]').value || 'uds',
            frozen: row.querySelector('[data-action="toggle-frozen"]').classList.contains('is-frozen'),
            unitTouched: prevTouched[idx] ?? false,
          });
        });
      };

      const rerenderRows = () => {
        wrap.innerHTML = buildRowsHtml(draftIngredients);
      };

      addBtn.addEventListener('click', () => {
        syncDomToDraft();
        draftIngredients.push({ name: '', num: 1, unit: 'uds', frozen: false, unitTouched: false });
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
        const card = e.target.closest('.ing-editor-card');
        if (!card) return;
        const idx = Number(card.dataset.rowIdx);

        if (e.target.closest('[data-action="step-dec"]')) {
          syncDomToDraft();
          const item = draftIngredients[idx];
          if (!item) return;
          const step = getSmartUnitStep(item.unit, item.num);
          const minVal =
            item.unit === 'kg' || item.unit === 'L'
              ? 0.25
              : item.unit === 'g' || item.unit === 'ml'
              ? 10
              : 1;
          item.num = Math.max(minVal, Math.round((item.num - step) * 100) / 100);
          rerenderRows();
          return;
        }

        if (e.target.closest('[data-action="step-inc"]')) {
          syncDomToDraft();
          const item = draftIngredients[idx];
          if (!item) return;
          const step = getSmartUnitStep(item.unit, item.num);
          item.num = Math.round((item.num + step) * 100) / 100;
          rerenderRows();
          return;
        }

        const remBtn = e.target.closest('[data-action="remove-row"]');
        if (remBtn) {
          syncDomToDraft();
          draftIngredients.splice(idx, 1);
          if (draftIngredients.length === 0) {
            draftIngredients.push({ name: '', num: 1, unit: 'uds', frozen: false, unitTouched: false });
          }
          rerenderRows();
        }
      });

      wrap.addEventListener('change', (e) => {
        const card = e.target.closest('.ing-editor-card');
        if (!card) return;
        const idx = Number(card.dataset.rowIdx);
        syncDomToDraft();
        const item = draftIngredients[idx];
        if (!item) return;

        if (e.target.matches('[data-field="unit"]')) {
          item.unitTouched = true;
          rerenderRows();
          return;
        }

        // Al elegir/escribir un ingrediente que existe en stock, heredamos automáticamente su unidad (y congelado)
        if (e.target.matches('[data-field="name"]') && !item.unitTouched && item.name.trim()) {
          const stock = findBestStockMatch(item.name, state.inventory);
          if (stock) {
            const stockUnit = normalizeUnitChoice(stock.unit || 'uds');
            item.unit = stockUnit;
            if (stockUnit === 'g' && item.num === 1) item.num = 250;
            else if (stockUnit === 'ml' && item.num === 1) item.num = 100;
            if (stock.location === 'congelador') item.frozen = true;
            rerenderRows();
          }
        }
      });

      if (copyBtn && existing) {
        copyBtn.addEventListener('click', () => {
          const dayIdx = DAYS.findIndex((d) => d.id === dayId);
          const nextDayId = DAYS[(dayIdx + 1) % DAYS.length].id;
          openAssignToMenuSheet(existing, store, nextDayId, {
            title: 'Copiar plato a otro día',
            submitLabel: 'Copiar al menú',
            defaultTarget: isLunch
              ? courseKey === 'second'
                ? 'comida|second'
                : 'comida|first'
              : 'cena|single',
            defaultForWho: existing.forWho || '',
            sourceLabel: day.label,
            allowLeftoverMode: true,
          });
        });
      }

      if (delBtn) {
        delBtn.addEventListener('click', () => {
          if (isLunch) {
            store.setLunchCourse(dayId, courseKey, null, { dishIndex, mode: 'replace' });
          } else {
            store.setDinnerDish(dayId, null, { dishIndex, mode: 'replace' });
          }
          close();
          showToast('Plato eliminado');
        });
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        syncDomToDraft();
        const name = body.querySelector('#meal-name-input').value.trim();
        const forWho = whoInput.value.trim();
        const notes = body.querySelector('#meal-notes-input').value.trim();
        const rawUrl = body.querySelector('#meal-url-input').value.trim();
        const recipeUrl = rawUrl ? normalizeExternalUrl(rawUrl) : '';
        if (rawUrl && !recipeUrl) {
          showToast('El enlace web no parece una URL válida (usa https://...)', 'warn');
          body.querySelector('#meal-url-input').focus();
          return;
        }
        if (!name) return;

        const payload = {
          name,
          forWho,
          notes,
          recipeUrl,
          ingredients: draftIngredients
            .filter((i) => i.name.trim())
            .map((i) => ({
              name: i.name.trim(),
              qty: formatIngredientQtyParts(i.num, i.unit),
              frozen: Boolean(i.frozen),
            })),
        };

        if (isLunch) {
          store.setLunchCourse(dayId, courseKey, payload, { dishIndex, mode });
        } else {
          store.setDinnerDish(dayId, payload, { dishIndex, mode });
        }
        close();
        showToast(isAddingExtra ? `Añadido: ${name}` : `Guardado: ${name}`, 'ok');
      });
    },
  });
}

function openDessertEditorSheet(store, dayId, slotId = 'comida') {
  const day = getDayById(dayId);
  const state = store.getState();
  const isLunch = slotId === 'comida';
  const existing = isLunch
    ? ensureLunchStructure((state.menu[dayId] || {}).comida)?.dessert || null
    : getDinnerStructure((state.menu[dayId] || {}).cena).dessert || null;

  const suggestions = getDessertStockSuggestions(state.inventory);
  const allStockNames = Array.from(new Set((state.inventory || []).map((i) => i.name).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'es')
  );

  const draftItems =
    existing && Array.isArray(existing.ingredients) && existing.ingredients.length
      ? existing.ingredients.map((i) => {
          const parsed = parseQuantityText(i.qty || '1 ud');
          return {
            name: i.name || '',
            num: parsed.num > 0 ? parsed.num : 1,
            unit: parsed.unit || 'uds',
          };
        })
      : [];

  let customTitleTouched = false;
  const isGenericPresetName = (val = '') =>
    !val ||
    val === buildDessertSummaryName(existing?.ingredients || []) ||
    /^fruta\b/i.test(val) ||
    /^yogures?\b/i.test(val) ||
    /^postre\b/i.test(val);
  const initialCustomTitle =
    existing?.name && !isGenericPresetName(existing.name) ? existing.name : '';

  const formatNumUnit = (num, unit) => {
    const cleanNum = Math.round((Number(num) || 1) * 100) / 100;
    const cleanUnit = String(unit || 'uds').trim() || 'uds';
    return `${String(cleanNum).replace('.', ',')} ${cleanUnit}`;
  };

  const getStepForUnit = (unit = '') => {
    const u = String(unit).toLowerCase().trim();
    if (u === 'g' || u === 'gr' || u === 'ml') return 50;
    if (u === 'kg' || u === 'l') return 0.5;
    return 1;
  };

  const renderSuggestionsHtml = () => {
    if (!suggestions.length) {
      return '<p style="margin:0; font-size:12px; color:var(--text-muted);">Añade frutas o yogures a tu Nevera para elegirlos aquí con 1 toque.</p>';
    }
    return suggestions
      .map((item) => {
        const match = draftItems.find((d) => normalizeName(d.name) === normalizeName(item.name));
        const emoji = getDessertEmoji(item.name);
        return `
          <button
            type="button"
            class="chip ${match ? 'chip--ok' : ''}"
            data-pick-stock="${escapeHtml(item.name)}"
            data-pick-unit="${escapeHtml(item.unit || 'uds')}"
            style="cursor:pointer;"
          >
            ${emoji} ${escapeHtml(item.name)}
            <span style="opacity:0.7;">(${item.qty} ${escapeHtml(item.unit)})</span>
            ${match ? `<strong>×${String(match.num).replace('.', ',')}</strong>` : '<strong>+</strong>'}
          </button>
        `;
      })
      .join('');
  };

  const renderRowsHtml = () => {
    if (!draftItems.length) {
      return `
        <div class="helper-note" style="text-align:center;">
          Toca cualquier fruta o yogur de tu stock arriba o pulsa <strong>+ Añadir producto</strong>.
        </div>
      `;
    }
    return draftItems
      .map((item, idx) => {
        const stock = item.name.trim() ? findBestStockMatch(item.name, state.inventory) : null;
        const stockMeta = stock
          ? `Stock actual: ${stock.qty} ${stock.unit} (${stock.location})`
          : item.name.trim()
          ? 'No está en tu inventario (se guarda en menú sin descontar)'
          : 'Escribe o elige un producto del inventario';
        return `
          <div class="card card--soft" data-drow-idx="${idx}" style="padding:9px 10px; display:flex; flex-direction:column; gap:7px;">
            <div style="display:flex; align-items:center; gap:6px;">
              <input
                type="text"
                class="input"
                list="dessert-stock-datalist"
                data-dfield="name"
                placeholder="Ej. Manzanas, Plátanos, Yogures..."
                value="${escapeHtml(item.name)}"
                style="min-height:38px; padding:6px 9px; font-size:13.5px; flex:1 1 auto;"
              />
              <button type="button" class="icon-btn icon-btn--sm" data-daction="remove" aria-label="Quitar producto">✕</button>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <span style="font-size:11.5px; color:${stock ? 'var(--ok)' : 'var(--text-muted)'};">
                ${stock ? '✓ ' : ''}${escapeHtml(stockMeta)}
              </span>
              <div class="stepper">
                <button type="button" class="stepper__btn" data-daction="dec" aria-label="Restar cantidad">−</button>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  data-dfield="num"
                  value="${item.num}"
                  aria-label="Cantidad"
                  style="width:48px; text-align:center; border:none; background:transparent; font-size:13.5px; font-weight:750;"
                />
                <span style="font-size:11.5px; color:var(--text-secondary); padding-right:2px;">${escapeHtml(item.unit)}</span>
                <button type="button" class="stepper__btn" data-daction="inc" aria-label="Sumar cantidad">+</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  };

  openSheet({
    title: `${day.label} · ${isLunch ? '☀️ Comida' : '🌙 Cena'} · Postre`,
    contentHtml: `
      ${
        isLunch
          ? `
        <div class="segmented">
          <button type="button" class="segmented__btn" data-switch-course="first">1º plato</button>
          <button type="button" class="segmented__btn" data-switch-course="second">2º plato</button>
          <button type="button" class="segmented__btn is-active" data-switch-course="dessert">🍎 Postre</button>
        </div>
      `
          : `
        <div class="segmented">
          <button type="button" class="segmented__btn" data-switch-course="dinner-dish">🌙 Cena</button>
          <button type="button" class="segmented__btn is-active" data-switch-course="dessert">🍎 Postre</button>
        </div>
      `
      }

      <datalist id="dessert-stock-datalist">
        ${allStockNames.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('')}
      </datalist>

      <form id="dessert-editor-form" style="display:flex; flex-direction:column; gap:13px;">
        <div class="field">
          <label>🍓 Toca lo que habéis comido (de tu stock disponible)</label>
          <div id="dessert-suggestions-wrap" class="chip-list">
            ${renderSuggestionsHtml()}
          </div>
        </div>

        <div class="field">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <label>Postres seleccionados <span style="font-weight:500; color:var(--text-muted);">(puedes combinar varios)</span></label>
            <button type="button" class="btn btn--xs btn--soft-brand" id="btn-add-dessert-row">+ Añadir producto</button>
          </div>
          <div id="dessert-rows-wrap" style="display:flex; flex-direction:column; gap:8px;">
            ${renderRowsHtml()}
          </div>
        </div>

        <div class="field">
          <label for="dessert-name">Nombre resumen en el menú <span style="font-weight:500; color:var(--text-muted);">(opcional)</span></label>
          <input
            id="dessert-name"
            class="input"
            type="text"
            placeholder="Automático (ej. 2 Manzanas + 2 Yogures naturales)"
            value="${escapeHtml(initialCustomTitle)}"
            style="min-height:40px; font-size:13.5px;"
          />
        </div>

        <button type="button" class="btn btn--ok btn--block" id="btn-consume-dessert">
          ✓ Comido · guardar y descontar del stock
        </button>

        <div class="btn-row">
          ${existing ? '<button type="button" class="btn btn--ghost-danger" id="btn-clear-dessert">Quitar postre</button>' : ''}
          <button type="submit" class="btn btn--soft-brand">Guardar solo en el menú</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const sugWrap = body.querySelector('#dessert-suggestions-wrap');
      const rowsWrap = body.querySelector('#dessert-rows-wrap');
      const nameInput = body.querySelector('#dessert-name');
      const addRowBtn = body.querySelector('#btn-add-dessert-row');
      const consumeBtn = body.querySelector('#btn-consume-dessert');
      const clearBtn = body.querySelector('#btn-clear-dessert');
      const form = body.querySelector('#dessert-editor-form');

      nameInput.addEventListener('input', () => {
        customTitleTouched = nameInput.value.trim().length > 0;
      });

      const syncDomToDraft = () => {
        const cards = Array.from(rowsWrap.querySelectorAll('[data-drow-idx]'));
        draftItems.length = 0;
        cards.forEach((card) => {
          const name = card.querySelector('[data-dfield="name"]').value;
          const rawNum = parseFloat(card.querySelector('[data-dfield="num"]').value);
          const idx = Number(card.dataset.drowIdx);
          const prevUnit = card.querySelector('.stepper span')?.textContent?.trim() || 'uds';
          const stock = name.trim() ? findBestStockMatch(name, state.inventory) : null;
          draftItems.push({
            name,
            num: Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 1,
            unit: stock?.unit || prevUnit || 'uds',
          });
          void idx;
        });
      };

      const refreshUI = () => {
        sugWrap.innerHTML = renderSuggestionsHtml();
        rowsWrap.innerHTML = renderRowsHtml();
      };

      const buildPayload = () => {
        syncDomToDraft();
        const cleanIngredients = draftItems
          .filter((i) => i.name.trim())
          .map((i) => ({
            name: i.name.trim(),
            qty: formatNumUnit(i.num, i.unit),
            frozen: false,
          }));
        const manualName = nameInput.value.trim();
        const kind = inferDessertKindFromItems(cleanIngredients, 'otro');
        const summaryName =
          (customTitleTouched && manualName) || (!cleanIngredients.length && manualName)
            ? manualName
            : buildDessertSummaryName(cleanIngredients, manualName || 'Postre');
        return {
          kind,
          name: summaryName,
          ingredients: cleanIngredients,
          explicitEmpty: cleanIngredients.length === 0,
        };
      };

      body.querySelectorAll('[data-switch-course]').forEach((swBtn) => {
        swBtn.addEventListener('click', () => {
          const next = swBtn.dataset.switchCourse;
          if (next === 'dessert') return;
          if (next === 'dinner-dish') {
            openSingleDishEditorSheet(store, { dayId, slotId: 'cena', courseKey: null, dishIndex: 0 });
          } else {
            openSingleDishEditorSheet(store, { dayId, slotId: 'comida', courseKey: next, dishIndex: 0 });
          }
        });
      });

      sugWrap.addEventListener('click', (e) => {
        const pill = e.target.closest('[data-pick-stock]');
        if (!pill) return;
        syncDomToDraft();
        const pickName = pill.dataset.pickStock;
        const pickUnit = pill.dataset.pickUnit || 'uds';
        const step = getStepForUnit(pickUnit);
        const existingIdx = draftItems.findIndex((i) => normalizeName(i.name) === normalizeName(pickName));
        if (existingIdx >= 0) {
          draftItems[existingIdx].num = Math.round((draftItems[existingIdx].num + step) * 100) / 100;
        } else {
          draftItems.push({ name: pickName, num: step, unit: pickUnit });
        }
        refreshUI();
      });

      addRowBtn.addEventListener('click', () => {
        syncDomToDraft();
        draftItems.push({ name: '', num: 1, unit: 'uds' });
        refreshUI();
        const inputs = rowsWrap.querySelectorAll('[data-dfield="name"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      });

      rowsWrap.addEventListener('click', (e) => {
        const actBtn = e.target.closest('[data-daction]');
        if (!actBtn) return;
        syncDomToDraft();
        const card = actBtn.closest('[data-drow-idx]');
        const idx = Number(card.dataset.drowIdx);
        const item = draftItems[idx];
        if (!item) return;
        const action = actBtn.dataset.daction;
        const step = getStepForUnit(item.unit);

        if (action === 'remove') {
          draftItems.splice(idx, 1);
          refreshUI();
        } else if (action === 'inc') {
          item.num = Math.round((item.num + step) * 100) / 100;
          refreshUI();
        } else if (action === 'dec') {
          const next = Math.round((item.num - step) * 100) / 100;
          if (next <= 0) {
            draftItems.splice(idx, 1);
          } else {
            item.num = next;
          }
          refreshUI();
        }
      });

      rowsWrap.addEventListener('change', (e) => {
        if (e.target.matches('[data-dfield="name"]')) {
          syncDomToDraft();
          refreshUI();
        }
      });

      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          store.setDessert(dayId, slotId, null);
          close();
          showToast('Postre quitado');
        });
      }

      // Guardar y descontar stock inmediatamente
      consumeBtn.addEventListener('click', () => {
        const payload = buildPayload();
        if (!payload.ingredients.length && !nameInput.value.trim()) {
          showToast('Elige al menos un postre para descontar', 'warn');
          return;
        }
        store.setDessert(dayId, slotId, payload);

        const latestInventory = store.getState().inventory;
        const deductions = [];
        const skipped = [];
        payload.ingredients.forEach((ing) => {
          const stock = findBestStockMatch(ing.name, latestInventory);
          const parsed = parseQuantityText(ing.qty || '1 ud');
          if (stock && parsed.num > 0) {
            deductions.push({
              stockId: stock.id,
              deductQty: parsed.num,
              deductUnit: parsed.unit || stock.unit,
            });
          } else {
            skipped.push(ing.name);
          }
        });

        const applied = store.markDessertConsumed(dayId, slotId, deductions);
        close();
        if (applied > 0) {
          showToast(
            `Postre descontado del stock (${applied} producto${applied > 1 ? 's' : ''})${
              skipped.length ? ` · sin stock: ${skipped.join(', ')}` : ''
            }`,
            'ok'
          );
        } else {
          showToast('Postre guardado (ningún producto coincidió con el inventario)', 'warn');
        }
      });

      // Guardar solo en el menú (planificación sin descontar todavía)
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = buildPayload();
        if (!payload.ingredients.length && !nameInput.value.trim()) {
          showToast('Añade al menos un producto o nombre de postre', 'warn');
          return;
        }
        store.setDessert(dayId, slotId, payload);
        close();
        showToast(`Postre guardado: ${payload.name}`, 'ok');
      });
    },
  });
}

function openCookedDeductionSheet(store, dayId, slotId) {
  const state = store.getState();
  const meal = (state.menu[dayId] || {})[slotId];
  if (!meal) return;

  const dateKey = getLocalDateKey();
  const cookedToday = (state.cookedLog && state.cookedLog[dateKey]) || {};
  const dessertAlreadyDeducted = Boolean(cookedToday[`${dayId}|${slotId}|dessert`]);

  const courses = getMealCourses(meal);
  let rowCounter = 0;

  const sectionsHtml = courses
    .map((course) => {
      const isDessertCourse = course.courseKey === 'dessert';
      const defaultChecked = !(isDessertCourse && dessertAlreadyDeducted);
      const rowsHtml = (course.ingredients || [])
        .map((ing) => {
          const idx = rowCounter++;
          const stock = findBestStockMatch(ing.name, state.inventory);
          const parsed = parseQuantityText(ing.qty || '1 ud');
          if (!stock) {
            return `
              <div class="stock-row" style="opacity:0.65;">
                <div class="stock-row__info">
                  <span class="stock-row__name">${escapeHtml(ing.name)}</span>
                  <span style="font-size:12px; color:var(--text-secondary);">No está en inventario (no se descuenta)</span>
                </div>
              </div>
            `;
          }
          const defaultDeduct = parsed.num > 0 ? parsed.num : 1;
          const displayUnit = normalizeUnitChoice(parsed.unit || stock.unit);
          return `
            <div class="stock-row" data-deduct-row="${idx}" style="${!defaultChecked ? 'opacity:0.7;' : ''}">
              <label style="display:flex; align-items:center; gap:10px; flex:1 1 auto; min-width:0; cursor:pointer;">
                <input
                  type="checkbox"
                  data-deduct-check="${idx}"
                  ${isDessertCourse ? 'data-is-dessert="1"' : ''}
                  ${defaultChecked ? 'checked' : ''}
                  style="width:20px; height:20px; accent-color:var(--ok); flex-shrink:0;"
                />
                <div class="stock-row__info">
                  <span class="stock-row__name">${escapeHtml(stock.name)}</span>
                  <span style="font-size:12px; color:var(--text-secondary);">
                    Stock: <strong>${stock.qty} ${escapeHtml(stock.unit)}</strong> (${escapeHtml(stock.location)})
                  </span>
                </div>
              </label>
              <div class="stepper stepper--compact">
                <button type="button" class="stepper__btn" data-cooked-step="dec" data-idx="${idx}" aria-label="Restar cantidad a descontar">−</button>
                <input
                  type="number"
                  step="any"
                  min="0"
                  data-deduct-qty="${idx}"
                  data-stock-id="${stock.id}"
                  data-deduct-unit="${escapeHtml(displayUnit)}"
                  value="${defaultDeduct}"
                  aria-label="Cantidad a descontar"
                  style="width:46px; text-align:center; border:none; background:transparent; font-size:13.5px; font-weight:750;"
                />
                <span style="font-size:11px; color:var(--text-secondary); padding-right:2px;">${escapeHtml(displayUnit)}</span>
                <button type="button" class="stepper__btn" data-cooked-step="inc" data-idx="${idx}" aria-label="Sumar cantidad a descontar">+</button>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <div style="display:flex; flex-direction:column; gap:7px;">
          <div style="font-size:12.5px; font-weight:750; color:var(--text-secondary); display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${course.badge ? `<span class="chip chip--brand" style="padding:1px 7px; font-size:11px;">${escapeHtml(course.badge)}</span>` : ''}
            <span>${escapeHtml(course.name)}</span>
            ${
              isDessertCourse && dessertAlreadyDeducted
                ? '<span class="cooked-pill" style="font-size:10.5px; padding:1px 7px;">✓ Ya descontado hoy</span>'
                : ''
            }
          </div>
          ${rowsHtml || '<span style="font-size:12px; color:var(--text-muted);">Sin ingredientes</span>'}
        </div>
      `;
    })
    .join('');

  openSheet({
    title: slotId === 'comida' ? '🍳 Comida cocinada' : '🍳 Cena cocinada',
    contentHtml: `
      <p class="helper-note" style="margin:0;">
        Desmarca o ajusta los ingredientes que quieras descontar ahora de tu inventario.
      </p>

      <form id="cooked-form" style="display:flex; flex-direction:column; gap:12px;">
        ${sectionsHtml}
        <button type="submit" class="btn btn--ok btn--block" style="margin-top:4px;">
          ✓ Confirmar y descontar stock
        </button>
      </form>
    `,
    onMount: (body, close) => {
      const formEl = body.querySelector('#cooked-form');

      formEl.addEventListener('click', (e) => {
        const stepBtn = e.target.closest('[data-cooked-step]');
        if (!stepBtn) return;
        const idx = stepBtn.dataset.idx;
        const input = formEl.querySelector(`[data-deduct-qty="${idx}"]`);
        const chk = formEl.querySelector(`[data-deduct-check="${idx}"]`);
        const row = formEl.querySelector(`[data-deduct-row="${idx}"]`);
        if (!input) return;

        const unit = input.dataset.deductUnit || 'uds';
        const current = parseFloat(input.value) || 0;
        const step = getSmartUnitStep(unit, current);
        const delta = stepBtn.dataset.cookedStep === 'inc' ? step : -step;
        const next = Math.max(0, Math.round((current + delta) * 100) / 100);
        input.value = next;

        if (chk) {
          chk.checked = next > 0;
          if (row) row.style.opacity = chk.checked ? '' : '0.65';
        }
      });

      formEl.addEventListener('change', (e) => {
        if (e.target.matches('[data-deduct-check]')) {
          const row = formEl.querySelector(`[data-deduct-row="${e.target.dataset.deductCheck}"]`);
          if (row) row.style.opacity = e.target.checked ? '' : '0.65';
        }
      });

      formEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const deductions = [];
        let includedDessert = false;
        body.querySelectorAll('[data-deduct-check]').forEach((chk) => {
          if (!chk.checked) return;
          if (chk.dataset.isDessert === '1') includedDessert = true;
          const idx = chk.dataset.deductCheck;
          const input = body.querySelector(`[data-deduct-qty="${idx}"]`);
          const qty = parseFloat(input.value);
          if (Number.isFinite(qty) && qty > 0) {
            deductions.push({
              stockId: input.dataset.stockId,
              deductQty: qty,
              deductUnit: input.dataset.deductUnit,
            });
          }
        });

        store.markMealCooked(dayId, slotId, deductions, dateKey, { includedDessert });
        close();
        showToast(
          deductions.length
            ? `Descontado · ${deductions.length} ingrediente${deductions.length > 1 ? 's' : ''} actualizado${deductions.length > 1 ? 's' : ''}`
            : 'Marcado como cocinado',
          'ok'
        );
      });
    },
  });
}

function openImportMenuSheet(store) {
  openSheet({
    title: '📥 Importar menús semanales',
    contentHtml: `
      <p class="helper-note" style="margin:0;">
        Pega tus menús actuales o sube un archivo en <strong>Texto</strong>, <strong>CSV</strong> o <strong>JSON</strong>. Soporta <code>Comida 1º</code>, <code>Comida 2º</code> (incluso varios, p. ej. <code>Comida 2º (Adultos)</code> y <code>Comida 2º (Niños)</code>), <code>Comida Postre</code> y <code>Cena</code>.
      </p>

      <div class="btn-row">
        <button type="button" class="btn btn--xs btn--soft" data-tpl="texto">Plantilla Texto</button>
        <button type="button" class="btn btn--xs btn--soft" data-tpl="csv">Plantilla CSV</button>
        <button type="button" class="btn btn--xs btn--soft" data-tpl="json">Plantilla JSON</button>
      </div>

      <div class="field">
        <label for="import-file-input">Subir archivo (.txt, .csv, .json)</label>
        <input id="import-file-input" type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" class="input" style="padding:8px;" />
      </div>

      <div class="field">
        <label for="import-textarea">O pega aquí tu menú</label>
        <textarea id="import-textarea" class="textarea" placeholder="Lunes Comida 1º: Puré de verduras | patatas (3 uds), zanahoria (3 uds)&#10;Lunes Comida 2º (Adultos): Bacalao al horno | bacalao (2 uds) [congelado]&#10;Lunes Comida 2º (Niños): Hamburguesas | hamburguesas (2 uds) [congelado]&#10;Lunes Comida Postre: Fruta (manzanas)"></textarea>
      </div>

      <div id="import-preview" class="card card--soft" style="font-size:13px;">
        Escribe, pega o carga una plantilla para ver la vista previa.
      </div>

      <div class="field">
        <label for="import-mode">Cómo importar</label>
        <select id="import-mode" class="select">
          <option value="merge">Combinar con el menú actual (solo sobrescribe los huecos importados)</option>
          <option value="replace">Reemplazar toda la semana con este menú</option>
        </select>
      </div>

      <button type="button" id="btn-confirm-import" class="btn btn--primary btn--block" disabled>
        Importar platos detectados
      </button>
    `,
    onMount: (body, close) => {
      const textarea = body.querySelector('#import-textarea');
      const fileInput = body.querySelector('#import-file-input');
      const previewEl = body.querySelector('#import-preview');
      const confirmBtn = body.querySelector('#btn-confirm-import');
      const modeSelect = body.querySelector('#import-mode');
      let latestParsed = { meals: [], warnings: [] };

      const formatEntrySlot = (m) => {
        const who = m.meal?.forWho ? ` (${m.meal.forWho})` : '';
        if (m.slotId === 'cena') return `Cena${who}`;
        if (m.courseKey === 'first') return `Comida 1º${who}`;
        if (m.courseKey === 'second') return `Comida 2º${who}`;
        if (m.courseKey === 'dessert') return 'Comida Postre';
        return 'Comida';
      };

      const refreshPreview = () => {
        latestParsed = parseImportedMenu(textarea.value);
        if (!latestParsed.meals.length) {
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Importar platos detectados';
          previewEl.innerHTML = latestParsed.warnings.length
            ? `<span style="color:var(--warn);">${escapeHtml(latestParsed.warnings[0])}</span>`
            : 'Escribe, pega o carga una plantilla para ver la vista previa.';
          return;
        }

        confirmBtn.disabled = false;
        confirmBtn.textContent = `Importar ${latestParsed.meals.length} entrada${latestParsed.meals.length > 1 ? 's' : ''}`;
        const listHtml = latestParsed.meals
          .slice(0, 7)
          .map((m) => {
            const dLabel = getDayById(m.dayId).label;
            const ings = m.meal.ingredients || [];
            const frozenCount = ings.filter((i) => i.frozen).length;
            const labelName = m.meal.name || `${m.meal.first?.name || ''} / ${m.meal.second?.name || ''}`;
            return `<li style="margin:3px 0;"><strong>${dLabel} ${formatEntrySlot(m)}:</strong> ${escapeHtml(labelName)} (${ings.length} ingr.${frozenCount ? `, ❄️ ${frozenCount}` : ''})</li>`;
          })
          .join('');
        previewEl.innerHTML = `
          <div style="color:var(--ok); font-weight:700; margin-bottom:5px;">
            ✓ Formato detectado: ${escapeHtml(latestParsed.format)} · ${latestParsed.meals.length} entradas listas
          </div>
          <ul style="margin:0; padding-left:18px; font-size:12.5px;">${listHtml}</ul>
          ${latestParsed.meals.length > 7 ? `<div style="font-size:12px; color:var(--text-secondary); margin-top:4px;">... y ${latestParsed.meals.length - 7} más.</div>` : ''}
          ${
            latestParsed.warnings.length
              ? `<div style="margin-top:6px; font-size:11.5px; color:var(--warn);">Avisos: ${escapeHtml(latestParsed.warnings.slice(0, 2).join(' · '))}</div>`
              : ''
          }
        `;
      };

      body.querySelectorAll('[data-tpl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          textarea.value = IMPORT_TEMPLATES[btn.dataset.tpl];
          refreshPreview();
        });
      });

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        textarea.value = await file.text();
        refreshPreview();
      });

      textarea.addEventListener('input', refreshPreview);

      confirmBtn.addEventListener('click', () => {
        if (!latestParsed.meals.length) return;
        store.importMeals(latestParsed.meals, modeSelect.value);
        close();
        showToast(`${latestParsed.meals.length} entradas importadas al menú semanal`, 'ok');
      });
    },
  });
}
