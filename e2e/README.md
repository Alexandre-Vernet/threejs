# Tests dans le navigateur

Ces tests jouent au jeu comme des joueurs : ils ouvrent de vrais onglets Chrome (sans écran), rejoignent le village,
se téléportent, parlent aux habitants, emménagent, montent en voiture… et vérifient le résultat.

```bash
npm start          # dans un terminal : le client sur http://localhost:4200
npm run e2e        # dans un autre : toutes les suites
npm run e2e -- 02-homes 05-mobile   # seulement certaines suites
```

`npm run e2e` démarre lui-même un serveur de jeu sur le port 3001 (base en mémoire : monde neuf à chaque fois,
limites de profils relevées). Si un serveur tourne déjà sur ce port, arrêtez-le, ou relancez avec `E2E_PORT=3101` (le client doit alors être lancé avec un proxy `/ws` vers ce port : `ng serve --port 4300 --proxy-config …`, puis `E2E_URL=http://localhost:4300`), ou avec
`E2E_REUSE_SERVER=1` (il doit alors avoir `MAX_NEW_PROFILES_PER_HOUR` et `MAX_PER_IP` relevés).

Les captures d'écran sont écrites dans `e2e/out/` (ignoré par git). La sortie liste chaque vérification, puis un
bilan par suite ; le code de sortie est 1 si une vérification échoue.

## Suites

| Suite         | Ce qui est vérifié                                                                                                                                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-village`  | arrivée, guide des premiers pas, deux joueurs se voient et discutent, menu du son (`M`, `Maj+M`), compteur de performance et garde-fou sur le nombre de dessins, bouton « Admin » masqué en ligne                                                                             |
| `02-homes`    | emménager, kit de meubles, poser un meuble, entrer chez soi, mode décoration, **déménager** (ancienne maison libérée, meubles rendus, pas de second kit), quitter, reprendre une maison                                                                                 |
| `03-social`   | saison, voiture partagée (monter, suivre, avatar caché, descendre), ballon synchronisé, course entre joueurs avec prime                                                                                                                                                 |
| `04-map`      | redimensionnements sans effacer le canvas (anti-clignotement), grande carte (`N`, molette, `Échap`, clic sur la minimap, `Maj+N`)                                                                                                                                       |
| `05-mobile`   | iPhone émulé : boutons 💬 🎒 👥, liste des joueurs et code de récupération, menu ☰ selon le contexte (émotes, amis, décorer, tourner, terminer), carte au toucher                                                                                                      |
| `06-district` | quartier des Tilleuls : 22 logements, château gratuit (pièce 30 × 20, meuble posé au fond), visite d'un autre joueur, déménagement vers un appartement, garde-fou de dessins vu du ciel ; au téléphone : prendre une villa et y entrer avec ✋, poser une table avec 🛋️ |
| `07-decor`    | catalogue de décoration : chacun des articles se dessine aux bonnes dimensions (muraux collés au mur à l'étendue verticale du catalogue, lustres suspendus), hauteur de pose d'un élément mural (refusée hors de la pièce, enregistrée, dessinée), jeter un objet des poches, cinq boutiques à onglets, achats, pose refusée/acceptée (mur, plafond), panneau de décoration ; au téléphone : menu d'achat dans l'écran, visée d'un mur → tableau tourné vers lui |
| `08-hud`      | repérer les vrais joueurs : étiquette lisible de 12 à 120 m et visible à travers les décors de loin, flèche au bord de l'écran, minimap, étoile d'ami ; chat sans historique pour un nouvel arrivant ; au téléphone |
| `12-gameplay` | actions du clic (sept actions, plafonds de quantité, refus à l'intérieur), repères 🏠 et 🚗 sur la minimap et la grande carte, flèches dans la décoration (objet, rayon, le joueur ne bouge pas) ; au téléphone : le gros bouton prend l'icône de l'action |
| `11-interiors` | depuis la porte, on atteint chaque commerçant et chaque comptoir de toutes les pièces publiques (couloir de 1,2 m, parcours en largeur avec les vraies collisions) |
| `10-shops` | boutiques et lieux publics ouverts à 23 h (aucune porte « fermée », on n'est plus reconduit dehors) : supermarché, musée, école, médiathèque, salle de sport et une boutique ; captures des devantures avec leur porte ; au téléphone : toucher l'invite fait entrer de nuit |
| `09-drive-sound` | drapeaux du circuit hors de la piste ; **regard libre à la souris en voiture** (tourner, monter, voir la voiture de face, retour automatique, conduite non gênée) ; **appeler sa voiture** (`U` : à quelques mètres, vue des autres joueurs, refus au volant et sans place) ; **menu du son** (curseurs, enregistrement, pluie plus basse, valeurs par défaut, ancien format, `M` / `Échap`) ; au téléphone : entrées du menu ☰, regard au doigt, menu du son qui tient à l'écran en paysage et en portrait |
| `13-mobile-hud` | interface tactile épurée (paysage, portrait, petit écran) : aucun panneau (horloge, objectifs, minimap, accès rapides, chat, bande de décoration) ne recouvre le joystick, les boutons, le ☰ ni la barre des actions ; « trouvées », nombre de joueurs et badges masqués ; une ligne par objectif ; menu ☰ sans météo / temps / klaxon / radio en ligne (avec en solo) ; menu qui défile au doigt (barre visible, dernier bouton atteignable, glisser ne choisit rien, toucher choisit) ; journal qui reçoit les touchers et se ferme par sa croix |
| `14-sync` | même profil sur PC, téléphone puis navigateur vierge : premiers pas cochés, guide fermé, quêtes en cours (reprises, terminée qui ne revient pas), lieux visités avec leur badge |
| `15-mayor` | feu d'artifice du maire à prix fixe : trop peu de pièces (rien n'est pris, il dit combien il en manque), annonce du prix sans rien prendre, confirmation en lui reparlant (exactement 5 pièces, solde du serveur identique), pas de seconde facture pendant le spectacle |
| `16-roads` | cour du château (bassin resserré, anneau libre de 7 m, quatre bancs espacés), quatre poteaux sous l'abri des chariots ; la route est libre (aucun collider sur les avenues ni l'anneau du rond-point), lance à incendie de la caserne sur le trottoir et toujours utilisable, hôtel : on traverse la porte tambour sans collision (garde-corps du toit seulement retenu depuis le toit) |
| `17-pets` | animalerie : fiche et aperçu en image de chaque article avant l'achat, adoption refusée sans maison (message clair, rien de débité), adoption (prix exact, animal dans la maison), promenade d'une minute sans jamais entrer dans un meuble ni sortir de la pièce, caresse puis jeu, nourrir les poissons, limite de quatre animaux, visiteur qui les voit, reconnexion ; au téléphone : fiche qui tient à l'écran (paysage et portrait), joystick masqué, achat au doigt |
| `18-focus` | la souris revient au jeu à la fermeture de chaque panneau (Tab, K, N, M, L, discussion, menu de boutique, deux panneaux imbriqués, clic dans le jeu panneau ouvert), sans « Cliquez pour jouer » ; au téléphone : ouverture et fermeture sans rien de retenu |
| `19-decor-move` | molette (et Maj + molette) pour parcourir les meubles, mode « déplacer » (bouton), meuble en main (original masqué, renoncer, fantôme vert qui suit le regard, un clic le repose à la bonne case sans toucher aux poches ni dupliquer), clic droit qui abandonne ; au téléphone : bouton dans la bande de décoration |

## Écrire une suite

Un fichier `suites/NN-nom.mjs` exporte `async function (browser, t)` ; `t.check(libellé, condition, détail)`
enregistre une vérification. Les outils communs sont dans `lib.mjs` : `newPage` (contexte isolé, appareil émulé
possible), `join`, `teleport`, `interact` (déclenche l'interaction la plus proche dont le libellé commence par un texte),
`send` (message brut au serveur), `waitFor`, `holdKey`, `shot`. Les erreurs JavaScript des pages font échouer la
suite.

Pièges du rendu logiciel (1 à 2 images par seconde) :

- une touche doit rester enfoncée au moins une image : `holdKey(page, 'KeyN', 900)` plutôt que `keyboard.press` ;
- laisser plusieurs secondes avant de vérifier un effet du rendu ;
- conduire ou viser est trop lent : envoyer directement les messages au serveur (`send`) ;
- les pseudos doivent être uniques d'un essai à l'autre (`RUN`) ;
- le serveur de développement peut afficher une erreur passagère pendant qu'il recompile : `join` recharge la
  page tant qu'elle est là ; ne modifiez pas le client pendant un test.
