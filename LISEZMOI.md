# MyRechargeVE : mise en route

> Onglet « Bornes » : les données sont préparées chaque lundi par GitHub Actions (`.github/workflows/bornes.yml`) dans la branche `bornes-data`. La disponibilité est relevée toutes les 15 minutes environ (`etat.yml`, branche `bornes-etat`). Le reste de l'Europe (22 kW et plus ou puissance inconnue, OpenStreetMap, licence ODbL) est recensé chaque mois (`europe.yml`, branche `bornes-europe`). `etat.yml` relance ces recensements s'ils ont pris du retard. Fond de carte : OpenFreeMap. Recherche : `villes.txt` (OpenStreetMap, à refaire avec `villes.yml` si besoin) et service de géocodage de l'IGN pour la France. Pour les actualiser à la main : onglet **Actions > Données des bornes > Run workflow**.

Comptez une dizaine de minutes, de préférence sur un ordinateur.

## 1. Relier le classeur Google Sheets

1. Ouvrez un classeur Google Sheets, puis **Extensions > Apps Script**.
2. Remplacez tout le contenu de `Code.gs` par celui du fichier `apps-script/Code.gs`.
3. Remplacez `CHANGEZ-MOI` par un code secret long (20 caractères ou plus), puis enregistrez.
4. **Déployer > Nouveau déploiement > Application Web**
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
5. Autorisez le script, puis copiez l'adresse qui finit par `/exec`.

« Tout le monde » est nécessaire pour que l'application puisse appeler le script. Le code secret
protège vos données : ne le partagez pas et ne publiez pas votre `Code.gs`.

## 2. Mettre l'application en ligne (HTTPS obligatoire pour une PWA)

Au choix, avec le contenu du dossier `recharge-ve` :

- **Netlify** : déposez le dossier sur https://app.netlify.com/drop et créez un compte pour conserver le site.
- **GitHub Pages** : envoyez les fichiers dans un dépôt, puis Settings > Pages > Deploy from a branch.

## 3. Installer sur le téléphone

- Android (Chrome) : menu ⋮ > **Installer l'application** ou **Ajouter à l'écran d'accueil**.
- iPhone (Safari) : bouton Partager > **Sur l'écran d'accueil**.

Ouvrez l'application installée > **Réglages** : collez l'adresse `/exec`, saisissez le code secret,
choisissez votre fournisseur et votre offre d’électricité et enregistrez. Le bouton en haut doit afficher « Classeur à jour ».

## Si la synchronisation ne marche pas

Ouvrez l'adresse `/exec` dans un navigateur en navigation privée.

- Une page de connexion Google : l'accès du déploiement n'est pas « Tout le monde ».
- « Script introuvable » ou erreur sur doGet : publiez une **nouvelle version** du déploiement.
- « Script en ligne. » : les lignes suivantes indiquent ce qui manque.

## Bon à savoir

- Réglages > Exporter en JSON sauvegarde recharges, tarifs, adresse et code secret. Ne partagez pas ce fichier.
- Réglages > Exporter en CSV enregistre les recharges seules, avec les colonnes du classeur, pour Excel ou LibreOffice. « Restaurer depuis un fichier » relit les deux formats ; un CSV ajoute ou modifie des recharges, sans jamais en supprimer.
- `reseaux.js` : liste qui réunit les variantes d'un même opérateur sur la carte.

- Maison : le tarif dépend de l’offre choisie dans les réglages (et, selon l’offre, de l’heure de début et de la couleur Tempo).
- Les tarifs réglementés EDF sont vérifiés chaque semaine et après chaque 1er février et 1er août auprès des données de la CRE. Les offres de marché sont à contrôler sur votre contrat (liste dans `tarifs.js`).
- Une recharge à cheval sur les deux plages est comptée au tarif de l'heure de début : corrigez le total si besoin.

- Sans réseau, les saisies restent sur le téléphone et partent à la reconnexion (à l'ouverture de l'application).
- Le classeur fait foi : une ligne ajoutée ou corrigée à la main apparaît dans l'application.
- Colonnes : A Date, B kWh, C €/kWh, D Chargeur, E Coût total, F ID, G Heure de début, H Couleur Tempo, I Opérateur (F à I sont ajoutées par le script).
- Après une modification du script : **Déployer > Gérer les déploiements > Modifier > Nouvelle version**.

## Publier une nouvelle version

Dans `version.js`, changez `VERSION` et décrivez les nouveautés en tête de `CHANGES`. Reportez le même numéro dans les `?v=` de `index.html`. Les utilisateurs voient alors un bandeau « Mettre à jour », puis la fenêtre des nouveautés.

## Hébergement

Adresse publique : https://myrechargeve.pages.dev (Cloudflare Pages). `cloudflare.yml` publie à chaque envoi sur `main` et après chaque recensement des bornes, avec les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`. L'ancienne adresse GitHub Pages affiche un message de déménagement.
