import { getTodayDayId } from './domain/constants.js';
import { checkScheduledDefrostAlert, getTomorrowDefrostPlan } from './domain/defrostEngine.js';
import { normalizeName } from './domain/normalizer.js';
import { computePredictiveShoppingList } from './domain/shoppingEngine.js';
import { syncAdapter } from './services/syncAdapter.js';
import { store } from './state/store.js';
import { renderFreezerView } from './ui/views/freezerView.js';
import { renderFridgeView } from './ui/views/fridgeView.js';
import { renderMenuView } from './ui/views/menuView.js';
import { openCustomRecipeSheet, renderRecipesView } from './ui/views/recipesView.js';
import { openSettingsSheet } from './ui/views/settingsSheet.js';
import { openListonicImportSheet, renderShoppingView } from './ui/views/shoppingView.js';
import { showToast } from './ui/uiHelpers.js';

const TAB_META = {
  menu: { title: 'Menú mensual', subtitle: 'Plan de 4 semanas · Comidas y cenas' },
  nevera: { title: 'Nevera y despensa', subtitle: 'Control de frescos y básicos' },
  congelador: { title: 'Congelador', subtitle: 'Stock congelado y descongelación' },
  compra: { title: 'Lista de la compra', subtitle: 'Inteligente y sincronizada' },
  recetas: { title: 'Recetas e ideas', subtitle: 'Tus recetas web, variaciones y stock' },
};

const VALID_TABS = new Set(Object.keys(TAB_META));

let deferredInstallPrompt = null;

const uiState = {
  activeTab: resolveInitialTab(),
  selectedWeekIndex: null,
  selectedDayId: getTodayDayId(),
  menuViewMode: 'day',
  fridgeLocation: 'nevera',
  fridgeStatusFilter: 'todos',
  fridgeSearch: '',
  freezerStatusFilter: 'todos',
  freezerSearch: '',
  selectedShopCycleDayId: null,
  recipesMode: 'vary',
  recipesOnlyFridge: false,
  varySelectedDishKey: null,
  varyDishName: '',
  varyIngredients: [],
  rerender: () => renderApp(false),
};

function resolveInitialTab() {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  return VALID_TABS.has(hash) ? hash : 'menu';
}

function setActiveTab(tabId) {
  if (!VALID_TABS.has(tabId)) return;
  const changed = uiState.activeTab !== tabId;
  uiState.activeTab = tabId;
  if (window.location.hash !== `#${tabId}`) {
    history.replaceState(null, '', `#${tabId}`);
  }
  renderApp(changed);
}

function updateHeaderAndBadges() {
  const state = store.getState();
  const meta = TAB_META[uiState.activeTab] || TAB_META.menu;
  const titleEl = document.getElementById('header-title');
  const subtitleEl = document.getElementById('header-subtitle');
  if (titleEl) titleEl.textContent = meta.title;
  if (subtitleEl) subtitleEl.textContent = meta.subtitle;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    const isCurrent = btn.dataset.tab === uiState.activeTab;
    btn.classList.toggle('is-active', isCurrent);
    if (isCurrent) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  // Badge 1: Punto azul en Menú si mañana hay descongelación pendiente
  const defrostPlan = getTomorrowDefrostPlan(state);
  const defrostDot = document.getElementById('badge-menu-defrost');
  if (defrostDot) defrostDot.hidden = defrostPlan.pendingCount === 0;

  // Badge 2: Productos agotados en Nevera y Despensa
  const outFreshCount = state.inventory.filter(
    (i) => i.location !== 'congelador' && (i.status === 'agotado' || i.qty <= 0)
  ).length;
  const neveraBadge = document.getElementById('badge-nevera-low');
  if (neveraBadge) {
    neveraBadge.hidden = outFreshCount === 0;
    neveraBadge.textContent = String(outFreshCount);
  }

  // Badge 3: Pendientes de sacar mañana del Congelador
  const congeladorBadge = document.getElementById('badge-congelador-count');
  if (congeladorBadge) {
    congeladorBadge.hidden = defrostPlan.pendingCount === 0;
    congeladorBadge.textContent = String(defrostPlan.pendingCount);
  }

  // Badge 4: Artículos pendientes en la lista de la compra del próximo ciclo (de la semana seleccionada)
  const pred = computePredictiveShoppingList(
    state,
    uiState.selectedShopCycleDayId,
    new Date(),
    uiState.selectedWeekIndex
  );
  const manualItems = state.shoppingManualItems || [];
  const manualKeySet = new Set(manualItems.map((m) => normalizeName(m.name)));
  const visibleAutoItems = pred.autoItems.filter((a) => !manualKeySet.has(a.key));
  const pendingShop =
    visibleAutoItems.filter((i) => !i.checked).length +
    manualItems.filter((i) => !i.checked).length;
  const compraBadge = document.getElementById('badge-compra-count');
  if (compraBadge) {
    compraBadge.hidden = pendingShop === 0;
    compraBadge.textContent = String(pendingShop);
  }
}

function renderApp(resetScroll = false) {
  const mainEl = document.getElementById('app-main');
  if (!mainEl) return;

  const prevScroll = mainEl.scrollTop;
  updateHeaderAndBadges();

  const viewRoot = document.createElement('div');
  viewRoot.className = 'view-root';
  viewRoot.style.cssText = 'display:flex; flex-direction:column; gap:14px;';

  const openSettings = () =>
    openSettingsSheet({
      store,
      uiState,
      deferredInstallPrompt,
      onClearInstallPrompt: () => {
        deferredInstallPrompt = null;
      },
    });

  if (uiState.activeTab === 'menu') {
    renderMenuView(viewRoot, {
      store,
      uiState,
      onOpenSettings: openSettings,
      onNavigateToRecipes: ({ mode, dishKey, dishName, ingredients }) => {
        uiState.recipesMode = mode || 'vary';
        uiState.varySelectedDishKey = dishKey || '__custom__';
        uiState.varyDishName = dishName || '';
        uiState.varyIngredients = ingredients || [];
        setActiveTab('recetas');
      },
    });
  } else if (uiState.activeTab === 'nevera') {
    renderFridgeView(viewRoot, { store, uiState });
  } else if (uiState.activeTab === 'congelador') {
    renderFreezerView(viewRoot, { store, uiState });
  } else if (uiState.activeTab === 'compra') {
    renderShoppingView(viewRoot, { store, uiState });
  } else if (uiState.activeTab === 'recetas') {
    renderRecipesView(viewRoot, { store, uiState });
  }

  mainEl.replaceChildren(viewRoot);
  mainEl.scrollTop = resetScroll ? 0 : prevScroll;
}

function setupGlobalEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  const settingsBtn = document.getElementById('btn-open-settings');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      openSettingsSheet({
        store,
        uiState,
        deferredInstallPrompt,
        onClearInstallPrompt: () => {
          deferredInstallPrompt = null;
        },
      });
    });
  }

  const syncChip = document.getElementById('btn-sync-status');
  if (syncChip) {
    syncChip.addEventListener('click', () => {
      openSettingsSheet({
        store,
        uiState,
        deferredInstallPrompt,
        onClearInstallPrompt: () => {
          deferredInstallPrompt = null;
        },
      });
    });
  }

  syncAdapter.subscribeStatus((snap) => {
    if (!syncChip) return;
    if (!snap.configured || snap.status === 'local' || snap.status === 'signed_out') {
      syncChip.hidden = true;
      return;
    }
    syncChip.hidden = false;
    syncChip.textContent =
      snap.status === 'synced'
        ? '☁️'
        : snap.status === 'syncing'
        ? '🔄'
        : snap.status === 'error'
        ? '⚠️'
        : '📴';
    syncChip.title =
      snap.status === 'synced'
        ? `Sincronizado (${snap.userEmail || 'familia'})`
        : snap.status === 'syncing'
        ? 'Sincronizando...'
        : snap.lastError || 'Sin conexión';
  });

  // Guardamos el evento de instalación para mostrarlo claramente dentro de Ajustes
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    showToast('¡MesaViva instalada en tu dispositivo!', 'ok');
  });

  window.addEventListener('hashchange', () => {
    const tab = resolveInitialTab();
    if (tab !== uiState.activeTab) setActiveTab(tab);
  });

  store.subscribe(() => renderApp(false));
}

let hasIncomingShare = false;

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const sheetOpen = !document.getElementById('sheet-backdrop')?.hidden;
    // Nunca recargar encima de una lista recibida desde Listonic ni con una hoja abierta
    if (hadController && !refreshing && !hasIncomingShare && !sheetOpen) {
      refreshing = true;
      window.location.reload();
    }
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      reg.update().catch(() => {});
    } catch (err) {
      console.warn('Service Worker no registrado (requiere HTTP/HTTPS):', err);
    }
  });
}

function startDefrostScheduler() {
  checkScheduledDefrostAlert(store);
  window.setInterval(() => checkScheduledDefrostAlert(store), 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkScheduledDefrostAlert(store);
    }
  });
}

function extractSharedRecipeWebLink({ sharedTitle, sharedText, sharedUrl }) {
  const urlMatch = sharedUrl
    ? [sharedUrl]
    : sharedText.match(/https?:\/\/[^\s<>"']+/i);
  if (!urlMatch) return null;

  const rawUrl = urlMatch[0].replace(/[.,;!?)\]]+$/, '');
  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return null;
  } catch {
    return null;
  }

  // Los enlaces o listas compartidas desde Listonic siguen yendo a Compra
  if (/listonic\./i.test(parsedUrl.hostname)) return null;

  const remainingText = sharedText.replace(urlMatch[0], '').trim();
  const extraLines = remainingText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Si acompaña una lista larga (>3 líneas), es probable que sea una lista de la compra
  if (extraLines.length > 3) return null;

  const cleanTitle = (sharedTitle || extraLines[0] || '')
    .replace(/\s*[|\-–—]\s*(RecetasGratis|Recetas de Rechupete|Directo al Paladar|ABC\.es|Bon Viveur|El Comidista|Cookpad).*$/i, '')
    .trim();

  return {
    name: cleanTitle,
    url: parsedUrl.toString(),
  };
}

function handleIncomingShareTarget() {
  const params = new URLSearchParams(window.location.search);
  const sharedText = (params.get('share_text') || '').trim();
  const sharedTitle = (params.get('share_title') || '').trim();
  const sharedUrl = (params.get('share_url') || '').trim();
  const combined = sharedText || sharedUrl || sharedTitle;
  if (!combined) return;

  hasIncomingShare = true;

  // 1. Si llega una página web de receta desde Chrome/navegador móvil -> abrir en Mis Recetas
  const webRecipe = extractSharedRecipeWebLink({ sharedTitle, sharedText, sharedUrl });
  if (webRecipe) {
    history.replaceState(null, '', `${window.location.pathname}#recetas`);
    uiState.activeTab = 'recetas';
    uiState.recipesMode = 'mine';
    renderApp(true);
    openCustomRecipeSheet(store, webRecipe);
    return;
  }

  // 2. Si llega una lista de productos (ej. desde Listonic) -> abrir importador en Compra
  history.replaceState(null, '', `${window.location.pathname}#compra`);
  uiState.activeTab = 'compra';
  renderApp(true);
  openListonicImportSheet(store, combined, { defaultTarget: 'shopping' });
}

setupGlobalEvents();
registerServiceWorker();
renderApp(true);
handleIncomingShareTarget();
startDefrostScheduler();
syncAdapter.init({
  getLocalState: () => store.getState(),
  onRemoteSection: (sectionName, sectionData) => store.applyRemoteSection(sectionName, sectionData),
});
