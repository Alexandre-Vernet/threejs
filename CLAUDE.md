# Rivecourt — consignes pour Claude

Village cosy multijoueur en Three.js : client Angular + serveur Node/WebSocket qui fait foi. Langue du jeu, des
commentaires et des docs : **français uniquement**. Feuille de route : [PLAN.md](PLAN.md). Exploitation (réglages,
sauvegardes, reprise, modération, mise en ligne) : [docs/EXPLOITATION.md](docs/EXPLOITATION.md).

## Règles de travail

- **Chaque feature est testée** : tests unitaires côté `shared` / `server` (règles, protocole, intégration Hub),
  et vérification dans un vrai navigateur pour tout ce qui touche au client (voir « Tests dans le navigateur »).
  On ne déclare pas une feature terminée sans l'avoir vue fonctionner.
- **Pas de régression** : avant de conclure, relancer toute la suite (`npm run test:server`, `npm run typecheck`,
  `npm run lint`, `npm run format:check`) et revérifier dans le navigateur les parcours voisins de ce qui a changé.
  Un test qui casse se corrige ; on ne le désactive jamais pour passer au vert.
- **Toutes les plateformes** : toute feature doit être utilisable sur PC (clavier + souris) **et** sur téléphone /
  tablette (tactile, petits écrans, paysage et portrait). Concrètement : une touche clavier a son équivalent tactile
  (bouton ou menu ☰ dans `ui/touch.ts`), l'aide existe dans les deux versions (`app.html` et `hud.setTouch`), les
  panneaux tiennent sur un petit écran (`body.touch`, media query des petits écrans dans `styles.scss`) et
  respectent les zones sûres (`env(safe-area-inset-*)`). Tester avec un appareil émulé (puppeteer `KnownDevices`).
- **Le jeu reste fluide** : surveiller le coût de chaque ajout (objets, matériaux, ombres, animations, messages
  réseau). Faire **de temps en temps des tests de performance** : test de charge du serveur (voir plus bas) et
  images par seconde côté client, surtout sur le profil mobile (`lowEnd`). Le client a une résolution adaptative et
  un LOD des avatars : ne pas les contourner.
- Committer ou pousser seulement à la demande. **Un push sur `main` déclenche le déploiement en production**
  (`.github/workflows/docker-build-deploy.yml` : build des images, push Docker Hub, `docker compose up -d` sur le
  serveur) : ne jamais pousser sans accord explicite.

## Structure (monorepo npm workspaces)

| Dossier | Contenu |
| --- | --- |
| `shared/` | protocole (`protocol.ts` : messages, `parseClientMessage`, `PROTOCOL_VERSION`), constantes, économie, objets, saisons, mini-jeux — utilisé par le client **et** le serveur |
| `server/` | Node + `ws` + `node:sqlite` (tsx, tests `node:test`). `hub.ts` (sessions, diffusion, boucle à `POSITION_RATE_HZ`), `store.ts` (profils, état clé-valeur), `moderation.ts`, `housing.ts`, `minigames.ts`, `festivals.ts`, `backup.ts`, `app.ts` (HTTP `/health`, `/admin/status`, WebSocket `/ws`), `scripts/load-test.ts` |
| `client/` | Angular 20 + Three.js. `src/app/world/` (scène, modules du village, `multiplayer.ts`, `remote-players.ts`), `src/app/ui/` (HUD, tactile, carte, guide, panneaux), `src/app/core/` (entrées, sons), `src/app/net/` (connexion, profil) |
| `docs/` | `EXPLOITATION.md` |

## Commandes

```bash
npm run server                 # serveur de jeu (tsx watch, port 3001)
npm start                      # client Angular (port 4200, proxy /ws → 3001 via client/proxy.conf.json)
npm run test:server            # tests server + shared (la vraie suite de tests)
npm run typecheck              # shared, server, client
npm run lint                   # eslint (shared, server, client, e2e)
npm run format:check           # prettier (shared, server, e2e) ; le client est exclu (.prettierignore : style compact)
npm run e2e                    # tests dans le navigateur (client lancé avec npm start ; voir e2e/README.md)
npm run load-test -w server -- ws://127.0.0.1:3001/ws 16 60   # test de charge (voir docs/EXPLOITATION.md)
```

Attention : `npm test` à la racine lance `ng test` (Karma) côté client, qui ne se termine pas en mode non
interactif. Utiliser `npm run test:server`.

URL utiles du client : `?offline` (sans serveur), `?debug` (expose `window.__village`), `?hour=21`,
`?weather=snow`, `?pos=x,z,cap`, `?freeze=1`, `?event=thief`.

## Conventions

- **Le serveur fait foi** : argent, inventaire, maisons, courses, ballon, fêtes… Le client propose, le serveur
  valide (distance, débit, plafonds). Toute nouvelle action passe par un message validé dans `parseClientMessage`
  et une limite de débit si elle peut être spammée.
- **Protocole** : incrémenter `PROTOCOL_VERSION` (`shared/src/constants.ts`) dès qu'un message change de forme ;
  les anciens clients sont alors invités à recharger. Les positions voyagent sous forme compacte
  (`encodeSnap` / `decodeSnap`).
- **Persistance** : profils et état dans SQLite (`DB_PATH`), état global en clé-valeur (`getState` / `setState`).
  Toute donnée qui doit survivre à un redémarrage y passe.
- **Logements** : types (taille de pièce, plafond de meubles) et parcelles dans `shared/src/housing.ts`
  (`HOME_KINDS`, `DISTRICT_PLOTS`, `homeKind(plot)`). Parcelles 0-31 : maisons du village (`buildings.ts`) ; 32-53 :
  quartier des Tilleuls (`world/residential.ts`, portes créées dans l'ordre de `DISTRICT_PLOTS`). On n'ajoute des
  parcelles qu'à la fin ; gratuites, une par joueur, déménagement via `{ t: 'claim', plot, move: true }`.
- **Client** : un module du village s'enregistre via le contexte (`ctx.interactables`, `ctx.updaters`,
  `ctx.minimapSources`, `ctx.minimapStatics`, `ctx.game.emit/on`). Interface via `hud.toast` / `banner` / `say`.
  Les styles des éléments créés en code vont dans `client/src/styles.scss` (global), pas dans `app.scss`.
- **Rendu** : ne jamais redimensionner le canvas hors de la boucle de rendu (ça l'efface : clignotement blanc) ;
  passer par `resizePending` dans `village.ts`.
- **Progression synchronisée** (`shared/src/progress.ts`, `client/src/app/world/progress.ts`) : premiers pas, quêtes en
  cours et lieux visités vivent aussi dans le profil serveur (`Profile.progress`, message `progress`, `welcome.progress`).
  Tout ne fait que progresser : le client et le serveur **réunissent** les états (jamais de remplacement) ; une nouvelle
  donnée de ce genre passe par `ProgressSync` (`changed()` à chaque modification, `export` / restauration sans écho).
- **Interface tactile** : rien ne doit recouvrir le joystick (bas gauche), les boutons (bas droite), le ☰ (haut centre) ni
  la barre des actions ; en haut à gauche, une ligne par objectif (`body.touch` dans `styles.scss`, bloc « Interface
  tactile épurée »). La suite `13-mobile-hud` vérifie les chevauchements : la relancer après tout ajout d'un panneau.
  Les boutiques sont ouvertes 24 h / 24 : ne pas écrire d'horaires dans les textes.
- **Souris du jeu** : tout panneau qui a besoin du curseur appelle `Pointer.hold(id)` à l'ouverture et
  `Pointer.release(id)` à la fermeture (`core/pointer.ts`) — **jamais** `document.exitPointerLock()` directement : la souris
  est ainsi reprise automatiquement à la fermeture du dernier panneau (pas de « Cliquez pour jouer » après Tab). La
  pancarte n'est gérée que par `Pointer` : jamais au doigt, jamais devant un panneau, avec un court délai, et une touche du
  jeu reprend la souris ; ne pas l'afficher à la main (`hud.setStartVisible`). La souris se prend par `lockPointer`
  (`core/input.ts` : demande classique, sauts parasites de Chrome filtrés), jamais par `requestPointerLock` directement.
  **Pas** de `unadjustedMovement` : sous Windows, Chrome confine alors le curseur à la fenêtre, parfois encore après la
  fermeture du jeu. La souris est rendue à `pagehide` / onglet masqué. La suite `18-focus` le vérifie ; y ajouter tout
  nouveau panneau.
- **Bâtiments où l'on entre à pied** (hôtel, cathédrale, cinéma, caserne, gare) : déclarer la zone couverte par
  `addRoof` (`world/context.ts`) — pas d'herbe sur le sol, ni pluie ni neige dessous. Suite `20-shelter`.
- **Confirmer un achat dans le menu** : un menu de boutique recouvre l'écran (tout l'écran au téléphone) ; un résultat
  s'annonce dans le menu avec `ui.flashMenu(texte)`, pas seulement par un toast.
- **Animaux et boutiques** : espèces et prix dans `shared/src/pets.ts` (`PETS`), liste (espèce + prénom) dans `Profile.pets`,
  adoption par le message `adopt` (maison obligatoire, 4 au plus), `HomeView.pets` pour les visiteurs ; le client les
  anime dans `world/pets.ts` (jamais de collision avec un meuble, jamais hors de la pièce). Le menu d'une boutique
  (`openShop`, `MenuDetail`) montre une fiche avec **aperçu 3D** (`world/preview.ts`) avant l'achat. Il n'y a plus
  d'établi : tout meuble a un prix et un commerce (test dans `shared/src/housing.test.ts`).
- **La route est toujours libre** : aucune collision sur la chaussée (avenues : |x| ou |z| < `L.roadHalf`, anneau du
  rond-point entre `ringInner` et `ringOuter`) — pas de plot, borne, mobilier ni décor, même par erreur. Poser les
  objets sur les trottoirs ou en retrait. Un obstacle **en l'air** (garde-corps de toit, balcon) reçoit une base
  (`bottom` dans `addBox` / `localBox`) pour ne pas retomber jusqu'au sol. La suite `16-roads` le vérifie : la relancer
  après tout ajout de décor près d'une avenue.
- Clés `localStorage` du client (simple cache : le serveur fait foi pour la progression) : `rivecourt.profile`,
  `rivecourt.muted`, `rivecourt.sound`, `rivecourt.guide.v1`, `village-quests-v1`, `village.circuit.v1`.

## Tests dans le navigateur

Dans `e2e/` (puppeteer-core + Chrome installé, chemin dans `CHROME_PATH` au besoin) : `npm run e2e` lance toutes
les suites, `npm run e2e -- 02-homes` une seule. Le script démarre son propre serveur de jeu (base en mémoire,
limites relevées) ; le client doit tourner (`npm start`). Une nouvelle feature = une suite nouvelle ou complétée,
**avec sa version mobile** (`newPage(browser, t, 'nom', 'iPhone 13 landscape')`). Détails et outils :
[e2e/README.md](e2e/README.md). Le jeu se pilote via `window.__village` (`?debug`) ; `__village.perf.stats` donne
images/s, dessins et triangles. Pièges connus :

- **Limite de nouveaux profils** (10 par heure et par adresse) : `npm run e2e` la relève ; pour un serveur lancé à
  la main, `MAX_NEW_PROFILES_PER_HOUR=100` (et `MAX_PER_IP=32` pour le test de charge). Pseudos uniques (`RUN`).
- **Processus orphelin** : arrêter la tâche qui a lancé `tsx` laisse souvent le processus enfant sur le port 3001 ;
  le retrouver par son PID (port 3001, ligne de commande `tsx … src/index.ts`) et l'arrêter.
- **Performance** : sur PC, `?debug` affiche le compteur en bas de l'écran ; viser 60 images/s sur PC et 30 sur
  téléphone. La suite `01-village` échoue au-delà de 1500 appels de dessin par image (garde-fou de régression).
- **Rendu logiciel lent** (1 à 2 images/s) : une touche n'est vue que si elle reste enfoncée au moins une image ;
  attendre plusieurs secondes avant de vérifier un effet du rendu. Forcer un `move` récent avant une requête dont le
  serveur vérifie la distance.
- **`vite-error-overlay`** passager pendant que le serveur de dev recompile : relancer.
- Mobile : `page.emulate(KnownDevices['iPhone 13 landscape'])` et `page.tap(...)`. Une touche clavier sans bouton
  passe par le menu ☰ (`ui/touch.ts`, entrées affichées selon le contexte via `TouchContext`).

## Déploiement

Images `alexv31/threejs:app` (nginx + client, sert `/ws` vers le serveur) et `alexv31/threejs:server`, construites
par la CI à chaque push sur `main`. Volume `rivecourt-data` pour `/data` (base + sauvegardes). Variables de
production et procédure de mise en ligne : [docs/EXPLOITATION.md](docs/EXPLOITATION.md). Pour réinitialiser le
monde : arrêter le serveur, supprimer `/data/rivecourt.db*`, redémarrer.
