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
vérifiez les tarifs Tempo et ceux des bornes et enregistrez. Le bouton en haut doit afficher « Classeur à jour ».

## Si la synchronisation ne marche pas

Ouvrez l'adresse `/exec` dans un navigateur en navigation privée.

- Une page de connexion Google : l'accès du déploiement n'est pas « Tout le monde ».
- « Script introuvable » ou erreur sur doGet : publiez une **nouvelle version** du déploiement.
- « Script en ligne. » : les lignes suivantes indiquent ce qui manque.

## Bon à savoir

- Réglages > Exporter en JSON sauvegarde recharges, tarifs, adresse et code secret. Ne partagez pas ce fichier.

- Maison : le tarif vient de l'heure de début (heures pleines de 6 h à 22 h) et de la couleur Tempo. Avant 6 h, choisissez la couleur de la veille.
- Une recharge à cheval sur les deux plages est comptée au tarif de l'heure de début : corrigez le total si besoin.

- Sans réseau, les saisies restent sur le téléphone et partent à la reconnexion (à l'ouverture de l'application).
- Le classeur fait foi : une ligne ajoutée ou corrigée à la main apparaît dans l'application.
- Colonnes : A Date, B kWh, C €/kWh, D Chargeur, E Coût total, F ID, G Heure de début, H Couleur Tempo, I Opérateur (F à I sont ajoutées par le script).
- Après une modification du script : **Déployer > Gérer les déploiements > Modifier > Nouvelle version**.
