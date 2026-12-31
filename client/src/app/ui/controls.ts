/**
 * Liste des commandes, seule source pour l'aide (touche I) et le menu pause (onglet « Commandes »). Elle suit le
 * contexte : une touche qui ne fait rien n'y figure pas (temps et météo en solo seulement, vol réservé aux
 * administrateurs, chat et poches en ligne seulement).
 */
export interface ControlsContext {
  online: boolean;
  admin: boolean;
  touch: boolean;
}

export interface ControlRow {
  keys: string[];
  text: string;
}

export interface ControlSection {
  icon: string;
  title: string;
  rows: ControlRow[];
}

const row = (keys: string[], text: string): ControlRow => ({ keys, text });

function pcSections(c: ControlsContext): ControlSection[] {
  const move: ControlRow[] = [
    row(['Z', 'Q', 'S', 'D'], 'se déplacer (aussi W A S D ou les flèches)'),
    row(['Souris'], 'regarder autour de soi'),
    row(['Maj'], 'courir'),
    row(['Espace'], 'sauter'),
    row(['C'], 's’accroupir'),
  ];
  if (c.admin) move.push(row(['V'], 'voler (Espace : monter · Ctrl : descendre) — administrateurs'));
  const act: ControlRow[] = [
    row(['E'], 'interagir : parler, s’asseoir, entrer, conduire…'),
    row(['Clic'], 'action choisie (boule de neige, bulles, confettis, fusée, lanterne, ballon, fleurs)'),
    row(['1', '…', '7'], 'choisir l’action (ou la molette)'),
    row(['H'], 'klaxon'),
    row(['P'], 'photo (enregistrée dans vos téléchargements)'),
  ];
  const car: ControlRow[] = [
    row(['E'], 'monter dans sa voiture / en descendre'),
    row(['Souris'], 'tourner la caméra autour de la voiture'),
    row(['B'], 'radio'),
    row(['U'], 'ramener ma voiture près de moi'),
  ];
  if (c.online) car.push(row(['X'], 'mes passagers'));
  const menus: ControlRow[] = [
    row(['Échap'], 'menu pause (réglages, commandes)'),
    row(['J'], 'journal de quêtes'),
    row(['N'], 'grande carte (Maj + N : masquer la minimap)'),
    row(['M'], 'réglages du son (Maj + M : couper le son)'),
    row(['I'], 'aide'),
  ];
  const out: ControlSection[] = [
    { icon: '🚶', title: 'Se déplacer', rows: move },
    { icon: '✋', title: 'Agir', rows: act },
    { icon: '🚗', title: 'En voiture', rows: car },
    { icon: '📋', title: 'Menus', rows: menus },
  ];
  if (c.online) {
    out.push({
      icon: '👥',
      title: 'En ligne',
      rows: [
        row(['Entrée'], 'discuter'),
        row(['Tab'], 'joueurs, échanges, code de récupération'),
        row(['K'], 'poches, collection, cours du jour'),
        row(['G'], 'émotes'),
        row(['L'], 'amis'),
      ],
    });
    out.push({
      icon: '🛋️',
      title: 'Décorer sa maison',
      rows: [
        row(['F'], 'décorer (dans sa maison) / terminer'),
        row(['Clic'], 'poser le meuble au centre de l’écran (on vise avec la caméra)'),
        row(['Clic droit'], 'saisir un meuble posé pour le déplacer'),
        row(['Suppr'], 'ranger le meuble visé dans les poches'),
        row(['R'], 'tourner le meuble'),
        row(['Molette', '←', '→'], 'meuble suivant / précédent (Maj + molette, ↑ ↓ : rayon)'),
        row(['Échap'], 'lâcher le meuble en main, puis quitter la décoration'),
      ],
    });
  } else {
    out.push({
      icon: '🕒',
      title: 'Temps et météo (solo)',
      rows: [row(['T'], 'vitesse du temps'), row(['Y'], 'avancer de 3 heures'), row(['R'], 'changer la météo')],
    });
  }
  return out;
}

function touchSections(c: ControlsContext): ControlSection[] {
  const out: ControlSection[] = [
    {
      icon: '🚶',
      title: 'Se déplacer',
      rows: [
        row(['Pouce gauche'], 'joystick : se déplacer (à fond : courir)'),
        row(['Glisser à droite'], 'regarder autour de soi'),
        row(['⤒'], 'sauter'),
        row(['⤓'], 's’accroupir'),
        row(['🏃'], 'courir'),
      ],
    },
    {
      icon: '✋',
      title: 'Agir',
      rows: [
        row(['Toucher l’écran'], 'interagir, ou faire l’action choisie dans la barre du bas'),
        row(['✋'], 'action (parler, s’asseoir, entrer, conduire…)'),
      ],
    },
    {
      icon: '🚗',
      title: 'En voiture',
      rows: [
        row(['🛑'], 'frein'),
        row(['🚀'], 'turbo'),
        row(['📯'], 'klaxon'),
        row(['📻'], 'radio'),
        row(['🚪'], 'sortir'),
        row(['Glisser à droite'], 'tourner la caméra autour de la voiture'),
      ],
    },
    {
      icon: '📋',
      title: 'Menus',
      rows: [
        row(['☰'], 'pause et réglages, journal, carte, photo, son, aide, plein écran…'),
        row(['Minimap'], 'la toucher : carte en plein écran (pincer pour zoomer)'),
      ],
    },
  ];
  if (c.online)
    out.push({
      icon: '👥',
      title: 'En ligne',
      rows: [
        row(['💬'], 'discuter'),
        row(['🎒'], 'poches, marché, collection'),
        row(['👥'], 'joueurs, échanges, code de récupération'),
        row(['☰'], 'émotes, amis, décorer sa maison (viser puis 🛋️ Poser)'),
      ],
    });
  else
    out.push({
      icon: '🕒',
      title: 'Temps et météo (solo)',
      rows: [row(['☰'], 'vitesse du temps, +3 heures, météo')],
    });
  return out;
}

export function controlSections(c: ControlsContext): ControlSection[] {
  return c.touch ? touchSections(c) : pcSections(c);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Une commande en HTML : touches (<kbd>) puis description. */
export function rowHtml(r: ControlRow): string {
  return `${r.keys.map((k) => (k === '…' ? '–' : `<kbd>${esc(k)}</kbd>`)).join(' ')} ${esc(r.text)}`;
}
