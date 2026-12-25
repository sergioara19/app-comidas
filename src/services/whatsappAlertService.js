/**
 * Servicio de avisos automáticos por WhatsApp usando CallMeBot (gratuito para uso personal)
 * y generador de Google Apps Script para ejecución puntual en segundo plano (aunque la app esté cerrada).
 */

export const CALLMEBOT_ACTIVATE_PHRASE = 'I allow callmebot to send me messages';
export const CALLMEBOT_DOCS_URL = 'https://www.callmebot.com/blog/free-api-whatsapp-messages/';

/**
 * Normaliza un teléfono español o internacional al formato E.164 (+34XXXXXXXXX).
 */
export function formatWhatsAppPhoneE164(rawPhone = '') {
  let digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    digits = `34${digits}`;
  }
  if (digits.length < 9) return '';
  return `+${digits}`;
}

export function buildCallMeBotUrl(rawPhone, apiKey, text) {
  const e164 = formatWhatsAppPhoneE164(rawPhone);
  const cleanKey = String(apiKey || '').trim();
  if (!e164 || !cleanKey) return '';
  return (
    `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(e164)}` +
    `&text=${encodeURIComponent(String(text || ''))}` +
    `&apikey=${encodeURIComponent(cleanKey)}`
  );
}

/**
 * Envía un mensaje de WhatsApp vía CallMeBot desde el navegador (sin CORS).
 */
export async function sendCallMeBotMessage(rawPhone, apiKey, text) {
  const e164 = formatWhatsAppPhoneE164(rawPhone);
  const cleanKey = String(apiKey || '').trim();
  if (!e164) {
    return { ok: false, reason: 'Introduce un número de WhatsApp válido (ej. 612345678).' };
  }
  if (!cleanKey) {
    return { ok: false, reason: 'Introduce primero tu clave API de CallMeBot.' };
  }

  const url = buildCallMeBotUrl(e164, cleanKey, text);
  try {
    await fetch(url, { method: 'GET', mode: 'no-cors', cache: 'no-store' });
    return { ok: true, e164 };
  } catch (err) {
    return { ok: false, reason: err?.message || 'Error de red al contactar con CallMeBot.' };
  }
}

/**
 * Envía el recordatorio de descongelación a todos los móviles configurados con CallMeBot.
 */
export async function sendDefrostWhatsAppAuto(messageText, settings = {}, { isTest = false } = {}) {
  const recipients = [];
  if (settings.defrostWhatsAppPhone && settings.defrostCallMeBotApiKey) {
    recipients.push({
      phone: settings.defrostWhatsAppPhone,
      apiKey: settings.defrostCallMeBotApiKey,
    });
  }
  if (settings.defrostWhatsAppPhone2 && settings.defrostCallMeBotApiKey2) {
    recipients.push({
      phone: settings.defrostWhatsAppPhone2,
      apiKey: settings.defrostCallMeBotApiKey2,
    });
  }

  if (!recipients.length) {
    return {
      ok: false,
      sentCount: 0,
      recipients: [],
      reason: 'Configura tu teléfono y tu API Key de CallMeBot para enviar WhatsApp automáticos.',
    };
  }

  const finalText = isTest ? `🧪 *Prueba MesaViva*\n${messageText}` : messageText;
  const sentTo = [];
  let lastErr = '';

  for (const r of recipients) {
    const res = await sendCallMeBotMessage(r.phone, r.apiKey, finalText);
    if (res.ok) {
      sentTo.push(res.e164);
    } else {
      lastErr = res.reason || 'Error enviando aviso.';
    }
  }

  if (!sentTo.length) {
    return { ok: false, sentCount: 0, recipients: [], reason: lastErr };
  }

  return { ok: true, sentCount: sentTo.length, recipients: sentTo };
}

/**
 * Genera el código listo para pegar en Google Apps Script (script.google.com):
 * - Lee Firebase (proyecto mesaviva-familia) cada 15 min usando tu cuenta familiar.
 * - Respeta automáticamente la hora "defrostTime" configurada en Ajustes de MesaViva.
 * - Envía el WhatsApp vía CallMeBot aunque la app esté cerrada y el móvil bloqueado.
 */
export function buildGoogleAppsScriptCode({ firebaseApiKey = '', firebaseProjectId = 'mesaviva-familia', email = '' } = {}) {
  const safeApiKey = String(firebaseApiKey || '').replace(/'/g, "\\'");
  const safeProject = String(firebaseProjectId || 'mesaviva-familia').replace(/'/g, "\\'");
  const safeEmail = String(email || 'TU_CORREO_FAMILIAR@gmail.com').replace(/'/g, "\\'");

  return `/**
 * MesaViva · Aviso automático diario de descongelación por WhatsApp (CallMeBot)
 * ----------------------------------------------------------------------------
 * 1. Rellena FIREBASE_EMAIL y FIREBASE_PASSWORD con tu cuenta familiar de MesaViva.
 * 2. Guarda (Ctrl+S).
 * 3. Arriba elige la función "probarEnvioAhora" y pulsa "Ejecutar" (acepta permisos) para probar.
 * 4. Elige la función "activarRelojCada15Min" y pulsa "Ejecutar" UNA sola vez.
 *
 * ¡Listo! Cada día, a la hora que tengas puesta en Ajustes de MesaViva, te llegará
 * el WhatsApp si mañana hay algún ingrediente congelado pendiente de sacar.
 */

var FIREBASE_API_KEY = '${safeApiKey}';
var FIREBASE_PROJECT_ID = '${safeProject}';
var FIREBASE_EMAIL = '${safeEmail}';
var FIREBASE_PASSWORD = 'PON_AQUI_TU_CONTRASENA_DE_MESAVIVA';
var TIMEZONE = 'Europe/Madrid';

var DAYS_ES = [
  { id: 'lunes', label: 'Lunes' },
  { id: 'martes', label: 'Martes' },
  { id: 'miercoles', label: 'Miércoles' },
  { id: 'jueves', label: 'Jueves' },
  { id: 'viernes', label: 'Viernes' },
  { id: 'sabado', label: 'Sábado' },
  { id: 'domingo', label: 'Domingo' },
];

/**
 * Ejecuta esta función UNA sola vez para dejar el reloj automático activo cada 15 minutos.
 */
function activarRelojCada15Min() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'comprobarYEnviarWhatsApp') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('comprobarYEnviarWhatsApp').timeBased().everyMinutes(15).create();
  Logger.log('✅ Reloj activado: comprobará cada 15 min la hora configurada en MesaViva.');
}

/**
 * Ejecuta esta función para enviar un WhatsApp de prueba AHORA MISMO (sin esperar a la hora).
 */
function probarEnvioAhora() {
  ejecutarRevisionMesaViva_(true);
}

/**
 * Función automática llamada cada 15 minutos por Google Apps Script.
 */
function comprobarYEnviarWhatsApp() {
  ejecutarRevisionMesaViva_(false);
}

function ejecutarRevisionMesaViva_(forceTest) {
  var auth = iniciarSesionFirebase_();
  var settingsDoc = leerSeccionFirestore_(auth, 'settings');
  var menuDoc = leerSeccionFirestore_(auth, 'menu');
  var dailyDoc = leerSeccionFirestore_(auth, 'daily');

  var settings = (settingsDoc && settingsDoc.settings) || {};
  var now = new Date();
  var todayKey = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
  var nowH = parseInt(Utilities.formatDate(now, TIMEZONE, 'HH'), 10);
  var nowM = parseInt(Utilities.formatDate(now, TIMEZONE, 'mm'), 10);
  var nowMinutes = nowH * 60 + nowM;

  if (!forceTest) {
    if (settings.defrostCallMeBotEnabled === false) {
      Logger.log('Aviso WhatsApp automático desactivado en Ajustes de MesaViva.');
      return;
    }

    var timeParts = String(settings.defrostTime || '20:00').split(':');
    var targetH = parseInt(timeParts[0], 10);
    var targetM = parseInt(timeParts[1], 10);
    var targetMinutes = (isNaN(targetH) ? 20 : targetH) * 60 + (isNaN(targetM) ? 0 : targetM);

    if (nowMinutes < targetMinutes) {
      Logger.log('Aún no es la hora (' + nowH + ':' + ('0' + nowM).slice(-2) + ' < ' + (settings.defrostTime || '20:00') + ').');
      return;
    }

    var props = PropertiesService.getScriptProperties();
    if (props.getProperty('LAST_SENT_DATE') === todayKey || (dailyDoc && dailyDoc.lastDefrostWaSentDate === todayKey)) {
      Logger.log('Ya se envió el aviso de hoy (' + todayKey + ').');
      return;
    }
  }

  var plan = calcularDescongelacionManana_(menuDoc || {}, settings, dailyDoc || {}, todayKey);
  var pending = plan.items.filter(function (i) { return !i.done; });

  if (!forceTest && pending.length === 0) {
    Logger.log('Mañana (' + plan.tomorrowLabel + ') no hay congelados pendientes de sacar.');
    return;
  }

  var msg = construirMensajeWhatsApp_(plan, forceTest);
  var recipients = [];
  if (settings.defrostWhatsAppPhone && settings.defrostCallMeBotApiKey) {
    recipients.push({ phone: settings.defrostWhatsAppPhone, apiKey: settings.defrostCallMeBotApiKey });
  }
  if (settings.defrostWhatsAppPhone2 && settings.defrostCallMeBotApiKey2) {
    recipients.push({ phone: settings.defrostWhatsAppPhone2, apiKey: settings.defrostCallMeBotApiKey2 });
  }

  if (!recipients.length) {
    throw new Error('Configura tu teléfono y API Key de CallMeBot en Ajustes de MesaViva y pulsa "Sincronizar ahora".');
  }

  var sentOk = 0;
  recipients.forEach(function (r) {
    var phone = normalizarTelefono_(r.phone);
    if (!phone) return;
    var url =
      'https://api.callmebot.com/whatsapp.php?phone=' +
      encodeURIComponent(phone) +
      '&text=' +
      encodeURIComponent(msg) +
      '&apikey=' +
      encodeURIComponent(String(r.apiKey).trim());
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    Logger.log('CallMeBot (' + phone + ') HTTP ' + res.getResponseCode() + ': ' + res.getContentText());
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      sentOk += 1;
    }
  });

  if (sentOk > 0 && !forceTest) {
    PropertiesService.getScriptProperties().setProperty('LAST_SENT_DATE', todayKey);
  }
}

function iniciarSesionFirebase_() {
  var url = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(FIREBASE_API_KEY);
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      email: FIREBASE_EMAIL,
      password: FIREBASE_PASSWORD,
      returnSecureToken: true,
    }),
    muteHttpExceptions: true,
  });
  var json = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200 || !json.idToken || !json.localId) {
    throw new Error('Error de acceso a Firebase: ' + (json.error && json.error.message ? json.error.message : res.getContentText()));
  }
  return { idToken: json.idToken, uid: json.localId };
}

function leerSeccionFirestore_(auth, sectionName) {
  var url =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(FIREBASE_PROJECT_ID) +
    '/databases/(default)/documents/families/' +
    encodeURIComponent(auth.uid) +
    '/sections/' +
    encodeURIComponent(sectionName);
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + auth.idToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) {
    throw new Error('Error leyendo Firestore (' + sectionName + '): ' + res.getContentText());
  }
  var doc = JSON.parse(res.getContentText() || '{}');
  return doc.fields && doc.fields.data ? decodificarFirestore_(doc.fields.data) : null;
}

function decodificarFirestore_(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    var arr = (val.arrayValue && val.arrayValue.values) || [];
    return arr.map(decodificarFirestore_);
  }
  if ('mapValue' in val) {
    var fields = (val.mapValue && val.mapValue.fields) || {};
    var out = {};
    Object.keys(fields).forEach(function (k) {
      out[k] = decodificarFirestore_(fields[k]);
    });
    return out;
  }
  return null;
}

function calcularDescongelacionManana_(menuDoc, settings, dailyDoc, todayKey) {
  var parts = todayKey.split('-').map(Number);
  var localMidday = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  var jsDay = localMidday.getUTCDay();
  var todayIdx = jsDay === 0 ? 6 : jsDay - 1;
  var tomorrowIdx = (todayIdx + 1) % 7;
  var todayId = DAYS_ES[todayIdx].id;
  var tomorrowDay = DAYS_ES[tomorrowIdx];

  var currWeekIdx = calcularSemanaActual_(settings, todayKey);
  var monthly = Array.isArray(menuDoc.monthlyMenus) ? menuDoc.monthlyMenus : null;
  var targetWeekIdx = currWeekIdx;

  if (todayId === 'domingo' && monthly) {
    var nextWeekIdx = (currWeekIdx + 1) % 4;
    if (tienePlatosSemana_(monthly[nextWeekIdx])) {
      targetWeekIdx = nextWeekIdx;
    }
  }

  var weekMenu = (monthly && monthly[targetWeekIdx]) || menuDoc.menu || {};
  var dayMenu = weekMenu[tomorrowDay.id] || {};
  var doneMap = (dailyDoc.defrostDoneByDate && dailyDoc.defrostDoneByDate[todayKey]) || {};
  var items = [];

  [
    { id: 'comida', label: 'Comida' },
    { id: 'cena', label: 'Cena' },
  ].forEach(function (slot) {
    var meal = dayMenu[slot.id];
    if (!meal) return;
    extraerIngredientesPlato_(meal).forEach(function (ing) {
      if (!ing.frozen) return;
      var coursePart = ing.courseKey && ing.courseKey !== 'single' ? '|' + ing.courseKey : '';
      var idxPart = ing.dishIndex ? '|' + ing.dishIndex : '';
      var key = tomorrowDay.id + '|' + slot.id + coursePart + idxPart + '|' + String(ing.name || '').toLowerCase().trim();
      var whoTag = ing.forWho ? ' (' + ing.forWho + ')' : '';
      var slotDesc =
        ing.courseKey === 'first'
          ? slot.label + ' · 1º' + whoTag
          : ing.courseKey === 'second'
          ? slot.label + ' · 2º' + whoTag
          : ing.courseKey === 'dessert'
          ? slot.label + ' · Postre'
          : slot.label + whoTag;

      items.push({
        name: ing.name,
        qty: ing.qty || '',
        mealName: ing.dishName || '',
        slotLabel: slotDesc,
        done: Boolean(doneMap[key]),
      });
    });
  });

  return {
    tomorrowLabel: tomorrowDay.label,
    crossesWeek: targetWeekIdx !== currWeekIdx,
    tomorrowWeekLabel: 'Sem ' + (targetWeekIdx + 1),
    items: items,
  };
}

function calcularSemanaActual_(settings, todayKey) {
  var saved = ((Number(settings.currentWeekIndex) || 0) % 4 + 4) % 4;
  if (settings.autoRotateWeeks === false || !settings.cycleAnchorMonday) return saved;
  var pToday = todayKey.split('-').map(Number);
  var dt = new Date(Date.UTC(pToday[0], pToday[1] - 1, pToday[2], 12, 0, 0));
  var jsDay = dt.getUTCDay();
  var offsetMon = jsDay === 0 ? -6 : 1 - jsDay;
  var mondayUtc = Date.UTC(pToday[0], pToday[1] - 1, pToday[2] + offsetMon, 12, 0, 0);

  var pAnchor = String(settings.cycleAnchorMonday).split('-').map(Number);
  if (pAnchor.length !== 3) return saved;
  var anchorUtc = Date.UTC(pAnchor[0], pAnchor[1] - 1, pAnchor[2], 12, 0, 0);
  var diffWeeks = Math.round((mondayUtc - anchorUtc) / (7 * 24 * 60 * 60 * 1000));
  return ((diffWeeks % 4) + 4) % 4;
}

function tienePlatosSemana_(weekMenu) {
  if (!weekMenu || typeof weekMenu !== 'object') return false;
  return DAYS_ES.some(function (d) {
    var dm = weekMenu[d.id];
    return dm && (dm.comida || dm.cena);
  });
}

function extraerIngredientesPlato_(meal) {
  var list = [];
  if (!meal || typeof meal !== 'object') return list;

  var pushCourse = function (course, courseKey, dishIndex) {
    if (!course || !course.name) return;
    (course.ingredients || []).forEach(function (ing) {
      if (!ing || !ing.name) return;
      list.push({
        name: ing.name,
        qty: ing.qty || '',
        frozen: Boolean(ing.frozen),
        dishName: course.name,
        forWho: course.forWho || '',
        courseKey: courseKey,
        dishIndex: dishIndex || 0,
      });
    });
  };

  if (Array.isArray(meal)) {
    meal.forEach(function (d, idx) { pushCourse(d, 'single', idx); });
    return list;
  }

  var isMulti = ('first' in meal) || ('second' in meal) || ('dessert' in meal) || ('dishes' in meal);
  if (!isMulti) {
    pushCourse(meal, 'single', 0);
    return list;
  }

  ['first', 'second'].forEach(function (ck) {
    var val = meal[ck];
    if (Array.isArray(val)) {
      val.forEach(function (d, idx) { pushCourse(d, ck, idx); });
    } else if (val) {
      pushCourse(val, ck, 0);
    }
  });

  if (Array.isArray(meal.dishes)) {
    meal.dishes.forEach(function (d, idx) { pushCourse(d, 'single', idx); });
  }
  if (meal.dessert) {
    pushCourse(meal.dessert, 'dessert', 0);
  }
  return list;
}

function construirMensajeWhatsApp_(plan, isTest) {
  var prefix = isTest ? '🧪 *Prueba MesaViva*\\n' : '';
  var pending = plan.items.filter(function (i) { return !i.done; });
  var list = pending.length > 0 ? pending : plan.items;
  if (!list.length) {
    return prefix + '❄️ *MesaViva · Congelador*\\nMañana (' + plan.tomorrowLabel + ') no hace falta sacar nada del congelador.';
  }
  var weekSuffix = plan.crossesWeek ? ' · ' + plan.tomorrowWeekLabel : '';
  var header =
    pending.length > 0
      ? '❄️ *Sacar hoy del congelador para mañana (' + plan.tomorrowLabel + weekSuffix + '):*'
      : '✅ *Descongelación para mañana (' + plan.tomorrowLabel + weekSuffix + ') ya sacada:*';
  var lines = list.map(function (i) {
    return '• *' + i.name + '*' + (i.qty ? ' (' + i.qty + ')' : '') + ' — ' + i.slotLabel + ': ' + i.mealName;
  });
  return prefix + header + '\\n' + lines.join('\\n');
}

function normalizarTelefono_(raw) {
  var digits = String(raw || '').replace(/[^\\d]/g, '');
  if (!digits) return '';
  if (digits.indexOf('00') === 0) digits = digits.slice(2);
  if (digits.length === 9 && /^[6789]/.test(digits)) digits = '34' + digits;
  return digits.length >= 9 ? '+' + digits : '';
}
`;
}
