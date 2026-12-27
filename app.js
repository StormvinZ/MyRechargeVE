'use strict';
const $ = id => document.getElementById(id);
const KEY = 'recharges-ve-v1';
const TYPES = [['Maison', 'Maison', '#0b6fe0'], ['Rapide', 'Borne rapide', '#e8710a'], ['Publique', 'Borne publique', '#0a9f6b']];

let state = { charges: [], pending: [], settings: { url: '', token: '' } };
try { state = Object.assign(state, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* stockage indisponible */ }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('Impossible d’enregistrer sur cet appareil. Vérifiez l’espace libre ou la navigation privée.'); }
}

function migrate() {
  const s = state.settings;
  const time = t => t === '' || /^\d{2}:\d{2}$/.test(t);
  if (s.tempo && !s.tariff) {
    const old = Object.fromEntries(Object.entries(s.tempo).filter(([, v]) => v > 0));
    const base = CATALOG.find(o => o.id === 'edf-tempo');
    const changed = Object.keys(old).some(k => base.prices[k] !== old[k]);
    s.tariff = changed ? { id: base.id, since: base.since, prices: old } : { id: base.id };
  }
  delete s.tempo; delete s.prices;
  if (![3, 6, 9, 12, 15, 18, 24, 30, 36].includes(s.kva)) delete s.kva;
  if (s.tariff?.prices && !Object.values(s.tariff.prices).every(v => Number.isFinite(v) && v > 0)) delete s.tariff.prices;
  if (s.hours && !(Array.isArray(s.hours) && s.hours.length === 2 && s.hours.every(p => Array.isArray(p) && p.every(time)))) delete s.hours;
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

/* ---------- tarifs d'électricité à domicile ---------- */
const PRICE_LABELS = { P: 'Prix du kWh', HSC: 'Heures super creuses', HC: 'Heures creuses', HP: 'Heures pleines',
  BleuHC: 'Jour bleu, heures creuses', BleuHP: 'Jour bleu, heures pleines', BlancHC: 'Jour blanc, heures creuses',
  BlancHP: 'Jour blanc, heures pleines', RougeHC: 'Jour rouge, heures creuses', RougeHP: 'Jour rouge, heures pleines' };
const SLOT_NAMES = { HSC: 'heures super creuses', HC: 'heures creuses', HP: 'heures pleines' };
const DEFAULT_HOURS = [['22:00', '06:00'], ['', '']];

const findOffer = id => CATALOG.find(o => o.id === id) || CATALOG.find(o => o.id === 'edf-tempo');
// Grille la plus récente : celle livrée avec l'application ou celle relevée auprès de la CRE
const POWERS = [3, 6, 9, 12, 15, 18, 24, 30, 36];
const power = () => state.settings.kva || 6;
// Seule l'option Base a un prix du kWh qui dépend de la puissance
const gridPower = (offer, kva) => offer.option === 'base' ? kva : 6;
function officialGrid(id, kva = power()) {
  const o = findOffer(id), live = state.live?.[o.id];
  if (live && live.since >= o.since && (live.kva || 6) === gridPower(o, kva)) return live;
  return { since: o.since, prices: kva >= 9 && o.high ? o.high : o.prices };
}
// Les prix corrigés à la main restent jusqu'à la publication d'une grille plus récente
function currentTariff() {
  const t = state.settings.tariff, offer = findOffer(t?.id), grid = officialGrid(offer.id);
  const custom = t?.prices && t.since >= grid.since;
  return { offer, since: grid.since, custom, prices: custom ? { ...grid.prices, ...t.prices } : grid.prices };
}
const offPeak = () => state.settings.hours || DEFAULT_HOURS;
const between = (t, a, b) => a && b && (a <= b ? t >= a && t < b : t >= a || t < b);
function slot(option, time) {
  if (option === 'tempo') return between(time, '06:00', '22:00') ? 'HP' : 'HC';
  if (option === 'hsc') return between(time, '02:00', '06:00') ? 'HSC' : between(time, '23:00', '02:00') || between(time, '06:00', '07:00') ? 'HC' : 'HP';
  return offPeak().some(([a, b]) => between(time, a, b)) ? 'HC' : 'HP';
}
function homePrice() {
  const { offer, prices } = currentTariff();
  const start = $('start').value, color = colorInput()?.value;
  if (offer.option === 'base') return prices.P;
  if (!start || (offer.option === 'tempo' && !color)) return 0;
  return prices[(offer.option === 'tempo' ? color : '') + slot(offer.option, start)];
}
const colorInput = () => document.querySelector('[name=color]:checked');

/* ----- vérification des tarifs : après chaque 1er février et 1er août, et chaque semaine ----- */
function checkpoint(now = new Date()) {
  const y = now.getFullYear(), today = iso(now);
  return [`${y}-08-01`, `${y}-02-01`, `${y - 1}-08-01`].find(d => d <= today);
}
let checking = false;
async function creGrid(offer) {
  const kva = gridPower(offer, power());
  const res = await fetch(`https://tabular-api.data.gouv.fr/api/resources/${offer.cre}/data/?P_SOUSCRITE__exact=${kva}&page_size=50`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('CRE indisponible');
  const rows = (await res.json()).data;
  const row = rows.find(r => !r.DATE_FIN);
  // La grille en cours commence le lendemain de la fin de la précédente
  const end = rows.map(r => String(r.DATE_FIN || '').slice(0, 10)).filter(Boolean).sort().pop();
  const next = parse(end);
  next.setDate(next.getDate() + 1);
  const prices = Object.fromEntries(Object.keys(offer.prices).map(k => {
    const column = k === 'P' ? 'PART_VARIABLE_TTC' : offer.option === 'tempo' ? `PART_VARIABLE_${k.slice(-2)}${k.slice(0, -2)}_TTC` : `PART_VARIABLE_${k}_TTC`;
    const v = Number(row[column]);
    if (!(v > .03 && v < 2)) throw new Error('Donnée CRE inattendue');
    return [k, v];
  }));
  return { since: iso(next), prices, kva };
}
async function checkTariffs(force) {
  const last = state.checkedAt || '';
  const week = iso(new Date(Date.now() - 7 * 864e5));
  if (checking || (!force && last >= checkpoint() && last > week)) return showTariffInfo();
  checking = true; showTariffInfo('Vérification en cours…');
  let failed = false;
  const kva = power();
  const before = currentTariff().since;
  for (const offer of CATALOG.filter(o => o.cre)) {
    try { (state.live ||= {})[offer.id] = await creGrid(offer); }
    catch (e) { failed = true; }
  }
  checking = false;
  if (power() !== kva) return checkTariffs(true);
  if (!failed) { state.checkedAt = iso(new Date()); persist(); }
  if (currentTariff().since > before) { toast('Nouveaux tarifs appliqués'); fillPower(); applyDefaultPrice(); }
  showTariffInfo(failed ? 'Vérification en ligne impossible pour le moment. Les derniers tarifs connus restent utilisés.' : '');
}
function showTariffInfo(message) {
  const { offer, since, custom } = currentTariff();
  const day = d => fmt(parse(d), { day: 'numeric', month: 'long', year: 'numeric' });
  let text = message || '';
  if (!text) {
    text = offer.cre
      ? (state.checkedAt ? `Vérifié auprès de la CRE le ${day(state.checkedAt)}.` : 'Pas encore vérifié en ligne.')
      : CATALOG_CHECKED >= checkpoint() ? `Offre de marché : prix relevés le ${day(CATALOG_CHECKED)}, sans vérification automatique. Comparez avec votre contrat.`
      : `Les tarifs ont pu changer le ${day(checkpoint())}. Vérifiez votre contrat et corrigez les prix ci-dessus.`;
  }
  $('tariffInfo').textContent = text;
  $('offerInfo').textContent = offer.supplier === 'Autre fournisseur' ? 'Saisissez les prix TTC de votre contrat.'
    : `Grille du ${day(since)}${custom ? ', corrigée par vous' : ''}. Prix TTC pour un compteur ${power()} kVA.`
      + (!offer.cre && power() !== 6 ? ' Prix relevés pour 6 kVA : vérifiez-les sur votre contrat.' : '');
}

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

/* ---------- historique : filtres et regroupement par mois ---------- */
function fillFilter(select, all, values, label = v => v) {
  const keep = select.value;
  select.innerHTML = `<option value="">${all}</option>` + values.map(v => option(v, label(v))).join('');
  select.value = values.includes(keep) ? keep : '';
}
const monthName = m => { const n = fmt(new Date(2000, m - 1, 1, 12), { month: 'long' }); return n[0].toUpperCase() + n.slice(1); };
function renderList() {
  fillFilter($('fYear'), 'Toutes', [...new Set(state.charges.map(c => c.date.slice(0, 4)))].sort().reverse());
  const inYear = state.charges.filter(c => !$('fYear').value || c.date.startsWith($('fYear').value));
  fillFilter($('fMonth'), 'Tous', [...new Set(inYear.map(c => c.date.slice(5, 7)))].sort(), monthName);
  fillFilter($('fOp'), 'Tous', [...new Set(state.charges.map(c => c.operator).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
  const year = $('fYear').value, month = $('fMonth').value, type = $('fType').value, op = $('fOp').value;
  const items = state.charges
    .filter(c => (!year || c.date.startsWith(year)) && (!month || c.date.slice(5, 7) === month) && (!type || typeOf(c) === type) && (!op || c.operator === op))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.start || '').localeCompare(a.start || ''));
  const totals = l => `${l.length} recharge${l.length > 1 ? 's' : ''}, ${num(sum(l, 'kwh'))} kWh`;
  $('fSummary').textContent = items.length ? `${totals(items)}, ${euro.format(sum(items, 'cost'))}` : '';
  const months = new Map();
  items.forEach(c => { const k = c.date.slice(0, 7); months.set(k, [...(months.get(k) || []), c]); });
  $('list').innerHTML = [...months].map(([k, l]) => `<section class="month">
      <h3><span>${fmt(parse(`${k}-01`), { month: 'long', year: 'numeric' })}<small>${totals(l)}</small></span><b>${euro.format(sum(l, 'cost'))}</b></h3>
      <ul class="list">${l.map(c => `<li data-id="${esc(c.id)}">
        <i class="dot ${typeOf(c)}"></i><span>${fmt(parse(c.date), { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>${euro.format(c.cost)}</b>
        <small>${esc(c.charger)}${c.operator ? ` ${esc(c.operator)}` : ''}, ${num(c.kwh, 2)} kWh à ${num(c.price, 4)} €${c.start ? `<br>${c.color ? `Jour ${esc(c.color.toLowerCase())}, ` : ''}début ${esc(c.start)}` : ''}</small>
        <div class="actions"><button type="button" data-act="edit">Modifier</button><button type="button" data-act="del">Supprimer</button></div>
      </li>`).join('')}</ul></section>`).join('')
    || `<p class="hint">${state.charges.length ? 'Aucune recharge ne correspond à ces filtres.' : 'Aucune recharge pour l’instant. Touchez « Ajouter » pour saisir la première.'}</p>`;
}
['fYear', 'fMonth', 'fType', 'fOp'].forEach(id => $(id).addEventListener('change', renderList));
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
  const { offer } = currentTariff();
  const needsTime = offer.option !== 'base';
  $('homeBox').hidden = !home;
  $('startBox').hidden = !needsTime;
  $('colorBox').hidden = offer.option !== 'tempo';
  $('network').hidden = home;
  $('otherBox').hidden = $('operator').value !== 'Autre';
  const start = $('start').value, price = home ? homePrice() : 0;
  let text = `${offer.supplier}, ${offer.name}. `;
  if (price) text += `${needsTime ? `${SLOT_NAMES[slot(offer.option, start)]} : ` : ''}${num(price, 4)} € par kWh.`;
  else if (needsTime && (!start || (offer.option === 'tempo' && !colorInput()))) text += `Indiquez l’heure${offer.option === 'tempo' ? ' et la couleur' : ''} pour calculer le tarif.`;
  else text += 'Renseignez vos prix dans les réglages.';
  if (offer.option === 'tempo' && start && start < '06:00') text += ' Avant 6 h, c’est la couleur de la veille qui s’applique.';
  if ($('date').value && $('date').value < currentTariff().since) text += ' Cette date précède la grille en vigueur : vérifiez le tarif.';
  $('rate').textContent = text;
  if (manual.price || manual.cost || editing) return;
  $('price').value = price ? inputValue(price, 4) : '';
  compute('price');
}
function compute(changed) {
  const k = toNumber($('kwh').value), p = toNumber($('price').value), t = toNumber($('cost').value);
  if (changed !== 'cost' && !manual.cost) $('cost').value = k > 0 && p >= 0 ? inputValue(k * p, 2) : '';
  else if (!manual.price || !(p >= 0)) { if (k > 0 && t >= 0) $('price').value = inputValue(t / k, 4); }
  const k2 = toNumber($('kwh').value), p2 = toNumber($('price').value), t2 = toNumber($('cost').value);
  $('hint').textContent = Math.abs(k2 * p2 - t2) > 0.02
    ? `kWh × tarif donne ${euro.format(k2 * p2)}. Le total facturé est celui qui compte dans la synthèse.` : '';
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
$('date').addEventListener('change', applyDefaultPrice);
document.querySelectorAll('[name=color]').forEach(r => r.addEventListener('change', tempoChanged));

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const date = $('date').value, kwh = toNumber($('kwh').value), price = toNumber($('price').value), cost = toNumber($('cost').value);
  if (!date) return void ($('hint').textContent = 'Choisissez la date de la recharge.');
  const home = selectedType() === 'Maison';
  const { option } = currentTariff().offer;
  const start = home && option !== 'base' ? $('start').value : '', color = home && option === 'tempo' ? colorInput()?.value || '' : '';
  const old = state.charges.find(c => c.id === editing);
  // Les anciennes saisies sans heure ni couleur restent modifiables telles quelles
  const legacy = old && typeOf(old) === 'Maison' && !old.start && !old.color && !$('start').value && !colorInput();
  if (home && !legacy) {
    if (option !== 'base' && !start) return void ($('hint').textContent = 'Indiquez l’heure de début.');
    if (option === 'tempo' && !color) return void ($('hint').textContent = 'Indiquez la couleur du jour Tempo.');
  }
  const operator = home ? '' : $('operator').value === 'Autre' ? $('other').value.trim() || 'Autre' : $('operator').value;
  if (!(kwh > 0)) return void ($('hint').textContent = 'Saisissez la quantité rechargée, par exemple 35,4.');
  if (!(price >= 0) || !(cost >= 0)) return void ($('hint').textContent = 'Saisissez le tarif au kWh ou le total facturé (0 si la recharge était gratuite).');
  const charge = { id: editing || Date.now().toString(36) + Math.random().toString(36).slice(2, 8), date, kwh, price, charger: selectedType(), cost, start, color, operator };
  if (home && old && typeOf(old) === 'Maison') { charge.start ||= old.start || ''; charge.color ||= old.color || ''; }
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

// Sans saisie à envoyer, ouverture, rafraîchissement et retour dans l'application ne relisent le classeur qu'après 5 minutes
const SYNC_PAUSE = 5 * 60000;
async function sync(force = false) {
  const { url, token } = state.settings;
  const age = Date.now() - (state.syncedAt || 0);
  if (!url || (!force && !state.pending.length && !syncError && age >= 0 && age < SYNC_PAUSE)) return renderSync();
  if (syncing) { again = true; return; }
  syncing = true; syncError = ''; renderSync();
  // Premier contact avec ce classeur : on lit d'abord, puis on y ajoute ce qui n'existe que sur l'appareil
  const first = !state.syncedAt;
  const ops = first ? [] : state.pending.slice(0, 40); // par lots, pour rester sous le délai d'attente
  try {
    // « text/plain » évite la requête préliminaire CORS, qu'Apps Script ne gère pas
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token, ops, first }), signal: AbortSignal.timeout(30000) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    state.pending = state.pending.slice(ops.length);
    // Le classeur fait foi, puis on rejoue ce qui a été saisi pendant l'envoi
    let charges = data.charges;
    if (first) {
      const known = new Set([...charges.map(c => c.id), ...state.pending.map(op => op.type === 'delete' ? op.id : op.charge.id)]);
      state.charges.forEach(charge => { if (!known.has(charge.id)) state.pending.push({ type: 'upsert', charge }); });
    }
    for (const op of state.pending) {
      const id = op.type === 'delete' ? op.id : op.charge.id;
      charges = charges.filter(c => c.id !== id);
      if (op.type === 'upsert') charges.push(op.charge);
    }
    state.charges = charges;
    state.syncedAt = Date.now();
    if (state.pending.length) again = true;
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
const SCRIPT_URL = /^https:\/\/script\.google\.com\/.+\/exec$/;
const option = (value, text) => `<option value="${esc(value)}">${esc(text)}</option>`;
function fillOffers(id) {
  const chosen = findOffer(id);
  $('supplier').innerHTML = [...new Set(CATALOG.map(o => o.supplier))].map(v => option(v, v)).join('');
  $('supplier').value = chosen.supplier;
  $('offer').innerHTML = CATALOG.filter(o => o.supplier === chosen.supplier).map(o => option(o.id, o.name)).join('');
  $('offer').value = chosen.id;
  const current = currentTariff(), kva = Number($('kva').value) || power();
  const offer = findOffer(chosen.id), prices = current.offer.id === offer.id && kva === power() ? current.prices : officialGrid(offer.id, kva).prices;
  $('prices').innerHTML = Object.keys(offer.prices).map(k =>
    `<label for="t${k}">${PRICE_LABELS[k]} (€ par kWh)</label><input id="t${k}" inputmode="decimal" value="${prices[k] ? inputValue(prices[k], 4) : ''}">`).join('');
  $('hoursBox').hidden = offer.option !== 'hphc';
}
function fillPower() {
  $('kva').innerHTML = POWERS.map(v => option(v, `${v} kVA`)).join('');
  $('kva').value = power();
  fillOffers(state.settings.tariff?.id);
  offPeak().forEach(([a, b], i) => { $(`hc${i + 1}a`).value = a; $(`hc${i + 1}b`).value = b; });
  showTariffInfo();
}
function fillSettings() {
  $('url').value = state.settings.url;
  $('token').value = state.settings.token;
  fillPower();
}
$('supplier').addEventListener('change', () => fillOffers(CATALOG.find(o => o.supplier === $('supplier').value).id));
$('offer').addEventListener('change', () => fillOffers($('offer').value));
$('kva').addEventListener('change', () => fillOffers($('offer').value));
$('settings').addEventListener('submit', e => {
  e.preventDefault();
  const url = $('url').value.trim();
  if (url && !SCRIPT_URL.test(url)) return void ($('syncInfo').textContent = 'L’adresse doit commencer par https://script.google.com/ et finir par /exec.');
  if (url !== state.settings.url) state.syncedAt = 0;
  state.settings.url = url;
  state.settings.token = $('token').value.trim();
  persist(); toast('Connexion enregistrée'); syncError = ''; renderSync(); sync(true);
});
$('power').addEventListener('submit', e => {
  e.preventDefault();
  const kva = Number($('kva').value), previous = power();
  const offer = findOffer($('offer').value), grid = officialGrid(offer.id, kva);
  const prices = Object.fromEntries(Object.keys(offer.prices).map(k => [k, toNumber($('t' + k).value)]));
  if (!Object.values(prices).every(v => v > 0)) return void ($('tariffInfo').textContent = 'Renseignez tous les prix du kWh.');
  const changed = Object.keys(prices).some(k => Math.abs(prices[k] - grid.prices[k]) > 1e-6);
  state.settings.tariff = changed ? { id: offer.id, since: grid.since, prices } : { id: offer.id };
  state.settings.hours = [1, 2].map(i => [$(`hc${i}a`).value, $(`hc${i}b`).value]);
  state.settings.kva = kva;
  persist(); fillPower(); resetForm(); toast('Offre enregistrée');
  if (kva !== previous) checkTariffs(true);
});
$('checkNow').addEventListener('click', () => checkTariffs(true));

/* ---------- aide ---------- */
$('helpBtn').addEventListener('click', () => $('help').showModal());
$('toBackup').addEventListener('click', () => {
  $('help').close();
  $('backupTitle').closest('.panel').scrollIntoView({ block: 'center' });
  $('backupTitle').focus({ preventScroll: true });
});
$('copyScript').addEventListener('click', async () => {
  try {
    const res = await fetch('apps-script/Code.gs');
    if (!res.ok) throw new Error();
    await navigator.clipboard.writeText(await res.text());
    $('copyScript').textContent = 'Script copié';
  } catch (e) { $('copyScript').textContent = 'Copie impossible : ouvrez « Afficher le script »'; }
});

function go(view) {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== `view-${view}`);
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-current', b.dataset.view === (view === 'ajout' ? 'bilan' : view) ? 'page' : 'false'));
  scrollTo(0, 0);
}
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3000);
}
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { if (b.dataset.view === 'ajout') resetForm(); go(b.dataset.view); }));
document.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { period = b.dataset.period; renderDashboard(); }));
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
$('syncBtn').addEventListener('click', () => { if (!state.settings.url || syncError) go('reglages'); sync(true); });
addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); checkTariffs(); } });
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); render(); } });

/* ---------- sauvegarde et restauration JSON ---------- */
const validCharge = c => c && /^[\w-]{1,64}$/.test(c.id) && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.kwh > 0
  && Number.isFinite(c.kwh) && Number.isFinite(c.price) && Number.isFinite(c.cost) && typeof c.charger === 'string';
const validOp = o => o && (o.type === 'delete' ? /^[\w-]{1,64}$/.test(o.id) : o.type === 'upsert' && validCharge(o.charge));

$('showToken').addEventListener('change', () => $('token').type = $('showToken').checked ? 'text' : 'password');

function download(content, type, extension) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = `MyRechargeVE-${iso(new Date())}.${extension}`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('Fichier exporté dans vos téléchargements');
}
$('export').addEventListener('click', () => download(JSON.stringify({ app: 'recharges-ve', version: 1, ...state }, null, 2), 'application/json', 'json'));

/* CSV : mêmes colonnes que l'onglet Google Sheets, au format des tableurs français (; et virgule décimale) */
const CSV_HEAD = ['DATE', 'Quantité (kWh)', 'Tarif (€/kWh)', 'Chargeur', 'Coût total (€)', 'ID', 'Heure début', 'Couleur Tempo', 'Opérateur'];
$('exportCsv').addEventListener('click', () => {
  // Un texte commençant par = + - @ serait lu comme une formule par le tableur
  const cell = v => { const t = String(v ?? '').replace(/^[=+\-@\s]+/, ''); return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const number = v => String(Math.round(v * 1e4) / 1e4).replace('.', ',');
  const rows = [...state.charges].sort((x, y) => y.date.localeCompare(x.date))
    .map(c => [c.date.split('-').reverse().join('/'), number(c.kwh), number(c.price), c.charger, number(c.cost), c.id, c.start, c.color, c.operator]);
  download(`\ufeff${[CSV_HEAD, ...rows].map(r => r.map(cell).join(';')).join('\r\n')}\r\n`, 'text/csv;charset=utf-8', 'csv');
});
function parseCsv(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].sort((x, y) => first.split(y).length - first.split(x).length)[0];
  const rows = [[]];
  let value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (text[i + 1] === '"') { value += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !value) quoted = true;
    else if (ch === sep || ch === '\n') { rows.at(-1).push(value.trim()); value = ''; if (ch === '\n') rows.push([]); }
    else if (ch !== '\r') value += ch;
  }
  rows.at(-1).push(value.trim());
  return rows.filter(r => r.some(Boolean));
}
/** Lit un CSV de l'application ou du classeur Google Sheets. null si les colonnes ne sont pas reconnues. */
function readCsv(text) {
  const [head, ...rows] = parseCsv(text.replace(/^\ufeff/, ''));
  const find = word => (head || []).findIndex(h => plain(h).startsWith(word));
  const col = Object.fromEntries(Object.entries({ date: 'date', kwh: 'quantite', price: 'tarif', charger: 'chargeur', cost: 'cout', id: 'id', start: 'heure', color: 'couleur', operator: 'operateur' }).map(([k, w]) => [k, find(w)]));
  if (col.date < 0 || col.kwh < 0) return null;
  const charges = [], used = new Set();
  let skipped = 0;
  for (const row of rows) {
    const get = k => col[k] < 0 ? '' : row[col[k]] || '';
    const amount = k => { const t = get(k).replace(/[€\s\u202f]/g, '').replace(',', '.'); return t === '' ? NaN : Number(t); };
    const fr = get('date').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const date = fr ? `${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}` : get('date').slice(0, 10);
    const kwh = amount('kwh');
    let price = amount('price'), cost = amount('cost');
    if (Number.isNaN(cost)) cost = Number.isNaN(price) ? 0 : Math.round(kwh * price * 100) / 100;
    if (Number.isNaN(price)) price = cost / kwh;
    const time = get('start').match(/^(\d{1,2}):(\d{2})/);
    const charge = { id: get('id'), date, kwh, price, charger: TYPES.some(t => t[1] === get('charger')) ? get('charger') : 'Borne publique', cost,
      start: time ? `${time[1].padStart(2, '0')}:${time[2]}` : '', color: ['Bleu', 'Blanc', 'Rouge'].includes(get('color')) ? get('color') : '', operator: get('operator').slice(0, 40) };
    if (!charge.id) { // ligne ajoutée à la main : on retrouve la même recharge si elle existe déjà
      const same = state.charges.find(c => c.date === date && c.kwh === kwh && c.cost === cost && (c.start || '') === charge.start && !used.has(c.id));
      charge.id = same ? same.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
    if (!validCharge(charge) || Number.isNaN(parse(date).getTime()) || iso(parse(date)) !== date || price < 0 || cost < 0 || used.has(charge.id)) { skipped++; continue; }
    used.add(charge.id);
    charges.push(charge);
  }
  return { charges, skipped };
}
function restoreCsv(text) {
  const read = readCsv(text);
  if (!read) return toast('Colonnes non reconnues : utilisez un CSV exporté par l’application.');
  const known = new Map(state.charges.map(c => [c.id, c]));
  const near = (x, y) => Math.abs(x - y) < 6e-5; // arrondi de l'export
  const same = (x, y) => x.date === y.date && x.charger === y.charger && near(x.kwh, y.kwh) && near(x.price, y.price) && near(x.cost, y.cost)
    && ['start', 'color', 'operator'].every(k => (x[k] || '') === (y[k] || ''));
  const added = read.charges.filter(c => !known.has(c.id)), changed = read.charges.filter(c => known.has(c.id) && !same(known.get(c.id), c));
  const note = read.skipped ? `\n${read.skipped} ligne(s) incomplète(s) ignorée(s).` : '';
  if (!added.length && !changed.length) return toast(read.skipped ? `Rien à ajouter, ${read.skipped} ligne(s) ignorée(s)` : 'Ces recharges sont déjà dans l’application');
  if (!confirm(`Ajouter ${added.length} recharge(s) et en modifier ${changed.length} ? Aucune ne sera supprimée.${note}`)) return;
  const fresh = [...added, ...changed], ids = new Set(fresh.map(c => c.id));
  state.charges = state.charges.filter(c => !ids.has(c.id)).concat(fresh);
  fresh.forEach(charge => state.pending.push({ type: 'upsert', charge }));
  persist(); resetForm(); render(); toast('Recharges importées'); sync();
}
$('importBtn').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async () => {
  const file = $('importFile').files[0];
  $('importFile').value = '';
  if (!file) return;
  if (!/json$/i.test(file.type) && !/\.json$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    let text; // Excel peut réenregistrer le CSV dans l'ancien codage de Windows
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder('windows-1252').decode(bytes); }
    if (!/^\s*\{/.test(text)) return restoreCsv(text);
  }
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
  if (url !== state.settings.url || charges.length) state.syncedAt = 0;
  state.settings = { url, token: String(s.token || ''), tariff: s.tariff, hours: s.hours, kva: s.kva, tempo: s.tempo };
  migrate();
  syncError = '';
  persist(); fillSettings(); resetForm(); render(); toast('Sauvegarde restaurée'); sync(true);
});

migrate(); fillSettings(); resetForm(); render(); go('bilan'); sync(); checkTariffs();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
