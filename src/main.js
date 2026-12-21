import { getTodayDayId } from './domain/constants.js';
import { checkScheduledDefrostAlert, getTomorrowDefrostPlan } from './domain/defrostEngine.js';
import { computePredictiveShoppingList } from './domain/shoppingEngine.js';
import { store } from './state/store.js';
import { renderFreezerView } from './ui/views/freezerView.js';
import { renderFridgeView } from './ui/views/fridgeView.js';
import { renderMenuView } from './ui/views/menuView.js';
import { renderRecipesView } from './ui/views/recipesView.js';
import { openSettingsSheet } from './ui/views/settingsSheet.js';
import { openListonicImportSheet, renderShoppingView } from './ui/views/shoppingView.js';
import { showToast } from './ui/uiHelpers.js';

const TAB_META = {
  menu: { title: 'Menú semanal', subtitle: 'Comidas (1º, 2º y Postre) y cenas' },
  nevera: { title: 'Nevera y despensa', subtitle: 'Control de frescos y básicos' },
  congelador: { title: 'Congelador', subtitle: 'Stock congelado y descongelación' },
  compra: { title: 'Compra inteligente', subtitle: 'Predictiva y lista para Listonic' },
  recetas: { title: 'Recetas e ideas', subtitle: 'Varía platos o cocina con lo que hay' },
};

const VALID_TABS = new Set(Object.keys(TAB_META));

let deferredInstallPrompt = null;

const uiState = {
  activeTab: resolveInitialTab(),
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

  // Badge 4: Artículos pendientes en la lista de la compra del próximo ciclo
  const pred = computePredictiveShoppingList(state, uiState.selectedShopCycleDayId);
  const pendingShop =
    pred.autoItems.filter((i) => !i.checked).length +
    (state.shoppingManualItems || []).filter((i) => !i.checked).length;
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
      deferredInstallPrompt,
      onClearInstallPrompt: () => {
        deferredInstallPrompt = null;
        const btn = document.getElementById('btn-install-pwa');
        if (btn) btn.hidden = true;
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
        deferredInstallPrompt,
        onClearInstallPrompt: () => {
          deferredInstallPrompt = null;
          const btn = document.getElementById('btn-install-pwa');
          if (btn) btn.hidden = true;
        },
      });
    });
  }

  const installBtn = document.getElementById('btn-install-pwa');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        showToast('¡MesaViva instalada en tu dispositivo!', 'ok');
      }
      deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
  }

  window.addEventListener('hashchange', () => {
    const tab = resolveInitialTab();
    if (tab !== uiState.activeTab) setActiveTab(tab);
  });

  store.subscribe(() => renderApp(false));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !refreshing) {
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

function handleIncomingShareTarget() {
  const params = new URLSearchParams(window.location.search);
  const sharedText = (params.get('share_text') || '').trim();
  const sharedTitle = (params.get('share_title') || '').trim();
  const combined = [sharedText, !sharedText ? sharedTitle : ''].filter(Boolean).join('\n').trim();
  if (!combined) return;

  // Limpiar los parámetros de la URL para que al recargar no vuelva a abrirse el diálogo
  history.replaceState(null, '', `${window.location.pathname}#compra`);
  uiState.activeTab = 'compra';
  renderApp(true);
  openListonicImportSheet(store, combined);
}

setupGlobalEvents();
registerServiceWorker();
renderApp(true);
handleIncomingShareTarget();
startDefrostScheduler();
