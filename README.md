# Village — Three.js + Angular

Un village low-poly explorable à la première personne : circulation qui respecte les priorités, habitants animés,
commerces, place de Noël, parc, ferme, camping… le tout avec cycle jour/nuit et météo.

```bash
npm install
npm start          # http://localhost:4200
npm test           # tests unitaires (Karma / Jasmine)
npm run build      # build de production dans dist/threejs/browser
```

## Commandes

| Touche | Action |
| --- | --- |
| `Z Q S D` / `W A S D` / flèches | se déplacer (la même position physique fonctionne en AZERTY et en QWERTY) |
| Souris | regarder (clic dans le jeu = lancer une boule de neige) |
| `Shift` / `Espace` / `C` | courir / sauter (frein à main en voiture) / s'accroupir |
| `E` | interagir : parler, s'asseoir, conduire, sonner la cloche, faire un vœu… |
| `H` | klaxon |
| `V` | mode vol (`Espace` monte, `Ctrl` descend) |
| `T` / `Y` / `R` | vitesse du temps / +3 h / météo (soleil → pluie → neige) |
| `N` / `I` | minimap / aide |

URL utiles : `?hour=21` (heure), `?weather=snow`, `?pos=x,z,capEnDegrés`, `?freeze=1` (fige l'heure).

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
* **Votre voiture** (garée sur l'îlot sud-ouest du rond-point) : `E` pour conduire.
* **Pièces dorées** à trouver (21) ; avec 10 pièces, le maire offre un feu d'artifice.
* Ciel dynamique (soleil, lune, étoiles, nuages), lampadaires, fenêtres des commerces et phares allumés la nuit, pluie, neige, lucioles.

## Architecture (`src/app`)

```
app.ts / app.html / app.scss   composant Angular : canvas + interface 2D (la boucle de rendu tourne hors zone Angular)
core/    rng (aléatoire déterministe), assets (cache GLB, instances), input, collisions 2D, audio (WebAudio)
ui/      hud (DOM), minimap
world/   village (orchestration + boucle), layout (plan du village), environment (ciel, météo), terrain, buildings,
         traffic, npcs, creatures, player, plaza, park, farm, camp, center, props, streetprops, effects, game…
```

Le plan (rond-point, 4 bras, zones) est décrit dans `world/layout.ts` ; chaque module de `world/` construit une partie
du village à partir d'un contexte partagé (`world/context.ts`).
