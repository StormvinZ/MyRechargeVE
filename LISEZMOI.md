# Mes recharges : mise en route

Comptez une dizaine de minutes, de préférence sur un ordinateur.

## 1. Relier le classeur Google Sheets

1. Ouvrez le classeur « COUT & RECHARGE VE », puis **Extensions > Apps Script**.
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
indiquez vos tarifs habituels et enregistrez. Le bouton en haut doit afficher « Classeur à jour ».

## Bon à savoir

- Sans réseau, les saisies restent sur le téléphone et partent à la reconnexion (à l'ouverture de l'application).
- Le classeur fait foi : une ligne ajoutée ou corrigée à la main apparaît dans l'application.
- Colonnes : A Date, B kWh, C €/kWh, D Chargeur, E Coût total, F ID (ajoutée par le script, ne pas modifier).
- Après une modification du script : **Déployer > Gérer les déploiements > Modifier > Nouvelle version**.
