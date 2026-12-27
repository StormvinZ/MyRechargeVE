'use strict';
/* Réunit les variantes d'un même opérateur : « Totalenergies », « Total Energies », « TotalEnergies Charge Rapide »… */
const plain = t => t.toLowerCase().replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
  .normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();

// [nom affiché, motif testé sur le nom simplifié par plain()]. Le premier qui convient l'emporte.
const NETWORKS = [
  ['50five', /^50 ?five\b/], ['Aldi', /^aldi\b/], ['Allego', /^allego\b/], ['Aral pulse', /^aral\b/], ['Atlante', /^atlante\b/], ['Auchan', /^auchan\b/],
  ['Avia', /^avia\b/], ['Be Charge', /^be ?charge\b/], ['Belib’', /^belib\b/], ['Blue Corner', /^blue ?corner\b/], ['Bouygues', /^bouygues\b/],
  ['BP Pulse', /^bp( ?pulse)?\b/], ['Bump', /^bump\b/], ['Carrefour', /^carrefour\b/], ['ChargePoint', /^charge ?point\b/], ['Circle K', /^circle ?k\b/],
  ['MObiVE', /\bmobive\b/], ['Citeos', /^(cpo )?citeos\b/], ['Clever', /^clever\b/], ['Decathlon', /^decathlon\b/], ['Driveco', /^driveco\b/],
  ['E-Totem', /\be ?totem\b/], ['E.Leclerc', /^(e )?leclerc\b/], ['E.ON', /^e ?on( (drive|energie|charging)\b|$)/], ['Easy Charge', /^easy ?charge\b/], ['eborn', /\beborn\b/],
  ['EDP', /^edp\b/], ['Effia', /^effia\b/], ['Electra', /^electra\b/], ['Electric 55 Charging', /^electric ?55\b/], ['EnBW', /^enbw\b/], ['Endesa', /^endesa\b/],
  ['Enel X', /^enel\b/], ['EnergyDrive', /^ener(gy|gi|y) ?drive\b/], ['Engie', /^(engie|vianeo)\b/], ['Eranovum', /^eranovum\b/], ['EVBox', /^ev ?box\b/],
  ['evpass', /^evpass\b/], ['EVzen', /^ev ?zen\b/], ['EWE Go', /^ewe( go)?\b/], ['Fastned', /^fastned\b/], ['Freshmile', /^freshmile\b/], ['Galp', /^galp\b/],
  ['GreenWay', /^greenway\b/], ['Gridserve', /^gridserve\b/], ['Iberdrola', /^iberdrola\b/], ['IECharge', /^ie ?charge\b/], ['IKEA', /^ikea\b/],
  ['Indigo', /\bindigo\b/], ['InstaVolt', /^insta ?volt\b/], ['Ionity', /^ionity\b/], ['Izivia', /^izivia\b/], ['Leroy Merlin', /^leroy ?merlin\b/],
  ['Les Mousquetaires', /\bmousquetaires\b|^intermarche\b/], ['Lidl', /^lidl\b/], ['Load Stations', /^load ?stations?\b/], ['Lumi’in', /^lumi ?in\b/],
  ['Mer', /^mer( (germany|solutions|charging|connect)\b|$)/], ['Métropolis', /^metropolis\b/], ['Modulo', /^modulo\b/], ['Norauto', /^norauto\b/],
  ['Park & Charge', /^park ?(and )?charge\b/], ['Pass Pass Électrique', /^pass ?pass\b/], ['Plenitude', /^plenitude\b/], ['Pod Point', /^pod ?point\b/], ['Powerdot', /^power ?dot\b/], ['Q-Park', /^q ?park\b/],
  ['Qovoltis', /^qovoltis\b/], ['Qwello', /^qwello\b/], ['R3', /^r3\b/], ['Repsol', /^repsol\b/], ['Révéo', /^reveo\b/], ['Shell Recharge', /^shell\b/],
  ['SMATRICS', /^smatrics\b/], ['Sorégies', /^soregies\b/], ['Sowatt', /^sowatt\b/], ['SPIE', /^spie\b/], ['Stations-e', /^stations? ?e\b/], ['Swisscharge', /^swisscharge\b/],
  ['Système U', /^(systeme|super|hyper) u\b/], ['Tesla', /^tesla\b/], ['Tohmo', /^tohmo\b/], ['TotalEnergies', /^total( ?energies?)?\b/],
  ['ubitricity', /^ubitricity\b/], ['Vattenfall', /^vattenfall\b/], ['Virta', /^virta\b/], ['WAAT', /^waat\b/], ['YES55', /^(yes ?55|fr y55)\b/],
  ['Ze-Watt', /\bze ?watt\b/], ['ZEborne', /^ze ?borne\b/], ['Zunder', /^zunder\b/],
];
const LEGAL = / (france|sas|sasu|sa|sarl|gmbh|ag|kg|co|bv|nv|ltd|limited|inc|srl|spa|kft|ab|as|oy|sl|s l|s a|s p a|b v)$/;

const networkCache = new Map();
/** { key, label, big } : clé de regroupement, nom affiché, grand réseau ou non. Un numéro seul n'est pas un nom. */
function networkOf(name) {
  if (!networkCache.has(name)) {
    let key = plain(name);
    const found = NETWORKS.find(([, test]) => test.test(key));
    if (!found) for (let last; last !== key;) { last = key; key = key.replace(LEGAL, ''); }
    const named = /[a-z]/.test(key) || (name && !/^[\d\s.*-]*$/.test(name)); // « 1523 » : non ; « Вода » : oui
    networkCache.set(name, found ? { key: `+${found[0]}`, label: found[0], big: true } : { key: named ? key.replace(/ /g, '') || name : '', label: named ? name : '', big: false });
  }
  return networkCache.get(name);
}
