'use strict';
/* ---------- carte des bornes (France et bornes rapides d'Europe) ---------- */
(() => {
  const BASE = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/';
  // France : base nationale IRVE, chaque semaine. Reste de l'Europe : 50 kW et plus, OpenStreetMap, chaque mois.
  const SOURCES = [{ url: `${BASE}bornes-data/`, europe: false }, { url: `${BASE}bornes-europe/`, europe: true }];
  const LIVE = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/bornes-etat/etat.json';
  const MAX_AGE = 30; // minutes, identique à tools/build_etat.py
  const TILE = 0.2; // identique à tools/build_bornes.py
  const PLUGS = ['Type 2', 'Combo CCS', 'CHAdeMO', 'Prise domestique'];
  const MIN_ZOOM = 11, MAX_MARKERS = 300, MAX_LIST = 20;
  const COUNTRIES = 'fr,ad,al,at,ba,be,bg,ch,cy,cz,de,dk,ee,es,fi,fo,gb,gi,gr,hr,hu,ie,is,it,li,lt,lu,lv,mc,md,me,mk,mt,nl,no,pl,pt,ro,rs,se,si,sk,sm,ua';
  const tiles = new Map();
  let map, layer, me, origin, shown = [], hits = [], live = null, liveAt = 0;

  const status = text => { $('mapInfo').textContent = text; };
  const getJson = async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const tile = (source, key) => {
    const url = `${source.url}tuiles/${key}.json`;
    if (!tiles.has(url)) tiles.set(url, getJson(url).then(list => { list.forEach(s => { s.europe = source.europe; }); return list; })
      .catch(e => { tiles.delete(url); throw e; }));
    return tiles.get(url);
  };
  // Stations d'une source dans la zone affichée
  async function load(source, b) {
    source.index ||= await getJson(`${source.url}index.json`);
    source.known ||= new Set(source.index.tiles);
    const keys = [];
    for (let y = Math.floor(b.getSouth() / TILE); y <= Math.floor(b.getNorth() / TILE); y++)
      for (let x = Math.floor(b.getWest() / TILE); x <= Math.floor(b.getEast() / TILE); x++)
        if (source.known.has(`${y}_${x}`)) keys.push(`${y}_${x}`);
    return (await Promise.all(keys.map(k => tile(source, k)))).flat().filter(s => b.contains([s[0], s[1]]));
  }
  const distance = (a, b) => {
    const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2), y = (b[0] - a[0]) * r;
    return Math.hypot(x, y) * 6371;
  };
  const colorOf = kw => kw >= 50 ? '#e8710a' : kw >= 22 ? '#0a9f6b' : '#0b6fe0';

  // États relevés toutes les 15 minutes environ, relus au plus toutes les 5 minutes
  async function loadLive() {
    if (Date.now() - liveAt < 5 * 60000) return;
    liveAt = Date.now();
    try { live = await getJson(LIVE); } catch (e) { liveAt = 0; }
  }
  // Prises dont l'état date de moins de 30 minutes ; null si aucune
  function availability(s) {
    const found = live && s[12] && live.s[s[12]];
    if (!found) return null;
    const now = Date.now() / 60000, count = { L: 0, O: 0, H: 0 };
    let oldest = Infinity;
    [...found[0]].forEach((letter, i) => {
      const t = live.t - found[1][i];
      if (now - t <= MAX_AGE) { count[letter]++; oldest = Math.min(oldest, t); }
    });
    return oldest === Infinity ? null : { ...count, unknown: Math.max(0, s[5] - count.L - count.O - count.H),
      time: new Date(oldest * 60000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) };
  }
  // En Europe, puissance absente = réseau toujours au-dessus de 50 kW (voir tools/build_europe.py)
  const kwText = s => s[6] ? `, jusqu’à ${num(s[6])} kW` : s.europe ? ', plus de 50 kW' : '';
  const plugCount = s => s[5] ? `${s[5]} prise${s[5] > 1 ? 's' : ''}` : 'Nombre de prises non renseigné';
  function availabilityText(s) {
    if (s.europe) return '<span class="free">Disponibilité non suivie hors de France</span>';
    const a = availability(s);
    if (!a) return '<span class="free">État inconnu</span>';
    const rest = [a.O && `${a.O} occupée${a.O > 1 ? 's' : ''}`, a.H && `${a.H} hors service`, a.unknown && `${a.unknown} à l’état inconnu`].filter(Boolean).join(', ');
    return `<span class="free ${a.L ? 'yes' : a.unknown ? '' : 'no'}">${a.L} libre${a.L > 1 ? 's' : ''} sur ${s[5]}</span>${rest ? ` (${rest})` : ''}, relevé à ${a.time}`;
  }

  function details(s) {
    const [lat, lon, brand, name, address, n, kw, types, hours, price, access, free] = s;
    const plugs = types.map((v, i) => v > 0 ? `${v} ${PLUGS[i]}` : v ? PLUGS[i] : '').filter(Boolean).join(', ');
    return `<b>${esc(brand || name || 'Borne de recharge')}</b>
      ${name && name !== brand ? `<br>${esc(name)}` : ''}<br>${esc(address)}
      <br><strong>${plugCount(s)}</strong>${kwText(s)}
      <br>${availabilityText(s)}
      ${plugs ? `<br>${esc(plugs)}` : ''}
      ${hours ? `<br>Horaires : ${esc(hours)}` : ''}${access ? `<br>${esc(access)}` : ''}
      <br>${price ? `Tarif : ${esc(price)}` : free ? 'Gratuit (déclaré)' : 'Tarif non renseigné'}
      <br><a href="https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lon)}" target="_blank" rel="noopener noreferrer">Itinéraire</a>`;
  }

  async function refresh() {
    if (!map) return;
    if (map.getZoom() < MIN_ZOOM) { layer.clearLayers(); $('mapList').innerHTML = ''; return status('Zoomez pour afficher les bornes.'); }
    const b = map.getBounds();
    const [france, europe] = await Promise.all([...SOURCES.map(source => load(source, b).catch(() => null)), loadLive()]);
    if (!france && !europe) return status(navigator.onLine ? 'Données des bornes indisponibles pour le moment.' : 'La carte nécessite une connexion.');
    draw([...france || [], ...europe || []]);
  }

  function draw(all) {
    const select = $('mOp'), keep = select.value;
    const brands = [...new Set(all.map(s => s[2]).filter(Boolean).concat(keep || []))].sort((a, b) => a.localeCompare(b));
    select.innerHTML = option('', 'Tous') + brands.map(v => option(v, v)).join('');
    select.value = keep;
    const min = Number($('mPower').value), plug = $('mPlug').value;
    const from = origin || [map.getCenter().lat, map.getCenter().lng];
    shown = all.filter(s => (s[6] || (s.europe ? 50 : 0)) >= min && (plug === '' || s[7][plug] !== 0) && (!keep || s[2] === keep))
      .map(s => ({ s, km: distance(from, s) })).sort((a, b) => a.km - b.km);
    const open = layer.getLayers().some(m => m.isPopupOpen());
    if (!open) {
      layer.clearLayers();
      shown.slice(0, MAX_MARKERS).forEach(({ s }) => {
        s.marker = L.circleMarker([s[0], s[1]], { radius: 9, color: '#fff', weight: 2, fillColor: colorOf(s[6] || (s.europe ? 50 : 0)), fillOpacity: 1 })
          .bindPopup(details(s), { maxWidth: 260 }).addTo(layer);
      });
    }
    const abroad = shown.some(({ s }) => s.europe);
    const { date } = (SOURCES.find(x => x.index && x.europe === (abroad && shown.every(({ s }) => s.europe))) || SOURCES.find(x => x.index)).index;
    const when = fmt(parse(date), { day: 'numeric', month: 'long' });
    status(`${shown.length} station${shown.length > 1 ? 's' : ''} dans la zone${shown.length > MAX_MARKERS ? ` (les ${MAX_MARKERS} plus proches sur la carte)` : ''}. Données du ${when}.${abroad ? ' Hors de France : 50 kW et plus seulement.' : ''}`);
    $('mapList').innerHTML = shown.slice(0, MAX_LIST).map(({ s, km }, i) => `<li><button type="button" data-i="${i}">
      <b>${esc(s[2] || s[3] || 'Borne')}</b><span>${num(km, km < 10 ? 1 : 0)} km${origin ? '' : ' du centre'}</span>
      <small>${plugCount(s)}${kwText(s)}<br>${availabilityText(s)}<br>${esc(s[4])}</small></button></li>`).join('');
  }

  function locate() {
    if (!navigator.geolocation) return status('Position indisponible : cherchez une ville.');
    status('Recherche de votre position…');
    navigator.geolocation.getCurrentPosition(p => {
      origin = [p.coords.latitude, p.coords.longitude];
      me.clearLayers();
      L.circleMarker(origin, { radius: 8, color: '#0d2461', weight: 4, fillColor: '#7ce53a', fillOpacity: 1 }).bindTooltip('Vous êtes ici').addTo(me);
      map.setView(origin, 14);
    }, () => { status('Position refusée ou indisponible : cherchez une ville.'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  async function search(e) {
    e.preventDefault();
    const q = $('mCity').value.trim();
    if (q.length < 3) return;
    $('mapHits').innerHTML = '';
    try {
      // Règles d'usage : une requête par recherche lancée à la main, jamais pendant la frappe
      // https://operations.osmfoundation.org/policies/nominatim/
      hits = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=fr&countrycodes=${COUNTRIES}&q=${encodeURIComponent(q)}`);
      if (!hits.length) return status('Lieu introuvable.');
      $('mCity').blur();
      show(0);
    } catch (e2) { searchFrance(q); }
  }
  // Secours si OpenStreetMap ne répond pas : service de l'IGN, France seulement
  async function searchFrance(q) {
    try {
      const found = (await getJson(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(q)}`)).features?.[0];
      if (!found) return status('Lieu introuvable en France. La recherche en Europe est indisponible pour le moment.');
      origin = null; me.clearLayers();
      $('mCity').blur();
      map.setView([found.geometry.coordinates[1], found.geometry.coordinates[0]], 14);
      $('mapHits').innerHTML = `<p class="hint">Recherche limitée à la France pour le moment. Lieu trouvé : ${esc(found.properties?.label || '')}</p>`;
    } catch (e) { status('Recherche impossible pour le moment. Déplacez la carte à la main.'); }
  }
  // Affiche un résultat et propose les autres (Valence en Espagne ou dans la Drôme)
  function show(i) {
    origin = null; me.clearLayers();
    map.setView([Number(hits[i].lat), Number(hits[i].lon)], 14);
    const label = h => { const p = h.display_name.split(', '); return [...new Set([p[0], p.length > 3 ? p[p.length - 3 - /\d/.test(p[p.length - 2])] : p[1], p[p.length - 1]])].filter(Boolean).join(', '); };
    const names = hits.map(label);
    $('mapHits').innerHTML = names.map((n, k) => k !== i && names.indexOf(n) === k && n !== names[i] ? `<button type="button" data-h="${k}">${esc(n)}</button>` : '').join('');
  }

  function open() {
    if (map) { map.invalidateSize(); return refresh(); }
    map = L.map('map', { preferCanvas: true }).setView([46.6, 2.4], 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
      attribution: '© contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    me = L.layerGroup().addTo(map);
    map.on('moveend', refresh);
    status('Zoomez pour afficher les bornes.');
    locate();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('view-bornes').hidden) refresh(); });
  document.querySelector('[data-view=bornes]').addEventListener('click', open);
  $('locate').addEventListener('click', locate);
  $('mapSearch').addEventListener('submit', search);
  $('mapHits').addEventListener('click', e => { const h = e.target.closest('[data-h]'); if (h) show(Number(h.dataset.h)); });
  ['mPower', 'mPlug', 'mOp'].forEach(id => $(id).addEventListener('change', () => { map.closePopup(); refresh(); }));
  $('mapList').addEventListener('click', e => {
    const item = e.target.closest('button[data-i]');
    if (!item) return;
    const { s } = shown[item.dataset.i];
    $('map').scrollIntoView({ block: 'center' });
    L.popup({ maxWidth: 260 }).setLatLng([s[0], s[1]]).setContent(details(s)).openOn(map);
  });
})();
