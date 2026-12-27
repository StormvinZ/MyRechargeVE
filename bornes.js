'use strict';
/* ---------- carte des bornes (France et bornes rapides d'Europe) ---------- */
(() => {
  const BASE = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/';
  // France : base nationale IRVE, chaque semaine. Reste de l'Europe : 22 kW et plus ou puissance inconnue, OpenStreetMap, chaque mois.
  // Sur Cloudflare, ces données sont publiées avec l'application (cloudflare.yml) ; l'ancienne adresse GitHub les lit dans les branches.
  const GITHUB = location.hostname.endsWith('.github.io');
  const SOURCES = [{ url: GITHUB ? `${BASE}bornes-data/` : 'bornes/france/', europe: false }, { url: GITHUB ? `${BASE}bornes-europe/` : 'bornes/europe/', europe: true }];
  const LIVE = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/bornes-etat/etat.json';
  const MAX_AGE = 30; // minutes, identique à tools/build_etat.py
  const TILE = 0.2; // identique à tools/build_bornes.py
  const PLUGS = ['Type 2', 'Combo CCS', 'CHAdeMO', 'Prise domestique'];
  const MIN_ZOOM = 11, MAX_MARKERS = 300, UNKNOWN_ZOOM = 14, MAX_UNKNOWN = 50, MAX_LIST = 20;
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
    if (!tiles.has(url)) tiles.set(url, getJson(url).then(list => { list.forEach(s => {
      s.europe = source.europe;
      s.op = networkOf(s[2]);
      if (!s.op.key && networkOf(s[3]).big) s.op = networkOf(s[3]); // enseigne absente, mais citée dans le nom
    }); return list; })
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
  const COLORS = [[100, '#a21caf'], [50, '#e8710a'], [22, '#0a9f6b'], [.1, '#0b6fe0'], [0, '#5f6b7a']]; // mêmes teintes dans la légende d'index.html
  // Prise Type 2 (méplat en haut, broches) traversée par un éclair ; un peu plus grande à partir de 100 kW
  // Puissance inconnue : « ? » à la place de l'éclair, icône plus petite
  const ICONS = COLORS.map(([min, color]) => {
    const size = min >= 100 ? 36 : min ? 31 : 26;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.8" fill="${color}" stroke="#fff" stroke-width="2.2"/>`
      + '<path d="M10.9 7.6h14.2a12.2 12.2 0 1 1-14.2 0z" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/>'
      + (min ? '<g fill="#fff"><circle cx="12.6" cy="12" r="1.5"/><circle cx="23.4" cy="12" r="1.5"/><circle cx="10.6" cy="18.4" r="1.8"/><circle cx="25.4" cy="18.4" r="1.8"/><circle cx="13" cy="24.8" r="1.8"/><circle cx="23" cy="24.8" r="1.8"/><path d="M20.4 9 13 19.2h4.2l-1.6 8.6 7.4-10.6h-4.3z"/></g></svg>'
        : '<path d="M13.6 14.6a4.4 4.4 0 1 1 6.7 3.7c-1.5 1-2.3 1.7-2.3 3.4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="18" cy="26" r="1.9" fill="#fff"/></svg>');
    return [min, L.icon({ iconUrl: `data:image/svg+xml,${encodeURIComponent(svg)}`, iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2] })];
  });
  const iconOf = kw => ICONS.find(([min]) => kw >= min)[1];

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
  // Négatif : non saisie, mais réseau toujours au-dessus de 50 kW ; 0 : inconnue (voir tools/build_europe.py)
  const powerOf = s => Math.abs(s[6]);
  const kwText = s => s[6] > 0 ? `, ${num(s[6])} kW maximum` : s[6] ? ', plus de 50 kW' : ', puissance inconnue';
  // Places = voitures en charge en même temps ; une place peut proposer plusieurs connecteurs
  const plugCount = s => s[5] ? `${s[5]} place${s[5] > 1 ? 's' : ''} de charge` : 'Nombre de places non renseigné';
  function availabilityText(s) {
    if (s.europe) return '<span class="free">Disponibilité non suivie hors de France</span>';
    const a = availability(s);
    if (!a) return '<span class="free">État inconnu</span>';
    const rest = [a.O && `${a.O} occupée${a.O > 1 ? 's' : ''}`, a.H && `${a.H} hors service`, a.unknown && `${a.unknown} à l’état inconnu`].filter(Boolean).join(', ');
    return `<span class="free ${a.L ? 'yes' : a.unknown ? '' : 'no'}">${a.L} libre${a.L > 1 ? 's' : ''} sur ${s[5]}</span>${rest ? ` (${rest})` : ''}, relevé à ${a.time}`;
  }

  const titleOf = s => s.op.label || s[3] || 'Borne de recharge';
  function details(s) {
    const [lat, lon, brand, name, address, n, kw, types, hours, price, access, free] = s;
    const plugs = types.map((v, i) => v > 0 ? `${v} ${PLUGS[i]}` : v ? PLUGS[i] : '').filter(Boolean).join(', ');
    const title = titleOf(s), more = [name, brand].find(v => v && plain(v) !== plain(title));
    return `<b>${esc(title)}</b>
      ${more ? `<br>${esc(more)}` : ''}${address ? `<br>${esc(address)}` : ''}
      <br><strong>${plugCount(s)}</strong>${kwText(s)}
      <br>${availabilityText(s)}
      ${plugs ? `<br>Connecteurs : ${esc(plugs)}` : ''}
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
    const groups = new Map(); // clé → nom le plus courant et nombre de stations
    all.forEach(({ op }) => {
      if (!op.key) return;
      const g = groups.get(op.key) || groups.set(op.key, { big: op.big, names: new Map() }).get(op.key);
      g.names.set(op.label, (g.names.get(op.label) || 0) + 1);
    });
    if (keep && !groups.has(keep)) groups.set(keep, { big: keep[0] === '+', names: new Map([[select.selectedOptions[0].textContent, 0]]) });
    const options = big => {
      const list = [...groups].filter(([, g]) => g.big === big).map(([key, g]) => [key, [...g.names].sort((a, b) => b[1] - a[1])[0][0]]).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
      return list.length ? `<optgroup label="${big ? 'Grands réseaux' : 'Autres'}">${list.map(([key, label]) => option(key, label)).join('')}</optgroup>` : '';
    };
    select.innerHTML = option('', 'Tous') + options(true) + options(false);
    select.value = keep;
    const min = Number($('mPower').value), plug = $('mPlug').value;
    const from = origin || [map.getCenter().lat, map.getCenter().lng];
    shown = all.filter(s => powerOf(s) >= min && (plug === '' || s[7][plug] !== 0) && (!keep || s.op.key === keep))
      .map(s => ({ s, km: distance(from, s) })).sort((a, b) => a.km - b.km);
    // De loin, trop de stations de puissance inconnue cacheraient les autres
    const unknown = shown.filter(({ s }) => !s[6]).length;
    const hidden = map.getZoom() < UNKNOWN_ZOOM && unknown > MAX_UNKNOWN ? unknown : 0;
    if (hidden) shown = shown.filter(({ s }) => s[6]);
    const open = layer.getLayers().some(m => m.isPopupOpen());
    if (!open) {
      layer.clearLayers();
      [...shown].sort((a, b) => !a.s[6] - !b.s[6]).slice(0, MAX_MARKERS).forEach(({ s }) => {
        s.marker = L.marker([s[0], s[1]], { icon: iconOf(powerOf(s)), alt: titleOf(s), keyboard: false, riseOnHover: true, zIndexOffset: s[6] ? 1000 : 0 })
          .bindPopup(details(s), { maxWidth: 260 }).addTo(layer);
      });
    }
    const abroad = shown.some(({ s }) => s.europe);
    const { date } = (SOURCES.find(x => x.index && x.europe === (abroad && shown.every(({ s }) => s.europe))) || SOURCES.find(x => x.index)).index;
    const when = fmt(parse(date), { day: 'numeric', month: 'long' });
    status(`${shown.length} station${shown.length > 1 ? 's' : ''} dans la zone${shown.length > MAX_MARKERS ? ` (${MAX_MARKERS} sur la carte)` : ''}. Données du ${when}.${abroad ? ' Hors de France : 22 kW et plus, ou puissance inconnue.' : ''}${hidden ? ` Zoomez pour voir ${hidden} stations de puissance inconnue.` : ''}`);
    $('mapList').innerHTML = shown.slice(0, MAX_LIST).map(({ s, km }, i) => `<li><button type="button" data-i="${i}">
      <b>${esc(titleOf(s))}</b><span>${num(km, km < 10 ? 1 : 0)} km${origin ? '' : ' du centre'}</span>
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

  /* recherche : villes d'Europe dans l'application (villes.txt), adresses françaises auprès de l'IGN */
  const ADDRESS = /\d|\b(rue|avenue|boulevard|place|quai|chemin|route|allee|impasse|square|cours|zone|aire)\b/;
  const countryNames = new Intl.DisplayNames(['fr'], { type: 'region' });
  let cities;
  function loadCities() {
    cities ||= fetch(`villes.txt?v=${VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(text => text.split('\n').map(row => {
      const [names, lat, lon, population, country] = row.split('\t');
      return { names: names.split('|'), keys: names.split('|').map(plain), lat: Number(lat), lon: Number(lon), population: Number(population), country };
    })).catch(e => { cities = null; throw e; });
    return cities;
  }
  // rang : 0 = même nom, 1 = début du nom, 2 = autre ; à rang égal, la plus grande ville d'abord
  async function searchAbroad(key) {
    const list = await loadCities();
    let only = '';
    for (const c of new Set(list.map(x => x.country))) {
      const name = plain(countryNames.of(c.toUpperCase()));
      if (key.endsWith(` ${name}`)) { only = c; key = key.slice(0, -name.length - 1); }
    }
    return list.filter(c => !only || c.country === only).map(c => {
      const rank = c.keys.includes(key) ? 0 : c.keys.some(k => k.startsWith(`${key} `)) ? 1 : 9;
      return { rank: only ? rank - 1 : rank, weight: c.population, label: `${c.names[0]}, ${countryNames.of(c.country.toUpperCase())}`, lat: c.lat, lon: c.lon, zoom: 12 };
    }).filter(r => r.rank < 2);
  }
  async function searchFrance(q, key) {
    const { features = [] } = await getJson(`https://data.geopf.fr/geocodage/search?limit=5&q=${encodeURIComponent(q)}`);
    return features.map(({ properties: p, geometry: { coordinates: [lon, lat] } }, i) => {
      const town = p.type === 'municipality' && !ADDRESS.test(key), name = plain(p.name || '');
      const rank = town && name === key ? 0 : town && name.startsWith(`${key} `) ? 1 : 2;
      return { rank, weight: rank < 2 ? (p.population || 0) * 20 : 1 - i / 10, // priorité aux villes françaises
        label: p.type === 'municipality' ? `${p.label}, ${(p.context || '').split(', ')[1] || 'France'}` : p.label, lat, lon, zoom: 14 };
    });
  }
  async function search(e) {
    e.preventDefault();
    const q = $('mCity').value.trim(), key = plain(q);
    if (key.length < 2) return;
    $('mapHits').innerHTML = '';
    status('Recherche…');
    const [france, abroad] = await Promise.all([searchFrance(q, key), ADDRESS.test(key) ? [] : searchAbroad(key)].map(p => Promise.resolve(p).catch(() => null)));
    const all = [...france || [], ...abroad || []].sort((a, b) => a.rank - b.rank || b.weight - a.weight);
    if (!all.length) return status(france && abroad ? 'Lieu introuvable. À l’étranger, cherchez une ville plutôt qu’une adresse.' : 'Recherche impossible pour le moment. Déplacez la carte à la main.');
    // Rues et lieux-dits homonymes : seulement si aucune ville ne correspond
    hits = all.filter((r, i) => (r.rank < 2 || all[0].rank === 2) && all.findIndex(x => x.label === r.label) === i).slice(0, 5);
    $('mCity').blur();
    show(0);
  }
  // Affiche un résultat et propose les autres (Valence dans la Drôme ou en Espagne)
  function show(i) {
    origin = null; me.clearLayers();
    map.setView([hits[i].lat, hits[i].lon], hits[i].zoom);
    $('mapHits').innerHTML = hits.map((h, k) => k === i ? '' : `<button type="button" data-h="${k}">${esc(h.label)}</button>`).join('');
  }

  /* fond de carte : OpenFreeMap (vectoriel) ; OpenStreetMap en secours si l'appareil ou le service ne suit pas */
  const script = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); });
  async function baseMap() {
    try {
      if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL');
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="vendor/maplibre/maplibre-gl.css">');
      const [style] = await Promise.all([getJson('https://tiles.openfreemap.org/styles/liberty'), script('vendor/maplibre/maplibre-gl.js')]);
      await script('vendor/maplibre/leaflet-maplibre-gl.js');
      style.layers.forEach(l => { // noms en français quand ils existent
        if (JSON.stringify(l.layout?.['text-field'] || '').includes('name:latin')) l.layout['text-field'] = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
      });
      L.maplibreGL({ style, attributionControl: false }).addTo(map);
      map.attributionControl.addAttribution('<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');
    } catch (e) {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
        attribution: '© contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
    }
  }

  function open() {
    if (map) { map.invalidateSize(); return refresh(); }
    map = L.map('map', { preferCanvas: true, maxZoom: 19, minZoom: 4 }).setView([46.6, 2.4], 5);
    baseMap();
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
