# Rivecourt — village cosy en Three.js + Angular

Un village low-poly explorable à la première personne : circulation qui respecte les priorités, habitants animés,
commerces, place de Noël, parc, ferme, camping… le tout avec cycle jour/nuit et météo.
Le village est **multijoueur** : un seul village public, 16 joueurs maximum, sans compte (un simple pseudo). La feuille de route est dans [PLAN.md](PLAN.md).

Le dépôt est un monorepo npm (workspaces) :

| Dossier | Contenu |
| --- | --- |
| `client/` | l'application Angular + Three.js (le village) |
| `server/` | le serveur Node/TypeScript : WebSocket `/ws`, chat, horloge et météo communes |
| `shared/` | types et constantes partagés entre le client et le serveur |

```bash
npm install          # installe les trois workspaces
npm start            # client : http://localhost:4200
npm run server       # serveur : http://localhost:3001/health (le client le joint via le proxy de `ng serve`)
npm run test:server  # tests du serveur et de shared (node:test) : la suite de référence
npm run e2e          # tests dans un vrai navigateur, PC et téléphone émulé (client lancé ; voir e2e/README.md)
npm run lint         # ESLint (shared, server, client, e2e)
npm run format:check # Prettier (shared, server, e2e)
npm run typecheck    # vérification des types des trois workspaces
npm run build        # build de production dans client/dist/rivecourt/browser
```

`npm test` lance les tests Karma du client, qui attendent un navigateur interactif : préférez `npm run test:server`
et `npm run e2e`. Les consignes de travail (tests, plateformes, performance) sont dans [CLAUDE.md](CLAUDE.md).

## Jouer en ligne

Au chargement, un écran demande un **pseudo** et un personnage ; « Explorer seul » lance le village hors ligne (c'est aussi ce qui se passe si le serveur est injoignable ; `?offline` dans l'URL saute l'écran).
En ligne, le temps et la météo sont communs à tous (les touches `T` `Y` `R` sont désactivées), les autres joueurs apparaissent avec leur pseudo, et :

| Touche | Action |
| --- | --- |
| `Entrée` | écrire dans le chat (`Entrée` envoie, `Échap` annule) ; les messages apparaissent aussi en bulle au-dessus du joueur. Le chat n'a **pas d'historique** : à votre arrivée, vous ne voyez que les messages envoyés ensuite |
| `Tab` | liste des joueurs : masquer (🔇) ou signaler (🚩) quelqu'un ; affiche aussi votre **code de récupération** |
| `K` | affaires : poches (toucher un objet pour le jeter, après confirmation), collection des espèces découvertes, cours du jour |
| `L` | liste d'amis : demandes, présence, **rejoindre un ami** (🚶), proposer un échange (🔄) |
| `G` | émotes : saluer, approuver, refuser, se réjouir, envoyer un cœur (puis `1` à `5`, ou un clic) |
| `F` | mode décoration (dans son propre logement) : clic pour poser un meuble, `R` pour le tourner, `←` `→` pour changer d'objet et `↑` `↓` de rayon |
| `X` | au volant avec des passagers : les faire descendre |

Sur téléphone, les mêmes actions passent par les boutons 💬 (chat), 🎒 (poches), 👥 (joueurs) et le menu ☰ (voir
« Sur téléphone et tablette »).

### Argent et poches

* **Pièces (🪙)** : le compteur en haut à gauche. On en gagne en rendant service (récompenses de quêtes), en vendant
  ses trouvailles, aux fêtes, aux courses, en donnant au musée, et en ramassant les **pièces dorées** cachées dans le
  village (37, une pièce chacune, une seule fois par profil). On les dépense dans les boutiques (meubles, outils), en
  dons aux projets du village, ou en les offrant lors d'un échange. Le solde n'est jamais négatif : le serveur vérifie
  chaque achat et plafonne les gains par source et par heure.
* **Poches** (`K`, ou 🎒 sur téléphone) : 20 emplacements, jusqu'à 99 objets identiques par emplacement. Les outils
  (canne à pêche, filet, pelle) s'usent : leur nombre d'utilisations restantes est affiché. Les onglets « Collection »
  (espèces découvertes) et « Cours du jour » (prix de revente du jour) sont au même endroit.
* Tout est conservé dans le profil, côté serveur (voir plus bas).

### Activités

En ligne, le village a une vraie boucle de jeu. Le serveur décide de tout (délais, prises, repousse, prix) :

* **Pêche** à l'étang du parc : on reçoit une canne neuve (20 prises, une neuve coûte 4 🪙 à la quincaillerie). Face à l'eau, `E` lance la ligne ; quand ça mord (❗), il faut ferrer avec `E` dans la seconde et demie. Les poissons dépendent de l'heure et de la météo (anguilles la nuit, brochets sous la pluie, poisson doré plus fréquent sous la neige).
* **Cueillette** : 26 emplacements de fleurs, fruits et champignons (parc et camping). Ils sont **partagés** : une fois cueillis, ils sont vides pour tout le monde jusqu'à ce qu'ils repoussent (4 à 6 minutes).
* **Ferme** : œufs (cour des poules), lait (enclos des vaches), choux, tournesols et blé (champs), à ramasser à mains nues.
* **Insectes** (filet) : papillons, abeilles et coccinelles le jour, escargots sous la pluie, lucioles et scarabées la nuit. **Fossiles** (pelle) : à déterrer sur le terrain vague au sud-ouest. Le filet et la pelle s'achètent à la quincaillerie (3 🪙, 15 utilisations) ; l'animalerie rachète les insectes, l'antiquaire les fossiles.
* **Cuisine** à la marmite du feu de camp : brochettes, compote, friture, bouquet sauvage, omelette, soupe au chou, galette (un plat vaut plus que ses ingrédients).
* **Vente** : poissonnerie et sushi (poissons), épicerie (fruits, champignons), fleuriste (fleurs), salon de thé et crêperie (plats). Le cours change chaque jour (de ×0,7 à ×1,5), le même pour tous ; il est affiché dans l'onglet « Cours du jour » (`K`).
* **Collection** : chaque nouvelle espèce trouvée ou plat cuisiné entre dans l'onglet « Collection ».
* **Musée** : sa galerie des trouvailles compte 32 vitrines (poissons, insectes, cueillette, fossiles, plats), **une par espèce pour tout le village**. En face d'une vitrine vide, `E` offre le spécimen que vous avez en poche : il est exposé pour tous avec votre nom sur le cartel, et vous touchez une récompense. Un message annonce chaque don à tous les joueurs.

### Vie sociale

* **Votre voiture** : chaque joueur a la sienne, peinte d'une couleur propre à son pseudo. Elle est garée sur le parking public au sud-ouest du village à la première connexion, puis là où vous la laissez. Les autres la voient et la contournent.
* **Voiture partagée** : près de la voiture d'un autre joueur (garée ou au volant), `E` pour monter comme passager (3 places). Vous suivez ses trajets avec une **caméra à la 3e personne** (la souris la fait tourner autour de la voiture), et `E` vous fait descendre à côté de la voiture. Le conducteur est prévenu à chaque montée et peut faire descendre un passager (`X`) ; s'il quitte le village, ses passagers descendent.
* **Amis** : demandez quelqu'un en ami par pseudo (`L`) ou depuis la liste des joueurs (`Tab`, 🤝). Quand l'autre accepte, vous voyez s'il est en ligne, vous pouvez le **rejoindre** d'un clic (si vous êtes tous les deux dehors) et il peut entrer chez vous si votre maison est réglée sur « amis ».
* **Échanges** : 🔄 dans la liste des joueurs ou d'amis (à moins de 12 m). Chacun choisit des objets et des pièces ; modifier son offre annule les confirmations ; l'échange n'a lieu que si **les deux** confirment, et rien ne bouge si une poche est pleine ou si un objet a disparu.
* **Projets du village** : le panneau à l'ouest de la place du marché (`E`) permet de donner des pièces. Quand le kiosque à musique (200 🪙), puis les guirlandes lumineuses (300 🪙), sont financés par tous, ils apparaissent sur la place pour tout le monde. Les dons sont définitifs et conservés avec le reste du village.

### Saisons, fêtes et mini-jeux

* **Saisons** : elles suivent le calendrier réel (hiver de décembre à février, etc.). Le feuillage et l'herbe changent de teinte (fleuri au printemps, doré en automne, givré en hiver) et la météo suit la saison : neige surtout en hiver, jamais au printemps ni en été.
* **Fêtes du village** : toutes les 30 minutes (à l'heure pile et à la demie), pour 10 minutes, en alternance. Le **concours de pêche** classe les pêcheurs de l'étang et récompense le podium (15, 10 et 5 🪙). La **fête de la cueillette**, renommée selon la saison (fête des fleurs, des fruits, des récoltes, marché d'hiver), rapporte une pièce par récolte, jusqu'à 10 🪙. Un panneau en haut de l'écran donne le temps restant et le classement, et la fête est annoncée deux minutes avant.
* **Football** : le ballon du terrain du parc est le même pour tous les joueurs (le serveur le simule). On frappe en marchant dessus, avec `E`, ou même en voiture. Les buts sont comptés (🔵 Bleus contre 🔴 Rouges) et un match se joue en 5 buts.
* **Course entre joueurs** : à la tour de contrôle du circuit, `E` ouvre les inscriptions (30 s, de 2 à 8 pilotes). Chacun est placé sur la grille dans sa voiture, puis les feux s'allument et la course se joue en 3 tours. Une balise lumineuse montre le prochain point de contrôle, et le classement s'affiche en direct. Le podium gagne 12, 8 et 4 🪙. La course solo contre l'IA reste disponible quand aucune course entre joueurs n'est en cours.

### Votre logement

Les logements sont **gratuits** (pas de loyer) et chacun n'en a **qu'un à la fois**. Il y en a 54 : les 32 maisons
des rues du village et les 22 du **quartier des Tilleuls** (voir plus bas), de cinq types :

| Type | Pièce | Meubles | Où |
| --- | --- | --- | --- |
| 🏢 Appartement | 12 × 9 m | 32 | 8, dans deux résidences de l'allée des Tilleuls |
| 🏠 Maison | 14 × 10 m | 40 | les 32 maisons du village et 6 sur l'avenue du Château |
| 🏭 Loft | 18 × 11 m | 50 | 3, dans l'ancienne fabrique « Les Ateliers » |
| 🏡 Villa | 22 × 14 m | 70 | 4, avec piscine et jardin |
| 🏰 Château | 30 × 20 m | 120 | 1, au bout de l'avenue du Château |

* **Emménager** : devant chaque logement libre, une pancarte verte « À LOUER » : `E` pour emménager. Le premier
  logement apporte un kit de meubles (lit, table, deux chaises, lampadaire) et une lettre du maire. On peut visiter un
  logement libre avant de le prendre (`E` sur la porte).
* **Déménager** : devant un autre logement libre, la pancarte propose « Déménager ici ». Le logement actuel est libéré,
  ses meubles reviennent dans vos poches (il faut la place), les visiteurs sont reconduits dehors, et le nouveau est à
  vous en une seule fois. Le kit de bienvenue n'est offert qu'une fois par profil.
* **Quitter** son logement sans en reprendre : tableau au mur, « Quitter ce logement » (les meubles reviennent aussi
  dans les poches). On peut ensuite en reprendre un, ou le même.
  Un logement dont l'habitant ne revient pas pendant 60 jours est libéré (ses meubles lui sont rendus).
* **Décorer** (`F` dans son logement) : choisissez un meuble dans la liste (flèches `←` `→` **ou molette** ; `Maj` + molette change de rayon), visez le sol et cliquez pour le poser (vert = possible, rouge = impossible), `R` pour le tourner, « Ranger un meuble » pour le reprendre.
* **Déplacer un meuble** sans passer par les poches : bouton « ✋ Déplacer un meuble » (au doigt aussi), ou **clic droit** sur n'importe quel meuble visé. Il passe en main (l'original disparaît, un fantôme vert/rouge suit le regard), un clic le repose, `R` le tourne, un clic droit (ou le bouton) renonce. Le serveur applique les mêmes règles de pose que pour un meuble neuf (message `moveFurniture`). Sur téléphone : ☰ « Décorer ma maison », visez le sol (centre de l'écran) puis 🛋️ « Poser » ; ☰ « Tourner le meuble ». Plus de 230 articles, rangés en rayons (salon, chambre, cuisine et bain, bureau, lumières, plantes, tapis, murs, enfants, déco) : canapés (d'angle, Chesterfield, méridienne, en cuir ou en velours) et fauteuils de plusieurs couleurs, étagères de déco (à cubes, échelle, meuble bas décoré), lits, armoires, bureau et ordinateur, réfrigérateur, baignoire, piano, cheminée, tapis ronds, étoilés ou persans, rideaux, plus de vingt tableaux et cadres (galerie de cadres, triptyque, polaroïds, portraits de famille), miroirs soleil ou arche, attrape-rêves, assiettes et paniers muraux, horloges, lustres, appliques, lanternes, néons et bougies (plateaux, bougeoirs muraux, lustre à bougies), une vingtaine de plantes (au sol, murales ou suspendues), jouets, statue, armure… Ils se vendent chez l'antiquaire (salon, chambre, tapis, murs, déco), la quincaillerie (lumières, électroménager, ordinateur), le fleuriste (plantes), la librairie (bureau, affiches, cartes) et le magasin de jouets ; chaque boutique a ses onglets par rayon. Les **rideaux, tableaux, cadres, appliques et miroirs** se collent à un mur (visez-le : l'objet se tourne tout seul et s'accroche **à la hauteur où vous regardez**, du sol au plafond ; deux éléments muraux peuvent se superposer à des hauteurs différentes), les **lustres et suspensions** se suspendent au plafond (visez le plafond ou le sol : on peut les placer n'importe où dans la pièce), les **tapis** passent sous les meubles. La liste de décoration se filtre par rayon. On s'assoit sur les chaises et canapés avec `E`. La porte reste dégagée et le coin de l'établi est réservé.
* **Plus d'établi : tout s'achète.** L'aquarium (animalerie), la lampe à lucioles (quincaillerie), le vase fleuri (fleuriste)
  et la vitrine à fossiles (antiquaire) sont en vente comme le reste ; le coin nord-ouest de la pièce est libre.
* **Animaux de compagnie** (animalerie « Arche de Noé », quartier des Tilleuls) : hamster (8 🪙), poissons rouges (10),
  tortue (14), lapin (18), perroquet (24), chat (26) et chien (30) — quatre animaux au plus. Il faut **une maison**
  (sinon le jeu l'explique) : l'animal rejoint aussitôt votre logement, s'y promène librement entre les meubles, n'en
  sort jamais, et les visiteurs le voient aussi. On le **caresse** (✋ / `E` : « Caresser Minou »), puis on peut
  **jouer** avec lui ; les poissons vivent dans un bocal dans un coin et se nourrissent. Les positions des animaux ne
  sont pas synchronisées entre joueurs (chacun voit les siens bouger). Le serveur garde la liste (espèce, prénom) dans le profil.
* **Aperçu avant achat** : dans le menu d'une boutique (en ligne), choisir un article affiche sa fiche (aperçu en 3D,
  taille, prix, description) ; on l'achète ensuite avec le bouton de la fiche. Fonctionne au doigt, en paysage et en portrait.
* **Accès** (tableau au mur) : ouvert à tous, ouvert aux amis et à une liste de pseudos, ou fermé.
* **Boîte aux lettres** : devant votre porte, elle reçoit les lettres (avec un cadeau en pièce jointe) des autres joueurs, qui peuvent vous écrire depuis celle de votre logement. L'écriteau au-dessus de la porte affiche « Villa de … », « Château de … », etc.

Le profil (pseudo, personnage, pièces, poches, pièces dorées ramassées, dernière position, **quêtes en cours et terminées, objectifs des « premiers pas », lieux visités**) est **conservé côté serveur** : il est lié à un jeton stocké dans votre navigateur, sans compte ni mot de passe. Pour le retrouver sur un autre appareil, collez votre code de récupération dans « J'ai déjà un profil » sur l'écran de connexion : la partie reprend exactement là où elle s'était arrêtée (la liste des premiers pas ne revient pas, les quêtes en cours gardent leur étape et leurs objets déjà ramassés, les badges de lieux sont rétablis). Les ensembles qui ne font que grossir sont réunis entre appareils, une quête garde son état le plus avancé.
Le serveur fait foi pour l'argent (les récompenses de quêtes sont versées une seule fois par profil, au montant d'une table du serveur) : les dépenses, achats et récompenses sont vérifiés (solde jamais négatif, pièce dorée ramassable une seule fois, récompenses plafonnées par source et par heure).
Le serveur filtre les mots interdits, limite le débit du chat, et réduit au silence 10 minutes un joueur signalé par 3 autres.
Variables du serveur : `PORT` (3001), `MAX_PLAYERS` (16 max), `ALLOWED_ORIGINS` (origines WebSocket autorisées, séparées par des virgules), `TRUST_PROXY=1` (derrière nginx), `MAX_PER_IP` (4), `DB_PATH` (fichier SQLite des profils ; sans lui, les profils sont gardés en mémoire seulement), `ADMIN_TOKENS` / `ADMIN_KEY` (modération), `BACKUP_DIR` (sauvegardes). La liste complète, la supervision, les sauvegardes, le plan de reprise et les commandes de modération sont dans [docs/EXPLOITATION.md](docs/EXPLOITATION.md). Test de charge : `npm run load-test -w server` (voir le même guide).

## Se déplacer

* **À pied** : marcher, courir (`Shift`), sauter, s'accroupir ; on entre dans les bâtiments avec `E` sur la porte.
* **En voiture** : `E` près de sa voiture pour conduire, `Z`/`S` accélérer et freiner (marche arrière), `Q`/`D` tourner,
  `Espace` frein à main, `Shift` turbo, `H` klaxon, `B` radio, `E` pour descendre. Hors de la route ou de la piste, la
  voiture ralentit ; les autres voitures et les passants s'écartent ou s'arrêtent. **La souris (ou le glisser du doigt)
  fait tourner la caméra autour de la voiture**, de haut en bas et jusqu'à la voir de face ; sans y toucher, elle revient
  derrière la voiture au bout de 2,5 s.
* **Appeler sa voiture** (`U`, ☰ « Appeler ma voiture » sur téléphone) : elle se téléporte à quelques mètres devant vous
  (sur le côté s'il n'y a pas de place), avec une petite gerbe d'étincelles ; les autres joueurs la voient garée là.
  Impossible en voiture, dans un bâtiment ou pendant une course.
* **En vol** (`V`, ☰ « Mode vol » sur téléphone) : pour survoler le village (`Espace` monte, `Ctrl` descend).
* **Autres** : la montgolfière du camping, le train de la gare (on monte à bord), la voiture d'un autre joueur comme
  passager, et « rejoindre un ami » depuis la liste d'amis.
* **Carte** : la minimap en haut à droite (points d'intérêt, quêtes, joueurs) ; `N` ou un toucher dessus l'ouvre en
  plein écran (molette ou pincement pour zoomer, glisser pour se déplacer, `Échap` pour fermer).

## Commandes

| Touche | Action |
| --- | --- |
| `Z Q S D` / `W A S D` / flèches | se déplacer (la même position physique fonctionne en AZERTY et en QWERTY) |
| Souris | regarder (clic dans le jeu = action choisie : boule de neige, bulles, confettis, fusée, lanterne, ballon, fleurs) |
| `1`–`7` / molette | choisir l'action du clic (barre en bas de l'écran ; sur téléphone, toucher une case, le gros bouton prend son icône) |
| `Shift` / `Espace` / `C` | courir / sauter (frein à main en voiture) / s'accroupir |
| `E` | interagir : parler, s'asseoir, conduire, sonner la cloche, faire un vœu… |
| `H` / `B` / `P` | klaxon / radio de la voiture (jazz, disco, classique) / mode photo (PNG) |
| `V` | mode vol (`Espace` monte, `Ctrl` descend) |
| `T` / `Y` / `R` | vitesse du temps / +3 h / météo (soleil → pluie → neige) |
| `J` | journal de quêtes |
| `N` / `I` | carte en plein écran (aussi en touchant la minimap ; `Maj+N` masque la minimap) / aide |
| `M` | menu du son : volume général, effets, pluie et vent, musique et radio (`Maj+M` coupe ou rétablit tout) |
| `U` | ramener sa voiture près de soi |

### Sur téléphone et tablette

Tout se joue aussi au doigt (paysage ou portrait) : joystick à gauche (pousser à fond = courir), glisser ailleurs pour
regarder, boutons ✋ Action (parler, entrer, conduire, monter en voiture…), sauter, s'accroupir, ❄️ Lancer (🛋️ Poser
en décoration), et en voiture frein, turbo, klaxon, radio. En ligne : 💬 chat, 🎒 poches, 👥 joueurs (avec le code de
récupération). Le menu ☰ regroupe le reste et s'adapte au contexte : émotes, amis, journal de quêtes, photo, mode
vol, carte, réglages du son, aide, plein écran, et selon le moment « Appeler ma voiture », « Décorer ma maison »,
« Tourner le meuble », « Terminer la décoration », « Mes passagers » ; « Vitesse du temps », « +3 heures » et « Météo »
n'apparaissent qu'en solo (en ligne, le temps est commun à tous). Le menu défile au doigt quand il déborde (petit écran,
navigateur sans plein écran), avec une barre de défilement jaune toujours visible. L'aide (`I` ou ☰ « Aide ») existe dans
les deux versions.

L'interface est **épurée** pour ne rien recouvrir : en haut à gauche l'horloge et les pièces, puis **une ligne par
objectif** (prochaine étape des « premiers pas », quête en cours avec « +N » s'il y en a d'autres ; le détail est dans le
journal, ☰ « Journal de quêtes », qui défile et se ferme par sa croix) ; en haut à droite la minimap et les accès rapides
💬 🎒 👥 ; la discussion s'affiche entre le joystick et les boutons ; en décoration, une bande en haut de l'écran
(rayons et articles qui défilent de côté, « Terminer » en tête) remplace la liste verticale.

Les **boutiques et lieux publics sont ouverts jour et nuit** : aucun texte (quêtes, dialogues) ne parle d'horaires.

URL utiles : `?offline` (pas de connexion au serveur), `?debug` (compteur d'images par seconde et de dessins en bas de l'écran, `window.__village` pour les tests),  `?hour=21` (heure), `?weather=snow`, `?pos=x,z,capEnDegrés`, `?freeze=1` (fige l'heure), `?event=thief` (déclenche un événement : `stars`, `balloons`, `thief`, `rainbow`, `fire`, `coins`, `ufo`).

## Ce qu'il y a dans le village

* **Rond-point central** avec fontaine animée (on peut y faire un vœu), quatre avenues, passages piétons, marquages au sol.
* **Circulation** : les voitures suivent des trajectoires lisses (entrée → anneau → sortie), freinent derrière la voiture
  qui les précède, cèdent le passage sur l'anneau, s'arrêtent pour les piétons et pour le joueur, klaxonnent, allument leurs phares la nuit.
* **~70 habitants** animés (marche, attente, assis, fauteuil roulant, enfants qui courent…) : ils marchent sur les trottoirs,
  attendent une éclaircie pour traverser, s'écartent d'une voiture lancée, discutent (`E`), reçoivent des boules de neige.
* **Commerces** (boulangerie, café, fleuriste, épicerie, pharmacie, librairie) avec leur commerçant visible derrière la vitrine.
* **Place du marché** : mairie (drapeau), église (cloche, horloges qui suivent l'heure du jeu), sapin de Noël illuminé,
  marché avec étals, manège, pigeons qui s'envolent.
* **Parc** : étang avec canards, pont en arc praticable, pêcheur, aire de jeux (balançoires, tourniquet…), terrain de foot avec ballon et buts.
* **Ferme** : moulin, grange, silo, champs (les tournesols suivent le soleil), vaches, cochons, moutons, poules, tracteur, puits.
* **Camping** : tentes, feu de camp, guitariste, et une **montgolfière** à bord de laquelle on survole le village.
* **Circuit de course** (au nord-est, accès par l'avenue est) : piste de 440 m avec vibreurs, pneus et portique à 5 feux, tribunes avec spectateurs, six écuries à visiter (monoplaces, mécaniciens), tour de contrôle avec tableau des meilleurs temps. Course de 5 tours contre 5 adversaires IA (compte à rebours, classement, pièces pour le podium) ou contre-la-montre ; les records sont mémorisés dans le navigateur. Hors piste, la voiture ralentit.
* **Cathédrale** gothique enterrable (vitraux, rosace, bancs, orgue, cierges, cloches), **cinéma** Art déco (séance animée de 40 s, pop-corn), **hôtel** de 7 étages (ascenseur, toit-terrasse avec piscine et bar, chambre pour dormir), **gare** avec train et passage à niveau (les voitures s'arrêtent aux barrières ; on peut monter à bord), **observatoire** (télescope zoomé, planète à anneaux la nuit), **caserne** (sirène, lance à incendie), **grande roue**, et quatre commerces de plus (poste, pizzeria, coiffeur, banque).
* **Faubourgs** : au bout de chaque avenue, un quartier passé une arche : zone commerciale du Levant (supermarché, station-service, garage, bowling, tennis, salle de sport), quartier des Arts (musée, salle de concert, skatepark, château d'eau), quartier des Écoles (école, médiathèque, stade), quartier du Marché neuf (hôpital, commissariat, commerces de bouche, squares), avec leurs immeubles et leurs boutiques.
* **Quartier des Tilleuls** (au sud-ouest, par l'allée qui part de l'avenue sud juste après la voie ferrée) : quartier résidentiel de 22 logements à habiter, deux résidences d'appartements, les lofts des Ateliers, quatre villas avec piscine, six maisons sur l'avenue du Château et le château lui-même, avec sa cour d'honneur, sa fontaine et ses parterres à la française. Mme Lefèvre, la gardienne, explique comment emménager.
* **Intérieurs** : `E` sur la porte d'une boutique (33, ouvertes jour et nuit), d'une maison (4 intérieurs différents), d'un immeuble, ou d'un bâtiment public (école, hôpital, commissariat, musée, salle de concert, supermarché, médiathèque, bowling, salle de sport). Fondu au noir, éclairage d'ambiance, commerçant au comptoir (c'est là qu'on achète), meubles, fenêtres qui suivent l'heure. Les pièces sont construites à la première visite, loin de la carte (x ≥ 3000).
* **Quêtes** : les habitants marqués ❗ proposent des missions (livraisons, objets à retrouver, lieux à visiter, voleur à rattraper, incendie à éteindre, planète à observer…). Suivi à droite, journal avec `J`, repères ❗/❓/💬 sur les habitants et points sur la minimap, progression sauvegardée dans le navigateur.
* **Événements aléatoires** (toutes les 2 à 3 minutes, annoncés par un bandeau) : pluie d'étoiles filantes, lâcher de ballons à crever à la boule de neige, voleur de sacs en fuite, arc-en-ciel et son trésor, départ de feu, pluie de pièces, soucoupe volante.
* **Télescope** de l'observatoire : on se place derrière l'oculaire (viseur circulaire, champ resserré, aide à la visée vers la planète la nuit) ; `E` ou une touche de déplacement pour quitter.
* **Lieux visités** : chaque lieu découvert ajoute un badge sous l'horloge ; les points d'intérêt sont sur la minimap.
* **Votre voiture** (hors ligne : garée sur l'îlot sud-ouest du rond-point ; en ligne : sur le parking public, voir « Vie sociale ») : `E` pour conduire.
* **Pièces dorées** à trouver (37) ; le maire organise un feu d'artifice pour **5 pièces, jamais plus** (il annonce le prix, on lui reparle pour confirmer ; le reste de la bourse n'est pas touché), un peu plus grand à chaque fois, et on devient citoyen d'honneur à 20 pièces offertes.
* Ciel dynamique (soleil, lune, étoiles, nuages), lampadaires, fenêtres des commerces et phares allumés la nuit, pluie, neige, lucioles.
* **Sons** : ambiance (oiseaux le jour, hulotte la nuit, pluie), bruitages (pas, portes, klaxon, pièces), radio de la voiture et musique d'ambiance ; `M` (☰ « Réglages du son » sur téléphone) ouvre un menu avec quatre curseurs (général, effets sonores, pluie et vent, musique et radio), un interrupteur pour la musique d'ambiance et un bouton « Valeurs par défaut ». La pluie est à mi-course par défaut (elle était trop forte) ; les réglages sont mémorisés dans le navigateur.

## Architecture du client (`client/src/app`)

```
app.ts / app.html / app.scss   composant Angular : canvas + interface 2D (la boucle de rendu tourne hors zone Angular)
core/    rng (aléatoire déterministe), assets (cache GLB, instances), input, collisions 2D, audio (WebAudio)
ui/      hud (DOM), minimap et grande carte, tactile (touch : joystick, boutons, menu ☰), panneaux en ligne, perf (compteur ?debug)
world/   village (orchestration + boucle), layout (plan du village), environment (ciel, météo), terrain, buildings,
         traffic, npcs, creatures, player, plaza, park, farm, camp, center, props, streetprops, effects, game, track + circuit + race (circuit, chrono, course),
         cathedral, cinema, hotel, station (train), observatory, firestation, ferris…
         interiors (+ rooms-shops, rooms-places, furniture : pièces meublées à la demande), quests, events (événements aléatoires),
         district (faubourgs), residential (quartier des Tilleuls), homes (logements des joueurs), multiplayer (mode en ligne)
```

Le plan (rond-point, 4 bras, zones) est décrit dans `world/layout.ts` ; chaque module de `world/` construit une partie
du village à partir d'un contexte partagé (`world/context.ts`).
