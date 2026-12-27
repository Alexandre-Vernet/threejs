import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Fusion de la géométrie statique (« static batching »).
 *
 * Le village compte des milliers de petits objets (murs, toits, enseignes, clôtures, maisons du kit…) :
 * chacun coûtait un appel de dessin, plus un pour l'ombre. On fusionne tous ceux qui ne bougent jamais en
 * quelques gros maillages, regroupés par matériau et par case de 64 m (pour garder le frustum culling).
 * Les matériaux restent partagés : les effets jour/nuit (vitrines, enseignes lumineuses) continuent de marcher.
 *
 * Usage : `const snap = snapshotStatic(scene)`, faire tourner la simulation quelques secondes
 * (tout ce qui bouge est alors détecté), puis `bakeStatic(scene, snap)`.
 */

const CELL = 64;
const EPS = 1e-5;

export interface StaticSnapshot {
  items: { mesh: T.Mesh; m: Float64Array; inst?: Float32Array }[];
  /** état des matériaux au début de la simulation (pour repérer ceux qui sont animés) */
  mats: Map<T.Material, string>;
  /** position / rotation / échelle locales de chaque objet (pour figer ensuite ceux qui ne bougent pas) */
  trs: Map<T.Object3D, Float64Array>;
}

/** Instanciations statiques assez petites pour être fusionnées en géométrie classique. */
const MAX_EXPAND = 256;

const matState = (m: T.Material) => {
  const s = m as T.MeshStandardMaterial;
  return [s.color?.getHex(), s.emissive?.getHex(), s.emissiveIntensity, s.opacity, s.visible, s.map?.uuid].join('|');
};

const noop = T.Object3D.prototype.onBeforeRender;

const readTRS = (o: T.Object3D, out = new Float64Array(11)) => {
  const p = o.position, q = o.quaternion, s = o.scale;
  out[0] = p.x; out[1] = p.y; out[2] = p.z; out[3] = q.x; out[4] = q.y; out[5] = q.z; out[6] = q.w;
  out[7] = s.x; out[8] = s.y; out[9] = s.z; out[10] = o.children.length;
  return out;
};
const sameTRS = (o: T.Object3D, r: Float64Array) => {
  const p = o.position, q = o.quaternion, s = o.scale;
  return p.x === r[0] && p.y === r[1] && p.z === r[2] && q.x === r[3] && q.y === r[4] && q.z === r[5] && q.w === r[6] &&
    s.x === r[7] && s.y === r[8] && s.z === r[9] && o.children.length === r[10];
};

/**
 * Fige les matrices des sous-arbres immobiles (Three.js ne les parcourt plus à chaque image).
 * Sécurité : chaque image, une fraction des objets figés est vérifiée ; si du code en a déplacé un
 * (porte ouverte, objet ajouté…), tout son sous-arbre est dégelé définitivement.
 * Retourne la fonction de vérification à appeler une fois par image.
 */
export function freezeStatic(scene: T.Scene, snap: StaticSnapshot) {
  // selfStill : l'objet lui-même n'a pas bougé ; still : ni lui ni aucun descendant
  const self = new Map<T.Object3D, boolean>();
  const still = new Map<T.Object3D, boolean>();
  const isStill = (o: T.Object3D): boolean => {
    const r = snap.trs.get(o);
    const base = !o.userData['dynamic'] && !(o as T.Bone).isBone && !(o as T.Light).isLight && !(o as T.Camera).isCamera && o.matrixWorldAutoUpdate;
    // un objet créé par la fusion a une matrice fixe ; sinon il doit être resté à la même place pendant la simulation
    const me = base && (r ? o.matrixAutoUpdate && sameTRS(o, r) : !o.matrixAutoUpdate);
    let ok = me;
    for (const c of o.children) ok = isStill(c) && ok;
    self.set(o, me);
    still.set(o, ok);
    return ok;
  };
  isStill(scene);
  scene.updateMatrixWorld(true);
  // on ne fige un sous-arbre que si tous ses ancêtres sont eux-mêmes immobiles
  // (les rayons d'une grande roue ne bougent pas par rapport à la roue, mais la roue tourne)
  const roots: { root: T.Object3D; ancestors: T.Object3D[] }[] = [];
  const pick = (o: T.Object3D, chain: T.Object3D[]) => {
    for (const c of o.children) {
      if (!self.get(c)) continue;
      if (still.get(c)) roots.push({ root: c, ancestors: chain });
      else pick(c, [...chain, c]);
    }
  };
  pick(scene, []);
  // objets surveillés : le sous-arbre figé et ses ancêtres (si l'un d'eux bouge plus tard, on dégèle)
  const watch: { o: T.Object3D; root: T.Object3D; r: Float64Array }[] = [];
  let objects = 0;
  for (const { root, ancestors } of roots) {
    root.matrixWorldAutoUpdate = false;
    root.traverse((o) => { watch.push({ o, root, r: readTRS(o) }); objects++; });
    for (const a of ancestors) watch.push({ o: a, root, r: readTRS(a) });
  }
  let cursor = 0;
  const SLICE = Math.max(64, Math.ceil(watch.length / 12));
  const check = () => {
    for (let i = 0; i < SLICE && watch.length; i++) {
      if (cursor >= watch.length) cursor = 0;
      const w = watch[cursor++];
      if (!w.root.matrixWorldAutoUpdate && !sameTRS(w.o, w.r)) {
        w.root.matrixWorldAutoUpdate = true; // dégel définitif
        w.root.updateMatrixWorld(true);
      }
    }
  };
  return { roots: roots.length, objects, check };
}

/** Maillages candidats : visibles, ni animés par squelette, ni instanciés, ni marqués `userData.dynamic`. */
export function snapshotStatic(scene: T.Scene): StaticSnapshot {
  scene.updateMatrixWorld(true);
  const items: StaticSnapshot['items'] = [];
  const mats = new Map<T.Material, string>();
  const walk = (o: T.Object3D) => {
    if (!o.visible || o.userData['dynamic']) return;
    const mesh = o as T.Mesh;
    const im = o as T.InstancedMesh;
    if (mesh.isMesh) for (const mm of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mats.set(mm, matState(mm));
    if (im.isInstancedMesh) {
      if (!im.instanceColor && im.count <= MAX_EXPAND && o.frustumCulled && !Array.isArray(im.material) && im.geometry.attributes['position']) {
        items.push({ mesh: im, m: Float64Array.from(o.matrixWorld.elements), inst: Float32Array.from(im.instanceMatrix.array as ArrayLike<number>).subarray(0, im.count * 16) });
      }
    } else if (
      mesh.isMesh && !(o as T.SkinnedMesh).isSkinnedMesh &&
      (!Array.isArray(mesh.material) || (mesh.geometry.index && mesh.geometry.groups.length)) && o.frustumCulled && o.onBeforeRender === noop &&
      !Object.keys(mesh.geometry.morphAttributes).length && mesh.geometry.attributes['position']
    ) {
      items.push({ mesh, m: Float64Array.from(o.matrixWorld.elements) });
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  const trs = new Map<T.Object3D, Float64Array>();
  scene.traverse((o) => trs.set(o, readTRS(o)));
  return { items, mats, trs };
}

/** Attribut converti en Float32 non normalisé et non entrelacé (pour pouvoir fusionner des sources variées). */
const toFloat = (a: T.BufferAttribute | T.InterleavedBufferAttribute) => {
  const n = a.count, k = a.itemSize;
  const out = new Float32Array(n * k);
  for (let i = 0; i < n; i++) {
    out[i * k] = a.getX(i);
    if (k > 1) out[i * k + 1] = a.getY(i);
    if (k > 2) out[i * k + 2] = a.getZ(i);
    if (k > 3) out[i * k + 3] = a.getW(i);
  }
  return new T.BufferAttribute(out, k);
};

/** Maillage multi-matériaux (ex. auvent rayé) découpé en un maillage par groupe de faces. */
const explode = (mesh: T.Mesh): T.Mesh[] => {
  const src = mesh.geometry, mats = mesh.material as T.Material[], idx = src.index!.array;
  const out: T.Mesh[] = [];
  for (const gr of src.groups) {
    const m = mats[gr.materialIndex ?? 0];
    if (!m || !gr.count) continue;
    const g = new T.BufferGeometry();
    for (const n of Object.keys(src.attributes)) g.setAttribute(n, src.attributes[n]);
    g.setIndex(new T.BufferAttribute(Uint32Array.from(idx.slice(gr.start, gr.start + gr.count) as ArrayLike<number>), 1));
    const part = new T.Mesh(g, m);
    part.matrixAutoUpdate = false;
    part.matrix.copy(mesh.matrix);
    part.matrixWorld.copy(mesh.matrixWorld);
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    part.renderOrder = mesh.renderOrder;
    mesh.parent!.add(part);
    out.push(part);
  }
  mesh.parent!.remove(mesh);
  return out;
};

const rigidMats = new Map<string, T.MeshStandardMaterial>();

/**
 * Fusionne les maillages unis enfants directs de `g` (pas les sous-groupes articulés) en un seul maillage
 * à couleurs de sommets, dans le repère de `g`. Pour les objets mobiles composés de nombreuses pièces.
 */
export function mergeRigid(g: T.Object3D) {
  g.updateMatrix();
  const parts = g.children.filter((o): o is T.Mesh => {
    const m = o as T.Mesh, s = m.material as T.MeshStandardMaterial;
    return !!m.isMesh && !(m as T.InstancedMesh).isInstancedMesh && !(m as T.SkinnedMesh).isSkinnedMesh && !o.children.length &&
      !Array.isArray(s) && s.type === 'MeshStandardMaterial' && !s.map && !s.transparent && !(s.emissive.getHex() && s.emissiveIntensity > 0) &&
      !!m.geometry.attributes['normal'] && !m.geometry.attributes['color'];
  });
  const byKey = new Map<string, T.Mesh[]>();
  for (const m of parts) {
    const s = m.material as T.MeshStandardMaterial;
    const k = [Math.round(s.roughness * 10) / 10, Math.round(s.metalness * 10) / 10, s.side, s.flatShading ? 1 : 0, m.castShadow ? 1 : 0, m.receiveShadow ? 1 : 0].join('|');
    (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(m);
  }
  for (const [k, list] of byKey) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      m.updateMatrix();
      const src = m.geometry;
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', toFloat(src.attributes['position'] as T.BufferAttribute));
      geo.setAttribute('normal', toFloat(src.attributes['normal'] as T.BufferAttribute));
      const n = geo.attributes['position'].count, c = (m.material as T.MeshStandardMaterial).color;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      geo.setAttribute('color', new T.BufferAttribute(col, 3));
      geo.setIndex(src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i));
      if (m.matrix.determinant() < 0) {
        const ix = geo.index!.array as Uint32Array | Uint16Array;
        for (let i = 0; i + 2 < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
      geo.applyMatrix4(m.matrix);
      return geo;
    });
    const geo = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    if (!geo) continue;
    const [r, mt, side, flat] = k.split('|').map(Number);
    const mk = [r, mt, side, flat].join('|');
    let mat = rigidMats.get(mk);
    if (!mat) rigidMats.set(mk, (mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: mt, side: side as T.Side, flatShading: !!flat })));
    const out = new T.Mesh(geo, mat);
    out.castShadow = list[0].castShadow;
    out.receiveShadow = list[0].receiveShadow;
    for (const m of list) g.remove(m);
    g.add(out);
  }
}

const isStillVisible = (o: T.Object3D | null): boolean => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

export function bakeStatic(scene: T.Scene, snap: StaticSnapshot) {
  scene.updateMatrixWorld(true);
  // 1. on écarte tout ce qui a bougé ou changé de visibilité pendant la simulation
  const keep: T.Mesh[] = [];
  for (const { mesh, m, inst } of snap.items) {
    if (!mesh.parent || !isStillVisible(mesh)) continue;
    const e = mesh.matrixWorld.elements;
    let moved = false;
    for (let i = 0; i < 16; i++) if (Math.abs(e[i] - m[i]) > EPS) { moved = true; break; }
    if (inst) {
      const im = mesh as T.InstancedMesh;
      if (im.count * 16 !== inst.length) moved = true;
      const a = im.instanceMatrix.array;
      for (let i = 0; !moved && i < inst.length; i++) if (Math.abs(a[i] - inst[i]) > EPS) moved = true;
    }
    if (moved) { mesh.userData['batch'] = 'moved'; continue; }
    if (Array.isArray(mesh.material)) keep.push(...explode(mesh));
    else keep.push(mesh);
  }

  // matériaux identiques fusionnés (uniquement les opaques sans émission, qui n'ont pas changé pendant la simulation :
  // les matériaux animés — enseignes, gyrophares, vitrines — restent intacts)
  const canon = new Map<string, T.Material>();
  const canonical = (m: T.Material): T.Material => {
    const s = m as T.MeshStandardMaterial;
    if (m.type !== 'MeshStandardMaterial' || m.transparent || s.emissive?.getHex() !== 0 && s.emissiveIntensity > 0) return m;
    if (snap.mats.get(m) !== matState(m)) return m;
    const k = [s.color.getHex(), s.roughness, s.metalness, s.map?.uuid, s.normalMap?.uuid, s.side, s.flatShading, s.vertexColors, s.wireframe, s.alphaTest, s.envMap?.uuid].join('|');
    const c = canon.get(k);
    if (c) return c;
    canon.set(k, m);
    return m;
  };
  for (const mesh of keep) mesh.material = canonical(mesh.material as T.Material);

  // matériaux unis (couleur simple, sans texture ni émission, jamais modifiés) : la couleur passe dans les sommets
  // et tous ceux qui ont la même rugosité / métallicité partagent un seul matériau → beaucoup moins d'appels de dessin
  const tints = new Map<T.Mesh, T.Color>();
  const vcMats = new Map<string, T.MeshStandardMaterial>();
  const origMat = new Map<T.Mesh, T.Material>();
  for (const mesh of keep) {
    const s = mesh.material as T.MeshStandardMaterial;
    if (s.type !== 'MeshStandardMaterial' || s.transparent || s.map || s.normalMap || s.roughnessMap || s.metalnessMap || s.aoMap || s.alphaMap || s.envMap || s.vertexColors || s.wireframe || s.alphaTest > 0) continue;
    if (s.emissive.getHex() !== 0 && s.emissiveIntensity > 0) continue;
    if (snap.mats.get(s) !== matState(s) || !s.visible || s.polygonOffset || !s.depthWrite || !s.depthTest || !s.fog) continue;
    if (mesh.geometry.attributes['color'] || !mesh.geometry.attributes['normal']) continue;
    const r = Math.round(s.roughness * 10) / 10, mt = Math.round(s.metalness * 10) / 10;
    const k = [r, mt, s.side, s.flatShading ? 1 : 0].join('|');
    let vc = vcMats.get(k);
    if (!vc) vcMats.set(k, (vc = new T.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: mt, side: s.side, flatShading: s.flatShading })));
    tints.set(mesh, s.color.clone());
    origMat.set(mesh, s);
    mesh.material = vc;
  }
  const attrsOf = (mesh: T.Mesh) => tints.has(mesh)
    ? ['normal', 'position']
    : Object.keys(mesh.geometry.attributes).filter((n) => n === 'position' || n === 'normal' || n === 'uv' || n === 'color').sort();

  // 2. regroupement par matériau, attributs, ombres et case
  const groups = new Map<string, T.Mesh[]>();
  const center = new T.Vector3();
  for (const mesh of keep) {
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    center.copy(g.boundingSphere!.center).applyMatrix4(mesh.matrixWorld);
    const attrs = attrsOf(mesh);
    const mat = mesh.material as T.Material;
    const key = [mat.uuid, attrs.join(','), mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0, mesh.renderOrder, Math.floor(center.x / CELL), Math.floor(center.z / CELL)].join('|');
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(mesh);
  }

  // combien de maillages utilisent chaque géométrie (pour libérer celles qui ne servent plus)
  const users = new Map<T.BufferGeometry, number>();
  scene.traverse((o) => {
    const g = (o as T.Mesh).geometry;
    if (g) users.set(g, (users.get(g) ?? 0) + 1);
  });

  let merged = 0, removed = 0;
  const batches = new T.Group();
  batches.name = 'static-batches';
  batches.matrixAutoUpdate = false;
  for (const list of groups.values()) {
    if (list.length < 2) {
      const orig = origMat.get(list[0]);
      if (orig) list[0].material = orig;
      list[0].userData['batch'] = 'alone';
      continue;
    }
    const attrs = attrsOf(list[0]);
    const geos: T.BufferGeometry[] = [];
    const im4 = new T.Matrix4(), w4 = new T.Matrix4();
    for (const mesh of list) {
      const src = mesh.geometry;
      const im = mesh as T.InstancedMesh;
      const n = im.isInstancedMesh ? im.count : 1;
      for (let k = 0; k < n; k++) {
      if (im.isInstancedMesh) {
        im.getMatrixAt(k, im4);
        w4.multiplyMatrices(mesh.matrixWorld, im4);
      } else w4.copy(mesh.matrixWorld);
      const g = new T.BufferGeometry();
      for (const n of attrs) g.setAttribute(n, toFloat(src.attributes[n] as T.BufferAttribute));
      const count = g.attributes['position'].count;
      const tint = tints.get(mesh);
      if (tint) {
        const col = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) { col[i * 3] = tint.r; col[i * 3 + 1] = tint.g; col[i * 3 + 2] = tint.b; }
        g.setAttribute('color', new T.BufferAttribute(col, 3));
      }
      let index: number[] | Uint32Array;
      if (src.index) index = Uint32Array.from(src.index.array as ArrayLike<number>);
      else index = Uint32Array.from({ length: count }, (_, i) => i);
      // respecte une éventuelle plage de dessin
      const start = src.drawRange.start, end = Math.min(index.length, src.drawRange.start + src.drawRange.count);
      if (start > 0 || end < index.length) index = index.slice(start, end);
      // miroir (échelle négative) : on inverse l'ordre des sommets pour garder les faces visibles
      if (w4.determinant() < 0) {
        for (let i = 0; i + 2 < index.length; i += 3) {
          const t = index[i + 1];
          index[i + 1] = index[i + 2];
          index[i + 2] = t;
        }
      }
      g.setIndex(new T.BufferAttribute(index as Uint32Array, 1));
      g.applyMatrix4(w4);
      geos.push(g);
      }
    }
    const geo = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geo) continue;
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const first = list[0];
    const out = new T.Mesh(geo, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    out.renderOrder = first.renderOrder;
    out.matrixAutoUpdate = false;
    batches.add(out);
    merged++;
    for (const mesh of list) {
      mesh.parent?.remove(mesh);
      removed++;
      const n = (users.get(mesh.geometry) ?? 1) - 1;
      users.set(mesh.geometry, n);
      if (n <= 0) mesh.geometry.dispose();
    }
  }
  scene.add(batches);
  batches.updateMatrixWorld(true);
  return { candidates: snap.items.length, static: keep.length, removed, batches: merged };
}
