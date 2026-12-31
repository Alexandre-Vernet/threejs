# Rivecourt — plan du projet

Un village cosy multijoueur dans l'esprit d'Animal Crossing, construit sur le village Three.js + Angular existant.
**Un seul village public**, persistant, où tous les joueurs se retrouvent.

> Statut : plan uniquement, aucun développement lancé. Dernière mise à jour : 2026-12-27.

## 1. Vision

- On se connecte avec un pseudo, on arrive dans le village, on retrouve son inventaire, sa maison et ses amis.
- Une boucle de jeu tranquille : pêcher, cueillir, cuisiner, vendre, décorer, aider les habitants, participer aux événements.
- Les autres joueurs sont là en permanence : on se croise, on discute, on se visite, on joue ensemble.
- Aucune pression : pas de combat, pas de classement obligatoire, pas de durée de session imposée.

## 2. Point de départ

Déjà en place : circulation, ~70 habitants animés, commerces, parc, ferme, camping, circuit de course, cathédrale, cinéma,
hôtel, gare, observatoire, grande roue, cycle jour/nuit, météo, pièces et lieux visités, contrôles tactiles, LOD mobile.

Le monde est généré de façon **déterministe** (`core/rng.ts`) : le serveur n'envoie pas la carte. Chaque client la
reconstruit à l'identique ; le serveur ne synchronise que l'état dynamique.

À noter avant de commencer (working tree au 2026-12-27) : `interiors.ts` n'est pas suivi par git, et `world/context.ts`
importe `./quests` et `./events` qui n'existent pas encore. C'est le chantier de la phase 0.

## 3. Décisions d'architecture

| Sujet | Choix | Raison |
| --- | --- | --- |
| Serveur | Node + TypeScript + `ws`, dossier `server/` | Même langage que le client, déploiement Docker simple. |
| Types partagés | Paquet `shared/` (messages, items, recettes) | Client et serveur ne divergent pas. |
| Mouvement des joueurs | Le client est maître ; le serveur vérifie vitesse et limites | Fluide, suffisant pour un jeu cosy. |
| Économie, inventaire, maisons | **Le serveur fait autorité** | Pas de triche, pas de perte de données. |
| Synchronisation | Positions à 10–15 Hz, interpolées côté client | Rendu fluide, faible coût réseau. |
| Horloge et météo | Pilotées par le serveur | Tout le monde voit la même nuit et la même neige. |
| PNJ et circulation | Locaux à chaque client, non synchronisés ; seuls les PNJ de quête sont synchronisés | Évite le plus gros coût réseau. |
| Interest management | Grille spatiale : un client ne reçoit que les joueurs proches | Indispensable avec un village public. |
| Persistance | SQLite (`better-sqlite3`), PostgreSQL si besoin plus tard | Aucun service à gérer au départ. |
| Comptes | **Pseudo uniquement**, pas de création de compte : un jeton aléatoire stocké dans le navigateur identifie le profil | Zéro friction pour rejoindre. |
| Déploiement | Service serveur dans `docker-compose.yml`, `location /ws` dans `nginx.conf` (`Upgrade`/`Connection`), `wss://` via le HTTPS existant | Le nginx actuel ne gère pas les WebSockets. |
| Capacité | **16 joueurs simultanés maximum**, file d'attente au-delà | Décision actée ; garde le réseau et le rendu simples. |
| Langue | Français uniquement (textes en dur, pas de système d'i18n au départ) | Décision actée. |

### Conséquences du choix « un seul village public »

- **Modération dès la phase 1** : filtre de mots, mute, signalement, limites de débit (rate limiting) sur le chat et les actions.
- **Capacité** : 16 joueurs simultanés maximum. Plafond de connexions et file d'attente au-delà. À 16 joueurs, l'interest management reste utile mais n'est pas critique : il sera simple (rayon de visibilité).
- **Identité sans compte** : le profil est lié au jeton du navigateur. Si le jeton est perdu (vidage du navigateur, autre appareil), le profil est inaccessible. Prévoir un « code de récupération » affiché une fois, à noter, pour retrouver son profil ailleurs. Le pseudo est réservé tant que le profil est actif.
- **Monde partagé et persistant** : l'état commun (projets communautaires, objets au sol, récoltes, événements) vit sur le serveur et survit aux redémarrages.
- **Ressources partagées** : la ferme, les arbres fruitiers, les poissons et les fossiles se régénèrent avec le temps pour que tous les joueurs y trouvent leur compte (pas de « premier arrivé, seul servi »).
- **Maisons** : une parcelle par joueur, avec permissions (ouverte, amis, fermée). Prévoir un quota de parcelles et une libération des parcelles inactives.
- **Pseudonymes** : uniques, avec liste de mots interdits.
- **Un seul fuseau de jeu** : saisons et événements sont les mêmes pour tous.

## 4. Fonctionnalités

### 4.1 Multijoueur
- Présence des autres joueurs : nom, avatar interpolé, animations (marche, course, assis, conduite)
- Chat par bulle au-dessus de la tête, avec filtre de mots (sans historique : un nouvel arrivant ne voit que les messages envoyés après lui)
- Émotes (saluer, danser, rire, s'asseoir ensemble)
- Boules de neige entre joueurs
- Liste des joueurs connectés ; amis (visite chez un ami, téléportation vers lui)
- Voiture partagée : un conducteur et jusqu'à trois passagers
- Signalement, mute et blocage d'un joueur

### 4.2 Avatar et personnalisation
- Choix parmi les 12 modèles existants, plus couleurs, chapeaux et accessoires
- Garde-robe : vêtements achetables et à débloquer
- Écran de création du personnage à la première connexion

### 4.3 Économie et inventaire
- Poches de 20 emplacements, extensibles
- Monnaie gérée par le serveur (remplace les pièces locales actuelles)
- Achat et vente dans les commerces existants (boulangerie, épicerie, fleuriste…)
- Banque : dépôt et petit intérêt
- Marché à prix variables : un cours hebdomadaire de la betterave, commun à tous
- Échanges entre joueurs, avec confirmation des deux côtés

### 4.4 Activités quotidiennes
- Pêche à l'étang (poissons selon l'heure, la météo et la saison)
- Cueillette (champignons, fleurs, fruits), récolte à la ferme, jardinage
- Fossiles à déterrer, insectes à attraper
- Cuisine et boulangerie, avec recettes
- Outils (canne, pelle, filet, arrosoir) avec durabilité
- Livraisons en voiture entre commerces

### 4.5 Maison et décoration
- Une maison ou parcelle par joueur (réutilise `interiors.ts`)
- Placement de meubles sur une grille (rotation, empilement), éditeur simple
- Catalogue de meubles : boutiques, déblocages, établi
- Visite chez les amis, avec permissions
- Boîte aux lettres : courrier des PNJ et cadeaux entre joueurs

### 4.6 Village vivant
- Système de quêtes de PNJ (base `quests.ts`), avec des habitants qui se souviennent de toi
- Événements aléatoires (`events.ts`) et saisonniers (Noël, feu d'artifice, fête de la récolte)
- Calendrier et saisons (couleurs des arbres, neige, récoltes)
- **Projet communautaire** : tout le monde contribue pour améliorer le village (pont, fontaine, kiosque)
- Musée : exposition des poissons, insectes et fossiles trouvés, fichier de collection
- Passeport : lieux visités (déjà là), succès et statistiques

### 4.7 Mini-jeux
- Course multijoueur sur le circuit existant, avec chrono et classement
- Foot dans le parc, ballon synchronisé
- Séances de cinéma partagées

### 4.8 Outils et qualité
- Sauvegarde automatique, reprise après coupure
- Outils d'administration : mute, bannissement, annonces, commandes de test
- Mobile : contrôles tactiles existants à adapter (inventaire, éditeur de maison)
- Performance : LOD et batching actuels doivent tenir avec N joueurs affichés
- Journalisation et métriques serveur (connexions, latence, erreurs)

## 5. Feuille de route

Chaque phase a un livrable vérifiable. On ne passe à la suivante qu'une fois la sortie atteinte.

### Phase 0 — Base saine
- [x] Terminer ou isoler `interiors`, `quests` et `events` ; commit propre
- [x] Renommer le projet en **Rivecourt** (`package.json`, README, titre de page, projet Angular) ; image Docker et CI inchangées
- [x] Découper le dépôt : `client/`, `server/`, `shared/` (workspaces npm)
- [x] Mettre en place lint, format et tests de base côté serveur (ESLint, Prettier, `node:test` + `tsx`)

**Sortie :** `npm start` fonctionne, l'arborescence est prête, un commit propre sert de point de départ.

### Phase 1 — Présence en ligne
- [x] Serveur WebSocket minimal, connexion par pseudo, protocole de messages typé (`shared/`)
- [x] Joueurs distants affichés et interpolés (positions, animations)
- [x] Chat par bulle, avec filtre de mots, limites de débit, mute et signalement
- [x] Horloge et météo pilotées par le serveur
- [x] Interest management : rayon de 160 m (une grille spatiale est inutile à 16 joueurs ; à revoir si le plafond monte)
- [x] Plafond de 16 connexions avec file d'attente, reconnexion automatique du client
- [x] Proxy nginx pour `/ws` (`wss://` sur le HTTPS existant) ; image Docker du serveur + CI
- [ ] **Déploiement** : mettre à jour le `docker-compose.yml` sur le serveur (service `threejs-server`, voir le fichier du dépôt), renseigner `ALLOWED_ORIGINS`, puis pousser sur `main`

**Sortie :** deux navigateurs se voient, se parlent et vivent la même heure ; un spam de messages est bloqué.

### Phase 2 — Persistance et économie serveur
- [x] Base SQLite (`node:sqlite`), jeton de session (sans compte), pseudonymes uniques, code de récupération du profil
- [x] Sauvegarde de la position et du profil (à chaque changement d'argent, toutes les 30 s, à la déconnexion)
- [x] Inventaire (20 emplacements, piles de 99) et monnaie côté serveur
- [x] Achat dans les commerces existants (19 articles, 1 pièce) ; la **vente** arrive en phase 3 avec les objets récoltés (pêche, cueillette) : aujourd'hui aucun objet n'a de valeur de revente
- [x] Interface des poches (touche `K`)
- [x] Migration des pièces locales vers l'économie serveur (dépenses, récompenses et pièces dorées passent par le serveur)

**Sortie :** je me déconnecte, je reviens, je retrouve mes objets, mon argent et mon pseudo.

> Limites connues : les quêtes et événements restent calculés par le client ; le serveur ne peut que plafonner les récompenses (règles par source, plafond horaire). Une validation complète des quêtes côté serveur est prévue en phase 3. Les profils inactifs ne sont pas encore purgés (phase 6).

### Phase 3 — Boucle de jeu
- [x] Outils et durabilité (canne à pêche, 20 prises ; d'autres outils viendront avec les insectes et les fossiles)
- [x] Pêche, cueillette, cuisine (la récolte à la ferme et le jardinage restent à faire)
- [x] Régénération des ressources partagées (emplacements de cueillette communs à tous, repousse en 4 à 6 minutes)
- [x] Marché à prix variables (cours du jour, même pour tous)
- [x] Récompenses de quêtes validées par le serveur : montant fixé par une table, versé **une seule fois par profil**, quêtes terminées mémorisées (elles suivent le joueur sur un autre appareil). Limite assumée : le déroulement des étapes reste calculé par le client, un joueur qui triche peut donc réclamer une quête sans la faire, mais au plus une fois chacune (≈ 45 🪙 au total)
- [x] Premières collections (onglet « Collection » : 18 espèces et plats)
- [x] Musée : « galerie des trouvailles » de 32 vitrines partagées par tout le village ; le premier qui offre un spécimen y voit son nom sur le cartel et touche une récompense (3 🪙 minimum, 20 🪙 en tout pour un poisson doré)
- [x] Récolte à la ferme : œufs, lait, choux, tournesols et blé (37 emplacements partagés qui repoussent). Le **jardinage** (semer, arroser, voir pousser) est reporté à la phase 4 : il se fera dans le jardin de la parcelle de chaque joueur
- [x] Insectes (filet) et fossiles (pelle) : 6 insectes qui dépendent de l'heure et de la météo, 5 fossiles ; outils vendus à la quincaillerie (menu à plusieurs articles)

**Sortie :** une session de 20 minutes est agréable, même seul, et les ressources ne se vident pas à plusieurs.

> Phase 3 terminée : 63 emplacements partagés, 3 outils, 7 recettes, 32 vitrines au musée.

### Phase 4 — Maison et décoration
- [x] Parcelles, attribution et libération : les 32 maisons du village sont les parcelles ; on emménage gratuitement dans une maison libre (une par joueur, kit de meubles offert), on la quitte quand on veut (les meubles reviennent dans les poches)
- [x] Éditeur de meubles (mode décoration `F`, grille de 1 m, fantôme vert/rouge, rotation), catalogue de plus de 140 articles en 10 rayons (antiquaire, quincaillerie, fleuriste, librairie, jouets ; éléments muraux et de plafond, onglets par rayon) et établi (aquarium, lampe à lucioles, vase fleuri, vitrine à fossiles à partir des trouvailles)
- [x] Boîte aux lettres devant chaque maison habitée : lettres de 140 caractères avec un cadeau optionnel, une lettre toutes les 30 s, 20 lettres au plus, mots interdits masqués
- [x] Visite et permissions : maison ouverte, réservée à une liste de pseudos, ou fermée ; les visiteurs voient les changements en direct

**Sortie :** je décore ma maison, un ami la visite et voit la même chose.

> Reporté : le **jardinage** (semer, arroser, voir pousser) n'a pas de place dans cette version, car les parcelles sont des maisons du village sans jardin privé. Il pourrait venir avec des pots de plantes dans la maison. Les **échanges** et la **voiture partagée** restent en phase 5. Les profils inactifs ne libèrent pas encore leur maison (phase 6).

### Phase 5 — Vie sociale et événements
- [x] **Une voiture par joueur** (demande en cours de route) : chaque joueur a sa propre voiture, peinte d'une couleur tirée de son pseudo, garée sur une des 16 places du parking public à sa première connexion, puis là où il l'a laissée. Les autres joueurs la voient, elle est solide et gêne la circulation
- [x] **Amis** : demande par pseudo (ou depuis la liste des joueurs), acceptation ou refus, jusqu'à 30 amis, présence en ligne et notification d'arrivée, **téléportation vers un ami** (touche `L`), maison « amis » ouverte aux amis du propriétaire sans les inscrire un par un
- [x] **Émotes** (touche `G`, ou `1` à `5`) : saluer, approuver, refuser, se réjouir, envoyer un cœur ; geste du personnage et icône flottante, visibles des autres joueurs
- [x] **Échanges entre joueurs** : objets et pièces des deux côtés, **double confirmation**, annulée dès qu'une offre change, conditions revérifiées à l'exécution (tout ou rien : objets toujours en poche, place suffisante, solde suffisant), joueurs à 12 m au plus ; les outils ne s'échangent pas
- [x] **Projet communautaire** : le panneau de la place du marché finance deux projets l'un après l'autre grâce aux dons de tous (kiosque à musique 200 🪙, guirlandes lumineuses 300 🪙). Le kiosque s'élève poteau par poteau, les guirlandes s'allument segment par segment ; classement des plus généreux ; état conservé dans la base
- [x] **Voiture partagée** : jusqu'à 3 passagers montent dans la voiture d'un autre joueur (`E`), garée ou en mouvement. Le volant reste au propriétaire ; le serveur attribue les places et vérifie la distance. Le passager suit la voiture (regard libre), son avatar est caché dans la voiture chez les autres, et il descend à côté. Le conducteur peut faire descendre un passager (`X`) ; s'il quitte le village, tout le monde descend
- [x] **Saisons** calées sur le calendrier réel : teinte du feuillage et de l'herbe (seuls les tons verts sont reteintés) et météo saisonnière tirée par le serveur (pas de neige au printemps ni en été)
- [x] **Fêtes du village** toutes les 30 minutes, pour 10 minutes, annoncées 2 minutes avant : concours de pêche (classement, podium à 15/10/5 🪙) et fête de la cueillette au nom saisonnier (+1 🪙 par récolte, 10 au plus). Scores tenus par profil ; prix versés aussi aux joueurs partis entre-temps
- [x] **Football** : ballon simulé par le serveur (rebonds, murs autour du terrain, buts, score Bleus–Rouges, match en 5 buts), frappes validées à 2,4 m, client qui extrapole puis lisse
- [x] **Course entre joueurs** sur le circuit : inscriptions à la tour (30 s, 2 à 8 pilotes), grille, feux, 3 tours suivis par 16 points de contrôle à franchir dans l'ordre, classement en direct, podium récompensé (12/8/4 🪙), abandon possible ; la course solo s'efface pendant ce temps

**Sortie :** une communauté de 5 à 10 personnes a des raisons de revenir chaque jour.

> Phase 5 terminée. Limites assumées :
> - La téléportation ne fonctionne que dehors : les bâtiments sont construits loin de la carte.
> - La progression de course se fonde sur les positions envoyées par le client. Un client modifié pourrait sauter d'un point de contrôle à l'autre, mais il doit les prendre tous, dans l'ordre, et ne gagne qu'une prime plafonnée.
> - Le ballon ne connaît pas les obstacles du parc (seulement les murs autour du terrain).

### Phase 6 — Finition et ouverture
- [x] **Administration et modération** : administrateurs désignés par leur code de récupération (`ADMIN_TOKENS`), commandes dans le chat (`/annonce`, `/muet`, `/expulse`, `/bannit` par profil et adresse, temporaire ou définitif, `/gracie`, `/signalements`, `/va`, `/donne`…). Bannissements et journal de modération conservés dans la base. Plafond de nouveaux profils par heure et par adresse ; maisons libérées après 60 jours d'absence (meubles rendus)
- [x] **Optimisation** : positions envoyées sous forme compacte (protocole 5, trafic divisé par 3,4) ; avatars lointains animés moins souvent (15 puis 6 images/s au-delà de 35 et 80 m) et cachés au-delà de 150 m. Le mode mobile (résolution adaptative, ombres allégées) existait déjà
- [x] **Premiers pas, musique et sons** : liste d'objectifs pour la première visite (marcher, parler, ramasser une pièce, entrer dans une boutique, dire bonjour, ouvrir ses poches), cochée au fil du jeu et rangée une fois terminée ; musique d'ambiance générée (plus calme la nuit, se tait quand la radio joue) ; `M` ouvre le menu du son (curseurs général / effets / pluie et vent / musique et radio, réglages gardés ; pluie plus discrète par défaut)
- [x] **Exploitation** : sauvegardes automatiques de la base (`VACUUM INTO`, rotation), `/health` enrichi (mémoire, retard de la boucle, dernière sauvegarde), `/admin/status` protégé par clé, guide d'exploitation et plan de reprise dans [docs/EXPLOITATION.md](docs/EXPLOITATION.md)
- [x] **Test de charge** à 16 joueurs (`server/scripts/load-test.ts`) : 4,9 Ko/s par joueur, 0,6 Mbit/s au total, boucle stable, 70 Mo de mémoire
- [ ] **Lien public** : déployer sur le serveur avec `ALLOWED_ORIGINS`, `TRUST_PROXY=1`, `ADMIN_TOKENS` et `ADMIN_KEY`, puis partager le lien

**Sortie :** le lien public peut être partagé sans surveillance constante.

### Phase 7 — Qualité, mobile et quartier résidentiel
- [x] **Parité mobile** : boutons 🎒 poches et 👥 joueurs (code de récupération), menu ☰ selon le contexte (émotes, amis, « Décorer ma maison », « Tourner le meuble », « Terminer la décoration », « Mes passagers ») ; en décoration, le bouton ❄️ devient 🛋️ « Poser » (on vise le centre de l'écran) ; « Admin +20 » masqué en ligne
- [x] **Tests dans le navigateur** dans le dépôt (`e2e/`, `npm run e2e`) : village, maisons, vie sociale, carte, téléphone émulé, quartier ; garde-fou de 1500 dessins par image
- [x] **Outillage** : ESLint étendu au client et aux tests, compteur de performance avec `?debug`, nginx avec compression gzip et cache long des fichiers hachés, Angular 20.3
- [x] **Décoration, suite** : plus de 230 articles (canapés, étagères de déco, plantes, cadres et tableaux, appliques, bougies…) ; hauteur des éléments muraux choisie à la pose (regard), étendues verticales du catalogue vérifiées contre les modèles, plafond posable partout (bug de rotation résiduelle corrigé), tableaux et cartes qui affichaient un simple cadre corrigés ; jeter un objet des poches (message `discard`, protocole 8)
- [x] **Commandes en anglais** (`/help`, `/who`, `/tp`, `/give`, `/mute`, `/kick`, `/ban`…), pseudos à espaces sans guillemets, `/help` sans les commandes d'administration pour les joueurs ordinaires
- [x] **Actions du clic** : boule de neige, bulles, confettis, fusée, lanterne céleste, ballon, fleurs (barre `1`–`7`) ; repères 🏠 et 🚗 sur la minimap et la grande carte ; flèches pour choisir l'objet en décoration ; 30 tapis et 10 objets de sol de plus ; passage dégagé jusqu'au commerçant dans toutes les boutiques ; porte du château, scintillements de la cathédrale et de la mairie corrigés
- [x] **Interface mobile épurée et progression synchronisée** : une ligne par objectif en haut à gauche (premiers pas, quête), accès rapides 💬 🎒 👥 à côté de la minimap, discussion entre joystick et boutons, bande de décoration en haut (articles défilants), journal qui défile et se ferme par sa croix ; menu ☰ qui défile avec une barre visible, sans « Météo / Vitesse du temps / +3 heures » en ligne ni klaxon / radio ; les premiers pas, les quêtes en cours (étape, compteurs, objets ramassés) et les lieux visités sont conservés par le serveur (message `progress`, `welcome.progress`, protocole 9) et fusionnés entre appareils ; texte de la quête du musée sans horaires. Suites `13-mobile-hud` et `14-sync`
- [x] **Souris et panneaux** : un panneau qui retient la souris (Tab, K, N, M, L, discussion, boutiques, carte…) la rend au jeu en se fermant (`core/pointer.ts`) : plus de « Cliquez pour jouer » à chaque fois. **Décoration** : déplacer un meuble posé (bouton ou clic droit, message `moveFurniture`, protocole 11), molette pour faire défiler les meubles. **Bibliothèques** redessinées (cadre ouvert, fond en planches, livres variés en un seul maillage instancié). **Château** : bassin resserré, anneau libre de 7 m, quatre bancs sur les côtés. **Supermarché** : toit des chariots sur quatre poteaux. Suites `18-focus`, `19-decor-move`
- [x] **Animalerie et animaux de compagnie** (hamster, poissons, tortue, lapin, perroquet, chat, chien ; 4 au plus ; maison obligatoire ; promenade dans la maison sans traverser les meubles, caresses et jeu), **aperçu 3D des articles avant achat** (fiche dans le menu des boutiques), **suppression de l'établi** (tout s'achète : aquarium, lampe à lucioles, vase, vitrine à fossiles), pied en trop du canapé d'angle supprimé ; message `adopt`, `HomeView.pets`, protocole 10. Suite `17-pets`
- [x] **Route toujours libre** : lance à incendie de la caserne déplacée de la chaussée au trottoir ; collisions en l'air (`bottom`) : les garde-corps et le mobilier du toit-terrasse de l'hôtel ne bloquent plus la porte tambour au rez-de-chaussée. Suite `16-roads`
- [x] **Feu d'artifice du maire à prix fixe** : 5 pièces, jamais le contenu du portefeuille (avant, le maire prenait tout) ; il annonce le prix puis on lui reparle pour confirmer, pas de seconde facture pendant le spectacle, chaque feu un peu plus grand, citoyen d'honneur à 20 pièces offertes. Suite `15-mayor`
- [x] **Boutiques toujours ouvertes** (plus d'horaires) ; façades de supermarché, salle de sport, médiathèque et musée avec une vraie porte
- [x] **Déménager** en une fois (« Déménager ici ») : l'ancien logement est libéré, les meubles reviennent dans les poches, les visiteurs sont reconduits, le kit de bienvenue n'est offert qu'une fois par profil
- [x] **Quartier des Tilleuls** (sud-ouest, entrée par l'avenue sud) : 22 logements gratuits de cinq types, chacun avec sa taille de pièce et son plafond de meubles (appartement 12 × 9 m / 32, maison 14 × 10 / 40, loft 18 × 11 / 50, villa 22 × 14 / 70, château 30 × 20 / 120). Deux résidences, les lofts des Ateliers, quatre villas avec piscine, six maisons, le château avec cour d'honneur, fontaine et parterres ; arbres alignés, lampadaires, gardienne qui explique le quartier. Parcelles 32 à 53 (protocole 6)
- [x] **Menu pause** (Échap, ☰ au téléphone) : partie, réglages (son, sensibilité, minimap, économie d'énergie, plein écran), liste des commandes selon le contexte ; décoration à curseur libre (clic droit glissé pour tourner la vue, Échap pour lâcher / quitter) ; rayon **Cloisons** (murs, passage, verre dépoli, paravents, rideaux, claustra) ; économie rééquilibrée (quêtes ×4 à ×5, cadeau d'accueil, rattrapage des anciens profils) ; **Vendre** au prix d'achat au lieu de jeter (protocole 12) ; T / Y / R inactives en ligne, vol réservé aux administrateurs
- [x] **Tout est commun** : effets du clic et feu d'artifice vus de tous (`fx`), événements du village lancés par le serveur avec une graine commune (`event`), classement du circuit partagé et gardé (`lap` / `laps`, protocole 13) ; **garde-meuble** pour ce qui ne tient pas dans les poches (déménagement, maison libérée après inactivité) ; **visites gratuites** ; **boulevard périphérique** qui relie le bout des avenues et l'allée des Tilleuls ; plus d'herbe à travers les sols construits ni de pluie sous les toits (garage, auvents, stands, quais), détecteurs dans `20-shelter` ; **anti-scintillement** des meubles (`separateFaces`, détecteur dans `07-decor`), présentoir promo au lieu des chariots du supermarché ; habitants à l'apparence de leur sexe, chef de gare face à un guichet abaissé, forain tourné vers les visiteurs, étals de l'église face à la place, deux skateurs sur leurs planches. Suites `23-village-life`, `24-shared`

**Sortie :** tout se fait au doigt comme au clavier, et chacun trouve le logement qui lui plaît, du studio au château.

## 6. Risques

| Risque | Mitigation |
| --- | --- |
| Abus et contenu inapproprié dans un village public | Modération dès la phase 1, pseudonymes filtrés, signalement, bannissement |
| Coût de bande passante avec beaucoup de joueurs | Interest management, fréquence de mise à jour adaptative, messages binaires si besoin |
| Triche sur l'économie | Le serveur valide chaque action (achat, vente, récolte) |
| Perte de données | Sauvegardes régulières de la base, transactions atomiques |
| Ressources partagées épuisées | Régénération, quantités calculées selon le nombre de joueurs |
| Monde qui diverge entre clients | Le monde reste déterministe ; tout état dynamique passe par le serveur |
| Charge GPU/CPU avec beaucoup d'avatars | LOD sur les avatars distants, plafond d'avatars affichés |

## 7. Questions ouvertes

- **Nom du projet : Rivecourt** (décidé le 2026-12-27). Les noms d'image Docker, de dépôt CI et de dossier de déploiement restent `threejs` pour ne pas casser le déploiement actuel.

### Décisions actées

- Un seul village public
- HTTPS déjà disponible, donc `wss://` possible
- 16 joueurs simultanés maximum
- Pas de compte : pseudo uniquement
- Langue : français uniquement
