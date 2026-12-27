import * as T from 'three';
import { PROJECTS, type ProjectState } from '@rivecourt/shared';
import type { Ctx } from './context';
import { box, canvasTex, cyl, mat } from './kit';

/** Emplacement du kiosque (place du marché, à l'ouest du sapin) et du panneau d'information. */
const KIOSK = { x: 44, z: -50 };
const BOARD = { x: 36.8, z: -43.6 };
const POSTS = 8;
const BASE_TOP = 0.3;

const BUNTING = [0xe53935, 0xffd23f, 0x4a8fe0, 0x7cb342, 0xff8a3c, 0xc07bff];

/** Segments de guirlande : entre les lampadaires de la place (mêmes coordonnées que `buildPlaza`). */
function garlandSegments(): { a: T.Vector3; b: T.Vector3 }[] {
  const lampTop = 5.1;
  const out: { a: T.Vector3; b: T.Vector3 }[] = [];
  const pt = (x: number, z: number) => new T.Vector3(x, lampTop, z);
  for (const z of [-14.5, -82]) for (let x = 36; x < 92; x += 14) out.push({ a: pt(x, z), b: pt(x + 14, z) });
  for (const x of [31, 86]) for (let zz = -34; zz > -76; zz -= 14) out.push({ a: pt(x, zz), b: pt(x, zz - 14) });
  return out;
}

/**
 * Les projets du village financés par les dons des habitants : un chantier de kiosque à musique qui s'élève poteau
 * par poteau, des guirlandes lumineuses qui s'allument segment par segment, et un panneau qui affiche l'avancement.
 * Tout est piloté par `setState` (état envoyé par le serveur) ; hors ligne, rien n'est construit.
 */
export class VillageProjects {
  private posts: { mesh: T.Object3D; collider: { enabled?: boolean } }[] = [];
  private roof = new T.Group();
  private garlands: T.Group[] = [];
  private bulbMat = new T.MeshBasicMaterial({ color: 0xffffff });
  private boardMat: T.MeshStandardMaterial;
  private state: ProjectState = { done: [], top: [] };
  private shown = '';

  constructor(
    private ctx: Ctx,
    private hooks: { open: () => void },
  ) {
    this.boardMat = new T.MeshStandardMaterial({ map: this.boardTexture(), roughness: 0.8 });
    this.buildKiosk();
    this.buildGarlands();
    this.buildBoard();
    ctx.updaters.push(() => {
      // les ampoules brillent davantage la nuit
      this.bulbMat.color.setScalar(0.55 + 0.45 * ctx.env.night);
    });
    this.apply();
  }

  /** Part de réalisation d'un projet : 0 (rien), 1 (terminé). */
  private progress(id: string): number {
    if (this.state.done.includes(id)) return 1;
    const cur = this.state.current;
    return cur && cur.id === id ? cur.funded / cur.cost : 0;
  }

  setState(state: ProjectState) {
    this.state = state;
    this.apply();
  }

  private apply() {
    const kiosk = this.progress('kiosque');
    const nPosts = kiosk >= 1 ? POSTS : Math.floor(kiosk * POSTS);
    this.posts.forEach((p, i) => {
      p.mesh.visible = i < nPosts;
      p.collider.enabled = i < nPosts;
    });
    this.roof.visible = kiosk >= 1;

    const gar = this.progress('guirlandes');
    const nSeg = gar >= 1 ? this.garlands.length : Math.floor(gar * this.garlands.length);
    this.garlands.forEach((g, i) => (g.visible = i < nSeg));

    const key = JSON.stringify(this.state);
    if (key !== this.shown) {
      this.shown = key;
      this.boardMat.map?.dispose();
      this.boardMat.map = this.boardTexture();
      this.boardMat.needsUpdate = true;
    }
  }

  // ---------- kiosque à musique ----------

  private buildKiosk() {
    const { ctx } = this;
    const g = new T.Group();
    g.position.set(KIOSK.x, 0.1, KIOSK.z);
    g.userData['dynamic'] = true;
    const wood = mat(0x8a5a35);
    const paint = mat(0xf4efe2);
    const green = mat(0x2f7d5b);

    // plancher : visible dès le début du chantier
    g.add(cyl(3.7, 3.9, BASE_TOP - 0.1, mat(0xb9b4a8), 0, (BASE_TOP - 0.1) / 2, 0, 24));
    g.add(cyl(3.5, 3.5, 0.06, wood, 0, BASE_TOP - 0.07, 0, 24));
    for (let i = 0; i < POSTS; i++) {
      const a = (i / POSTS) * Math.PI * 2 + Math.PI / POSTS;
      const px = Math.sin(a) * 3.2,
        pz = Math.cos(a) * 3.2;
      const post = new T.Group();
      post.position.set(px, 0, pz);
      post.add(cyl(0.13, 0.15, 3.0, paint, 0, BASE_TOP + 1.5, 0, 8));
      post.add(box(0.5, 0.18, 0.5, green, 0, BASE_TOP + 0.09, 0, false));
      g.add(post);
      const c = ctx.colliders.addCircle(KIOSK.x + px, KIOSK.z + pz, 0.22, 4);
      this.posts.push({ mesh: post, collider: c });
    }

    // toit : n'apparaît que quand le kiosque est terminé
    this.roof.add(cyl(3.7, 3.7, 0.3, green, 0, BASE_TOP + 3.1, 0, 8));
    const cone = new T.Mesh(new T.ConeGeometry(4.2, 1.8, 8), green);
    cone.position.y = BASE_TOP + 4.15;
    cone.castShadow = true;
    this.roof.add(cone);
    this.roof.add(cyl(0.08, 0.08, 0.9, wood, 0, BASE_TOP + 5.5, 0, 6));
    const flag = box(0.7, 0.35, 0.04, mat(0xe53935), 0.38, BASE_TOP + 5.75, 0, false);
    this.roof.add(flag);
    // fanions sous le toit
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const f = box(0.28, 0.4, 0.03, mat(BUNTING[i % BUNTING.length]!), Math.sin(a) * 3.55, BASE_TOP + 2.75, Math.cos(a) * 3.55, false);
      f.rotation.y = a;
      this.roof.add(f);
    }
    // garde-corps entre les poteaux (sauf à l'entrée sud)
    for (let i = 0; i < POSTS; i++) {
      if (i === 0 || i === POSTS - 1) continue;
      const a1 = (i / POSTS) * Math.PI * 2 + Math.PI / POSTS;
      const a2 = ((i + 1) / POSTS) * Math.PI * 2 + Math.PI / POSTS;
      const mx = (Math.sin(a1) + Math.sin(a2)) * 1.6,
        mz = (Math.cos(a1) + Math.cos(a2)) * 1.6;
      const rail = box(2.5, 0.09, 0.09, wood, mx, BASE_TOP + 0.95, mz, false);
      rail.rotation.y = Math.atan2(Math.sin(a2) - Math.sin(a1), Math.cos(a2) - Math.cos(a1)) + Math.PI / 2;
      this.roof.add(rail);
    }
    g.add(this.roof);
    ctx.scene.add(g);

    // on monte sur le plancher
    ctx.groundHeights.push((x, z) => ((x - KIOSK.x) ** 2 + (z - KIOSK.z) ** 2 < 3.6 * 3.6 ? 0.36 : null));
    ctx.minimapStatics.push((c) => {
      c.fillStyle = '#9b8f7a';
      c.beginPath();
      c.arc(KIOSK.x, KIOSK.z, 3.7, 0, Math.PI * 2);
      c.fill();
    });
  }

  // ---------- guirlandes ----------

  private buildGarlands() {
    const colors = BUNTING.map((c) => new T.Color(c));
    for (const seg of garlandSegments()) {
      const g = new T.Group();
      g.userData['dynamic'] = true;
      const len = seg.a.distanceTo(seg.b);
      // la guirlande s'affaisse au milieu (le point de contrôle d'une courbe quadratique est deux fois plus bas que le creux)
      const sag = Math.min(1, len * 0.08);
      const control = seg.a.clone().lerp(seg.b, 0.5);
      control.y -= sag * 2;
      const curve = new T.QuadraticBezierCurve3(seg.a, control, seg.b);
      g.add(new T.Mesh(new T.TubeGeometry(curve, 16, 0.025, 5), mat(0x2b2118)));
      const n = Math.max(6, Math.round(len / 1.4));
      const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.11, 6, 5), this.bulbMat, n);
      const m = new T.Matrix4();
      for (let i = 0; i < n; i++) {
        const p = curve.getPoint((i + 0.5) / n);
        m.makeTranslation(p.x, p.y - 0.1, p.z);
        bulbs.setMatrixAt(i, m);
        bulbs.setColorAt(i, colors[i % colors.length]!);
      }
      g.add(bulbs);
      g.visible = false;
      this.ctx.scene.add(g);
      this.garlands.push(g);
    }
  }

  // ---------- panneau ----------

  private boardTexture() {
    const s = this.state;
    const cur = s.current && PROJECTS.find((p) => p.id === s.current!.id);
    return canvasTex(512, 320, (g, w, h) => {
      g.fillStyle = '#5b3d22';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f4e4b8';
      g.fillRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#3a2a1a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 34px "Segoe UI", sans-serif';
      g.fillText('PROJETS DU VILLAGE', w / 2, 52);
      if (cur && s.current) {
        g.font = 'bold 38px "Segoe UI Emoji", "Segoe UI", sans-serif';
        g.fillText(`${cur.icon} ${cur.name}`, w / 2, 125);
        g.fillStyle = '#c9b78a';
        g.fillRect(50, 175, w - 100, 34);
        g.fillStyle = '#4caf50';
        g.fillRect(50, 175, ((w - 100) * s.current.funded) / s.current.cost, 34);
        g.fillStyle = '#3a2a1a';
        g.font = 'bold 28px "Segoe UI", sans-serif';
        g.fillText(`${s.current.funded} / ${s.current.cost} pièces`, w / 2, 235);
        g.font = '22px "Segoe UI", sans-serif';
        g.fillText('Appuyez sur E pour participer', w / 2, 278);
      } else {
        g.font = 'bold 36px "Segoe UI", sans-serif';
        g.fillText('Tout est terminé !', w / 2, 150);
        g.font = '24px "Segoe UI", sans-serif';
        g.fillText('Merci à tous les habitants ✓', w / 2, 210);
      }
    });
  }

  private buildBoard() {
    const { ctx } = this;
    const g = new T.Group();
    g.position.set(BOARD.x, 0.1, BOARD.z);
    g.rotation.y = Math.PI / 2; // la face regarde vers +X (vers le kiosque)
    g.userData['dynamic'] = true;
    const wood = mat(0x6b4a2b);
    g.add(box(0.14, 2.2, 0.14, wood, -1.2, 1.1, 0));
    g.add(box(0.14, 2.2, 0.14, wood, 1.2, 1.1, 0));
    g.add(box(2.8, 1.75, 0.12, wood, 0, 1.7, 0));
    const face = new T.Mesh(new T.PlaneGeometry(2.6, 1.62), this.boardMat);
    face.position.set(0, 1.7, 0.07);
    g.add(face);
    ctx.scene.add(g);
    ctx.colliders.addBox(BOARD.x - 0.3, BOARD.x + 0.3, BOARD.z - 1.4, BOARD.z + 1.4, 3);
    ctx.interactables.push({
      pos: new T.Vector3(BOARD.x + 1, 0, BOARD.z),
      radius: 4.5,
      label: () => 'Lire le panneau des projets du village',
      action: () => this.hooks.open(),
    });
  }
}
