import * as T from 'three';
import { furnitureDef } from '@rivecourt/shared';
import { CHARACTER_MODELS } from '../core/assets';
import type { Ctx } from './context';
import { makeFurniture } from './furniture-models';
import { makePet } from './pets';

const SIZE = 192;
const BACKGROUND = 0xe8f0f6;

/**
 * Aperçus des articles des boutiques : chaque objet est dessiné une fois dans une cible de rendu hors écran (avec le
 * moteur du jeu, donc exactement comme chez soi), puis gardé sous forme d'image. Rien n'est redessiné à chaque image :
 * le coût se limite à un petit rendu la première fois qu'on regarde un article.
 */
export class Previews {
  private cache = new Map<string, string>();
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(32, 1, 0.05, 80);
  private target?: T.WebGLRenderTarget;
  private canvas?: HTMLCanvasElement;

  constructor(private ctx: Ctx) {
    this.scene.background = new T.Color(BACKGROUND);
    this.scene.add(new T.AmbientLight(0xffffff, 1.5), new T.HemisphereLight(0xffffff, 0xb8c4d0, 1.1));
    const sun = new T.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2.5, 4, 3.5);
    this.scene.add(sun);
  }

  /** Aperçu d'un meuble (image `data:`), ou une chaîne vide si le rendu est impossible. */
  furniture(id: string): string {
    return this.get(`f:${id}`, () => {
      const def = furnitureDef(id);
      if (!def) return null;
      // les lustres pendent du plafond : une pièce basse suffit pour les cadrer de près
      const g = makeFurniture(def, 0, def.layer === 'ceiling' ? 1.8 : 3.4);
      return { obj: g, yaw: def.layer === 'wall' ? 0.25 : 0.7, lift: def.layer === 'floor' ? 0.95 : 0.4 };
    });
  }

  /** Aperçu d'un animal. */
  pet(kind: string): string {
    return this.get(`p:${kind}`, () => {
      const m = makePet(kind, 'apercu');
      if (!m) return null;
      m.update(0, 0, { moving: false, joy: 0 });
      return { obj: m.group, yaw: 0.75, lift: 0.3 };
    });
  }

  /** Aperçu d'un personnage (avatar `i`), debout dans sa pose d'attente, vu de trois quarts. */
  character(i: number): string {
    return this.get(`c:${i}`, () => {
      const path = CHARACTER_MODELS[((i % CHARACTER_MODELS.length) + CHARACTER_MODELS.length) % CHARACTER_MODELS.length]!;
      const model = this.ctx.assets.clone(path);
      const clip = this.ctx.assets.animations(path).find((c) => c.name === 'idle');
      if (clip) {
        const mixer = new T.AnimationMixer(model);
        mixer.clipAction(clip).play();
        mixer.update(0.4);
      }
      return { obj: model, yaw: 0.45, lift: 0.12, zoom: 0.78 };
    });
  }

  private get(key: string, make: () => { obj: T.Object3D; yaw: number; lift: number; zoom?: number } | null): string {
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    let url = '';
    try {
      const m = make();
      if (m) url = this.shoot(m.obj, m.yaw, m.lift, m.zoom);
    } catch {
      url = '';
    }
    this.cache.set(key, url);
    return url;
  }

  /** Cadre l'objet (vu de trois quarts, légèrement de haut) et le photographie. */
  private shoot(obj: T.Object3D, yaw: number, lift: number, zoom = 1): string {
    const r = this.ctx.renderer;
    this.scene.add(obj);
    obj.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(obj);
    const center = bounds.getCenter(new T.Vector3());
    const radius = Math.max(0.2, bounds.getSize(new T.Vector3()).length() / 2);
    const dist = (radius / Math.sin(T.MathUtils.degToRad(this.camera.fov / 2))) * 0.95 * zoom;
    this.camera.position.set(center.x + Math.sin(yaw) * Math.cos(lift) * dist, center.y + Math.sin(lift) * dist, center.z + Math.cos(yaw) * Math.cos(lift) * dist);
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld(true);

    this.target ??= new T.WebGLRenderTarget(SIZE, SIZE, { colorSpace: T.SRGBColorSpace, samples: 4 });
    const prev = r.getRenderTarget();
    const prevShadow = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(this.scene, this.camera);
    const px = new Uint8Array(SIZE * SIZE * 4);
    r.readRenderTargetPixels(this.target, 0, 0, SIZE, SIZE, px);
    r.setRenderTarget(prev);
    r.shadowMap.autoUpdate = prevShadow;
    this.scene.remove(obj);

    // les lignes sortent de bas en haut : on les retourne en les recopiant dans un canvas 2D
    const canvas = (this.canvas ??= Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }));
    const g = canvas.getContext('2d')!;
    const img = g.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) img.data.set(px.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
    g.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  }
}
