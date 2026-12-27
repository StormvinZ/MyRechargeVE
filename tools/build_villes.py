#!/usr/bin/env python3
"""Liste des villes d'Europe hors de France pour la recherche hors service extérieur (OpenStreetMap, ODbL).

Usage : python3 build_villes.py villes.txt
Une ligne par ville : noms séparés par « | » (le premier est affiché), latitude, longitude, population, pays.
"""
import json, re, sys, time, unicodedata, urllib.parse, urllib.request

from build_europe import COUNTRIES, SERVERS

LANGS = ('fr', 'en', 'de', 'nl', 'it', 'es')


def plain(text):
    """Même normalisation que plain() dans bornes.js."""
    text = unicodedata.normalize('NFD', text.lower().replace('ß', 'ss').replace('ø', 'o').replace('ł', 'l').replace('æ', 'ae').replace('œ', 'oe'))
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in text if not unicodedata.combining(c))).split())


def fetch(country):
    query = (f'[out:json][timeout:150];area["ISO3166-1"="{country}"]["admin_level"="2"]->.a;'
             'node["place"~"^(city|town)$"]["name"](area.a);out;')
    for attempt in range(6):
        request = urllib.request.Request(SERVERS[attempt % 2], urllib.parse.urlencode({'data': query}).encode(),
                                         {'User-Agent': 'MyRechargeVE (github.com/StormvinZ/MyRechargeVE)'})
        try:
            with urllib.request.urlopen(request, timeout=200) as r:
                data = json.load(r)
            if 'remark' not in data:
                return data['elements']
        except (OSError, ValueError) as e:
            print(country, 'essai', attempt + 1, e, flush=True)
        time.sleep(20 * (attempt + 1))
    sys.exit(f'{country} : données indisponibles.')


def line(e, country):
    t = e['tags']
    names, seen = [], set()
    # « Bruxelles - Brussel » : chaque nom compte séparément
    for value in [t.get('name:fr')] + re.split(r' [-–/] ', t['name']) + [t.get(f'name:{l}') for l in LANGS[1:]]:
        key = plain(value or '')
        if len(key) >= 2 and key not in seen:
            seen.add(key)
            names.append(re.sub(r'[|\t\n]', ' ', value).strip())
    number = re.search(r"\d{1,3}(?:[ .,'\u00a0\u202f]\d{3})+(?!\d)|\d+", t.get('population', ''))
    digits = re.sub(r'\D', '', number[0]) if number else ''
    return names and '\t'.join(('|'.join(names), f"{e['lat']:.4f}", f"{e['lon']:.4f}", digits[:8] or '0', country.lower()))


if __name__ == '__main__':
    lines = []
    for country in COUNTRIES:
        found = [l for l in (line(e, country) for e in fetch(country)) if l]
        print(f'{country} : {len(found)} villes', flush=True)
        lines += found
        time.sleep(3)
    with open(sys.argv[1], 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print('Total :', len(lines))
