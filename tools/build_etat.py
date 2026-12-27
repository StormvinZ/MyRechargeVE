#!/usr/bin/env python3
"""Rattache les états temps réel (IRVE dynamique) aux stations.

Usage : python3 build_etat.py dynamique.csv prises.json etat.json
Sortie : {"t": minute du relevé, "s": {station: ["LOH", [âges en minutes]]}}
L = libre, O = occupée ou réservée, H = hors service. Les états de plus de 30 minutes sont écartés.
"""
import collections, csv, json, sys, time
from datetime import datetime, timezone

MAX_AGE = 30  # minutes, à garder identique dans bornes.js


def minute(text):
    try:
        d = datetime.fromisoformat(text.strip().replace('Z', '+00:00'))
    except ValueError:
        return None
    # Sans fuseau, l'heure est ambiguë : on ne s'y fie pas
    return int(d.timestamp() // 60) if d.tzinfo else None


def letter(row):
    state = (row.get('etat_pdc') or '').strip()
    use = (row.get('occupation_pdc') or '').strip()
    if state == 'hors_service':
        return 'H'
    return {'libre': 'L', 'occupe': 'O', 'reserve': 'O'}.get(use)


def build(rows, stations, now):
    latest, stats = {}, collections.Counter()
    for row in rows:
        stats['lignes'] += 1
        stats[f"etat={row.get('etat_pdc')} occupation={row.get('occupation_pdc')}"] += 1
        t, pdc = minute(row.get('horodatage') or ''), (row.get('id_pdc_itinerance') or '').strip()
        if t is None:
            stats['horodatage inutilisable'] += 1
        elif t > now + 5:
            stats['horodatage futur'] += 1
        elif pdc not in latest or t > latest[pdc][0]:
            latest[pdc] = (t, letter(row))
    out = {}
    for ids in stations:
        known = [(latest[i][1], max(0, now - latest[i][0])) for i in ids if i in latest]
        stats['prises rattachées'] += len(known)
        known = [(l, age) for l, age in known if l and age <= MAX_AGE]
        if known:
            out[ids[0]] = [''.join(l for l, _ in known), [age for _, age in known]]
            stats['prises récentes'] += len(known)
    stats['stations récentes'] = len(out)
    for limit in (5, 15, 30, 60, 1440, 10080):
        stats[f'âge <= {limit} min'] = sum(now - t <= limit for t, _ in latest.values())
    return {'t': now, 's': out}, stats


if __name__ == '__main__':
    with open(sys.argv[2], encoding='utf-8') as f:
        stations = json.load(f)
    with open(sys.argv[1], newline='', encoding='utf-8-sig') as f:
        result, stats = build(csv.DictReader(f), stations, int(time.time() // 60))
    for k, v in stats.most_common():
        print(f'{v:>8}  {k}')
    if not stats['lignes']:
        sys.exit('Fichier vide : publication annulée.')
    with open(sys.argv[3], 'w', encoding='utf-8') as f:
        json.dump(result, f, separators=(',', ':'))
