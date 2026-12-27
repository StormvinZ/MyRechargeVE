// Synchronisation de l'application MyRechargeVE avec ce classeur.
// 1. Remplacez CHANGEZ-MOI par un code secret long, rien qu'à vous.
const CODE_SECRET = 'CHANGEZ-MOI';
const FEUILLE = 'Histo_Recharges'; // onglet des recharges, créé au besoin

// Diagnostic : ouvrez l'adresse /exec dans un navigateur.
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ContentService.createTextOutput([
    'Script en ligne.',
    'Code secret : ' + (CODE_SECRET === 'CHANGEZ' + '-MOI' ? 'À CHOISIR' : 'défini'),
    'Classeur : ' + (ss ? 'relié' : 'NON RELIÉ (créez le script depuis le classeur : Extensions > Apps Script)'),
    'Onglet des recharges : ' + (ss && trouver(ss) ? '« ' + trouver(ss).getName() + ' »' : 'absent, il sera créé à la première synchronisation')
  ].join('\n'));
}

// Onglet par son nom ou, s'il a été renommé, par ses titres de colonnes.
function trouver(ss) {
  return ss.getSheetByName(FEUILLE) || ss.getSheets().filter(function (s) {
    const t = s.getRange(1, 6, 1, 2).getValues()[0];
    return t[0] === 'ID' && t[1] === 'Heure début';
  })[0] || null;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse(e.postData.contents);
    if (CODE_SECRET === 'CHANGEZ' + '-MOI') throw new Error('Choisissez d’abord un code secret dans le script, puis redéployez.');
    if (req.token !== CODE_SECRET) throw new Error('Code secret incorrect.');
    lock.waitLock(20000);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error('Script non relié au classeur : créez-le depuis Extensions > Apps Script.');
    let sh = trouver(ss);
    if (!sh) {
      // Un onglet disparu après coup n'est pas recréé vide : cela effacerait les recharges de l'application
      if (!req.first) throw new Error('Onglet « ' + FEUILLE + ' » introuvable dans le classeur.');
      sh = ss.insertSheet(FEUILLE);
      sh.getRange(1, 1, 1, 5).setValues([['DATE', 'Quantité (kWh)', 'Tarif (€/kWh)', 'Chargeur', 'Coût total (€)']]);
      sh.setFrozenRows(1);
    }
    const titre = String(sh.getRange('F1').getValue());
    if (titre === '') sh.getRange('F1').setValue('ID');
    else if (titre !== 'ID') throw new Error('La colonne F est déjà utilisée. Libérez-la : elle sert à identifier les recharges.');

    [['G1', 'Heure début'], ['H1', 'Couleur Tempo'], ['I1', 'Opérateur']].forEach(function (t) {
      const v = String(sh.getRange(t[0]).getValue());
      if (v === '') sh.getRange(t[0]).setValue(t[1]);
      else if (v !== t[1]) throw new Error('La cellule ' + t[0] + ' est déjà utilisée. Libérez les colonnes G à I.');
    });

    const tz = ss.getSpreadsheetTimeZone();
    (req.ops || []).forEach(function (op) { appliquer(sh, tz, op); });
    SpreadsheetApp.flush();
    return reponse({ ok: true, charges: lire(sh, tz) });
  } catch (err) {
    return reponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function appliquer(sh, tz, op) {
  const id = op.type === 'delete' ? op.id : op.charge.id;
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error('Identifiant invalide.');
  const n = sh.getLastRow() - 1;
  const ids = n > 0 ? sh.getRange(2, 6, n, 1).getValues() : [];
  let ligne = 0;
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) { ligne = i + 2; break; }

  if (op.type === 'delete') {
    if (ligne) sh.deleteRow(ligne);
    return;
  }
  const c = op.charge;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date)) throw new Error('Date invalide.');
  const lieu = ['Maison', 'Borne rapide', 'Borne publique'].indexOf(c.charger) >= 0 ? c.charger : 'Borne publique';
  const r = ligne || sh.getLastRow() + 1;
  const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(c.start) ? c.start : '';
  const couleur = ['Bleu', 'Blanc', 'Rouge'].indexOf(c.color) >= 0 ? c.color : '';
  sh.getRange(r, 7).setNumberFormat('@'); // garde l'heure en texte
  sh.getRange(r, 7, 1, 2).setValues([[heure, couleur]]);
  const operateur = String(c.operator || '').replace(/^[=+\-@\s]+/, '').slice(0, 40);
  sh.getRange(r, 9).setNumberFormat('@').setValue(operateur);
  sh.getRange(r, 1, 1, 6).setValues([[
    Utilities.parseDate(c.date + ' 12:00', tz, 'yyyy-MM-dd HH:mm'),
    Number(c.kwh), Number(c.price), lieu, Number(c.cost), id
  ]]);
  sh.getRange(r, 1).setNumberFormat('dd/mm/yyyy');
  sh.getRange(r, 2).setNumberFormat('0.00');
  sh.getRange(r, 3).setNumberFormat('0.0000');
  sh.getRange(r, 5).setNumberFormat('0.00');
}

// Lit toutes les lignes, y compris celles saisies à la main dans le classeur.
function lire(sh, tz) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const charges = [];
  const tempo = sh.getRange(2, 7, n, 3).getDisplayValues();
  const vus = {};
  sh.getRange(2, 1, n, 6).getValues().forEach(function (v, i) {
    const date = dateIso(v[0], tz);
    const kwh = nombre(v[1]);
    if (!date || !(kwh > 0)) return; // ligne incomplète : ignorée, jamais effacée
    let price = nombre(v[2]);
    let cost = nombre(v[4]);
    if (isNaN(cost)) cost = isNaN(price) ? 0 : Math.round(kwh * price * 100) / 100;
    if (isNaN(price)) price = cost / kwh;
    let id = String(v[5]);
    if (!/^[\w-]{1,64}$/.test(id) || vus[id]) { // ligne manuelle ou copiée
      id = Utilities.getUuid();
      sh.getRange(i + 2, 6).setValue(id);
    }
    vus[id] = true;
    const h = String(tempo[i][0]).match(/^(\d{1,2}):(\d{2})/);
    charges.push({ id: id, date: date, kwh: kwh, price: price, charger: String(v[3] || 'Maison'), cost: cost,
      start: h ? ('0' + h[1]).slice(-2) + ':' + h[2] : '', color: String(tempo[i][1]), operator: String(tempo[i][2]) });
  });
  return charges;
}

function dateIso(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}

function nombre(v) {
  if (typeof v === 'number') return v;
  const t = String(v).replace(/[€\s]/g, '').replace(',', '.');
  return t === '' ? NaN : Number(t);
}

function reponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
