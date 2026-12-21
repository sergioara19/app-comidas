import { getLocalDateKey } from '../../domain/constants.js';
import { getTomorrowDefrostPlan, sendDefrostNotification } from '../../domain/defrostEngine.js';
import { escapeHtml, openSheet, showToast } from '../uiHelpers.js';

export function openSettingsSheet({ store, deferredInstallPrompt, onClearInstallPrompt }) {
  const state = store.getState();
  const notifSupported = 'Notification' in window;
  const notifPerm = notifSupported ? Notification.permission : 'unsupported';

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  const permLabel =
    notifPerm === 'granted'
      ? '🟢 Permitidas'
      : notifPerm === 'denied'
      ? '🔴 Bloqueadas en el navegador'
      : notifPerm === 'default'
      ? '⚪ Sin activar aún'
      : '⚠️ No soportado en este navegador';

  openSheet({
    title: '⚙️ Ajustes y Copia de Seguridad',
    contentHtml: `
      <!-- Alertas de descongelación -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:10px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <strong>❄️ Alerta de descongelación</strong>
          <span style="font-size:12px;">${permLabel}</span>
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

        <label style="display:flex; align-items:center; gap:9px; font-size:13.5px; font-weight:600; cursor:pointer;">
          <input id="set-defrost-enabled" type="checkbox" ${state.settings.defrostNotificationsEnabled ? 'checked' : ''} style="width:19px; height:19px; accent-color:var(--ice);" />
          Enviar notificación PWA si mañana hay congelados
        </label>

        <div class="btn-row">
          <button type="button" id="btn-req-notif" class="btn btn--sm btn--soft-ice">🔔 Activar permiso</button>
          <button type="button" id="btn-test-notif" class="btn btn--sm btn--ice">Probar aviso ahora</button>
        </div>

        <div class="helper-note" style="background:rgba(255,255,255,0.75);">
          Sin servidor externo, los avisos del navegador se comprueban al abrir o mantener activa la PWA a partir de la hora configurada. En iPhone (iOS 16.4+) requiere añadir primero la app a la pantalla de inicio.
        </div>
      </section>

      <!-- Copia de seguridad JSON -->
      <section class="card card--soft" style="display:flex; flex-direction:column; gap:10px;">
        <strong>💾 Copia de seguridad (JSON)</strong>
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Tus datos se guardan automáticamente en este dispositivo (LocalStorage). Exporta una copia para pasarla a otro móvil o tener respaldo.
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
    `,
    onMount: (body, close) => {
      const timeInput = body.querySelector('#set-defrost-time');
      const familyInput = body.querySelector('#set-family-size');
      const enabledChk = body.querySelector('#set-defrost-enabled');

      timeInput.addEventListener('change', () => {
        store.updateSettings({ defrostTime: timeInput.value || '20:00' });
        showToast(`Hora de aviso actualizada a las ${timeInput.value}`, 'ice');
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

      // Exportar JSON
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

      // Importar JSON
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

      // Instalar PWA
      const installBtn = body.querySelector('#btn-sheet-install');
      if (installBtn && deferredInstallPrompt) {
        installBtn.addEventListener('click', async () => {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice;
          onClearInstallPrompt();
          close();
        });
      }

      // Reset demo
      body.querySelector('#btn-reset-demo').addEventListener('click', () => {
        if (!window.confirm('¿Restablecer todos los datos al menú y stock de ejemplo?')) return;
        store.resetDemoData();
        close();
        showToast('Datos de ejemplo restablecidos', 'ok');
      });
    },
  });
}
