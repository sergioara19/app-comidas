import { DAYS, MEAL_SLOTS, WEEK_SLOTS, clampWeekIndex, getWeekDateRangeLabel } from '../domain/constants.js';
import { FOR_WHO_PRESETS } from '../domain/mealModel.js';
import { getRecipeExternalLinks } from '../domain/recipeEngine.js';

export function normalizeExternalUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (!u.hostname.includes('.')) return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, variant = 'default', durationMs = 2800) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${variant !== 'default' ? `toast--${variant}` : ''}`;
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

let activeKeyHandler = null;
let activeOnClose = null;

export function openSheet({ title, contentHtml, onMount, onClose }) {
  const backdrop = document.getElementById('sheet-backdrop');
  const titleEl = document.getElementById('sheet-title');
  const bodyEl = document.getElementById('sheet-body');
  const closeBtn = document.getElementById('sheet-close-btn');
  if (!backdrop || !titleEl || !bodyEl) return;

  // Limpiar recurso previo (ej. cámara) si se reemplaza una hoja abierta por otra
  if (typeof activeOnClose === 'function') {
    const prevCleanup = activeOnClose;
    activeOnClose = null;
    try {
      prevCleanup();
    } catch {
      /* ignore cleanup error */
    }
  }

  activeOnClose = typeof onClose === 'function' ? onClose : null;
  titleEl.textContent = title;
  bodyEl.innerHTML = contentHtml;
  backdrop.hidden = false;
  bodyEl.scrollTop = 0;

  const close = () => closeSheet();

  closeBtn.onclick = close;
  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };

  if (activeKeyHandler) document.removeEventListener('keydown', activeKeyHandler);
  activeKeyHandler = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', activeKeyHandler);

  if (typeof onMount === 'function') {
    onMount(bodyEl, close);
  }
}

export function closeSheet() {
  if (typeof activeOnClose === 'function') {
    const cleanup = activeOnClose;
    activeOnClose = null;
    try {
      cleanup();
    } catch {
      /* ignore cleanup error */
    }
  }
  const backdrop = document.getElementById('sheet-backdrop');
  const bodyEl = document.getElementById('sheet-body');
  if (backdrop) backdrop.hidden = true;
  if (bodyEl) bodyEl.innerHTML = '';
  if (activeKeyHandler) {
    document.removeEventListener('keydown', activeKeyHandler);
    activeKeyHandler = null;
  }
}

/**
 * Hoja reutilizable para colocar cualquier receta, variación o plato copiado en 1º de Comida,
 * 2º de Comida o Cena (reemplazando o añadiéndola como plato adicional para Adultos / Niños).
 */
export function openAssignToMenuSheet(recipe, store, defaultDayId = 'lunes', options = {}) {
  const {
    title = 'Añadir receta al menú',
    submitLabel = 'Guardar en el menú',
    defaultTarget = 'comida|first',
    defaultForWho = '',
    defaultWeekIndex = null,
    sourceLabel = '',
    allowLeftoverMode = false,
  } = options;

  const currentWeekIdx = store.getCurrentWeekIndex();
  const initialWeekIdx =
    defaultWeekIndex !== null && defaultWeekIndex !== undefined
      ? clampWeekIndex(defaultWeekIndex)
      : currentWeekIdx;

  const recipeUrl = allowLeftoverMode
    ? normalizeExternalUrl(recipe.recipeUrl || recipe.url || '')
    : normalizeExternalUrl(recipe.recipeUrl || recipe.url || getRecipeExternalLinks(recipe)[0]?.url || '');
  const ingCount = (recipe.ingredients || []).length;
  const presetValues = new Set(FOR_WHO_PRESETS.map((p) => p.value));
  const hasCustomWho = Boolean(defaultForWho && !presetValues.has(defaultForWho));
  const descText = recipe.description || recipe.notes || '';

  const html = `
    <div class="card card--soft">
      <strong>${escapeHtml(recipe.name)}</strong>
      ${descText ? `<p class="recipe-desc">${escapeHtml(descText)}</p>` : ''}
    </div>
    <form id="assign-recipe-form" class="field" style="gap:12px">
      <div class="field">
        <label for="assign-week">Semana del mes</label>
        <select id="assign-week" class="select">
          ${WEEK_SLOTS.map((w) => {
            const range = getWeekDateRangeLabel(w.index, currentWeekIdx);
            const tag = w.index === currentWeekIdx ? ' · Actual' : '';
            return `<option value="${w.index}" ${w.index === initialWeekIdx ? 'selected' : ''}>${w.label} (${range}${tag})</option>`;
          }).join('')}
        </select>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label for="assign-day">Día destino</label>
          <select id="assign-day" class="select">
            ${DAYS.map(
              (d) => `<option value="${d.id}" ${d.id === defaultDayId ? 'selected' : ''}>${d.label}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label for="assign-target">Dónde ponerlo</label>
          <select id="assign-target" class="select">
            <option value="comida|first" ${defaultTarget === 'comida|first' ? 'selected' : ''}>☀️ Comida · 1º plato</option>
            <option value="comida|second" ${defaultTarget === 'comida|second' ? 'selected' : ''}>☀️ Comida · 2º plato</option>
            <option value="cena|single" ${defaultTarget === 'cena|single' ? 'selected' : ''}>🌙 Cena</option>
          </select>
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label for="assign-mode">Acción</label>
          <select id="assign-mode" class="select">
            <option value="replace">Reemplazar plato actual</option>
            <option value="add">Añadir como otro plato (sin borrar)</option>
          </select>
        </div>
        <div class="field">
          <label for="assign-who">¿Para quién?</label>
          <select id="assign-who" class="select">
            ${FOR_WHO_PRESETS.map(
              (p) =>
                `<option value="${escapeHtml(p.value)}" ${defaultForWho === p.value ? 'selected' : ''}>${p.icon} ${p.label}</option>`
            ).join('')}
            ${hasCustomWho ? `<option value="${escapeHtml(defaultForWho)}" selected>🏷️ ${escapeHtml(defaultForWho)}</option>` : ''}
          </select>
        </div>
      </div>

      ${
        allowLeftoverMode && ingCount > 0
          ? `
        <label style="display:flex; align-items:flex-start; gap:9px; font-size:12.5px; color:var(--text-secondary); background:var(--bg-surface-soft); padding:9px 11px; border-radius:10px; cursor:pointer; line-height:1.4;">
          <input type="checkbox" id="assign-leftover-chk" style="margin-top:2px; width:16px; height:16px; flex-shrink:0;" />
          <span><strong>♻️ Son sobras ya cocinadas</strong> (copia el plato sin sumar otra vez sus ${ingCount} ingredientes a la lista de la compra)</span>
        </label>
      `
          : `
        <div class="helper-note">
          Se copiarán sus ${ingCount} ingredientes${recipeUrl ? ' y el enlace directo 📖 a la receta' : ''} automáticamente al menú semanal.
        </div>
      `
      }
      <button type="submit" class="btn btn--primary btn--block">${escapeHtml(submitLabel)}</button>
    </form>
  `;

  openSheet({
    title,
    contentHtml: html,
    onMount: (body, close) => {
      const form = body.querySelector('#assign-recipe-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const weekIndex = Number(body.querySelector('#assign-week').value);
        const dayId = body.querySelector('#assign-day').value;
        const [slotId, courseKey] = body.querySelector('#assign-target').value.split('|');
        const mode = body.querySelector('#assign-mode').value;
        const forWho = body.querySelector('#assign-who').value;
        const isLeftover = Boolean(body.querySelector('#assign-leftover-chk')?.checked);

        const baseNotes = recipe.notes || recipe.description || '';
        const leftoverTag = sourceLabel ? `Sobras del ${sourceLabel}` : 'Sobras';
        const finalNotes = isLeftover
          ? baseNotes
            ? `${baseNotes} · ${leftoverTag}`
            : leftoverTag
          : baseNotes;

        const payload = {
          name: recipe.name,
          forWho,
          notes: finalNotes,
          recipeUrl,
          ingredients: isLeftover
            ? []
            : (recipe.ingredients || []).map((i) => ({
                name: i.name,
                qty: i.qty || 'al gusto',
                frozen: Boolean(i.frozen),
              })),
        };

        if (slotId === 'comida') {
          store.setLunchCourse(dayId, courseKey, payload, { dishIndex: 0, mode, weekIndex });
        } else {
          store.setDinnerDish(dayId, payload, { dishIndex: 0, mode, weekIndex });
        }

        const dayLabel = DAYS.find((d) => d.id === dayId)?.label || dayId;
        const weekTag = ` (${WEEK_SLOTS[weekIndex]?.short || `Sem ${weekIndex + 1}`})`;
        const targetLabel =
          slotId === 'comida'
            ? courseKey === 'first'
              ? 'Comida (1º)'
              : 'Comida (2º)'
            : MEAL_SLOTS[1].label;
        close();
        showToast(
          `"${recipe.name}" ${allowLeftoverMode ? 'copiado a' : mode === 'add' ? 'añadido a' : 'guardado en'} ${dayLabel}${weekTag} · ${targetLabel}`,
          'ok'
        );
      });
    },
  });
}
