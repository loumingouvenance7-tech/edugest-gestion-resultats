# EduGest — gestion académique

Application web locale pour gérer les étudiants, enseignants, classes, matières, évaluations et résultats. L’interface est en français, responsive et installable comme application web progressive. Les écrans de gestion utilisent l’API et la base MySQL.

## Prérequis

- Node.js 20.19+ ou 22.12+ et npm
- MySQL 8+ (ou MariaDB compatible)
- Les dépendances du projet (`npm install` à la racine et dans `server` si `node_modules` n’existe pas)

## Démarrage local

Pour lancer l’interface et l’API ensemble sous Windows, démarrez MySQL dans XAMPP puis double-cliquez sur **Démarrer EduGest.bat**. Depuis un terminal à la racine, `npm start` lance également les deux services. Ouvrez `http://127.0.0.1:5173` et gardez le terminal ouvert. Si le port 5173 est déjà utilisé par un ancien lancement de Vite, fermez ce lancement avec Ctrl+C avant de recommencer.

Le lanceur indique si MySQL répond et si les tables attendues sont présentes. Vérifiez que `DB_NAME` dans `server/.env` correspond à la base voulue. Le script SQL fourni crée une base nommée `edugest`. Si votre base existante porte un autre nom, examinez le script et sauvegardez vos données avant toute modification ou import.

Pour initialiser les tables dans la base configurée, exécutez `npm run init-db` depuis `server`. Les tables existantes sont conservées. Pour créer le premier compte, double-cliquez sur **Créer le compte administrateur.bat** ou exécutez `npm run create-admin` depuis `server`. Choisissez le mot de passe dans le terminal et conservez-le dans un gestionnaire de mots de passe.

1. Copier `server/.env.example` vers `server/.env`, puis renseigner les paramètres MySQL. Ce fichier contient des secrets et ne doit jamais être ajouté à Git.
2. Importer `server/schema.sql` dans une instance MySQL neuve. Le script crée la base `edugest`; vérifiez les bases existantes et faites une sauvegarde avant tout import dans une instance qui contient déjà des données.
3. Dans un terminal, depuis `server`, exécuter `npm run create-admin`. Le mot de passe est saisi sans affichage et le script refuse de créer un deuxième administrateur.
4. Démarrer l’API avec `npm run dev` depuis `server`.
5. Dans un second terminal, à la racine du projet, exécuter `npm run dev` et ouvrir `http://127.0.0.1:5173`.

La première connexion se fait avec l’e-mail et le mot de passe administrateur définis à l’étape 3. L’administrateur crée ensuite classes, matières, enseignants et affectations avant la saisie des évaluations. Les comptes enseignants et étudiants reçoivent un mot de passe provisoire à transmettre par un canal sûr; ils le remplacent à leur première connexion.

## Barème et notes

Le barème de notation se règle dans **Paramètres**. Il reste vide à l’installation afin de ne pas supposer une règle officielle. Chaque évaluation définit son propre maximum et son poids; chaque matière conserve son coefficient. Une note peut être notée, absente ou dispensée. Les résultats publiés sont verrouillés; une réouverture exige un administrateur et est journalisée.

Dans **Paramètres**, activez aussi la moyenne pondérée et choisissez comment traiter les absences. Les dispenses sont exclues du calcul. **Relevés & moyennes** affiche les résultats publiés par classe et période, avec le détail par matière et une version imprimable. Les relevés sont recalculés avec les coefficients actuels et ne constituent pas des archives figées.

## Sécurité et limites

- Sessions dans un cookie `HttpOnly`, contrôle des rôles, hachage bcrypt, limitation des tentatives de connexion et journal des actions.
- Le mode local utilise HTTP sur `127.0.0.1`. Pour tout accès depuis un réseau ou Internet, configurez TLS/HTTPS, des sauvegardes chiffrées, des comptes MySQL à privilèges limités et une politique de conservation adaptée.
- Le limiteur de tentatives est en mémoire et convient à une seule instance locale; une installation multi-instance doit le remplacer par un stockage partagé.
- Les données des élèves sont sensibles : limitez les accès, évitez les exports non chiffrés et définissez les règles de conservation avec l’établissement.
- Le service worker met en cache uniquement l’interface statique; les appels `/api` et les informations de compte ne sont jamais mis en cache.

## Vérifications

À la racine : `npm run build` et `npm run lint`. Dans `server` : `node --check server.js` et `node --check db.js`.

## Catalogue congolais par cycle

Le catalogue 2026-2027 distingue petite enfance, préscolaire, primaire, collège, lycée et université. Dans **Matières**, choisissez le cycle puis la classe pour consulter ou modifier son programme. Les chapitres sont associés au couple classe–matière. La publication est volontaire. Dans **Classes & années**, les coefficients se règlent par matière de classe au collège et au lycée. Les autres cycles utilisent des poids égaux pour les matières dans le calcul des relevés.

Les coefficients scolaires enregistrés sont des propositions pédagogiques à faire valider par l’établissement. Les listes de séries techniques sont indicatives et peuvent dépendre des établissements. Les unités universitaires proposées sont associées aux filières et aux niveaux, avec des parcours recensés à l’UMNG. Leur répartition annuelle reste à vérifier auprès des facultés. Les 446 propositions de chapitres sont des brouillons, sans publication automatique. La conformité intégrale aux programmes ministériels en vigueur n’a pas été établie.

Références consultées
- Journal officiel de la République du Congo, 8 septembre 2022, approbation de programmes révisés en français, mathématiques et sciences pour certaines classes https://sgg.cg/JO/2022/congo-jo-2022-36.pdf
- Journal officiel, 4 juillet 2013, séries et épreuves techniques historiques https://www.sgg.cg/JO/2013/congo-jo-2013-27.pdf
- Université Marien Ngouabi, offres de formation, document historique https://umng.cg/sites/default/files/Les%20offres%20de%20formation%20a%CC%80%20l%27UMNG.pdf

Pour compléter les brouillons, utilisez les guides pédagogiques ministériels et les maquettes universitaires approuvées. Le catalogue peut être adapté dans l’interface d’administration. La commande `npm run seed-congo` depuis `server` initialise les données de référence pour 2026-2027. Sauvegardez la base avant de la relancer sur une installation utilisée.
## Bulletins, suivi pédagogique et inscriptions

- **Établissements** permet de renseigner le nom, les coordonnées, la devise et le logo de chaque école. Affectez ensuite les classes à l’établissement. L’établissement initial est un nom provisoire à remplacer.
- **Bulletins & relevés** permet de sélectionner un cycle, une classe, une période et éventuellement une matière. L’aperçu affiche le logo de l’école et propose une impression A4 ou un enregistrement PDF via le navigateur. Les résultats proviennent des évaluations publiées. Les moyennes sont recalculées selon les coefficients et les paramètres de notation actuels.
- **Suivi pédagogique** permet aux enseignants de déclarer et mettre à jour les séances et leur avancement. L’administration dispose du suivi par classe et matière, ainsi que des activités récemment journalisées. Le suivi reflète les actions enregistrées dans EduGest.
- **Inscriptions & paiements** permet d’enregistrer les inscriptions, les frais, les versements partiels, leur mode et le mois concerné. Les listes et récapitulatifs se filtrent par cycle, classe et mois. Les annulations de versements conservent leur motif. Les paiements sont des écritures de suivi, sans encaissement bancaire ou mobile intégré.

Les tables sont initialisées par `npm run init-management` depuis `server` sur une installation existante. Sauvegardez la base avant toute migration. Les nouvelles tables sont également incluses dans `server/schema.sql`.
## Démarrage sur un hébergeur

Le projet dispose d’un Dockerfile et de la commande `npm run start:hosted`. Cette commande sert l’interface compilée et l’API sous une même adresse. Elle utilise le port fourni par l’hébergeur et une instance MySQL configurée pour l’application.

La construction du conteneur exécute la compilation de l’interface. Pour un lancement sans conteneur, exécutez `npm ci --include=dev`, `npm ci --prefix server --omit=dev`, `npm run build -- --configLoader runner`, puis `npm run start:hosted`.

Initialisez une base MySQL dédiée avant utilisation avec les scripts décrits plus haut. Le démarrage hébergé ne copie aucune base locale. L’application actuelle ne garantit pas la séparation des données entre écoles. Réservez cette version à une démonstration sans données réelles tant que cette séparation n’a pas été validée.

GitHub Pages héberge uniquement le catalogue de présentation du dossier `docs`. L’application de gestion nécessite un hébergeur exécutant Node.js et MySQL.