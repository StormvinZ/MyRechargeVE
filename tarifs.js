// Offres d'électricité : prix TTC du kWh en euros, compteur 6 kVA.
// « high » = prix à partir de 9 kVA, quand il diffère (option Base au tarif réglementé).
// Relevé le 26/12/2026. « since » = date de la grille relevée.
// Les offres « cre » sont aussi vérifiées en ligne dans les données officielles de la CRE.
const CATALOG_CHECKED = '2026-12-26';
const CATALOG = [
  { id: 'edf-base', supplier: 'EDF', name: 'Tarif Bleu, option Base', option: 'base', cre: 'c13d05e5-9e55-4d03-bf7e-042a2ade7e49', since: '2026-08-01', prices: { P: .2001 }, high: { P: .1985 } },
  { id: 'edf-hphc', supplier: 'EDF', name: 'Tarif Bleu, heures pleines / creuses', option: 'hphc', cre: 'f7303b3a-93c7-4242-813d-84919034c416', since: '2026-08-01', prices: { HC: .1589, HP: .2142 } },
  { id: 'edf-tempo', supplier: 'EDF', name: 'Tarif Bleu, Tempo', option: 'tempo', cre: '0c3d1d36-c412-4620-8566-e5cbb4fa2b5a', since: '2026-08-01', prices: { BleuHC: .1356, BleuHP: .1654, BlancHC: .1536, BlancHP: .1921, RougeHC: .1615, RougeHP: .7295 } },
  { id: 'edf-zen-base', supplier: 'EDF', name: 'Zen Online, Base', option: 'base', since: '2026-08-01', prices: { P: .1925 } },
  { id: 'edf-zen-hphc', supplier: 'EDF', name: 'Zen Online, heures creuses', option: 'hphc', since: '2026-08-01', prices: { HC: .1531, HP: .2059 } },
  { id: 'engie-car', supplier: 'Engie', name: 'Elec’Car 1 an', option: 'hphc', since: '2026-12-10', prices: { HC: .1433, HP: .2498 } },
  { id: 'engie-ref', supplier: 'Engie', name: 'Elec Référence 3 ans, heures creuses', option: 'hphc', since: '2026-12-22', prices: { HC: .2139, HP: .2663 } },
  { id: 'total-eco-base', supplier: 'TotalEnergies', name: 'Heures Eco, Base', option: 'base', since: '2026-12-01', prices: { P: .2001 } },
  { id: 'total-eco-hphc', supplier: 'TotalEnergies', name: 'Heures Eco, heures creuses', option: 'hphc', since: '2026-12-01', prices: { HC: .1589, HP: .2142 } },
  { id: 'total-charge', supplier: 'TotalEnergies', name: 'Charge’Heures', option: 'hsc', since: '2026-12-07', prices: { HSC: .1335, HC: .1576, HP: .2302 } },
  { id: 'octopus-base', supplier: 'Octopus Energy', name: 'Eco-fixe, Base', option: 'base', since: '2026-12-01', prices: { P: .2065 } },
  { id: 'octopus-hphc', supplier: 'Octopus Energy', name: 'Eco-fixe, heures creuses', option: 'hphc', since: '2026-12-01', prices: { HC: .1638, HP: .2213 } },
  { id: 'autre-base', supplier: 'Autre fournisseur', name: 'Prix unique (saisie manuelle)', option: 'base', since: '2026-08-01', prices: { P: 0 } },
  { id: 'autre-hphc', supplier: 'Autre fournisseur', name: 'Heures pleines / creuses (saisie manuelle)', option: 'hphc', since: '2026-08-01', prices: { HC: 0, HP: 0 } }
];
