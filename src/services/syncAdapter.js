import { FIREBASE_CONFIG } from './firebaseConfig.js';

const LOCAL_CONFIG_KEY = 'mesaviva_firebase_config_v1';
const CLIENT_ID = `cli_${Math.random().toString(36).slice(2, 10)}`;
const FIREBASE_SDK_VER = '11.1.0';

const SECTION_KEYS = {
  menu: ['menu'],
  inventory: ['inventory'],
  shopping: ['shoppingManualItems', 'shoppingCheckedAuto', 'shoppingDismissedAuto'],
  daily: ['defrostDoneByDate', 'lastDefrostNotifiedDate', 'cookedLog'],
  history: ['purchaseHistory'],
  settings: ['settings'],
};

/**
 * Motor de sincronización familiar en tiempo real (Firebase Auth + Firestore).
 * - Local-first: funciona 100% offline aunque no esté configurado Firebase.
 * - Cuando el usuario inicia sesión con su cuenta familiar (correo + contraseña),
 *   sincroniza en tiempo real por secciones separadas (`menu`, `inventory`, `shopping`,
 *   `daily`, `history`, `settings`) para evitar conflictos entre ambos móviles.
 */
class SyncAdapter {
  constructor() {
    this.status = 'local'; // 'local' | 'connecting' | 'signed_out' | 'synced' | 'syncing' | 'offline' | 'error'
    this.userEmail = null;
    this.uid = null;
    this.lastSyncedAt = null;
    this.lastError = '';
    this.statusListeners = new Set();

    this._sdk = null;
    this._app = null;
    this._auth = null;
    this._db = null;
    this._unsubSnapshots = [];
    this._onRemoteSection = null;
    this._getLocalState = null;
    this._pendingTimers = new Map();
    this._initialized = false;
  }

  getConfig() {
    if (FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId) {
      return FIREBASE_CONFIG;
    }
    try {
      const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.apiKey && parsed.projectId ? parsed : null;
    } catch {
      return null;
    }
  }

  isConfigured() {
    return Boolean(this.getConfig());
  }

  saveLocalConfig(configObj) {
    if (!configObj || !configObj.apiKey || !configObj.projectId) {
      throw new Error('La configuración debe incluir al menos apiKey y projectId.');
    }
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(configObj));
  }

  clearLocalConfig() {
    localStorage.removeItem(LOCAL_CONFIG_KEY);
  }

  getSnapshotStatus() {
    return {
      configured: this.isConfigured(),
      status: this.status,
      userEmail: this.userEmail,
      uid: this.uid,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
    };
  }

  subscribeStatus(fn) {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  _emitStatus() {
    const snap = this.getSnapshotStatus();
    this.statusListeners.forEach((fn) => fn(snap));
  }

  _setStatus(status, errMsg = '') {
    this.status = status;
    this.lastError = errMsg;
    this._emitStatus();
  }

  async _loadSdk() {
    if (this._sdk) return this._sdk;
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`),
    ]);
    this._sdk = { appMod, authMod, fsMod };
    return this._sdk;
  }

  /**
   * Inicializa Firebase si hay configuración disponible. Nunca bloquea el arranque offline.
   */
  async init({ getLocalState, onRemoteSection }) {
    this._getLocalState = getLocalState;
    this._onRemoteSection = onRemoteSection;

    const cfg = this.getConfig();
    if (!cfg) {
      this._setStatus('local');
      return false;
    }

    if (this._initialized) return true;
    this._setStatus('connecting');

    try {
      const { appMod, authMod, fsMod } = await this._loadSdk();
      this._app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
      this._auth = authMod.getAuth(this._app);

      try {
        this._db = fsMod.initializeFirestore(this._app, {
          localCache: fsMod.persistentLocalCache({
            tabManager: fsMod.persistentMultipleTabManager(),
          }),
        });
      } catch {
        this._db = fsMod.getFirestore(this._app);
      }

      authMod.onAuthStateChanged(this._auth, async (user) => {
        this._detachSnapshots();
        if (user) {
          this.uid = user.uid;
          this.userEmail = user.email || 'Cuenta familiar';
          await this._attachRealtimeListeners(user.uid);
        } else {
          this.uid = null;
          this.userEmail = null;
          this._setStatus('signed_out');
        }
      });

      this._initialized = true;
      return true;
    } catch (err) {
      console.warn('No se pudo conectar Firebase (modo offline local activo):', err);
      this._setStatus('offline', 'Sin conexión para sincronizar ahora.');
      return false;
    }
  }

  async signIn(email, password) {
    if (!this._initialized) {
      const ok = await this.init({
        getLocalState: this._getLocalState,
        onRemoteSection: this._onRemoteSection,
      });
      if (!ok) throw new Error('Configura primero Firebase en Ajustes.');
    }
    const { authMod } = this._sdk;
    const cred = await authMod.signInWithEmailAndPassword(this._auth, email.trim(), password);
    return cred.user;
  }

  async registerFamily(email, password) {
    if (!this._initialized) {
      const ok = await this.init({
        getLocalState: this._getLocalState,
        onRemoteSection: this._onRemoteSection,
      });
      if (!ok) throw new Error('Configura primero Firebase en Ajustes.');
    }
    const { authMod } = this._sdk;
    const cred = await authMod.createUserWithEmailAndPassword(this._auth, email.trim(), password);
    // Subir el estado actual de este dispositivo como punto de partida de la familia
    if (this._getLocalState) {
      await this.pushAllSections(this._getLocalState());
    }
    return cred.user;
  }

  async signOut() {
    this._detachSnapshots();
    if (this._auth && this._sdk) {
      await this._sdk.authMod.signOut(this._auth);
    }
    this.uid = null;
    this.userEmail = null;
    this._setStatus(this.isConfigured() ? 'signed_out' : 'local');
  }

  _detachSnapshots() {
    this._unsubSnapshots.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this._unsubSnapshots = [];
  }

  async _attachRealtimeListeners(uid) {
    const { fsMod } = this._sdk;
    this._setStatus('syncing');

    const sectionNames = Object.keys(SECTION_KEYS);
    let anyRemoteExisted = false;

    // 1. Comprobación inicial: si la cuenta familiar está vacía en la nube, subir estado local
    try {
      const menuRef = fsMod.doc(this._db, 'families', uid, 'sections', 'menu');
      const snap = await fsMod.getDoc(menuRef);
      anyRemoteExisted = snap.exists();
      if (!anyRemoteExisted && this._getLocalState) {
        await this.pushAllSections(this._getLocalState());
      }
    } catch (err) {
      console.warn('Comprobación inicial Firestore:', err);
    }

    // 2. Escuchar cambios en tiempo real por cada sección
    sectionNames.forEach((sectionName) => {
      const ref = fsMod.doc(this._db, 'families', uid, 'sections', sectionName);
      const unsub = fsMod.onSnapshot(
        ref,
        (docSnap) => {
          if (!docSnap.exists()) return;
          const payload = docSnap.data();
          if (!payload || !payload.data) return;

          this.lastSyncedAt = new Date().toISOString();
          this._setStatus(navigator.onLine ? 'synced' : 'offline');

          // Ignorar el eco de nuestra propia escritura reciente
          if (payload.updatedBy === CLIENT_ID) return;

          if (typeof this._onRemoteSection === 'function') {
            this._onRemoteSection(sectionName, payload.data);
          }
        },
        (err) => {
          console.error(`Error snapshot sección ${sectionName}:`, err);
          this._setStatus('error', err.message || 'Error de permisos o red en Firestore.');
        }
      );
      this._unsubSnapshots.push(unsub);
    });

    this._setStatus(navigator.onLine ? 'synced' : 'offline');
  }

  /**
   * Programa la subida con debounce de las secciones modificadas.
   */
  scheduleSync(stateSnapshot, changedSections = null) {
    if (!this.uid || !this._db || !this._sdk) return;
    const targets =
      Array.isArray(changedSections) && changedSections.length
        ? changedSections
        : Object.keys(SECTION_KEYS);

    targets.forEach((sectionName) => {
      if (!SECTION_KEYS[sectionName]) return;
      if (this._pendingTimers.has(sectionName)) {
        window.clearTimeout(this._pendingTimers.get(sectionName));
      }
      const timerId = window.setTimeout(() => {
        this._pendingTimers.delete(sectionName);
        this._pushSection(sectionName, stateSnapshot);
      }, 320);
      this._pendingTimers.set(sectionName, timerId);
    });
  }

  async _pushSection(sectionName, stateSnapshot) {
    if (!this.uid || !this._db || !this._sdk) return;
    const keys = SECTION_KEYS[sectionName];
    if (!keys) return;

    const data = {};
    keys.forEach((k) => {
      data[k] = stateSnapshot[k];
    });

    try {
      this._setStatus('syncing');
      const { fsMod } = this._sdk;
      const ref = fsMod.doc(this._db, 'families', this.uid, 'sections', sectionName);
      await fsMod.setDoc(ref, {
        data,
        updatedAt: Date.now(),
        updatedBy: CLIENT_ID,
      });
      this.lastSyncedAt = new Date().toISOString();
      this._setStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (err) {
      console.error(`Error subiendo sección ${sectionName}:`, err);
      this._setStatus('error', err.message || 'No se pudo subir a la nube.');
    }
  }

  async pushAllSections(stateSnapshot) {
    if (!this.uid || !this._db || !this._sdk) return;
    await Promise.all(
      Object.keys(SECTION_KEYS).map((sec) => this._pushSection(sec, stateSnapshot))
    );
  }
}

export const syncAdapter = new SyncAdapter();
