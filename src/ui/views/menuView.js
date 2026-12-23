import { DAYS, MEAL_SLOTS, getDayById, getLocalDateKey, getTodayDayId } from '../../domain/constants.js';
import { dayHasFrozenIngredients, getTomorrowDefrostPlan, sendDefrostNotification } from '../../domain/defrostEngine.js';
import { IMPORT_TEMPLATES, parseImportedMenu } from '../../domain/importParser.js';
import {
  DESSERT_PRESETS,
  FOR_WHO_PRESETS,
  ensureLunchStructure,
  formatDishesCompact,
  getAllMealIngredients,
  getCourseDishes,
  getMealCourses,
} from '../../domain/mealModel.js';
import { findBestStockMatch, parseQuantityText } from '../../domain/normalizer.js';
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

function renderIngredientChips(ingredients, inventory) {
  if (!ingredients || !ingredients.length) {
    return '<span style="font-size:12px; color:var(--text-muted);">Sin ingredientes detallados</span>';
  }
  return `
    <div class="chip-list">
      ${ingredients
        .map((ing) => {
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
          return `
            <span class="chip ${ing.frozen ? 'chip--ice' : ''}" title="${escapeHtml(stockHint)}">
              <span class="dot ${dotClass}"></span>
              ${ing.frozen ? '❄️ ' : ''}${escapeHtml(ing.name)}${
            ing.qty ? ` <span style="opacity:0.72;">(${escapeHtml(ing.qty)})</span>` : ''
          }
            </span>
          `;
        })
        .join('')}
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
            ${renderIngredientChips(dish.ingredients, inventory)}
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

  const dessert = lunch.dessert;
  const dessertKind = dessert?.kind || '';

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

      <!-- Postre: Fruta o Yogures -->
      <div class="dessert-row">
        <div style="display:flex; align-items:center; gap:7px; min-width:0;">
          <span class="course-badge course-badge--dessert">Postre</span>
          <span style="font-size:13.5px; font-weight:700; color:var(--text-primary);">
            ${dessert ? escapeHtml(dessert.name) : '<em style="color:var(--text-muted); font-weight:500;">Sin postre</em>'}
          </span>
        </div>

        <div style="display:flex; align-items:center; gap:5px; margin-left:auto;">
          <div class="dessert-quick-toggle" role="group" aria-label="Elegir postre rápido">
            <button
              type="button"
              class="dessert-pill ${dessertKind === 'fruta' ? 'is-active' : ''}"
              data-action="quick-dessert"
              data-day="${dayId}"
              data-kind="fruta"
            >
              🍎 Fruta
            </button>
            <button
              type="button"
              class="dessert-pill ${dessertKind === 'yogures' ? 'is-active' : ''}"
              data-action="quick-dessert"
              data-day="${dayId}"
              data-kind="yogures"
            >
              🥛 Yogures
            </button>
          </div>
          <button
            type="button"
            class="course-mini-btn"
            data-action="edit-dessert"
            data-day="${dayId}"
            title="Personalizar postre"
            aria-label="Personalizar postre"
          >✏️</button>
        </div>
      </div>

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
  const dishes = getCourseDishes(rawDinner);
  if (!dishes.length) {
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
  const frozenCount = dishes.reduce(
    (sum, d) => sum + (d.ingredients || []).filter((i) => i.frozen).length,
    0
  );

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
          ${renderIngredientChips(dish.ingredients, inventory)}
        </div>
      `
        )
        .join('')}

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
        const dinnerDishes = getCourseDishes(dayMenu.cena);
        const lunchFrozen = lunch && getAllMealIngredients(lunch).some((i) => i.frozen);
        const dinnerFrozen = dinnerDishes.some((d) => (d.ingredients || []).some((i) => i.frozen));
        const dIcon = lunch?.dessert?.kind === 'yogures' ? '🥛' : lunch?.dessert?.kind === 'fruta' ? '🍎' : '🍮';

        return `
          <section class="week-day-group">
            <div class="week-day-label">
              <span>${day.label}</span>
              ${day.id === todayId ? '<span class="chip chip--brand" style="padding:1px 7px; font-size:10.5px;">Hoy</span>' : ''}
            </div>
            <div class="week-mini-row">
              <button type="button" class="week-mini-card" data-action="jump-day-meal" data-day="${day.id}" data-slot="comida">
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

              <button type="button" class="week-mini-card" data-action="jump-day-meal" data-day="${day.id}" data-slot="cena">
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
                  dinnerDishes.length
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

    if (action === 'jump-day-meal') {
      uiState.selectedDayId = btn.dataset.day;
      uiState.menuViewMode = 'day';
      uiState.rerender();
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
      store.quickSetLunchDessertKind(btn.dataset.day, btn.dataset.kind);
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
      openDessertEditorSheet(store, btn.dataset.day);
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

    if (action === 'open-import') {
      openImportMenuSheet(store);
    }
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

  const draftIngredients =
    existing && existing.ingredients && existing.ingredients.length
      ? existing.ingredients.map((i) => ({ ...i }))
      : [{ name: '', qty: '', frozen: false }];

  const initialWho = existing ? existing.forWho || '' : defaultForWho;

  const buildRowsHtml = (rows) =>
    rows
      .map(
        (ing, idx) => `
      <div class="ing-editor-row" data-row-idx="${idx}">
        <input type="text" class="input" data-field="name" placeholder="Ingrediente (ej. Bacalao, Hamburguesa)" value="${escapeHtml(ing.name)}" />
        <input type="text" class="input" data-field="qty" placeholder="Cant. (2 uds)" value="${escapeHtml(ing.qty)}" />
        <button type="button" class="freeze-toggle ${ing.frozen ? 'is-frozen' : ''}" data-action="toggle-frozen" title="Marcar como Congelado" aria-pressed="${ing.frozen}">
          ❄️
        </button>
        <button type="button" class="icon-btn icon-btn--sm" data-action="remove-row" aria-label="Quitar ingrediente">✕</button>
      </div>
    `
      )
      .join('');

  const courseSwitchHtml =
    isLunch && !isAddingExtra
      ? `
      <div class="segmented">
        <button type="button" class="segmented__btn ${courseKey === 'first' ? 'is-active' : ''}" data-switch-course="first">1º plato</button>
        <button type="button" class="segmented__btn ${courseKey === 'second' ? 'is-active' : ''}" data-switch-course="second">2º plato</button>
        <button type="button" class="segmented__btn" data-switch-course="dessert">🍎 Postre</button>
      </div>
    `
      : '';

  openSheet({
    title: `${day.label} · ${titlePrefix}`,
    contentHtml: `
      ${courseSwitchHtml}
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
          if (next === courseKey) return;
          if (next === 'dessert') {
            openDessertEditorSheet(store, dayId);
          } else {
            openSingleDishEditorSheet(store, { dayId, slotId: 'comida', courseKey: next, dishIndex: 0 });
          }
        });
      });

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

      addBtn.addEventListener('click', () => {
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
          ingredients: draftIngredients,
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

function openDessertEditorSheet(store, dayId) {
  const day = getDayById(dayId);
  const lunch = ensureLunchStructure((store.getState().menu[dayId] || {}).comida);
  const existing = lunch?.dessert || {
    kind: 'fruta',
    name: 'Fruta de temporada',
    ingredients: [{ name: 'Manzanas', qty: '4 uds', frozen: false }],
  };
  const firstIng = (existing.ingredients && existing.ingredients[0]) || { name: '', qty: '4 uds' };

  openSheet({
    title: `${day.label} · ☀️ Comida · Postre`,
    contentHtml: `
      <div class="segmented">
        <button type="button" class="segmented__btn" data-switch-course="first">1º plato</button>
        <button type="button" class="segmented__btn" data-switch-course="second">2º plato</button>
        <button type="button" class="segmented__btn is-active" data-switch-course="dessert">🍎 Postre</button>
      </div>

      <form id="dessert-editor-form" style="display:flex; flex-direction:column; gap:13px;">
        <div class="field">
          <label>Tipo de postre</label>
          <div class="segmented">
            ${Object.values(DESSERT_PRESETS)
              .map(
                (p) => `
              <button
                type="button"
                class="segmented__btn ${existing.kind === p.kind ? 'is-active' : ''}"
                data-pick-kind="${p.kind}"
              >
                ${p.icon} ${p.label}
              </button>
            `
              )
              .join('')}
          </div>
          <input type="hidden" id="dessert-kind" value="${escapeHtml(existing.kind || 'fruta')}" />
        </div>

        <div class="field">
          <label for="dessert-name">Descripción del postre</label>
          <input id="dessert-name" class="input" type="text" required placeholder="Ej. Fruta (manzanas) o Yogures naturales" value="${escapeHtml(existing.name)}" />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="dessert-ing-name">Producto en stock / compra</label>
            <input id="dessert-ing-name" class="input" type="text" placeholder="Ej. Manzanas, Plátanos, Yogures naturales" value="${escapeHtml(firstIng.name)}" />
          </div>
          <div class="field">
            <label for="dessert-ing-qty">Cantidad</label>
            <input id="dessert-ing-qty" class="input" type="text" placeholder="4 uds" value="${escapeHtml(firstIng.qty || '4 uds')}" />
          </div>
        </div>

        <div class="btn-row">
          <button type="button" class="btn btn--ghost-danger" id="btn-clear-dessert">Sin postre</button>
          <button type="submit" class="btn btn--primary">Guardar postre</button>
        </div>
      </form>
    `,
    onMount: (body, close) => {
      const kindInput = body.querySelector('#dessert-kind');
      const nameInput = body.querySelector('#dessert-name');
      const ingNameInput = body.querySelector('#dessert-ing-name');
      const ingQtyInput = body.querySelector('#dessert-ing-qty');

      body.querySelectorAll('[data-switch-course]').forEach((swBtn) => {
        swBtn.addEventListener('click', () => {
          const next = swBtn.dataset.switchCourse;
          if (next === 'dessert') return;
          openSingleDishEditorSheet(store, { dayId, slotId: 'comida', courseKey: next, dishIndex: 0 });
        });
      });

      body.querySelectorAll('[data-pick-kind]').forEach((kBtn) => {
        kBtn.addEventListener('click', () => {
          const kind = kBtn.dataset.pickKind;
          kindInput.value = kind;
          body.querySelectorAll('[data-pick-kind]').forEach((b) => b.classList.toggle('is-active', b === kBtn));
          const preset = DESSERT_PRESETS[kind];
          if (preset) {
            nameInput.value = preset.defaultName;
            if (preset.defaultIngredient) {
              ingNameInput.value = preset.defaultIngredient.name;
              ingQtyInput.value = preset.defaultIngredient.qty;
            }
          }
        });
      });

      body.querySelector('#btn-clear-dessert').addEventListener('click', () => {
        store.setLunchCourse(dayId, 'dessert', null);
        close();
        showToast('Postre quitado');
      });

      body.querySelector('#dessert-editor-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return;
        const ingName = ingNameInput.value.trim();
        store.setLunchCourse(dayId, 'dessert', {
          kind: kindInput.value,
          name,
          ingredients: ingName ? [{ name: ingName, qty: ingQtyInput.value.trim() || '4 uds', frozen: false }] : [],
        });
        close();
        showToast(`Postre guardado: ${name}`, 'ok');
      });
    },
  });
}

function openCookedDeductionSheet(store, dayId, slotId) {
  const state = store.getState();
  const meal = (state.menu[dayId] || {})[slotId];
  if (!meal) return;

  const courses = getMealCourses(meal);
  let rowCounter = 0;

  const sectionsHtml = courses
    .map((course) => {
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
          return `
            <label class="stock-row" style="cursor:pointer;">
              <input type="checkbox" data-deduct-check="${idx}" checked style="width:20px; height:20px; accent-color:var(--ok);" />
              <div class="stock-row__info">
                <span class="stock-row__name">${escapeHtml(stock.name)}</span>
                <span style="font-size:12px; color:var(--text-secondary);">
                  Stock actual: <strong>${stock.qty} ${escapeHtml(stock.unit)}</strong> (${escapeHtml(stock.location)})
                </span>
              </div>
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                <span style="font-size:12px; color:var(--text-muted);">-</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  class="input"
                  data-deduct-qty="${idx}"
                  data-stock-id="${stock.id}"
                  data-deduct-unit="${escapeHtml(parsed.unit || stock.unit)}"
                  value="${defaultDeduct}"
                  style="width:72px; min-height:36px; padding:4px 8px; text-align:center;"
                />
                <span style="font-size:12px; color:var(--text-secondary); min-width:30px;">${escapeHtml(parsed.unit || stock.unit)}</span>
              </div>
            </label>
          `;
        })
        .join('');

      return `
        <div style="display:flex; flex-direction:column; gap:7px;">
          <div style="font-size:12.5px; font-weight:750; color:var(--text-secondary); display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${course.badge ? `<span class="chip chip--brand" style="padding:1px 7px; font-size:11px;">${escapeHtml(course.badge)}</span>` : ''}
            <span>${escapeHtml(course.name)}</span>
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
      body.querySelector('#cooked-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const deductions = [];
        body.querySelectorAll('[data-deduct-check]').forEach((chk) => {
          if (!chk.checked) return;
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

        store.markMealCooked(dayId, slotId, deductions);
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
