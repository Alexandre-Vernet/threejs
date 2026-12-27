import * as T from 'three';
import { CAR_MODELS, normalizeLength } from '../core/assets';
import { Rng } from '../core/rng';
import { Ctx } from './context';

const TINTS = [0xffffff, 0xffffff, 0xffb4b4, 0xb4d2ff, 0xb8ffc0, 0xffe48c, 0xe0b8ff, 0xffc890];

let glowTexture: T.Texture | undefined;
const glow = () => {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTexture = new T.CanvasTexture(c);
  return glowTexture;
};

export interface CarModel {
  /** groupe racine : posé sur le sol, centré, l'avant du véhicule regarde vers -Z local */
  holder: T.Group;
  length: number;
  width: number;
  front: T.Sprite[];
  rear: T.Sprite[];
  modelPath: string;
  setLights(night: number, braking: boolean): void;
}

/** Repeint une voiture (couleur du joueur) : la teinte se mélange à la texture d'origine pour garder les détails. */
export function tintCar(model: CarModel, color: number) {
  const tint = new T.Color(0xffffff).lerp(new T.Color(color), 0.7);
  model.holder.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh) (m.material as T.MeshStandardMaterial).color.copy(tint);
  });
}

/** Construit une voiture à l'échelle réelle (~4,4 m), avec phares et feux arrière pour la nuit. */
export function makeCar(ctx: Ctx, rng: Rng, modelPath = rng.pick(CAR_MODELS)): CarModel {
  const raw = ctx.assets.clone(modelPath);
  const isTruck = modelPath.includes('truck');
  const holder = normalizeLength(raw, isTruck ? 6.6 : 4.4);
  holder.userData['dynamic'] = true; // jamais fusionné dans la géométrie statique

  // Teinte aléatoire : on clone le matériau pour ne pas colorer toutes les voitures
  const tint = new T.Color(rng.pick(TINTS));
  raw.traverse((o) => {
    const m = o as T.Mesh;
    if (!m.isMesh) return;
    const mat = (m.material as T.MeshStandardMaterial).clone();
    mat.color.copy(tint);
    m.material = mat;
  });

  const box = new T.Box3().setFromObject(holder);
  const size = box.getSize(new T.Vector3());
  const front: T.Sprite[] = [];
  const rear: T.Sprite[] = [];
  const mkSprite = (color: number, x: number, z: number, scale: number) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glow(), color, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    s.position.set(x, size.y * 0.35, z);
    s.scale.setScalar(scale);
    holder.add(s);
    return s;
  };
  for (const sx of [-1, 1]) {
    front.push(mkSprite(0xfff2c8, sx * size.x * 0.28, -size.z / 2 - 0.1, 2.4));
    rear.push(mkSprite(0xff2418, sx * size.x * 0.3, size.z / 2 + 0.05, 1.1));
  }

  return {
    holder,
    length: size.z,
    width: size.x,
    front,
    rear,
    modelPath,
    setLights(night, braking) {
      for (const s of front) (s.material as T.SpriteMaterial).opacity = night * 0.95;
      for (const s of rear) (s.material as T.SpriteMaterial).opacity = Math.max(night * 0.45, braking ? 1 : 0);
    },
  };
}
