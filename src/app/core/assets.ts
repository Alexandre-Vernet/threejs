import * as T from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export const CAR_MODELS = [
  'models/car/vehicle-racer.glb',
  'models/car/vehicle-speedster.glb',
  'models/car/vehicle-suv.glb',
  'models/car/vehicle-truck.glb',
  'models/car/vehicle-vintage-racer.glb',
];

export const CHARACTER_MODELS = ['male', 'female'].flatMap((g) =>
  'abcdef'.split('').map((l) => `models/characters/character-${g}-${l}.glb`),
);

/** Les 21 maisons du kit (a → u). L'ancien code n'en utilisait que 15 (a → o). */
export const BUILDING_MODELS = 'abcdefghijklmnopqrstu'
  .split('')
  .map((l) => `models/city-kit/glb/building-type-${l}.glb`);

export const KIT = (name: string) => `models/city-kit/glb/${name}.glb`;

/**
 * Chargement des modèles GLB avec cache : chaque fichier n'est téléchargé et décodé qu'une seule fois
 * (l'ancien code rechargeait le même fichier pour chaque maison / clôture / voiture).
 */
export class Assets {
  private loader = new GLTFLoader();
  private cache = new Map<string, GLTF>();

  async preload(paths: string[], onProgress?: (done: number, total: number) => void) {
    const unique = [...new Set(paths)];
    let done = 0;
    await Promise.all(
      unique.map(async (p) => {
        if (!this.cache.has(p)) this.cache.set(p, await this.loader.loadAsync(p));
        onProgress?.(++done, unique.length);
      }),
    );
  }

  gltf(path: string): GLTF {
    const g = this.cache.get(path);
    if (!g) throw new Error(`Modèle non préchargé : ${path}`);
    return g;
  }

  /** Clone indépendant (squelettes inclus) ; les matériaux et géométries restent partagés. */
  clone(path: string, shadows = true): T.Object3D {
    const obj = SkeletonUtils.clone(this.gltf(path).scene);
    if (shadows) {
      obj.traverse((o) => {
        if ((o as T.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    }
    return obj;
  }

  animations(path: string): T.AnimationClip[] {
    return this.gltf(path).animations;
  }

  /** Taille de la boîte englobante du modèle à l'échelle 1. */
  size(path: string): T.Vector3 {
    return new T.Box3().setFromObject(this.gltf(path).scene).getSize(new T.Vector3());
  }

  /**
   * Version instanciée d'un modèle : un draw call par maillage et par « case » de la carte (64 m),
   * pour des centaines d'arbres / clôtures / buissons. Le découpage en cases permet le frustum culling
   * (caméra et caméra d'ombres) : seules les cases visibles sont dessinées.
   */
  instanced(path: string, matrices: T.Matrix4[], shadows = true, cell = 64): T.Group {
    const root = this.gltf(path).scene;
    root.updateMatrixWorld(true);
    const group = new T.Group();
    const buckets = new Map<string, T.Matrix4[]>();
    for (const m of matrices) {
      const key = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
      (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(m);
    }
    const tmp = new T.Matrix4();
    root.traverse((o) => {
      const mesh = o as T.Mesh;
      if (!mesh.isMesh) return;
      for (const list of buckets.values()) {
        const inst = new T.InstancedMesh(mesh.geometry, mesh.material, list.length);
        list.forEach((mat, i) => inst.setMatrixAt(i, tmp.multiplyMatrices(mat, mesh.matrixWorld)));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = shadows;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        group.add(inst);
      }
    });
    return group;
  }
}

/** Enveloppe `obj` dans un groupe, mis à l'échelle à une hauteur donnée et posé sur y = 0. */
export const normalizeHeight = (obj: T.Object3D, height: number) => {
  const box = new T.Box3().setFromObject(obj);
  const holder = new T.Group();
  const s = height / (box.max.y - box.min.y);
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  const b2 = new T.Box3().setFromObject(obj);
  obj.position.y -= b2.min.y;
  holder.add(obj);
  return holder;
};

/** Enveloppe `obj`, mis à l'échelle pour que sa plus grande dimension horizontale vaille `length`, posé sur y = 0 et centré. */
export const normalizeLength = (obj: T.Object3D, length: number) => {
  const box = new T.Box3().setFromObject(obj);
  const size = box.getSize(new T.Vector3());
  const s = length / Math.max(size.x, size.z);
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  const b2 = new T.Box3().setFromObject(obj);
  const c = b2.getCenter(new T.Vector3());
  obj.position.set(obj.position.x - c.x, obj.position.y - b2.min.y, obj.position.z - c.z);
  const holder = new T.Group();
  holder.add(obj);
  return holder;
};
