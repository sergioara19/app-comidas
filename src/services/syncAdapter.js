/**
 * Adaptador modular para futura sincronización en la nube (Firebase / Supabase / API REST).
 * Actualmente funciona en modo local-first (LocalStorage) sin dependencias externas.
 */
class SyncAdapter {
  constructor() {
    this.mode = 'local'; // 'local' | 'cloud'
    this.lastSyncedAt = null;
  }

  scheduleSync(_stateSnapshot) {
    // Punto de extensión: aquí se enviaría el delta o snapshot con debounce a Supabase/Firebase.
    if (this.mode !== 'cloud') return;
    this.lastSyncedAt = new Date().toISOString();
  }

  async pullFromCloud() {
    return null;
  }
}

export const syncAdapter = new SyncAdapter();
