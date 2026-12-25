import { getLocalDateKey } from '../../domain/constants.js';
import {
  buildDefrostWhatsAppMessage,
  getTomorrowDefrostPlan,
  sendDefrostNotification,
} from '../../domain/defrostEngine.js';
import { copyToClipboard } from '../../domain/shoppingEngine.js';
import { getGeminiApiKey, isGeminiConfigured, setGeminiApiKey } from '../../services/productScanService.js';
import { syncAdapter } from '../../services/syncAdapter.js';
import {
  CALLMEBOT_ACTIVATE_PHRASE,
  CALLMEBOT_DOCS_URL,
  buildGoogleAppsScriptCode,
  sendDefrostWhatsAppAuto,
} from '../../services/whatsappAlertService.js';
import { escapeHtml, openSheet, showToast } from '../uiHelpers.js';
import { openListonicHubSheet } from './shoppingView.js';

export function openSettingsSheet({ store, uiState = {}, deferredInstallPrompt, onClearInstallPrompt }) {
  const renderBody = (body, close) => {
    const state = store.getState();
    const syncInfo = syncAdapter.getSnapshotStatus();
    const notifSupported = 'Notification' in window;
    const notifPerm = notifSupported ? Notification.permission : 'unsupported';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const showListonic = state.settings.showListonicTools !== false;

    const permLabel =
      notifPerm === 'granted'
        ? '🟢 Permitidas'
        : notifPerm === 'denied'
        ? '🔴 Bloqueadas en el navegador'
        : notifPerm === 'default'
        ? '⚪ Sin activar aún'
        : '⚠️ No soportado en este navegador';

    const syncStatusLabel =
      syncInfo.status === 'synced'
        ? '🟢 Sincronizado en tiempo real'
        : syncInfo.status === 'syncing'
        ? '🔄 Sincronizando...'
        : syncInfo.status === 'offline'
        ? '📴 Sin conexión (pendiente)'
        : syncInfo.status === 'error'
        ? '🔴 Error de conexión'
        : syncInfo.configured
        ? '⚪ Listo para iniciar sesión'
        : '📱 Solo en este móvil';

    const syncSectionHtml = !syncInfo.configured
      ? `
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary); line-height:1.45;">
          Conecta tu proyecto gratuito de <strong>Firebase</strong> para compartir en tiempo real <em>Compra, Menú, Nevera y Congelador</em> entre tu móvil y el de tu pareja.
        </p>
        <details style="font-size:12.5px;">
          <summary style="cursor:pointer; font-weight:700; color:var(--brand-hover);">Pegar configuración de Firebase (JSON)</summary>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px;">
            <textarea id="fb-config-input" class="textarea" style="min-height:90px;" placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'></textarea>
            <button type="button" id="btn-save-fb-config" class="btn btn--primary btn--sm">Guardar y conectar Firebase</button>
          </div>
        </details>
      `
      : syncInfo.uid
      ? `
        <div style="font-size:13px; color:var(--ok); font-weight:650;">
          Cuenta familiar conectada: ${escapeHtml(syncInfo.userEmail || '')}
        </div>
        <p style="margin:0; font-size:12px; color:var(--text-secondary);">
          Cualquier producto que añada cualquiera de los dos aparece al instante en el otro móvil.
        </p>
        ${syncInfo.lastError ? `<div style="font-size:12px; color:var(--danger);">${escapeHtml(syncInfo.lastError)}</div>` : ''}
        <div class="btn-row">
          <button type="button" id="btn-sync-push-now" class="btn btn--sm btn--soft-ok">🔄 Sincronizar ahora</button>
          <button type="button" id="btn-sync-logout" class="btn btn--sm btn--soft">Cerrar sesión</button>
        </div>
      `
      : `
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Usad el <strong>mismo correo y contraseña familiar</strong> en los dos móviles para sincronizar en tiempo real.
        </p>
        <form id="sync-auth-form" style="display:flex; flex-direction:column; gap:9px;">
          <input id="sync-email" type="email" class="input" required placeholder="Correo familiar (ej. familia@gmail.com)" autocomplete="email" />
          <input id="sync-pass" type="password" class="input" required minlength="6" placeholder="Contraseña (mín. 6 caracteres)" autocomplete="current-password" />
          <div class="btn-row">
            <button type="submit" data-auth-mode="login" class="btn btn--primary btn--sm">Entrar</button>
            <button type="button" id="btn-sync-register" class="btn btn--soft-brand btn--sm">Crear cuenta familiar</button>
          </div>
        </form>
      `;

    body.innerHTML = `
      <!-- Sincronización familiar en tiempo real -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:10px; border:1px solid var(--ok-border); background:#f5fbf8;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <strong>☁️ Sincronización familiar</strong>
          <span style="font-size:12px; font-weight:650;">${syncStatusLabel}</span>
        </div>
        ${syncSectionHtml}
      </section>

      <!-- Escáner de productos (Código de barras + Foto IA Gemini) -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:9px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <strong>📷 Escáner (Código de barras + Foto IA)</strong>
          <span style="font-size:11.5px; font-weight:650; color:${isGeminiConfigured() ? 'var(--ok)' : 'var(--text-secondary)'};">
            ${isGeminiConfigured() ? '🟢 IA activa' : '📊 Solo barras'}
          </span>
        </div>
        <p style="margin:0; font-size:12px; color:var(--text-secondary); line-height:1.45;">
          El <strong>código de barras</strong> funciona siempre gratis (${
            Object.keys(state.barcodeCatalog || {}).length
          } productos aprendidos en memoria). Si añades tu clave gratuita de <strong>Google Gemini</strong>, también podrás hacer fotos a productos sin código o al ticket entero del súper.
        </p>
        <div class="field">
          <label for="set-gemini-key">Clave API de Google Gemini (solo se guarda en este móvil)</label>
          <div style="display:flex; gap:6px;">
            <input
              id="set-gemini-key"
              type="password"
              class="input"
              placeholder="AIza... (opcional)"
              value="${escapeHtml(getGeminiApiKey())}"
              style="flex:1 1 auto; min-height:40px; font-size:13px;"
            />
            <button type="button" id="btn-save-gemini-key" class="btn btn--ok btn--sm" style="min-height:40px;">Guardar</button>
          </div>
        </div>
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
          class="ext-link-pill"
          style="align-self:flex-start;"
        >
          🔑 Crear clave gratis en Google AI Studio ↗
        </a>
      </section>

      <!-- Integración opcional con Listonic -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:9px;">
        <strong>📲 Integración opcional con Listonic</strong>
        <label style="display:flex; align-items:center; gap:9px; font-size:13.5px; font-weight:600; cursor:pointer;">
          <input id="set-show-listonic" type="checkbox" ${showListonic ? 'checked' : ''} style="width:19px; height:19px; accent-color:var(--ok);" />
          Mostrar botón "📲 Listonic" en la pestaña Compra
        </label>
        <p style="margin:0; font-size:12px; color:var(--text-secondary);">
          Desactívalo cuando quieras usar solo la lista de la compra nativa de MesaViva sin menciones a Listonic.
        </p>
        <button type="button" id="btn-settings-open-listonic" class="btn btn--xs btn--soft-ok" style="align-self:flex-start;">
          Abrir herramientas de Listonic ahora
        </button>
      </section>

      <!-- Alertas de descongelación (WhatsApp automático + notificaciones opcionales) -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:10px; border:1px solid var(--ice-border); background:#f4f9fc;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <strong>❄️ Alerta de descongelación</strong>
          <span style="font-size:11.5px; font-weight:700; color:${
            state.settings.defrostCallMeBotEnabled &&
            state.settings.defrostWhatsAppPhone &&
            state.settings.defrostCallMeBotApiKey
              ? 'var(--ok)'
              : 'var(--text-secondary)'
          };">
            ${
              state.settings.defrostCallMeBotEnabled &&
              state.settings.defrostWhatsAppPhone &&
              state.settings.defrostCallMeBotApiKey
                ? '🟢 WhatsApp auto activo'
                : '💬 WhatsApp manual'
            }
          </span>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="set-defrost-time">Hora del aviso diario</label>
            <input id="set-defrost-time" class="input" type="time" value="${escapeHtml(state.settings.defrostTime || '20:00')}" />
          </div>
          <div class="field">
            <label for="set-family-size">Comensales</label>
            <input id="set-family-size" class="input" type="number" min="1" max="15" value="${state.settings.familySize || 4}" />
          </div>
        </div>

        <div class="field">
          <label for="set-defrost-wa">💬 Tu teléfono WhatsApp (ej. 612345678)</label>
          <input
            id="set-defrost-wa"
            class="input"
            type="tel"
            inputmode="tel"
            placeholder="612345678 (se añade +34 automáticamente)"
            value="${escapeHtml(state.settings.defrostWhatsAppPhone || '')}"
          />
        </div>

        <div class="field">
          <label for="set-callmebot-key">🔑 API Key gratuita de CallMeBot (para envío automático)</label>
          <div style="display:flex; gap:6px;">
            <input
              id="set-callmebot-key"
              class="input"
              type="text"
              inputmode="numeric"
              placeholder="Ej. 1234567"
              value="${escapeHtml(state.settings.defrostCallMeBotApiKey || '')}"
              style="flex:1 1 auto; min-height:40px;"
            />
            <button type="button" id="btn-save-callmebot" class="btn btn--ok btn--sm" style="min-height:40px;">Guardar</button>
          </div>
        </div>

        <label style="display:flex; align-items:center; gap:9px; font-size:13.5px; font-weight:650; cursor:pointer;">
          <input id="set-callmebot-enabled" type="checkbox" ${state.settings.defrostCallMeBotEnabled ? 'checked' : ''} style="width:19px; height:19px; accent-color:var(--ok);" />
          Enviar WhatsApp automático a las ${escapeHtml(state.settings.defrostTime || '20:00')} h
        </label>

        <div class="btn-row">
          <button type="button" id="btn-test-wa-auto" class="btn btn--sm btn--ok">🚀 Probar WhatsApp ahora</button>
          <button type="button" id="btn-copy-apps-script" class="btn btn--sm btn--soft-ice">📋 Copiar script horario</button>
        </div>

        <details style="font-size:12px; color:var(--text-secondary);">
          <summary style="cursor:pointer; font-weight:700; color:var(--text-primary);">
            📖 Cómo activar CallMeBot y envío con la app cerrada (gratis, 2 min)
          </summary>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px; padding:10px; border-radius:10px; background:rgba(255,255,255,0.85); line-height:1.5;">
            <div>
              <strong>Paso 1 · Conseguir tu API Key de CallMeBot (30 seg):</strong><br/>
              Abre la web oficial de CallMeBot, guarda su número en tu agenda y envíale por WhatsApp esta frase exacta. En segundos te responderá con tu <code>APIKEY</code>:
            </div>
            <div class="btn-row">
              <a href="${CALLMEBOT_DOCS_URL}" target="_blank" rel="noopener noreferrer" class="ext-link-pill">
                🌐 Abrir CallMeBot ↗
              </a>
              <button type="button" id="btn-copy-callmebot-phrase" class="btn btn--xs btn--soft-ok">
                📋 Copiar frase exacta
              </button>
            </div>
            <div>
              <strong>Paso 2 · Que llegue puntual aunque la app esté cerrada:</strong><br/>
              1. Inicia sesión arriba en <strong>☁️ Sincronización familiar</strong> (puede ser solo en tu móvil).<br/>
              2. Pulsa <strong>📋 Copiar script horario</strong>, entra en <a href="https://script.google.com" target="_blank" rel="noopener noreferrer">script.google.com ↗</a> → <em>Nuevo proyecto</em> → pega el código.<br/>
              3. Escribe tu contraseña de MesaViva en <code>FIREBASE_PASSWORD</code>, guarda y ejecuta <strong>una sola vez</strong> <code>activarRelojCada15Min</code>.<br/>
              <em>Si luego cambias la hora aquí arriba en Ajustes, el script usará automáticamente la nueva hora.</em>
            </div>
          </div>
        </details>

        <details style="font-size:12px; color:var(--text-secondary);">
          <summary style="cursor:pointer; font-weight:650; color:var(--text-primary);">
            ➕ Segundo móvil WhatsApp (opcional, ej. pareja)
          </summary>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px;">
            <input
              id="set-defrost-wa-2"
              class="input"
              type="tel"
              inputmode="tel"
              placeholder="Teléfono 2 (ej. 699112233)"
              value="${escapeHtml(state.settings.defrostWhatsAppPhone2 || '')}"
            />
            <div style="display:flex; gap:6px;">
              <input
                id="set-callmebot-key-2"
                class="input"
                type="text"
                inputmode="numeric"
                placeholder="API Key CallMeBot del móvil 2"
                value="${escapeHtml(state.settings.defrostCallMeBotApiKey2 || '')}"
                style="flex:1 1 auto; min-height:40px;"
              />
              <button type="button" id="btn-save-callmebot-2" class="btn btn--soft-ok btn--sm" style="min-height:40px;">Guardar</button>
            </div>
          </div>
        </details>

        <details style="font-size:12px; color:var(--text-secondary);">
          <summary style="cursor:pointer; font-weight:650; color:var(--text-primary);">
            🔔 Notificaciones del navegador (opcional · ${permLabel})
          </summary>
          <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px;">
            <label style="display:flex; align-items:center; gap:9px; font-size:13px; font-weight:600; color:var(--text-primary); cursor:pointer;">
              <input id="set-defrost-enabled" type="checkbox" ${state.settings.defrostNotificationsEnabled ? 'checked' : ''} style="width:18px; height:18px; accent-color:var(--ice);" />
              Enviar también notificación PWA en el móvil
            </label>
            <div class="btn-row">
              <button type="button" id="btn-req-notif" class="btn btn--xs btn--soft-ice">🔔 Activar permiso</button>
              <button type="button" id="btn-test-notif" class="btn btn--xs btn--ice">Probar notificación</button>
            </div>
          </div>
        </details>
      </section>

      <!-- Copia de seguridad JSON -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:10px;">
        <strong>💾 Copia de seguridad (JSON)</strong>
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Tus datos se guardan automáticamente en este dispositivo (LocalStorage). Exporta una copia cuando quieras tener respaldo manual.
        </p>

        <div class="btn-row">
          <button type="button" id="btn-export-json" class="btn btn--sm btn--primary">⬇️ Exportar JSON</button>
          <label class="btn btn--sm btn--soft" style="cursor:pointer;">
            ⬆️ Importar JSON
            <input id="input-import-json" type="file" accept=".json,application/json" hidden />
          </label>
        </div>
      </section>

      <!-- Instalación PWA -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:8px;">
        <strong>📱 App en tu móvil</strong>
        ${
          isStandalone
            ? '<div style="font-size:13px; color:var(--ok); font-weight:650;">✅ MesaViva ya está instalada y funcionando como app en este dispositivo.</div>'
            : `
          ${
            deferredInstallPrompt
              ? '<button type="button" id="btn-sheet-install" class="btn btn--ok btn--sm btn--block">📲 Instalar MesaViva en este dispositivo</button>'
              : ''
          }
          <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.5;">
            • <strong>Android (Chrome):</strong> menú ⋮ → <em>Añadir a pantalla de inicio</em> → <em>Instalar</em>.<br/>
            • <strong>iPhone / iPad (Safari):</strong> botón Compartir ⬆️ → <em>Añadir a pantalla de inicio</em>.
          </div>
        `
        }
      </section>

      <!-- Zona de restablecimiento -->
      <section class="card" style="display:flex; flex-direction:column; gap:8px; border-color:var(--danger-border);">
        <strong style="color:var(--danger);">Restaurar datos de ejemplo</strong>
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Vuelve a cargar el menú semanal de muestra y el inventario inicial.
        </p>
        <button type="button" id="btn-reset-demo" class="btn btn--sm btn--ghost-danger">♻️ Restablecer datos de muestra</button>
      </section>
    `;

    // --- Eventos de Sincronización Firebase ---
    const saveFbBtn = body.querySelector('#btn-save-fb-config');
    if (saveFbBtn) {
      saveFbBtn.addEventListener('click', async () => {
        const raw = body.querySelector('#fb-config-input').value.trim();
        try {
          // Aceptar tanto JSON puro como bloque JS copiado de consola Firebase
          const cleaned = raw
            .replace(/^[^{]*/, '')
            .replace(/[^}]*$/, '')
            .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
            .replace(/'/g, '"')
            .replace(/,\s*}/g, '}');
          const cfg = JSON.parse(cleaned);
          syncAdapter.saveLocalConfig(cfg);
          await syncAdapter.init({
            getLocalState: () => store.getState(),
            onRemoteSection: (sec, data) => store.applyRemoteSection(sec, data),
          });
          showToast('Firebase configurado. Ahora crea o entra en tu cuenta familiar.', 'ok', 3500);
          renderBody(body, close);
        } catch (err) {
          showToast(err.message || 'Configuración de Firebase no válida', 'warn', 3500);
        }
      });
    }

    const authForm = body.querySelector('#sync-auth-form');
    if (authForm) {
      const emailEl = body.querySelector('#sync-email');
      const passEl = body.querySelector('#sync-pass');

      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await syncAdapter.signIn(emailEl.value, passEl.value);
          showToast('¡Conectado! Sincronizando con tu familia...', 'ok');
          renderBody(body, close);
        } catch (err) {
          showToast(translateAuthError(err), 'warn', 4000);
        }
      });

      body.querySelector('#btn-sync-register').addEventListener('click', async () => {
        if (!emailEl.value.trim() || passEl.value.length < 6) {
          showToast('Introduce un correo válido y una contraseña de al menos 6 caracteres.', 'warn');
          return;
        }
        try {
          await syncAdapter.registerFamily(emailEl.value, passEl.value);
          showToast('¡Cuenta familiar creada y datos subidos a la nube!', 'ok', 3600);
          renderBody(body, close);
        } catch (err) {
          showToast(translateAuthError(err), 'warn', 4000);
        }
      });
    }

    const pushNowBtn = body.querySelector('#btn-sync-push-now');
    if (pushNowBtn) {
      pushNowBtn.addEventListener('click', async () => {
        try {
          await syncAdapter.pushAllSections(store.getState());
          showToast('Sincronizado con la nube', 'ok');
          renderBody(body, close);
        } catch {
          showToast('No se pudo sincronizar ahora', 'warn');
        }
      });
    }

    const logoutBtn = body.querySelector('#btn-sync-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        await syncAdapter.signOut();
        showToast('Sesión familiar cerrada (tus datos locales siguen aquí)');
        renderBody(body, close);
      });
    }

    const geminiKeyInput = body.querySelector('#set-gemini-key');
    const saveGeminiBtn = body.querySelector('#btn-save-gemini-key');
    if (saveGeminiBtn && geminiKeyInput) {
      saveGeminiBtn.addEventListener('click', () => {
        const val = geminiKeyInput.value.trim();
        setGeminiApiKey(val);
        showToast(
          val ? 'Clave de Google Gemini guardada en este móvil' : 'Clave de Gemini eliminada',
          'ok'
        );
        renderBody(body, close);
      });
    }

    // --- Toggle Listonic ---
    body.querySelector('#set-show-listonic').addEventListener('change', (e) => {
      store.updateSettings({ showListonicTools: e.target.checked });
      showToast(
        e.target.checked
          ? 'Botón de Listonic visible en Compra'
          : 'Listonic ocultado de Compra (modo 100% MesaViva)',
        'ok'
      );
    });

    body.querySelector('#btn-settings-open-listonic').addEventListener('click', () => {
      openListonicHubSheet(store, uiState);
    });

    // --- Descongelación (WhatsApp automático CallMeBot + Notificaciones PWA opcionales) ---
    const timeInput = body.querySelector('#set-defrost-time');
    const familyInput = body.querySelector('#set-family-size');
    const waPhoneInput = body.querySelector('#set-defrost-wa');
    const callMeBotKeyInput = body.querySelector('#set-callmebot-key');
    const callMeBotEnabledChk = body.querySelector('#set-callmebot-enabled');
    const waPhone2Input = body.querySelector('#set-defrost-wa-2');
    const callMeBotKey2Input = body.querySelector('#set-callmebot-key-2');
    const enabledChk = body.querySelector('#set-defrost-enabled');

    timeInput.addEventListener('change', () => {
      const nextTime = timeInput.value || '20:00';
      store.updateSettings({ defrostTime: nextTime });
      showToast(`Hora de aviso actualizada a las ${nextTime} h`, 'ice');
      renderBody(body, close);
    });

    waPhoneInput.addEventListener('change', () => {
      const cleaned = waPhoneInput.value.trim();
      store.updateSettings({ defrostWhatsAppPhone: cleaned });
      showToast(
        cleaned ? 'Teléfono de WhatsApp guardado para los avisos' : 'Teléfono de WhatsApp borrado',
        'ok'
      );
    });

    body.querySelector('#btn-save-callmebot').addEventListener('click', () => {
      const phone = waPhoneInput.value.trim();
      const apiKey = callMeBotKeyInput.value.trim();
      store.updateSettings({
        defrostWhatsAppPhone: phone,
        defrostCallMeBotApiKey: apiKey,
        defrostCallMeBotEnabled: Boolean(apiKey),
      });
      showToast(
        apiKey
          ? 'CallMeBot guardado y WhatsApp automático activado'
          : 'API Key de CallMeBot eliminada',
        'ok'
      );
      renderBody(body, close);
    });

    callMeBotEnabledChk.addEventListener('change', () => {
      const phone = waPhoneInput.value.trim();
      const apiKey = callMeBotKeyInput.value.trim();
      if (callMeBotEnabledChk.checked && (!phone || !apiKey)) {
        callMeBotEnabledChk.checked = false;
        showToast('Introduce tu teléfono y tu API Key de CallMeBot primero', 'warn', 3500);
        return;
      }
      store.updateSettings({
        defrostWhatsAppPhone: phone,
        defrostCallMeBotApiKey: apiKey,
        defrostCallMeBotEnabled: callMeBotEnabledChk.checked,
      });
      showToast(
        callMeBotEnabledChk.checked
          ? `WhatsApp automático activado para las ${store.getState().settings.defrostTime || '20:00'} h`
          : 'WhatsApp automático desactivado',
        'ok'
      );
      renderBody(body, close);
    });

    body.querySelector('#btn-save-callmebot-2').addEventListener('click', () => {
      const phone2 = waPhone2Input.value.trim();
      const key2 = callMeBotKey2Input.value.trim();
      store.updateSettings({
        defrostWhatsAppPhone2: phone2,
        defrostCallMeBotApiKey2: key2,
      });
      showToast(phone2 && key2 ? 'Segundo móvil WhatsApp guardado' : 'Segundo móvil actualizado', 'ok');
    });

    body.querySelector('#btn-test-wa-auto').addEventListener('click', async () => {
      const phone = waPhoneInput.value.trim();
      const apiKey = callMeBotKeyInput.value.trim();
      store.updateSettings({
        defrostWhatsAppPhone: phone,
        defrostCallMeBotApiKey: apiKey,
      });
      const currentState = store.getState();
      const plan = getTomorrowDefrostPlan(currentState);
      const msg = buildDefrostWhatsAppMessage(plan);
      const res = await sendDefrostWhatsAppAuto(msg, currentState.settings, { isTest: true });
      if (res.ok) {
        showToast(
          `WhatsApp enviado a ${res.recipients.join(', ')} (llega en 5–10 seg)`,
          'ok',
          4200
        );
      } else {
        showToast(res.reason || 'Configura teléfono y API Key de CallMeBot', 'warn', 3800);
      }
    });

    body.querySelector('#btn-copy-callmebot-phrase').addEventListener('click', async () => {
      try {
        await copyToClipboard(CALLMEBOT_ACTIVATE_PHRASE);
        showToast('Frase copiada: pégala y envíasela al contacto de CallMeBot', 'ok', 3800);
      } catch {
        showToast(`Envía esta frase: ${CALLMEBOT_ACTIVATE_PHRASE}`, 'warn', 4500);
      }
    });

    body.querySelector('#btn-copy-apps-script').addEventListener('click', async () => {
      const cfg = syncAdapter.getConfig() || {};
      const code = buildGoogleAppsScriptCode({
        firebaseApiKey: cfg.apiKey || '',
        firebaseProjectId: cfg.projectId || 'mesaviva-familia',
        email: syncInfo.userEmail || '',
      });
      try {
        await copyToClipboard(code);
        showToast(
          'Código copiado: pégalo en script.google.com, pon tu contraseña y ejecuta activarRelojCada15Min',
          'ok',
          4800
        );
      } catch {
        showToast('No se pudo copiar al portapapeles', 'warn');
      }
    });

    familyInput.addEventListener('change', () => {
      const val = Math.max(1, Math.min(15, parseInt(familyInput.value, 10) || 4));
      store.updateSettings({ familySize: val });
    });

    enabledChk.addEventListener('change', async () => {
      if (enabledChk.checked && notifSupported && Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          enabledChk.checked = false;
          showToast('Permiso de notificaciones no concedido', 'warn');
          return;
        }
      }
      store.updateSettings({ defrostNotificationsEnabled: enabledChk.checked });
      showToast(
        enabledChk.checked ? 'Avisos de descongelación activados' : 'Avisos desactivados',
        'ice'
      );
    });

    body.querySelector('#btn-req-notif').addEventListener('click', async () => {
      if (!notifSupported) {
        showToast('Este navegador no soporta notificaciones', 'warn');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        store.updateSettings({ defrostNotificationsEnabled: true });
        enabledChk.checked = true;
        showToast('¡Notificaciones activadas correctamente!', 'ok');
      } else {
        showToast('Permiso rechazado o bloqueado en el navegador', 'warn');
      }
    });

    body.querySelector('#btn-test-notif').addEventListener('click', async () => {
      if (notifSupported && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
      const plan = getTomorrowDefrostPlan(store.getState());
      const res = await sendDefrostNotification(plan, { isTest: true });
      showToast(res.ok ? 'Notificación de prueba enviada' : res.reason, res.ok ? 'ice' : 'warn');
    });

    // --- Backup JSON ---
    body.querySelector('#btn-export-json').addEventListener('click', () => {
      const json = store.exportBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mesaviva-copia-${getLocalDateKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Copia de seguridad JSON descargada', 'ok');
    });

    body.querySelector('#input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        store.importBackupJson(text);
        close();
        showToast('Copia de seguridad restaurada correctamente', 'ok');
      } catch (err) {
        showToast(err.message || 'Archivo JSON inválido', 'warn', 3600);
      }
    });

    const installBtn = body.querySelector('#btn-sheet-install');
    if (installBtn && deferredInstallPrompt) {
      installBtn.addEventListener('click', async () => {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        onClearInstallPrompt();
        close();
      });
    }

    body.querySelector('#btn-reset-demo').addEventListener('click', () => {
      if (!window.confirm('¿Restablecer todos los datos al menú y stock de ejemplo?')) return;
      store.resetDemoData();
      close();
      showToast('Datos de ejemplo restablecidos', 'ok');
    });
  };

  openSheet({
    title: '⚙️ Ajustes y Familia',
    contentHtml: '',
    onMount: (body, close) => renderBody(body, close),
  });
}

function translateAuthError(err) {
  const code = err?.code || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (code.includes('email-already-in-use')) {
    return 'Ese correo ya tiene cuenta familiar. Pulsa "Entrar".';
  }
  if (code.includes('weak-password')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Activa el método "Correo electrónico/contraseña" en Firebase Authentication.';
  }
  return err?.message || 'Error al autenticar con Firebase.';
}
