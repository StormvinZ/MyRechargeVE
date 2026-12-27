#!/usr/bin/env python3
"""Recense les bornes d'Europe hors de France (22 kW et plus, ou de puissance inconnue), d'après OpenStreetMap (ODbL).

Usage : python3 build_europe.py dossier_de_sortie
"""
import json, os, re, sys, time, urllib.parse, urllib.request

from build_bornes import power, write

COUNTRIES = ('AD AL AT BA BE BG CH CY CZ DE DK EE ES FI FO GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT '
             'NL NO PL PT RO RS SE SI SK SM UA XK').split()
SERVERS = ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter')
MIN_KW = 22
FAST = -50  # puissance non saisie, mais réseau toujours au-dessus de 50 kW ; 0 = inconnue (voir powerOf dans bornes.js)
# Même ordre que TYPES dans build_bornes.py ; -1 = présente, nombre inconnu
SOCKETS = (('type2', 'type2_cable'), ('type2_combo', 'tesla_supercharger_ccs'), ('chademo',), ('typee', 'schuko'))
ACCESS = {'customers': 'Réservé aux clients', 'permissive': '', 'yes': ''}


def fetch(country):
    query = (f'[out:json][timeout:150];area["ISO3166-1"="{country}"]["admin_level"="2"]->.a;'
             'nwr["amenity"="charging_station"](area.a);out center tags;')
    for attempt in range(3):
        request = urllib.request.Request(SERVERS[attempt % 2], urllib.parse.urlencode({'data': query}).encode(),
                                         {'User-Agent': 'MyRechargeVE (github.com/StormvinZ/MyRechargeVE)'})
        try:
            with urllib.request.urlopen(request, timeout=200) as r:
                data = json.load(r)
            if 'remark' not in data:  # « remark » signale une réponse incomplète
                return data['elements']
            print(country, data['remark'][:150], flush=True)
        except (OSError, ValueError) as e:
            print(country, 'essai', attempt + 1, e, flush=True)
        time.sleep(20 * (attempt + 1))
    return None


def output(tags):
    """Puissance la plus élevée déclarée, en kW (0 si inconnue)."""
    best = 0
    for key, value in tags.items():
        if key in ('charging_station:output', 'maxpower') or re.fullmatch(r'socket:[^:]+:output', key):
            for number, unit in re.findall(r'(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)', value):
                kw = power(number)
                if unit.lower() in ('w', 'va'):
                    kw = float(number.replace(',', '.')) / 1000
                elif unit.lower() not in ('', 'kw', 'kva', 'kwh', 'x'):
                    continue
                best = max(best, kw if unit.lower() != 'x' else 0)  # « 2 x 150 kW »
    return best if best <= 1000 else 0


def always_fast(tags):
    """Réseaux toujours au-dessus de 50 kW, même quand la puissance n'est pas saisie."""
    names = ' '.join(tags.get(k, '') for k in ('brand', 'network', 'operator')).casefold()
    return any(count(tags.get(k)) for k in ('socket:tesla_supercharger', 'socket:tesla_supercharger_ccs')) or \
        any(n in names for n in ('ionity', 'fastned', 'tesla supercharger'))


def for_bikes(tags):
    """Recharge de vélos ou trottinettes, sans rien qui indique une voiture."""
    bikes = any(tags.get(k) in ('yes', 'designated') for k in ('bicycle', 'electric_bicycle', 'scooter', 'kick_scooter', 'small_electric_vehicle'))
    cars = tags.get('motorcar') in ('yes', 'designated') or any(
        count(tags.get(f'socket:{n}')) for n in ('type2', 'type2_cable', 'type2_combo', 'chademo', 'type1', 'type3c', 'tesla_supercharger', 'tesla_supercharger_ccs'))
    return bikes and not cars


def count(value):
    if value in (None, '', 'no', '0'):
        return 0
    return int(value) if value.isdigit() and int(value) < 500 else -1


def build(elements):
    stations = {}
    for e in elements:
        t, pos = e.get('tags', {}), e.get('center') or e
        if t.get('access') in ('private', 'no') or t.get('motorcar') == 'no' or 'lat' not in pos:
            continue
        kw = output(t)
        if 0 < kw < MIN_KW or for_bikes(t):
            continue
        if not kw and always_fast(t):
            kw = FAST
        brand = (t.get('brand') or t.get('network') or t.get('operator') or '').strip()
        types = []
        for names in SOCKETS:
            values = [count(t.get(f'socket:{n}')) for n in names]
            types.append(sum(v for v in values if v > 0) or min(values))
        # Sans capacité déclarée : le connecteur le plus nombreux donne le minimum de places
        n = max(0, count(t.get('capacity'))) or max(0, *types)
        street = ' '.join(filter(None, (t.get('addr:housenumber'), t.get('addr:street'))))
        city = ' '.join(filter(None, (t.get('addr:postcode'), t.get('addr:city'))))
        # Les bornes voisines d'un même réseau forment une station
        key = (round(pos['lat'], 3), round(pos['lon'], 3), brand.casefold()) if brand else (e['type'], e['id'])
        s = stations.setdefault(key, {
            'pos': (pos['lat'], pos['lon']), 'brand': brand[:60], 'name': (t.get('name') or '').strip()[:80], 'address': '',
            'n': 0, 'kw': 0, 'types': [0] * 4, 'hours': '', 'price': '', 'access': '', 'free': 0, 'ids': []})
        s['n'] += n
        s['kw'] = max(s['kw'], kw, key=lambda v: 50 if v == FAST else v)
        s['types'] = [a + b if a > 0 and b > 0 else max(a, b) if max(a, b) > 0 else min(a, b) for a, b in zip(s['types'], types)]
        s['address'] = s['address'] or ', '.join(filter(None, (street, city)))
        s['hours'] = s['hours'] or (t.get('opening_hours') or '')[:80]
        s['price'] = s['price'] or (t.get('charge') or '')[:160]
        s['access'] = s['access'] or ACCESS.get(t.get('access'), '')
        s['free'] |= t.get('fee') == 'no'
    return stations


if __name__ == '__main__':
    everything, todo, missing = {}, COUNTRIES, []
    for turn in range(2):  # second passage pour les pays sans réponse
        missing = []
        for country in todo:
            found = fetch(country)
            if found is None:
                missing.append(country)
                continue
            kept = build(found)
            tags = [e.get('tags', {}) for e in found]
            unknown = sum(not output(t) for t in tags)
            fast = sum(not output(t) and not always_fast(t) and any(count(t.get(f'socket:{n}')) for n in ('type2_combo', 'chademo')) for t in tags)
            print(f'{country} : {len(found)} sites, {unknown} sans puissance (dont {fast} en CCS ou CHAdeMO), {len(kept)} stations retenues', flush=True)
            everything.update(kept)
            time.sleep(3)
        todo = missing
    print('Pays sans réponse :', missing or 'aucun')
    if len(missing) > 2:
        sys.exit('Trop de pays manquants : publication annulée.')
    index = write(everything, sys.argv[1])
    os.remove(os.path.join(sys.argv[1], 'prises.json'))
    with open(os.path.join(sys.argv[1], 'LICENCE.txt'), 'w', encoding='utf-8') as f:
        f.write('Données © les contributeurs d’OpenStreetMap, sous licence ODbL (https://www.openstreetmap.org/copyright).\n')
    print(f"Total : {index['stations']} stations, {len(index['tiles'])} tuiles")
    if len(index['tiles']) > 15000:  # Cloudflare Pages : 20 000 fichiers au plus, France et application comprises
        sys.exit('Trop de tuiles pour Cloudflare : publication annulée.')
    if index['stations'] < 30000:
        sys.exit('Trop peu de stations : publication annulée.')
