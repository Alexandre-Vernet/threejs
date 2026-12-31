import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  FURNITURE,
  MAILBOX_CAPACITY,
  MAX_FURNITURE,
  PLOT_COUNT,
  STARTER_FURNITURE,
  VILLAGE_PLOTS,
  countItem,
  homeKind,
} from '@rivecourt/shared';
import { Housing } from './housing';
import { MemoryStore, SqliteStore, newProfile, type Profile, type ProfileStore } from './store';

let now = 1_000;
let store: ProfileStore;
let housing: Housing;
let alice: Profile;
let bob: Profile;

const make = (name: string): Profile => newProfile(`hash-${name}`, name, name.toLowerCase(), 0, 0);

beforeEach(() => {
  now = 1_000;
  store = new MemoryStore();
  housing = new Housing(store, () => now);
  alice = make('Alice');
  bob = make('Bob');
});

describe('emménager', () => {
  it('attribue la parcelle, offre le kit de meubles et un mot du maire', () => {
    const r = housing.claim(alice, 4);
    assert.equal(r.ok, true);
    assert.equal(housing.byOwner('hash-Alice')?.plot, 4);
    for (const s of STARTER_FURNITURE) assert.equal(countItem(alice.inventory, s.id), s.qty, s.id);
    const mails = housing.mailbox('hash-Alice');
    assert.equal(mails.length, 1);
    assert.equal(mails[0]?.from, 'Le maire');
  });

  it('refuse une maison déjà prise, une deuxième maison et une parcelle inconnue', () => {
    housing.claim(alice, 4);
    assert.deepEqual(housing.claim(bob, 4), { ok: false, error: 'taken' });
    assert.deepEqual(housing.claim(alice, 5), { ok: false, error: 'has-home' });
    assert.deepEqual(housing.claim(bob, PLOT_COUNT), { ok: false, error: 'unknown' });
    assert.deepEqual(housing.claim(bob, -1), { ok: false, error: 'unknown' });
  });

  it('exige de la place dans les poches pour le kit, sans rien modifier', () => {
    alice.inventory = Array.from({ length: 19 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    assert.deepEqual(housing.claim(alice, 1), { ok: false, error: 'full' });
    assert.equal(alice.inventory.length, 19);
    assert.equal(housing.get(1), undefined);
  });

  it('quitter rend les meubles posés, et on peut reprendre une autre maison (sans second kit)', () => {
    housing.claim(alice, 3);
    assert.equal(housing.place(alice, 'bed', 4, 2, 0).ok, true);
    assert.equal(countItem(alice.inventory, 'bed'), 0);
    const left = housing.release(alice);
    assert.equal(left.ok, true);
    assert.equal(countItem(alice.inventory, 'bed'), 1, 'le lit revient dans les poches');
    assert.equal(housing.get(3), undefined, 'la maison est libre');
    const again = housing.claim(alice, 9);
    assert.equal(again.ok, true);
    for (const s of STARTER_FURNITURE)
      assert.equal(countItem(alice.inventory, s.id), s.qty, `${s.id} : pas de second kit offert`);
  });

  it('déménage en une fois : ancienne maison libérée, meubles rendus, nouvelle attribuée', () => {
    housing.claim(alice, 3);
    housing.place(alice, 'table', 4, 2, 0);
    housing.claim(bob, 5);
    assert.deepEqual(housing.move(alice, 5), { ok: false, error: 'taken' });
    assert.equal(housing.byOwner('hash-Alice')?.plot, 3, 'refus : rien ne change');
    assert.deepEqual(housing.move(alice, 3), { ok: false, error: 'invalid' });
    const r = housing.move(alice, 8);
    assert.equal(r.ok, true);
    assert.equal(housing.byOwner('hash-Alice')?.plot, 8);
    assert.equal(housing.get(3), undefined);
    assert.equal(countItem(alice.inventory, 'table'), 1);
    assert.deepEqual(housing.move(bob, PLOT_COUNT), { ok: false, error: 'unknown' });
  });

  it('survit à un redémarrage du serveur', () => {
    housing.claim(alice, 7);
    const again = new Housing(store, () => now);
    assert.equal(again.get(7)?.owner, 'Alice');
    assert.deepEqual(again.summaries(), [{ plot: 7, owner: 'Alice' }]);
  });

  it('suit le changement de pseudo du propriétaire', () => {
    housing.claim(alice, 2);
    assert.equal(housing.rename('hash-Alice', 'Alicia'), true);
    assert.equal(housing.get(2)?.owner, 'Alicia');
    assert.equal(housing.rename('hash-Alice', 'Alicia'), false);
  });
});

describe('décoration', () => {
  beforeEach(() => housing.claim(alice, 0));

  it('pose un meuble des poches', () => {
    const r = housing.place(alice, 'table', 3, 3, 0);
    assert.equal(r.ok, true);
    assert.equal(countItem(alice.inventory, 'table'), 0);
    assert.deepEqual(housing.get(0)?.furniture, [{ uid: 1, id: 'table', x: 3, z: 3, rot: 0 }]);
  });

  it('déplace un meuble posé : même règles, poches et quota intacts', () => {
    alice.inventory = [
      { id: 'table', qty: 1 },
      { id: 'chair', qty: 1 },
      { id: 'painting_sea', qty: 1 },
    ];
    housing.place(alice, 'table', 3, 3, 0);
    housing.place(alice, 'chair', 6, 3, 0);
    housing.place(alice, 'painting_sea', 5, 0, 0);
    const before = structuredClone(alice.inventory);
    const count = housing.get(0)!.furniture.length;
    // il peut se poser là où il se trouve déjà, ou à côté, et tourner
    assert.equal(housing.moveFurniture(alice, 1, 4, 3, 0).ok, true);
    assert.equal(housing.moveFurniture(alice, 1, 4, 5, 1).ok, true);
    assert.deepEqual(
      housing.get(0)?.furniture.find((f) => f.uid === 1),
      {
        uid: 1,
        id: 'table',
        x: 4,
        z: 5,
        rot: 1,
      },
    );
    // refus : sur un autre meuble, hors de la pièce, un mur pour un tableau, un meuble inconnu
    assert.deepEqual(housing.moveFurniture(alice, 1, 6, 3, 0), { ok: false, error: 'overlap' });
    assert.deepEqual(housing.moveFurniture(alice, 1, 99, 3, 0), { ok: false, error: 'bounds' });
    assert.deepEqual(housing.moveFurniture(alice, 3, 5, 4, 0), { ok: false, error: 'wall' });
    assert.deepEqual(housing.moveFurniture(alice, 42, 1, 1, 0), { ok: false, error: 'unknown' });
    // un tableau glisse le long du mur et change de hauteur
    assert.equal(housing.moveFurniture(alice, 3, 8, 0, 0, 2).ok, true);
    assert.equal(housing.get(0)?.furniture.find((f) => f.uid === 3)?.y, 2);
    assert.equal(housing.moveFurniture(alice, 3, 8, 0, 0).ok, true);
    assert.equal(housing.get(0)?.furniture.find((f) => f.uid === 3)?.y, undefined);
    assert.deepEqual(alice.inventory, before, 'les poches ne changent pas');
    assert.equal(housing.get(0)?.furniture.length, count);
  });

  it('ne déplace que les meubles de sa propre maison', () => {
    alice.inventory = [{ id: 'table', qty: 1 }];
    housing.place(alice, 'table', 3, 3, 0);
    assert.deepEqual(housing.moveFurniture(bob, 1, 5, 5, 0), { ok: false, error: 'no-home' });
    housing.claim(bob, 1);
    assert.deepEqual(housing.moveFurniture(bob, 1, 5, 5, 0), { ok: false, error: 'unknown' });
    assert.deepEqual(housing.get(0)?.furniture[0], { uid: 1, id: 'table', x: 3, z: 3, rot: 0 });
  });

  it('refuse ce que l’on n’a pas, les chevauchements et les sorties de pièce', () => {
    assert.deepEqual(housing.place(alice, 'sofa', 3, 3, 0), { ok: false, error: 'missing' });
    housing.place(alice, 'table', 3, 3, 0);
    alice.inventory = [{ id: 'chair', qty: 3 }];
    assert.deepEqual(housing.place(alice, 'chair', 3, 3, 0), { ok: false, error: 'overlap' });
    assert.deepEqual(housing.place(alice, 'chair', 99, 3, 0), { ok: false, error: 'bounds' });
    assert.deepEqual(housing.place(alice, 'inconnu', 1, 1, 0), { ok: false, error: 'unknown' });
    assert.equal(countItem(alice.inventory, 'chair'), 3, 'un refus ne consomme rien');
  });

  it('pose un tableau contre un mur, un rideau tourné vers la pièce et un lustre au plafond', () => {
    alice.inventory = [
      { id: 'painting_sea', qty: 1 },
      { id: 'curtain_blue', qty: 1 },
      { id: 'chandelier', qty: 1 },
      { id: 'table', qty: 1 },
    ];
    // au milieu de la pièce : pas de mur
    assert.deepEqual(housing.place(alice, 'painting_sea', 5, 4, 0), { ok: false, error: 'wall' });
    assert.equal(countItem(alice.inventory, 'painting_sea'), 1, 'un refus ne consomme rien');
    assert.equal(housing.place(alice, 'painting_sea', 5, 0, 0).ok, true);
    // contre le mur ouest, dos au mur (rot 1)
    assert.equal(housing.place(alice, 'curtain_blue', 0, 5, 1).ok, true);
    // le meuble et le lustre peuvent occuper la même case que le tableau
    assert.equal(housing.place(alice, 'table', 5, 0, 0).ok, true);
    assert.equal(housing.place(alice, 'chandelier', 5, 0, 0).ok, true);
    assert.equal(housing.get(0)?.furniture.length, 4);
  });

  it('un élément mural se pose à la hauteur choisie, enregistrée avec le meuble', () => {
    alice.inventory = [
      { id: 'painting_sea', qty: 2 },
      { id: 'table', qty: 1 },
    ];
    assert.equal(housing.place(alice, 'painting_sea', 5, 0, 0, 3).ok, true);
    assert.deepEqual(housing.get(0)?.furniture[0], {
      uid: 1,
      id: 'painting_sea',
      x: 5,
      z: 0,
      rot: 0,
      y: 3,
    });
    // une hauteur absurde (hors de la pièce) est refusée sans rien consommer
    assert.deepEqual(housing.place(alice, 'painting_sea', 8, 0, 0, 99), {
      ok: false,
      error: 'height',
    });
    assert.equal(countItem(alice.inventory, 'painting_sea'), 1);
    // un meuble au sol n'a pas de hauteur
    assert.deepEqual(housing.place(alice, 'table', 3, 3, 0, 2), { ok: false, error: 'height' });
    // la hauteur survit à un rechargement et se retrouve chez les visiteurs
    assert.equal(housing.view(housing.get(0)!, bob.tokenHash).furniture[0]?.y, 3);
  });

  it('deux éléments muraux au même endroit : refusés à la même hauteur, permis l’un au-dessus de l’autre', () => {
    alice.inventory = [
      { id: 'painting_sea', qty: 3 },
      { id: 'poster', qty: 1 },
    ];
    assert.equal(housing.place(alice, 'painting_sea', 5, 0, 0, 0).ok, true);
    assert.deepEqual(housing.place(alice, 'painting_sea', 5, 0, 0, 0), {
      ok: false,
      error: 'overlap',
    });
    assert.deepEqual(housing.place(alice, 'painting_sea', 5, 0, 0, 2), {
      ok: false,
      error: 'overlap',
    });
    // un grand tableau ne tient pas en dessous, une petite affiche oui
    assert.deepEqual(housing.place(alice, 'painting_sea', 5, 0, 0, -10), {
      ok: false,
      error: 'overlap',
    });
    assert.equal(housing.place(alice, 'poster', 5, 0, 0, -10).ok, true);
  });

  it('range un meuble dans les poches', () => {
    housing.place(alice, 'table', 3, 3, 0);
    assert.equal(housing.pickup(alice, 1).ok, true);
    assert.equal(countItem(alice.inventory, 'table'), 1);
    assert.deepEqual(housing.get(0)?.furniture, []);
    assert.deepEqual(housing.pickup(alice, 1), { ok: false, error: 'unknown' });
  });

  it('poches pleines : le meuble rangé part au garde-meuble, d’où il se repose', () => {
    housing.place(alice, 'table', 3, 3, 0);
    alice.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    assert.equal(housing.pickup(alice, 1).ok, true);
    assert.deepEqual(housing.get(0)?.furniture, []);
    assert.deepEqual(alice.storage, [{ id: 'table', qty: 1 }]);
    assert.equal(housing.place(alice, 'table', 3, 3, 0).ok, true, 'posé depuis le garde-meuble');
    assert.deepEqual(alice.storage, []);
    assert.equal(alice.inventory.length, 20, 'les poches n’ont pas bougé');
  });

  it('limite le nombre de meubles', () => {
    alice.inventory = [{ id: 'plant', qty: 99 }];
    let placed = 0;
    for (let z = 0; z < 8 && placed < MAX_FURNITURE + 5; z++) {
      for (let x = 0; x < 14; x++) {
        const r = housing.place(alice, 'plant', x, z, 0);
        if (r.ok) placed++;
        else if (r.error === 'limit') {
          assert.equal(placed, MAX_FURNITURE);
          return;
        }
      }
    }
    assert.fail('la limite n’a pas été atteinte');
  });

  it('seul le propriétaire décore (sans maison : refusé)', () => {
    bob.inventory = [{ id: 'chair', qty: 1 }];
    assert.deepEqual(housing.place(bob, 'chair', 1, 1, 0), { ok: false, error: 'no-home' });
    assert.deepEqual(housing.pickup(bob, 1), { ok: false, error: 'no-home' });
  });

  it('rend tous les meubles en partant', () => {
    housing.place(alice, 'table', 3, 3, 0);
    housing.place(alice, 'chair', 6, 3, 0);
    assert.equal(housing.release(alice).ok, true);
    assert.equal(housing.get(0), undefined);
    assert.equal(countItem(alice.inventory, 'table'), 1);
    assert.equal(countItem(alice.inventory, 'chair'), 2); // 2 du kit, dont 1 posée puis rendue
    assert.equal(housing.claim(bob, 0).ok, true, 'la parcelle est de nouveau libre');
  });

  it('poches pleines : partir reste possible, les meubles vont au garde-meuble', () => {
    housing.place(alice, 'table', 3, 3, 0);
    housing.place(alice, 'chair', 6, 3, 0);
    alice.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    const r = housing.release(alice);
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.stored, 2);
    assert.equal(housing.get(0), undefined);
    assert.equal(countItem(alice.storage, 'table') + countItem(alice.storage, 'chair'), 2);
  });

  it('une maison pleine (des dizaines de meubles différents) se quitte et se déménage sans rien perdre', () => {
    const kinds = FURNITURE.filter((d) => d.fw === 1 && d.fd === 1 && d.layer === 'object').slice(
      0,
      40,
    );
    alice.inventory = [];
    let placed = 0;
    kinds.forEach((d, i) => {
      alice.storage = [{ id: d.id, qty: 1 }];
      if (housing.place(alice, d.id, i % 12, Math.floor(i / 12) * 2, 0).ok) placed++;
    });
    assert.ok(placed > 30, String(placed));
    const total = housing.get(0)!.furniture.length;
    const moved = housing.move(alice, 5);
    assert.equal(moved.ok, true);
    const count = (st: { qty: number }[]) => st.reduce((n, s) => n + s.qty, 0);
    assert.equal(count(alice.inventory) + count(alice.storage), total);
    assert.ok(alice.inventory.length <= 20);
  });
});

describe('accès', () => {
  beforeEach(() => housing.claim(alice, 0));

  it('ouvert : tout le monde entre', () => {
    assert.equal(housing.visit(0, 'hash-Bob', 'Bob').ok, true);
  });

  it('fermé : seul le propriétaire entre', () => {
    housing.settings(alice, 'closed', ['Bob']);
    assert.deepEqual(housing.visit(0, 'hash-Bob', 'Bob'), { ok: false, error: 'locked' });
    assert.equal(housing.visit(0, 'hash-Alice', 'Alice').ok, true);
  });

  it('réservé : seuls les pseudos de la liste entrent (casse et accents ignorés)', () => {
    housing.settings(alice, 'friends', ['bob', 'Éloïse']);
    assert.equal(housing.visit(0, 'hash-Bob', 'BOB').ok, true);
    assert.equal(housing.visit(0, 'hash-E', 'Eloise').ok, true);
    assert.deepEqual(housing.visit(0, 'hash-Carl', 'Carl'), { ok: false, error: 'locked' });
  });

  it('nettoie la liste : doublons, pseudos invalides, propriétaire, limite', () => {
    housing.settings(alice, 'friends', [
      'Bob',
      'bob',
      'x',
      'Alice',
      ...Array.from({ length: 20 }, (_, i) => `Ami${i}`),
    ]);
    const allowed = housing.get(0)!.allowed;
    assert.equal(allowed[0], 'Bob');
    assert.ok(!allowed.includes('x') && !allowed.includes('Alice'));
    assert.equal(new Set(allowed.map((n) => n.toLowerCase())).size, allowed.length);
    assert.equal(allowed.length, 12);
  });

  it('une maison inexistante est inconnue', () => {
    assert.deepEqual(housing.visit(9, 'hash-Bob', 'Bob'), { ok: false, error: 'unknown' });
  });

  it('la vue n’expose la liste des admis qu’au propriétaire', () => {
    housing.settings(alice, 'friends', ['Bob']);
    const home = housing.get(0)!;
    assert.deepEqual(housing.view(home, 'hash-Alice').allowed, ['Bob']);
    assert.equal(housing.view(home, 'hash-Alice').mine, true);
    assert.equal(housing.view(home, 'hash-Bob').allowed, undefined);
    assert.equal(housing.view(home, 'hash-Bob').mine, false);
  });
});

describe('animaux dans la vue d’une maison', () => {
  it('la vue reprend les animaux du propriétaire, pour tous les visiteurs', () => {
    const home = housing.claim(alice, 0);
    assert.ok(home.ok);
    const pets = [{ kind: 'chat', name: 'Minou' }];
    assert.deepEqual(housing.view(home.home, 'hash-Alice', pets).pets, pets);
    assert.deepEqual(housing.view(home.home, 'hash-Bob', pets).pets, pets);
    assert.deepEqual(housing.view(home.home, 'hash-Bob').pets, []);
  });
});

describe('courrier', () => {
  beforeEach(() => {
    housing.claim(alice, 0);
    // vide la boîte (lettre de bienvenue)
    for (const m of housing.mailbox('hash-Alice')) housing.deleteMail(alice, m.id);
  });

  it('dépose une lettre avec un objet joint, que le propriétaire récupère', () => {
    bob.inventory = [{ id: 'pizza', qty: 2 }];
    const sent = housing.sendMail(bob, 0, 'Une pizza pour toi !', 'pizza');
    assert.equal(sent.ok, true);
    assert.equal(countItem(bob.inventory, 'pizza'), 1);
    const [mail] = housing.mailbox('hash-Alice');
    assert.deepEqual(
      [mail?.from, mail?.text, mail?.item],
      ['Bob', 'Une pizza pour toi !', 'pizza'],
    );
    assert.deepEqual(housing.takeMail(alice, mail!.id), { ok: true, item: 'pizza' });
    assert.equal(countItem(alice.inventory, 'pizza'), 1);
    assert.deepEqual(housing.mailbox('hash-Alice'), []);
  });

  it('masque les mots interdits et refuse une lettre vide', () => {
    housing.sendMail(bob, 0, 'espèce de connard');
    assert.equal(housing.mailbox('hash-Alice')[0]?.text, 'espèce de *******');
    assert.deepEqual(housing.sendMail(bob, 0, '   '), { ok: false, error: 'invalid' });
  });

  it('refuse les outils, les objets que l’on n’a pas et les maisons vides', () => {
    bob.inventory = [{ id: 'rod', qty: 1, dur: 5 }];
    assert.deepEqual(housing.sendMail(bob, 0, 'Ma canne', 'rod'), { ok: false, error: 'invalid' });
    assert.deepEqual(housing.sendMail(bob, 0, 'Une pizza', 'pizza'), {
      ok: false,
      error: 'missing',
    });
    assert.deepEqual(housing.sendMail(bob, 5, 'Allô ?'), { ok: false, error: 'unknown' });
    assert.equal(bob.inventory.length, 1);
  });

  it('limite la boîte et garde la lettre si les poches sont pleines', () => {
    for (let i = 0; i < MAILBOX_CAPACITY; i++)
      assert.equal(housing.sendMail(bob, 0, `Lettre ${i}`).ok, true);
    assert.deepEqual(housing.sendMail(bob, 0, 'Trop'), { ok: false, error: 'limit' });
    bob.inventory = [{ id: 'pizza', qty: 1 }];
    for (const m of housing.mailbox('hash-Alice')) housing.deleteMail(alice, m.id);
    housing.sendMail(bob, 0, 'Cadeau', 'pizza');
    alice.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    const [mail] = housing.mailbox('hash-Alice');
    assert.deepEqual(housing.takeMail(alice, mail!.id), { ok: false, error: 'full' });
    assert.equal(housing.mailbox('hash-Alice').length, 1, 'la lettre reste dans la boîte');
  });

  it('une lettre ne se lit et ne se supprime que dans sa propre boîte', () => {
    housing.sendMail(bob, 0, 'Privé');
    const [mail] = housing.mailbox('hash-Alice');
    assert.deepEqual(housing.takeMail(bob, mail!.id), { ok: false, error: 'unknown' });
    assert.deepEqual(housing.deleteMail(bob, mail!.id), { ok: false, error: 'unknown' });
    assert.equal(housing.mailbox('hash-Alice').length, 1);
  });
});

describe('maisons et courrier dans SQLite', () => {
  it('retrouve les maisons, les meubles et les lettres après réouverture', () => {
    const db = new SqliteStore(':memory:');
    const h = new Housing(db, () => now);
    h.claim(alice, 3);
    alice.inventory = [{ id: 'sofa', qty: 1 }];
    h.place(alice, 'sofa', 2, 2, 1);
    h.settings(alice, 'friends', ['Bob']);
    h.sendMail(bob, 3, 'Coucou');
    const again = new Housing(db, () => now);
    const home = again.get(3)!;
    assert.deepEqual([home.owner, home.perm, home.allowed], ['Alice', 'friends', ['Bob']]);
    assert.deepEqual(home.furniture, [{ uid: 1, id: 'sofa', x: 2, z: 2, rot: 1 }]);
    assert.equal(again.mailbox('hash-Alice').length, 2); // bienvenue + Coucou
    again.release(alice);
    assert.equal(new Housing(db, () => now).get(3), undefined);
    db.close();
  });
});

describe('quartier résidentiel', () => {
  const CHATEAU = PLOT_COUNT - 1;

  it('emménager gratuitement dans le château, meubler toute la grande pièce', () => {
    const money = alice.money;
    assert.equal(housing.claim(alice, CHATEAU).ok, true);
    assert.equal(alice.money, money); // pas de loyer ni de prix
    const big = homeKind(CHATEAU);
    assert.equal(housing.place(alice, 'table', big.w - 2, big.d - 4, 0).ok, true); // hors d'une maison du village
    assert.deepEqual(housing.place(alice, 'chair', big.w / 2, big.d - 1, 0), {
      ok: false,
      error: 'door',
    });
  });

  it('la limite de meubles dépend du logement', () => {
    housing.claim(alice, CHATEAU);
    alice.inventory = [{ id: 'plant', qty: 200 }];
    const big = homeKind(CHATEAU);
    let placed = 0;
    for (let z = 1; z < big.d - 2; z++)
      for (let x = 0; x < big.w; x++) if (housing.place(alice, 'plant', x, z, 0).ok) placed++;
    assert.equal(placed, big.maxFurniture);
    assert.ok(placed > MAX_FURNITURE);
  });

  it('un seul logement : déménager d’une maison du village vers un appartement', () => {
    housing.claim(alice, 3);
    const flat = VILLAGE_PLOTS + 6;
    assert.deepEqual(housing.claim(alice, flat), { ok: false, error: 'has-home' });
    assert.equal(housing.move(alice, flat).ok, true);
    assert.equal(housing.byOwner('hash-Alice')?.plot, flat);
    assert.equal(housing.get(3), undefined);
  });
});
