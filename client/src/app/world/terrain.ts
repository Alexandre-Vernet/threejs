import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Ctx } from './context';
import { ARMS, Arm, L, armPoint } from './layout';

type Pt = [number, number];

const loadTiled = (
  renderer: T.WebGLRenderer,
  base: string,
  repeatX: number,
  repeatY: number,
): T.MeshStandardMaterialParameters => {
  const loader = new T.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const setup = (tex: T.Texture, srgb: boolean) => {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = aniso;
    // Correctif : la texture de couleur doit être déclarée en sRGB, sinon les couleurs sont délavées.
    if (srgb) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  };
  return {
    map: setup(loader.load(`${base}_diff_4k.jpg`), true),
    normalMap: setup(loader.load(`${base}_nor_gl_4k.jpg`), false),
    roughness: 1,
  };
};

const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
};

/** Dalle extrudée depuis un polygone dessiné dans le plan (x, z) du monde. UV en coordonnées monde. */
export const slab = (pts: Pt[], height: number, material: T.Material, y = 0) => {
  const shape = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
  const geo = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new T.Mesh(geo, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
};

export const pavementMaterial = (() => {
  let m: T.MeshStandardMaterial | undefined;
  return () =>
    (m ??= new T.MeshStandardMaterial({
      roughness: 0.95,
      map: canvasTexture(128, 128, (g) => {
        g.fillStyle = '#c9c3b6';
        g.fillRect(0, 0, 128, 128);
        g.strokeStyle = '#a49e92';
        g.lineWidth = 3;
        g.strokeRect(0, 0, 128, 128);
        g.strokeStyle = 'rgba(0,0,0,0.05)';
        for (let i = 0; i < 40; i++) g.strokeRect(Math.random() * 128, Math.random() * 128, 6, 6);
      }),
    }));
})();

const withRepeat = (mat: T.MeshStandardMaterial, r: number) => {
  mat.map!.repeat.set(r, r);
  return mat;
};

export function buildTerrain(ctx: Ctx) {
  const { scene, renderer } = ctx;

  // ---------- Sol ----------
  const ground = new T.Mesh(
    new T.PlaneGeometry(3000, 3000),
    new T.MeshStandardMaterial({ ...loadTiled(renderer, 'textures/ground/sparse_grass', 300, 300), color: new T.Color().setRGB(1.0, 2.4, 0.7) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  (ctx.seasonal ??= { foliage: [] }).ground = ground.material as T.MeshStandardMaterial;

  // ---------- Routes ----------
  const asphalt = new T.MeshStandardMaterial({
    ...loadTiled(renderer, 'textures/road/asphalt_pit_lane', (L.armEnd - L.armStart) / 9, 10 / 9),
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ringAsphalt = new T.MeshStandardMaterial({
    ...loadTiled(renderer, 'textures/road/asphalt_pit_lane', 3.4, 3.4),
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadLen = L.armEnd - L.armStart;
  const armGeo = new T.PlaneGeometry(roadLen, L.roadHalf * 2);
  armGeo.rotateX(-Math.PI / 2);
  for (const arm of ARMS) {
    const mesh = new T.Mesh(armGeo, asphalt);
    const c = armPoint(arm, L.armStart + roadLen / 2);
    mesh.position.set(c.x, 0.03, c.z);
    mesh.rotation.y = Math.atan2(-arm.d.z, arm.d.x);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const ring = new T.Mesh(new T.RingGeometry(L.ringInner, L.ringOuter, 72, 1), ringAsphalt);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.receiveShadow = true;
  scene.add(ring);

  // ---------- Marquages ----------
  const dashTex = canvasTexture(64, 8, (g) => {
    g.clearRect(0, 0, 64, 8);
    g.fillStyle = '#f4f4ee';
    g.fillRect(0, 0, 32, 8);
  });
  const dashMat = new T.MeshBasicMaterial({ map: dashTex, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const zebraTex = canvasTexture(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = '#f4f4ee';
    g.fillRect(0, 0, 32, 64);
  });
  const zebraMat = new T.MeshBasicMaterial({ map: zebraTex, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const lineMat = new T.MeshBasicMaterial({ color: 0xf4f4ee, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const markingGroup = new T.Group();

  for (const arm of ARMS) {
    // ligne centrale discontinue
    const s0 = L.crossS + 6, s1 = L.armEnd;
    const len = s1 - s0;
    const t = dashTex.clone();
    t.needsUpdate = true;
    t.repeat.set(len / 6, 1);
    const dashes = new T.Mesh(new T.PlaneGeometry(len, 0.22), dashMat.clone());
    (dashes.material as T.MeshBasicMaterial).map = t;
    dashes.rotation.x = -Math.PI / 2;
    const g = new T.Group();
    g.add(dashes);
    const c = armPoint(arm, (s0 + s1) / 2);
    g.position.set(c.x, 0.05, c.z);
    g.rotation.y = Math.atan2(-arm.d.z, arm.d.x);
    markingGroup.add(g);

    // passage piéton
    const zt = zebraTex.clone();
    zt.needsUpdate = true;
    zt.repeat.set(L.roadHalf * 2, 1);
    const zm = zebraMat.clone();
    zm.map = zt;
    const zebra = new T.Mesh(new T.PlaneGeometry(L.roadHalf * 2 - 0.4, 3), zm);
    zebra.rotation.x = -Math.PI / 2;
    const zg = new T.Group();
    zg.add(zebra);
    const zc = armPoint(arm, L.crossS);
    zg.position.set(zc.x, 0.05, zc.z);
    zg.rotation.y = Math.atan2(-arm.n.z, arm.n.x);
    markingGroup.add(zg);

    // ligne d'arrêt (voie entrante) : « cédez le passage » avant le rond-point côté extérieur
    const stop = new T.Mesh(new T.PlaneGeometry(0.4, L.laneOffset * 1.9), lineMat);
    stop.rotation.x = -Math.PI / 2;
    const sg = new T.Group();
    sg.add(stop);
    const sc = armPoint(arm, L.crossS + 3.2, -L.laneOffset);
    sg.position.set(sc.x, 0.05, sc.z);
    sg.rotation.y = Math.atan2(-arm.d.z, arm.d.x);
    markingGroup.add(sg);

    // lignes de rive continues
    for (const side of [-1, 1]) {
      const edge = new T.Mesh(new T.PlaneGeometry(len + 6, 0.16), lineMat);
      edge.rotation.x = -Math.PI / 2;
      const eg = new T.Group();
      eg.add(edge);
      const ec = armPoint(arm, (L.crossS + 3 + s1) / 2, side * (L.roadHalf - 0.4));
      eg.position.set(ec.x, 0.05, ec.z);
      eg.rotation.y = Math.atan2(-arm.d.z, arm.d.x);
      markingGroup.add(eg);
    }
  }
  // flèches circulaires sur l'anneau
  const arrowTex = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#f4f4ee';
    g.beginPath();
    g.moveTo(12, 40); g.lineTo(32, 14); g.lineTo(52, 40); g.lineTo(40, 40); g.lineTo(40, 56); g.lineTo(24, 56); g.lineTo(24, 40);
    g.closePath();
    g.fill();
  });
  const arrowMat = new T.MeshBasicMaterial({ map: arrowTex, transparent: true, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (let i = 0; i < 8; i++) {
    const phi = (i / 8) * Math.PI * 2 + 0.4;
    const a = new T.Mesh(new T.PlaneGeometry(1.6, 1.6), arrowMat);
    a.rotation.x = -Math.PI / 2;
    const g = new T.Group();
    g.add(a);
    g.position.set(Math.cos(phi) * L.ringCar, 0.05, -Math.sin(phi) * L.ringCar);
    // la flèche pointe vers -z local ; sens de circulation (antihoraire vu du dessus) = (-sin φ, -cos φ)
    g.rotation.y = Math.atan2(Math.sin(phi), Math.cos(phi)); // aligne -z local sur la tangente
    markingGroup.add(g);
  }
  scene.add(markingGroup);

  // ---------- Trottoirs ----------
  const pave = withRepeat(pavementMaterial(), 0.4);
  for (const arm of ARMS) {
    for (const side of [-1, 1]) {
      const s0 = L.corner, s1 = L.armEnd;
      const off = side * ((L.roadHalf + L.sidewalkOuter) / 2);
      const w = L.sidewalkOuter - L.roadHalf;
      const p0 = armPoint(arm, s0, off - w / 2), p1 = armPoint(arm, s1, off + w / 2);
      const pts: Pt[] = [
        [Math.min(p0.x, p1.x), Math.min(p0.z, p1.z)],
        [Math.max(p0.x, p1.x), Math.min(p0.z, p1.z)],
        [Math.max(p0.x, p1.x), Math.max(p0.z, p1.z)],
        [Math.min(p0.x, p1.x), Math.max(p0.z, p1.z)],
      ];
      scene.add(slab(pts, L.curb, pave));
    }
  }
  // Îlots d'angle autour du rond-point (carré moins le disque de l'anneau)
  const a0 = Math.atan2(L.roadHalf, Math.sqrt(L.ringOuter ** 2 - L.roadHalf ** 2));
  const u0 = Math.sqrt(L.ringOuter ** 2 - L.roadHalf ** 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const poly: Pt[] = [[L.roadHalf, u0], [L.roadHalf, L.corner], [L.corner, L.corner], [L.corner, L.roadHalf], [u0, L.roadHalf]];
      for (let i = 1; i <= 10; i++) {
        const th = a0 + ((Math.PI / 2 - 2 * a0) * i) / 10;
        poly.push([L.ringOuter * Math.cos(th), L.ringOuter * Math.sin(th)]);
      }
      const world = poly.map(([u, v]) => [sx * u, sz * v] as Pt);
      scene.add(slab(world, L.curb, pave));
    }
  }

  // ---------- Îlot central ----------
  const island = new T.Mesh(
    new T.CylinderGeometry(L.ringInner, L.ringInner, 0.32, 48),
    [
      new T.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.9 }),
      new T.MeshStandardMaterial({ color: 0x5c8f45, roughness: 1 }),
      new T.MeshStandardMaterial({ color: 0x9a968c }),
    ],
  );
  island.position.y = 0.16;
  island.receiveShadow = true;
  island.castShadow = true;
  scene.add(island);

  // ---------- Hauteur du sol : îlot central, îlots d'angle et trottoirs surélevés ----------
  ctx.groundHeights.push((x, z) => {
    const r2 = x * x + z * z;
    if (r2 < L.ringInner * L.ringInner) return 0.32;
    if (r2 < L.ringOuter * L.ringOuter) return null;
    const ax = Math.abs(x), az = Math.abs(z);
    if (ax >= L.roadHalf && az >= L.roadHalf && ax <= L.corner && az <= L.corner) return L.curb;
    for (const arm of ARMS) {
      const s = x * arm.d.x + z * arm.d.z;
      const lat = Math.abs(x * arm.n.x + z * arm.n.z);
      if (s >= L.corner && lat >= L.roadHalf && lat <= L.sidewalkOuter) return L.curb;
    }
    return null;
  });

  // ---------- Montagnes lointaines ----------
  const r = ctx.rng;
  const bodies: T.BufferGeometry[] = [];
  const caps: T.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const ang = (i / 46) * Math.PI * 2 + r.range(-0.05, 0.05);
    const dist = r.range(640, 820);
    const h = r.range(120, 300);
    const rad = r.range(90, 190);
    const body = new T.ConeGeometry(rad, h, 7, 1);
    body.rotateY(r.range(0, 6));
    body.translate(Math.cos(ang) * dist, h / 2 - 4, Math.sin(ang) * dist);
    bodies.push(body);
    if (h > 190) {
      const cap = new T.ConeGeometry(rad * 0.36, h * 0.36, 7, 1);
      cap.translate(0, 0, 0);
      cap.translate(Math.cos(ang) * dist, h - h * 0.18 - 4, Math.sin(ang) * dist);
      caps.push(cap);
    }
  }
  const mountains = new T.Mesh(mergeGeometries(bodies)!, new T.MeshLambertMaterial({ color: 0x45705a, flatShading: true }));
  mountains.frustumCulled = false;
  scene.add(mountains);
  if (caps.length) {
    scene.add(new T.Mesh(mergeGeometries(caps)!, new T.MeshLambertMaterial({ color: 0xf2f6fa, flatShading: true })));
  }
}

/** Centre et orientation d'un passage piéton, pour les PNJ et les voitures. */
export const crosswalkInfo = (arm: Arm) => {
  const c = armPoint(arm, L.crossS);
  return { arm, center: c, a: armPoint(arm, L.crossS, -(L.roadHalf + 1.2)), b: armPoint(arm, L.crossS, L.roadHalf + 1.2) };
};
