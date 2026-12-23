'use strict';
const $ = id => document.getElementById(id);
const KEY = 'recharges-ve-v1';
const TYPES = [['Maison', 'Maison', '#0b6fe0'], ['Rapide', 'Borne rapide', '#e8710a'], ['Publique', 'Borne publique', '#0a9f6b']];

let state = { charges: [], pending: [], settings: { url: '', token: '', prices: {} } };
try { state = Object.assign(state, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* stockage indisponible */ }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('Impossible d’enregistrer sur cet appareil. Vérifiez l’espace libre ou la navigation privée.'); }
}

/* ---------- formats et dates (dates manipulées en « AAAA-MM-JJ » local) ---------- */
const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const num = (v, d = 1) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: d }).format(v);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const fmt = (d, o) => d.toLocaleDateString('fr-FR', o);
const toNumber = s => { const t = String(s).replace(/\s/g, '').replace(',', '.'); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN; };
const typeOf = c => /maison|domicile/i.test(c.charger) ? 'Maison' : /rapide/i.test(c.charger) ? 'Rapide' : 'Publique';
const sum = (list, k) => list.reduce((a, c) => a + c[k], 0);

/* ---------- EDF Tempo : heures pleines de 6 h à 22 h ---------- */
const TEMPO = { BleuHC: .1356, BleuHP: .1654, BlancHC: .1536, BlancHP: .1921, RougeHC: .1615, RougeHP: .7295 };
const tempoGrid = () => ({ ...TEMPO, ...state.settings.tempo });
const slot = time => time >= '06:00' && time < '22:00' ? 'HP' : 'HC';
const slotName = time => slot(time) === 'HP' ? 'heures pleines' : 'heures creuses';
const colorInput = () => document.querySelector('[name=color]:checked');

/* ---------- périodes ---------- */
let period = 'month';
let cursor = new Date();

function range(p, ref) {
  const y = ref.getFullYear(), m = ref.getMonth();
  if (p === 'year') return [new Date(y, 0, 1, 12), new Date(y, 11, 31, 12)];
  if (p === 'month') return [new Date(y, m, 1, 12), new Date(y, m + 1, 0, 12)];
  const monday = new Date(y, m, ref.getDate() - (ref.getDay() + 6) % 7, 12);
  return [monday, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 12)];
}
function inRange(p, ref) {
  const [a, b] = range(p, ref).map(iso);
  return state.charges.filter(c => c.date >= a && c.date <= b);
}
function label(p) {
  const [a, b] = range(p, cursor);
  if (p === 'year') return String(a.getFullYear());
  if (p === 'month') return fmt(a, { month: 'long', year: 'numeric' });
  return `${fmt(a, { day: 'numeric', month: 'short' })} au ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
function step(dir) {
  const y = cursor.getFullYear(), m = cursor.getMonth(), d = cursor.getDate();
  cursor = period === 'week' ? new Date(y, m, d + 7 * dir, 12)
    : period === 'month' ? new Date(y, m + dir, 1, 12) : new Date(y + dir, m, 1, 12);
  renderDashboard();
}

/* ---------- tableau de bord ---------- */
function renderDashboard() {
  $('tWeek').textContent = euro.format(sum(inRange('week', cursor), 'cost'));
  $('tMonth').textContent = euro.format(sum(inRange('month', cursor), 'cost'));
  $('tYear').textContent = euro.format(sum(inRange('year', cursor), 'cost'));
  document.querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-pressed', b.dataset.period === period));

  const list = inRange(period, cursor);
  const cost = sum(list, 'cost'), kwh = sum(list, 'kwh');
  $('periodLabel').textContent = label(period);
  $('total').textContent = euro.format(cost);
  $('totalSub').textContent = list.length
    ? `${list.length} recharge${list.length > 1 ? 's' : ''}, ${num(kwh)} kWh`
    : 'Aucune recharge sur cette période';

  const parts = TYPES.map(([key, name]) => {
    const l = list.filter(c => typeOf(c) === key);
    return { key, name, cost: sum(l, 'cost'), kwh: sum(l, 'kwh'), n: l.length };
  }).filter(p => p.n);
  $('battery').innerHTML = parts.map(p => `<i class="${p.key}" style="flex:${p.cost || .01} 1 0"></i>`).join('');
  $('split').innerHTML = parts.map(p =>
    `<li><i class="dot ${p.key}"></i><span>${p.name}<br><small>${num(p.kwh)} kWh</small></span><b>${euro.format(p.cost)}</b></li>`).join('');

  const last = [...state.charges].sort((a, b) => b.date.localeCompare(a.date))[0];
  const facts = [
    ['Coût moyen d’une recharge', list.length ? euro.format(cost / list.length) : '–'],
    ['Prix moyen du kWh', kwh ? `${num(cost / kwh, 3)} €` : '–'],
    [last ? `Dernière recharge, ${fmt(parse(last.date), { day: 'numeric', month: 'short' })}` : 'Dernière recharge', last ? euro.format(last.cost) : '–'],
  ];
  const yearList = inRange('year', cursor);
  // Moyennes lissées sur le temps écoulé depuis la première recharge de l'année
  let weeks = 0, months = 0;
  if (yearList.length) {
    const first = parse(yearList.map(c => c.date).sort()[0]);
    const lastDate = yearList.map(c => c.date).sort().pop();
    const today = iso(new Date());
    const yearEnd = `${cursor.getFullYear()}-12-31`;
    let end = today < yearEnd ? today : yearEnd;
    if (lastDate > end) end = lastDate;
    const e = parse(end);
    weeks = Math.max(1, (Math.round((e - first) / 864e5) + 1) / 7);
    months = e.getMonth() - first.getMonth() + 1;
  }
  facts.push([`Moyenne par mois en ${cursor.getFullYear()}`, months ? euro.format(sum(yearList, 'cost') / months) : '–']);
  facts.push([`Moyenne par semaine en ${cursor.getFullYear()}`, weeks ? euro.format(sum(yearList, 'cost') / weeks) : '–']);
  facts.push([`Énergie en ${cursor.getFullYear()}`, `${num(sum(yearList, 'kwh'), 0)} kWh`]);
  $('facts').innerHTML = facts.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('');
  renderChart(yearList);
}

function renderChart(list) {
  const year = cursor.getFullYear();
  const months = Array.from({ length: 12 }, (_, m) => {
    const l = list.filter(c => parse(c.date).getMonth() === m);
    return TYPES.map(([key]) => sum(l.filter(c => typeOf(c) === key), 'cost'));
  });
  const totals = months.map(v => v[0] + v[1] + v[2]);
  const peak = Math.max(...totals, 10);
  const unit = Math.pow(10, Math.floor(Math.log10(peak / 2)));
  const tick = [1, 2, 5, 10].map(k => k * unit).find(t => t * 3 >= peak);
  const max = tick * Math.ceil(peak / tick);
  const W = 340, H = 180, L = 36, B = 160, plot = 148, w = (W - L) / 12;
  let svg = '';
  for (let v = 0; v <= max; v += tick) {
    const y = B - v / max * plot;
    svg += `<line x1="${L}" x2="${W}" y1="${y}" y2="${y}" stroke="#cfe0f5"/><text x="${L - 4}" y="${y + 4}" text-anchor="end">${num(v)} €</text>`;
  }
  months.forEach((values, m) => {
    let y = B;
    const x = L + m * w;
    values.forEach((v, i) => {
      if (!v) return;
      const h = v / max * plot;
      y -= h;
      svg += `<rect x="${x + 4}" y="${y}" width="${w - 8}" height="${Math.max(h - 2, 1)}" rx="3" fill="${TYPES[i][2]}"/>`;
    });
    const name = fmt(new Date(year, m, 1), { month: 'long' });
    svg += `<text x="${x + w / 2}" y="${H - 4}" text-anchor="middle">${name[0].toUpperCase()}</text>`;
    svg += `<rect class="hit" data-m="${m}" x="${x}" y="0" width="${w}" height="${B}" tabindex="0" role="button" aria-label="${name} : ${euro.format(totals[m])}"/>`;
  });
  $('chartTitle').textContent = `Coût par mois en ${year}`;
  $('chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}">${svg}</svg>`;

  const show = m => {
    const detail = TYPES.map((t, i) => months[m][i] ? `${t[1]} ${euro.format(months[m][i])}` : '').filter(Boolean).join(', ');
    $('readout').textContent = `${fmt(new Date(year, m, 1), { month: 'long' })} : ${euro.format(totals[m])}${detail ? ` (${detail})` : ''}`;
    $('chart').querySelectorAll('.hit').forEach(r => r.classList.toggle('on', +r.dataset.m === m));
  };
  $('chart').querySelectorAll('.hit').forEach(r => ['click', 'focus', 'pointerenter'].forEach(ev => r.addEventListener(ev, () => show(+r.dataset.m))));
  show(cursor.getMonth());

  $('table').innerHTML = `<table><tr><th>Mois</th><th>Maison</th><th>Rapide</th><th>Publique</th><th>Total</th></tr>${months.map((v, m) =>
    `<tr><td>${fmt(new Date(year, m, 1), { month: 'short' })}</td>${v.map(x => `<td>${num(x, 2)}</td>`).join('')}<td>${num(totals[m], 2)}</td></tr>`).join('')}</table>`;
}

/* ---------- historique ---------- */
function renderList() {
  const items = [...state.charges].sort((a, b) => b.date.localeCompare(a.date));
  $('list').innerHTML = items.map(c => `<li data-id="${esc(c.id)}">
      <i class="dot ${typeOf(c)}"></i><span>${fmt(parse(c.date), { day: 'numeric', month: 'long', year: 'numeric' })}</span><b>${euro.format(c.cost)}</b>
      <small>${esc(c.charger)}${c.operator ? ` ${esc(c.operator)}` : ''}, ${num(c.kwh, 2)} kWh à ${num(c.price, 4)} €${c.color ? `<br>Jour ${esc(c.color.toLowerCase())}, début ${esc(c.start)} (${slotName(c.start)})` : ''}</small>
      <div class="actions"><button type="button" data-act="edit">Modifier</button><button type="button" data-act="del">Supprimer</button></div>
    </li>`).join('') || '<li class="empty">Aucune recharge pour l’instant. Touchez « Ajouter » pour saisir la première.</li>';
}
const render = () => { renderDashboard(); renderList(); renderSync(); };

/* ---------- formulaire ---------- */
let editing = null;
let manual = { price: false, cost: false };
const selectedType = () => document.querySelector('[name=type]:checked').value;
const inputValue = (v, d) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');

function resetForm() {
  editing = null;
  manual = { price: false, cost: false };
  $('form').reset();
  $('date').value = iso(new Date());
  $('formTitle').textContent = 'Nouvelle recharge';
  $('save').textContent = 'Enregistrer la recharge';
  $('cancel').hidden = true;
  $('hint').textContent = '';
  applyDefaultPrice();
}
function applyDefaultPrice() {
  const home = selectedType() === 'Maison';
  $('tempo').hidden = !home;
  $('network').hidden = home;
  $('otherBox').hidden = $('operator').value !== 'Autre';
  const start = $('start').value, color = colorInput()?.value;
  $('rate').textContent = !start || !color ? 'Indiquez l’heure et la couleur pour calculer le tarif.'
    : `Jour ${color.toLowerCase()}, ${slotName(start)} : ${num(tempoGrid()[color + slot(start)], 4)} € par kWh.`;
  if (start && start < '06:00') $('rate').textContent += ' Avant 6 h, c’est la couleur de la veille qui s’applique.';
  if (manual.price || manual.cost || editing) return;
  const p = home ? (start && color ? tempoGrid()[color + slot(start)] : 0) : state.settings.prices[selectedType()];
  $('price').value = p ? inputValue(p, 4) : '';
  compute('price');
}
function compute(changed) {
  const k = toNumber($('kwh').value), p = toNumber($('price').value), t = toNumber($('cost').value);
  if (changed !== 'cost' && !manual.cost) $('cost').value = k > 0 && p >= 0 ? inputValue(k * p, 2) : '';
  else if (!manual.price || !(p >= 0)) { if (k > 0 && t >= 0) $('price').value = inputValue(t / k, 4); }
  const k2 = toNumber($('kwh').value), p2 = toNumber($('price').value), t2 = toNumber($('cost').value);
  $('hint').textContent = Math.abs(k2 * p2 - t2) > 0.02
    ? `kWh × tarif donne ${euro.format(k2 * p2)}. Le total facturé est celui qui compte dans le bilan.` : '';
}
$('kwh').addEventListener('input', () => compute('kwh'));
$('price').addEventListener('input', () => { manual.price = $('price').value !== ''; compute('price'); });
$('cost').addEventListener('input', () => { manual.cost = $('cost').value !== ''; compute('cost'); });
document.querySelectorAll('[name=type]').forEach(r => r.addEventListener('change', () => { manual = { price: false, cost: false }; applyDefaultPrice(); }));
// Changer l'heure ou la couleur recalcule le tarif, y compris pendant une modification
function tempoChanged() {
  const id = editing;
  manual = { price: false, cost: false }; editing = null;
  applyDefaultPrice(); editing = id;
}
$('operator').addEventListener('change', () => { $('otherBox').hidden = $('operator').value !== 'Autre'; });
$('start').addEventListener('input', tempoChanged);
document.querySelectorAll('[name=color]').forEach(r => r.addEventListener('change', tempoChanged));

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const date = $('date').value, kwh = toNumber($('kwh').value), price = toNumber($('price').value), cost = toNumber($('cost').value);
  if (!date) return void ($('hint').textContent = 'Choisissez la date de la recharge.');
  const home = selectedType() === 'Maison';
  const start = home ? $('start').value : '', color = home ? colorInput()?.value || '' : '';
  // Les anciennes saisies sans heure ni couleur restent modifiables telles quelles
  const legacy = editing && !state.charges.find(c => c.id === editing)?.color && !start && !color;
  if (home && !legacy && (!start || !color)) return void ($('hint').textContent = 'Indiquez l’heure de début et la couleur Tempo.');
  const operator = home ? '' : $('operator').value === 'Autre' ? $('other').value.trim() || 'Autre' : $('operator').value;
  if (!(kwh > 0)) return void ($('hint').textContent = 'Saisissez la quantité rechargée, par exemple 35,4.');
  if (!(price >= 0) || !(cost >= 0)) return void ($('hint').textContent = 'Saisissez le tarif au kWh ou le total facturé (0 si la recharge était gratuite).');
  const charge = { id: editing || Date.now().toString(36) + Math.random().toString(36).slice(2, 8), date, kwh, price, charger: selectedType(), cost, start, color, operator };
  state.charges = state.charges.filter(c => c.id !== charge.id).concat(charge);
  state.pending.push({ type: 'upsert', charge });
  persist();
  toast(editing ? 'Recharge modifiée' : 'Recharge enregistrée');
  cursor = parse(date);
  resetForm(); render(); go('bilan'); sync();
});
$('cancel').addEventListener('click', () => { resetForm(); go('historique'); });

$('list').addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const c = state.charges.find(x => x.id === btn.closest('li').dataset.id);
  if (btn.dataset.act === 'del') {
    if (!confirm(`Supprimer la recharge du ${fmt(parse(c.date))} (${euro.format(c.cost)}) ?`)) return;
    state.charges = state.charges.filter(x => x !== c);
    state.pending.push({ type: 'delete', id: c.id });
    persist(); render(); toast('Recharge supprimée'); sync();
  } else {
    resetForm();
    editing = c.id;
    manual = { price: true, cost: true };
    $('date').value = c.date;
    $('start').value = c.start || '';
    const known = [...$('operator').options].some(o => o.value === (c.operator || ''));
    $('operator').value = known ? c.operator || '' : 'Autre';
    $('other').value = known ? '' : c.operator;
    document.querySelectorAll('[name=color]').forEach(r => r.checked = r.value === c.color);
    document.querySelector(`[name=type][value="${TYPES.find(t => t[0] === typeOf(c))[1]}"]`).checked = true;
    $('kwh').value = inputValue(c.kwh, 3);
    $('price').value = inputValue(c.price, 4);
    $('cost').value = inputValue(c.cost, 2);
    $('formTitle').textContent = 'Modifier la recharge';
    $('save').textContent = 'Enregistrer la modification';
    $('cancel').hidden = false;
    applyDefaultPrice();
    go('ajout');
  }
});

/* ---------- synchronisation Google Sheets ---------- */
let syncing = false, again = false, syncError = '';

async function sync() {
  const { url, token } = state.settings;
  if (!url) return renderSync();
  if (syncing) { again = true; return; }
  syncing = true; syncError = ''; renderSync();
  const ops = state.pending.slice();
  try {
    // « text/plain » évite la requête préliminaire CORS, qu'Apps Script ne gère pas
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token, ops }), signal: AbortSignal.timeout(30000) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    state.pending = state.pending.slice(ops.length);
    // Le classeur fait foi, puis on rejoue ce qui a été saisi pendant l'envoi
    let charges = data.charges;
    for (const op of state.pending) {
      const id = op.type === 'delete' ? op.id : op.charge.id;
      charges = charges.filter(c => c.id !== id);
      if (op.type === 'upsert') charges.push(op.charge);
    }
    state.charges = charges;
    persist();
  } catch (err) {
    syncError = !navigator.onLine ? 'Hors ligne. Les saisies partiront au retour du réseau.'
      : err instanceof TypeError || err instanceof SyntaxError ? 'Script injoignable. Vérifiez l’adresse et l’accès « Tout le monde » du déploiement.'
      : err.message;
  }
  syncing = false;
  render();
  if (again) { again = false; sync(); }
}
function renderSync() {
  const b = $('syncBtn'), n = state.pending.length;
  const [text, st] = !state.settings.url ? ['Sur cet appareil', ''] : syncing ? ['Synchronisation…', '']
    : syncError ? ['Non synchronisé', 'error'] : n ? [`${n} en attente`, ''] : ['Classeur à jour', 'ok'];
  b.textContent = text; b.dataset.state = st;
  $('syncInfo').textContent = syncError || (state.settings.url && !syncing && !n ? 'Le classeur Google Sheets est à jour.' : '');
}

/* ---------- réglages et navigation ---------- */
const PRICE_FIELDS = { pFast: 'Borne rapide', pPublic: 'Borne publique' };
function fillSettings() {
  $('url').value = state.settings.url;
  $('token').value = state.settings.token;
  for (const [k, v] of Object.entries(tempoGrid())) $('t' + k).value = inputValue(v, 4);
  for (const [id, k] of Object.entries(PRICE_FIELDS)) $(id).value = state.settings.prices[k] ? inputValue(state.settings.prices[k], 4) : '';
}
$('settings').addEventListener('submit', e => {
  e.preventDefault();
  const url = $('url').value.trim();
  if (url && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return void ($('syncInfo').textContent = 'L’adresse doit commencer par https://script.google.com/ et finir par /exec.');
  state.settings.url = url;
  state.settings.token = $('token').value.trim();
  for (const [id, k] of Object.entries(PRICE_FIELDS)) state.settings.prices[k] = toNumber($(id).value) || 0;
  state.settings.tempo = Object.fromEntries(Object.keys(TEMPO).map(k => { const v = toNumber($('t' + k).value); return [k, v > 0 ? v : TEMPO[k]]; }));
  persist(); fillSettings(); toast('Réglages enregistrés'); syncError = ''; resetForm(); sync();
});

function go(view) {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== `view-${view}`);
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-current', b.dataset.view === view ? 'page' : 'false'));
  scrollTo(0, 0);
}
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3000);
}
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { if (b.dataset.view === 'ajout' && !editing) resetForm(); go(b.dataset.view); }));
document.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { period = b.dataset.period; renderDashboard(); }));
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
$('syncBtn').addEventListener('click', () => { if (!state.settings.url || syncError) go('reglages'); sync(); });
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); render(); } });

/* ---------- sauvegarde et restauration JSON ---------- */
const SCRIPT_URL = /^https:\/\/script\.google\.com\/.+\/exec$/;
const validCharge = c => c && /^[\w-]{1,64}$/.test(c.id) && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.kwh > 0
  && Number.isFinite(c.kwh) && Number.isFinite(c.price) && Number.isFinite(c.cost) && typeof c.charger === 'string';
const validOp = o => o && (o.type === 'delete' ? /^[\w-]{1,64}$/.test(o.id) : o.type === 'upsert' && validCharge(o.charge));

$('showToken').addEventListener('change', () => $('token').type = $('showToken').checked ? 'text' : 'password');

$('export').addEventListener('click', () => {
  const data = JSON.stringify({ app: 'recharges-ve', version: 1, ...state }, null, 2);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = `recharges-ve-${iso(new Date())}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('Sauvegarde exportée dans vos téléchargements');
});
$('importBtn').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async () => {
  const file = $('importFile').files[0];
  $('importFile').value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
  if (data?.app !== 'recharges-ve' || !Array.isArray(data.charges) || !Array.isArray(data.pending)) return toast('Ce fichier n’est pas une sauvegarde de l’application.');
  const s = data.settings || {};
  const url = SCRIPT_URL.test(s.url) ? s.url : '';
  const charges = data.charges.filter(validCharge);
  if (!confirm(`Restaurer ${charges.length} recharge(s) et les réglages de ce fichier ?${url ? `\nLes données seront envoyées à : ${url}` : ''}`)) return;
  const ids = new Set(state.charges.map(c => c.id));
  state.charges = state.charges.concat(charges.filter(c => !ids.has(c.id)));
  state.pending = data.pending.filter(validOp).concat(state.pending);
  state.settings = { url, token: String(s.token || ''), prices: { ...s.prices }, tempo: { ...s.tempo } };
  syncError = '';
  persist(); fillSettings(); resetForm(); render(); toast('Sauvegarde restaurée'); sync();
});

fillSettings(); resetForm(); render(); go('bilan'); sync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
