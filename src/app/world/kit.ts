import * as T from 'three';

/** Petits utilitaires pour fabriquer des éléments procéduraux (matériaux partagés, textures canvas, boîtes). */

const matCache = new Map<string, T.MeshStandardMaterial>();

export const mat = (color: number, opts: T.MeshStandardMaterialParameters = {}) => {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new T.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });
    matCache.set(key, m);
  }
  return m;
};

export const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/** Panneau avec du texte (enseignes). */
export const signTexture = (text: string, bg: string, fg = '#fff', w = 512, h = 128) =>
  canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg;
    g.font = `bold ${Math.min(76, (w - 60) / (text.length * 0.62))}px "Segoe UI", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });

export const stripeTexture = (a: string, b: string, n = 8) =>
  canvasTex(64 * n, 32, (g, w, h) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? b : a;
      g.fillRect((i * w) / n, 0, w / n + 1, h);
    }
  });

export const brickTexture = (base = '#a8553a') =>
  canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d9cdb8';
    g.fillRect(0, 0, w, h);
    const bh = 16, bw = 42;
    for (let y = 0; y < h / bh; y++) {
      for (let x = -1; x < w / bw + 1; x++) {
        const shade = 0.88 + Math.random() * 0.24;
        const col = new T.Color(base).multiplyScalar(shade);
        g.fillStyle = `#${col.getHexString()}`;
        g.fillRect(x * bw + (y % 2 ? bw / 2 : 0) + 2, y * bh + 2, bw - 4, bh - 4);
      }
    }
  });

export const roofTexture = (base = '#b4492b') =>
  canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) {
      g.fillStyle = y % 2 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
      g.fillRect(0, y * 32, w, 28);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, y * 32 + 28, w, 4);
    }
  });

export const box = (w: number, h: number, d: number, material: T.Material, x = 0, y = 0, z = 0, shadow = true) => {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
};

export const cyl = (rt: number, rb: number, h: number, material: T.Material, x = 0, y = 0, z = 0, seg = 16) => {
  const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

export const sphere = (r: number, material: T.Material, x = 0, y = 0, z = 0, seg = 12) => {
  const m = new T.Mesh(new T.SphereGeometry(r, seg, seg - 2), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

/** Toit à deux pans : arête le long de X, base largeur w (x) × profondeur d (z), hauteur h. */
export const gableRoof = (w: number, d: number, h: number, material: T.Material, overhang = 0.5) => {
  const shape = new T.Shape();
  shape.moveTo(-d / 2 - overhang, 0);
  shape.lineTo(d / 2 + overhang, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new T.ExtrudeGeometry(shape, { depth: w + overhang * 2, bevelEnabled: false });
  geo.translate(0, 0, -(w + overhang * 2) / 2);
  geo.rotateY(Math.PI / 2); // l'extrusion (z) devient l'axe x
  // UV mondiaux simples pour la texture de tuiles
  const uv = geo.attributes['uv'] as T.BufferAttribute;
  const pos = geo.attributes['position'] as T.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.12, pos.getY(i) * 0.12 + pos.getZ(i) * 0.12);
  const m = new T.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

/** Anime l'émission des fenêtres selon la nuit (matériau partagé par tous les bâtiments procéduraux). */
export const windowMaterial = new T.MeshStandardMaterial({
  color: 0x8fc8ee,
  roughness: 0.15,
  metalness: 0.3,
  emissive: 0xffd58a,
  emissiveIntensity: 0,
  transparent: true,
  opacity: 0.85,
});

export interface InstanceItem {
  matrix: T.Matrix4;
  color?: T.Color;
}

/**
 * Instances découpées en cases (frustum culling) ; `visibleRange` > 0 masque les cases trop éloignées
 * (appeler `update(camera)` de temps en temps).
 */
export const chunkedInstances = (geo: T.BufferGeometry, material: T.Material, items: InstanceItem[], cell: number, shadows = false) => {
  const group = new T.Group();
  const buckets = new Map<string, InstanceItem[]>();
  for (const it of items) {
    const key = `${Math.floor(it.matrix.elements[12] / cell)},${Math.floor(it.matrix.elements[14] / cell)}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(it);
  }
  const chunks: { mesh: T.InstancedMesh; x: number; z: number }[] = [];
  for (const list of buckets.values()) {
    const mesh = new T.InstancedMesh(geo, material, list.length);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    const c = mesh.boundingSphere!.center;
    chunks.push({ mesh, x: c.x, z: c.z });
    group.add(mesh);
  }
  const update = (cam: T.Vector3, range: number) => {
    for (const c of chunks) c.mesh.visible = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 < (range + cell) ** 2;
  };
  return { group, update };
};

const dayFillList: { m: T.MeshStandardMaterial; base: number }[] = [];

/**
 * Matériau de façade « éclairci le jour » : les murs orientés vers le nord restent dans l'ombre du soleil,
 * on leur ajoute une émission qui s'éteint la nuit (voir `updateDayFill`).
 */
export const dayFill = (color: number, glow = 0.5) => {
  const m = new T.MeshStandardMaterial({ color, roughness: 0.85, emissive: color, emissiveIntensity: glow * 0.5 });
  dayFillList.push({ m, base: glow * 0.5 });
  return m;
};

export const updateDayFill = (night: number) => {
  const k = 0.3 + 0.7 * (1 - night);
  for (const d of dayFillList) d.m.emissiveIntensity = d.base * k;
};
