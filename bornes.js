'use strict';
/* ---------- carte des bornes (base nationale IRVE, préparée chaque semaine) ---------- */
(() => {
  const DATA = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/bornes-data/';
  const LIVE = 'https://raw.githubusercontent.com/StormvinZ/MyRechargeVE/bornes-etat/etat.json';
  const MAX_AGE = 30; // minutes, identique à tools/build_etat.py
  const TILE = 0.2; // identique à tools/build_bornes.py
  const PLUGS = ['Type 2', 'Combo CCS', 'CHAdeMO', 'Prise domestique'];
  const MIN_ZOOM = 11, MAX_MARKERS = 300, MAX_LIST = 20;
  const tiles = new Map();
  let map, layer, me, origin, index, shown = [], live = null, liveAt = 0;

  const status = text => { $('mapInfo').textContent = text; };
  const getJson = async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const tile = key => {
    if (!tiles.has(key)) tiles.set(key, getJson(`${DATA}tuiles/${key}.json`).catch(e => { tiles.delete(key); throw e; }));
    return tiles.get(key);
  };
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
  function availabilityText(s) {
    const a = availability(s);
    if (!a) return '<span class="free">État inconnu</span>';
    const rest = [a.O && `${a.O} occupée${a.O > 1 ? 's' : ''}`, a.H && `${a.H} hors service`, a.unknown && `${a.unknown} à l’état inconnu`].filter(Boolean).join(', ');
    return `<span class="free ${a.L ? 'yes' : a.unknown ? '' : 'no'}">${a.L} libre${a.L > 1 ? 's' : ''} sur ${s[5]}</span>${rest ? ` (${rest})` : ''}, relevé à ${a.time}`;
  }

  function details(s) {
    const [lat, lon, brand, name, address, n, kw, types, hours, price, access, free] = s;
    const plugs = types.map((v, i) => v ? `${v} ${PLUGS[i]}` : '').filter(Boolean).join(', ');
    return `<b>${esc(brand || name || 'Borne de recharge')}</b>
      ${name && name !== brand ? `<br>${esc(name)}` : ''}<br>${esc(address)}
      <br><strong>${n} prise${n > 1 ? 's' : ''}</strong>${kw ? `, jusqu’à ${num(kw)} kW` : ''}
      <br>${availabilityText(s)}
      ${plugs ? `<br>${esc(plugs)}` : ''}
      ${hours ? `<br>Horaires : ${esc(hours)}` : ''}${access ? `<br>${esc(access)}` : ''}
      <br>${price ? `Tarif : ${esc(price)}` : free ? 'Gratuit (déclaré)' : 'Tarif non renseigné'}
      <br><a href="https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lon)}" target="_blank" rel="noopener noreferrer">Itinéraire</a>`;
  }

  async function refresh() {
    if (!map) return;
    if (map.getZoom() < MIN_ZOOM) { layer.clearLayers(); $('mapList').innerHTML = ''; return status('Zoomez pour afficher les bornes.'); }
    const b = map.getBounds(), keys = [];
    try {
      index ||= await getJson(`${DATA}index.json`);
      const known = new Set(index.tiles);
      for (let y = Math.floor(b.getSouth() / TILE); y <= Math.floor(b.getNorth() / TILE); y++)
        for (let x = Math.floor(b.getWest() / TILE); x <= Math.floor(b.getEast() / TILE); x++)
          if (known.has(`${y}_${x}`)) keys.push(`${y}_${x}`);
      const [found] = await Promise.all([Promise.all(keys.map(tile)), loadLive()]);
      const all = found.flat().filter(s => b.contains([s[0], s[1]]));
      draw(all);
    } catch (e) {
      status(navigator.onLine ? 'Données des bornes indisponibles pour le moment.' : 'La carte nécessite une connexion.');
    }
  }

  function draw(all) {
    const select = $('mOp'), keep = select.value;
    const brands = [...new Set(all.map(s => s[2]).filter(Boolean).concat(keep || []))].sort((a, b) => a.localeCompare(b));
    select.innerHTML = option('', 'Tous') + brands.map(v => option(v, v)).join('');
    select.value = keep;
    const min = Number($('mPower').value), plug = $('mPlug').value;
    const from = origin || [map.getCenter().lat, map.getCenter().lng];
    shown = all.filter(s => s[6] >= min && (plug === '' || s[7][plug] > 0) && (!keep || s[2] === keep))
      .map(s => ({ s, km: distance(from, s) })).sort((a, b) => a.km - b.km);
    const open = layer.getLayers().some(m => m.isPopupOpen());
    if (!open) {
      layer.clearLayers();
      shown.slice(0, MAX_MARKERS).forEach(({ s }) => {
        s.marker = L.circleMarker([s[0], s[1]], { radius: 9, color: '#fff', weight: 2, fillColor: colorOf(s[6]), fillOpacity: 1 })
          .bindPopup(details(s), { maxWidth: 260 }).addTo(layer);
      });
    }
    const when = fmt(parse(index.date), { day: 'numeric', month: 'long' });
    status(`${shown.length} station${shown.length > 1 ? 's' : ''} dans la zone${shown.length > MAX_MARKERS ? ` (les ${MAX_MARKERS} plus proches sur la carte)` : ''}. Données du ${when}.`);
    $('mapList').innerHTML = shown.slice(0, MAX_LIST).map(({ s, km }, i) => `<li><button type="button" data-i="${i}">
      <b>${esc(s[2] || s[3] || 'Borne')}</b><span>${num(km, km < 10 ? 1 : 0)} km${origin ? '' : ' du centre'}</span>
      <small>${s[5]} prise${s[5] > 1 ? 's' : ''}${s[6] ? `, jusqu’à ${num(s[6])} kW` : ''}<br>${availabilityText(s)}<br>${esc(s[4])}</small></button></li>`).join('');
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
    try {
      const found = (await getJson(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(q)}`)).features?.[0];
      if (!found) return status('Lieu introuvable.');
      const [lon, lat] = found.geometry.coordinates;
      origin = null; me.clearLayers();
      $('mCity').blur();
      map.setView([lat, lon], 14);
    } catch (e2) { status('Recherche impossible pour le moment.'); }
  }

  function open() {
    if (map) { map.invalidateSize(); return refresh(); }
    map = L.map('map', { preferCanvas: true }).setView([46.6, 2.4], 5);
    L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', { maxZoom: 19,
      attribution: '© <a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN</a>' }).addTo(map);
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
  ['mPower', 'mPlug', 'mOp'].forEach(id => $(id).addEventListener('change', () => { map.closePopup(); refresh(); }));
  $('mapList').addEventListener('click', e => {
    const item = e.target.closest('button[data-i]');
    if (!item) return;
    const { s } = shown[item.dataset.i];
    $('map').scrollIntoView({ block: 'center' });
    L.popup({ maxWidth: 260 }).setLatLng([s[0], s[1]]).setContent(details(s)).openOn(map);
  });
})();
