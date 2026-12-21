import { getTodayDayId } from './domain/constants.js';
import { checkScheduledDefrostAlert, getTomorrowDefrostPlan } from './domain/defrostEngine.js';
import { computePredictiveShoppingList } from './domain/shoppingEngine.js';
import { store } from './state/store.js';
import { renderFridgeView } from './ui/views/fridgeView.js';
import { renderMenuView } from './ui/views/menuView.js';
import { renderRecipesView } from './ui/views/recipesView.js';
import { openSettingsSheet } from './ui/views/settingsSheet.js';
import { renderShoppingView } from './ui/views/shoppingView.js';
import { showToast } from './ui/uiHelpers.js';

const TAB_META = {
  menu: { title: 'Menú semanal', subtitle: 'Comidas, cenas y descongelación' },
  nevera: { title: 'Mi inventario', subtitle: 'Nevera, congelador y despensa' },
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

  // Estado activo de la barra inferior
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

  // Badge 2: Productos agotados en inventario
  const outCount = state.inventory.filter((i) => i.status === 'agotado' || i.qty <= 0).length;
  const neveraBadge = document.getElementById('badge-nevera-low');
  if (neveraBadge) {
    neveraBadge.hidden = outCount === 0;
    neveraBadge.textContent = String(outCount);
  }

  // Badge 3: Artículos pendientes en la lista de la compra del próximo ciclo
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

  // Nodo fresco en cada render para evitar acumulación de listeners en app-main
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
  } else if (uiState.activeTab === 'compra') {
    renderShoppingView(viewRoot, { store, uiState });
  } else if (uiState.activeTab === 'recetas') {
    renderRecipesView(viewRoot, { store, uiState });
  }

  mainEl.replaceChildren(viewRoot);
  mainEl.scrollTop = resetScroll ? 0 : prevScroll;
}

function setupGlobalEvents() {
  // Bottom Navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  // Ajustes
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

  // Botón de instalación PWA (Android/Chrome/Edge)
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

  // Suscripción reactiva al store
  store.subscribe(() => renderApp(false));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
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

// Bootstrap
setupGlobalEvents();
registerServiceWorker();
renderApp(true);
startDefrostScheduler();
