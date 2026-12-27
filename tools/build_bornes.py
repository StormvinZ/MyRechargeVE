#!/usr/bin/env python3
"""Regroupe la base nationale IRVE par station et la découpe en petites tuiles JSON.

Usage : python3 build_bornes.py base.csv dossier_de_sortie
"""
import csv, json, math, os, sys
from datetime import date

TILE = 0.2  # degrés, à garder identique dans bornes.js
TYPES = ('prise_type_2', 'prise_type_combo_ccs', 'prise_type_chademo', 'prise_type_ef')


def yes(v):
    return str(v).strip().lower() in ('true', '1', 'oui')


def coords(row):
    """Latitude et longitude, ou None si la ligne n'a pas de position exploitable."""
    try:
        lon, lat = row.get('consolidated_longitude'), row.get('consolidated_latitude')
        if not lon or not lat:
            lon, lat = json.loads(row['coordonneesXY'])
        lon, lat = float(lon), float(lat)
    except (KeyError, ValueError, TypeError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (abs(lat) < 1 and abs(lon) < 1):
        return None
    return lat, lon


def power(v):
    try:
        kw = float(str(v).replace(',', '.'))
    except ValueError:
        return 0
    if kw > 1000:  # certains producteurs déclarent des watts
        kw /= 1000
    return kw if 0 < kw <= 1000 else 0


def build(rows):
    stations, seen = {}, set()
    for n, row in enumerate(rows):
        pos = coords(row)
        if not pos:
            continue
        brand = (row.get('nom_enseigne') or row.get('nom_operateur') or '').strip()
        # une station = un même emplacement et une même enseigne
        key = (round(pos[0], 4), round(pos[1], 4), brand.casefold())
        pdc = (row.get('id_pdc_itinerance') or '').strip()
        if not pdc.upper().startswith('FR') and not (len(pdc) > 8 and pdc[:2].isalpha()):
            pdc = f'ligne{n}'  # « Non concerné » et assimilés : pas de disponibilité possible
        if pdc in seen:
            continue
        seen.add(pdc)
        s = stations.setdefault(key, {
            'pos': pos, 'brand': brand, 'name': (row.get('nom_station') or '').strip(),
            'address': (row.get('adresse_station') or '').strip(), 'n': 0, 'kw': 0, 'types': [0] * 4,
            'hours': (row.get('horaires') or '').strip(), 'price': '', 'access': (row.get('condition_acces') or '').strip(), 'free': 0, 'ids': []})
        if not pdc.startswith('ligne'):
            s['ids'].append(pdc)
        s['n'] += 1
        s['kw'] = max(s['kw'], power(row.get('puissance_nominale')))
        for i, column in enumerate(TYPES):
            s['types'][i] += yes(row.get(column))
        s['price'] = s['price'] or (row.get('tarification') or '').strip()[:160]
        s['free'] |= yes(row.get('gratuit'))
    return stations


def write(stations, out):
    tiles = {}
    for s in stations.values():
        lat, lon = s['pos']
        tiles.setdefault(f'{math.floor(lat / TILE)}_{math.floor(lon / TILE)}', []).append(
            [round(lat, 5), round(lon, 5), s['brand'], s['name'], s['address'], s['n'], round(s['kw'], 1),
             s['types'], s['hours'], s['price'], s['access'], int(s['free']),
             s['ids'][0] if s['ids'] else ''])
    os.makedirs(os.path.join(out, 'tuiles'), exist_ok=True)
    for key, items in tiles.items():
        with open(os.path.join(out, 'tuiles', f'{key}.json'), 'w', encoding='utf-8') as f:
            json.dump(items, f, ensure_ascii=False, separators=(',', ':'))
    # Prises de chaque station, pour rattacher les états relevés par build_etat.py
    with open(os.path.join(out, 'prises.json'), 'w', encoding='utf-8') as f:
        json.dump([s['ids'] for s in stations.values() if s['ids']], f, separators=(',', ':'))
    index = {'date': date.today().isoformat(), 'stations': len(stations),
             'points': sum(s['n'] for s in stations.values()), 'tiles': sorted(tiles)}
    with open(os.path.join(out, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, separators=(',', ':'))
    return index


if __name__ == '__main__':
    csv.field_size_limit(10 ** 7)
    with open(sys.argv[1], newline='', encoding='utf-8-sig') as f:
        index = write(build(csv.DictReader(f)), sys.argv[2])
    print(f"{index['points']} points de charge, {index['stations']} stations, {len(index['tiles'])} tuiles")
    # Garde-fou : ne pas publier un fichier source tronqué ou vide
    if index['points'] < int(os.environ.get('MIN_POINTS', '50000')):
        sys.exit('Trop peu de points de charge : publication annulée.')
