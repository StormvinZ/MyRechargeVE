// À chaque publication : changer VERSION, ajouter une entrée en tête de CHANGES
// et reporter le numéro dans les « ?v= » de index.html.
const VERSION = '1.6.1';
const CHANGES = [
  { version: '1.6.1', date: '2026-12-27', items: ['Réglages : l’aide du classeur Google Sheets présente aussi la sauvegarde CSV, pour ceux qui n’ont pas de compte Google.'] },
  { version: '1.6.0', date: '2026-12-27', items: [
    'Réglages : export et restauration en CSV, pour un tableur, sans compte Google.',
    'Carte des bornes : les variantes d’un même opérateur sont réunies sous un seul nom.',
  ] },
  { version: '1.5.3', date: '2026-12-27', items: ['Carte des bornes : les stations dont la puissance n’est pas déclarée apparaissent en gris, avec un « ? ». Dans les grandes villes, zoomez pour les voir.'] },
  { version: '1.5.1', date: '2026-12-27', items: ['Bornes en Europe : ajout des stations de 22 à 50 kW.', 'Fiche des stations : puissance maximale plus claire, nombre de places (voitures en même temps) distingué des connecteurs.'] },
  { version: '1.5.0', date: '2026-12-27', items: ['Carte des bornes : nouvelles icônes en forme de prise, et une couleur pourpre pour les stations de 100 kW et plus.'] },
  { version: '1.4.2', date: '2026-12-27', items: ['Classeur Google Sheets : avec le nouveau script, l’onglet se crée tout seul et peut être renommé. Rien à changer si votre synchronisation fonctionne.'] },
  { version: '1.4.0', date: '2026-12-27', items: ['Nouvelle adresse : myrechargeve.pages.dev. Depuis l’ancienne, exportez vos recharges puis restaurez-les dans la nouvelle.'] },
  { version: '1.3.0', date: '2026-12-27', items: [
    'Onglet « Bornes » : nouvelle carte, plus nette, avec les noms en français.',
    'Recherche : les villes d’Europe, et les adresses en France. En cas d’homonymes, choisissez la bonne ville sous la recherche.',
  ] },
  { version: '1.2.1', date: '2026-12-27', items: [
    'Onglet « Bornes » : les bornes de 50 kW et plus du reste de l’Europe s’ajoutent à celles de France. Leur disponibilité n’est pas suivie.',
    'La carte et la recherche de ville ou d’adresse utilisent OpenStreetMap et couvrent toute l’Europe.',
    'Historique : un bouton « Ajouter » reste visible en haut de la page.',
  ] },
  { version: '1.1.1', date: '2026-12-27', items: ['Onglet « Bornes » : la carte est maintenant celle de l’IGN (Plan IGN).'] },
  { version: '1.1.0', date: '2026-12-27', items: [
    'L’onglet « Bilan » devient « Synthèse ». Le bouton « Ajouter une recharge » se trouve maintenant dans la tuile bleue.',
    'Nouvel onglet « Bornes » : carte des bornes autour de vous, nombre de prises et disponibilité quand l’opérateur la publie.',
    'Historique : filtres toujours visibles et filtre par mois.',
    'Réglages : choix de la puissance souscrite.',
    'L’application signale les mises à jour et peut s’installer sur l’écran d’accueil.',
  ] },
];
