// À chaque publication : changer VERSION, ajouter une entrée en tête de CHANGES
// et reporter le numéro dans les « ?v= » de index.html.
const VERSION = '1.1.1';
const CHANGES = [
  { version: '1.1.1', date: '2026-12-27', items: ['Onglet « Bornes » : la carte est maintenant celle de l’IGN (Plan IGN).'] },
  { version: '1.1.0', date: '2026-12-27', items: [
    'L’onglet « Bilan » devient « Synthèse ». Le bouton « Ajouter une recharge » se trouve maintenant dans la tuile bleue.',
    'Nouvel onglet « Bornes » : carte des bornes autour de vous, nombre de prises et disponibilité quand l’opérateur la publie.',
    'Historique : filtres toujours visibles et filtre par mois.',
    'Réglages : choix de la puissance souscrite.',
    'L’application signale les mises à jour et peut s’installer sur l’écran d’accueil.',
  ] },
];
