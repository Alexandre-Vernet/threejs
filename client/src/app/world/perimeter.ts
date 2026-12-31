import * as T from 'three';
import { Ctx } from './context';
import { L, PERIMETER } from './layout';

/**
 * Boulevard périphérique : un grand carré de chaussée qui relie le bout des quatre avenues et l'allée des Tilleuls (plus
 * aucune route ne s'arrête net). Asphalte, ligne médiane pointillée, lampadaires côté intérieur (jamais sur la chaussée :
 * la route est toujours libre). À construire après les quartiers (les lampadaires évitent les bâtiments).
 */
export function buildPerimeter(ctx: Ctx) {
  const { c, half } = PERIMETER;
  const asphalt = new T.MeshStandardMaterial({ color: 0x585b61, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 8;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f4f4ee';
  g.fillRect(0, 0, 32, 8);
  const dashTex = new T.CanvasTexture(cv);
  dashTex.wrapS = T.RepeatWrapping;
  dashTex.colorSpace = T.SRGBColorSpace;
  // côtés nord et sud sur toute la largeur, côtés est et ouest entre eux (aucun recouvrement : pas de scintillement)
  const full = 2 * (c + half), inner = 2 * (c - half);
  const sides: { x: number; z: number; len: number; alongX: boolean }[] = [
    { x: 0, z: -c, len: full, alongX: true },
    { x: 0, z: c, len: full, alongX: true },
    { x: -c, z: 0, len: inner, alongX: false },
    { x: c, z: 0, len: inner, alongX: false },
  ];
  for (const s of sides) {
    const road = new T.Mesh(new T.PlaneGeometry(s.len, half * 2), asphalt);
    road.rotation.set(-Math.PI / 2, 0, s.alongX ? 0 : Math.PI / 2);
    road.position.set(s.x, 0.03, s.z);
    road.receiveShadow = true;
    ctx.scene.add(road);
    // ligne médiane (interrompue aux carrefours des avenues et aux angles)
    const dashLen = s.len - 2 * (half * 2 + 2);
    const tex = dashTex.clone();
    tex.repeat.set(dashLen / 6, 1);
    tex.needsUpdate = true;
    const dash = new T.Mesh(
      new T.PlaneGeometry(dashLen, 0.22),
      new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }),
    );
    dash.rotation.copy(road.rotation);
    dash.position.set(s.x, 0.035, s.z);
    ctx.scene.add(dash);
  }
  ctx.pavedAreas.push(
    { minX: -c - half, maxX: c + half, minZ: -c - half, maxZ: -c + half },
    { minX: -c - half, maxX: c + half, minZ: c - half, maxZ: c + half },
    { minX: -c - half, maxX: -c + half, minZ: -c - half, maxZ: c + half },
    { minX: c - half, maxX: c + half, minZ: -c - half, maxZ: c + half },
  );
  // lampadaires côté intérieur, tous les 44 m, là où il y a de la place (pas devant une boutique ni sur une avenue)
  const lampAt = c - half - 1;
  for (let s = -c + 20; s <= c - 20; s += 44) {
    if (Math.abs(s) < L.sidewalkOuter + 4) continue;
    for (const [x, z, rot] of [
      [s, -lampAt, Math.PI / 2],
      [s, lampAt, -Math.PI / 2],
      [-lampAt, s, Math.PI],
      [lampAt, s, 0],
    ] as const) {
      if (ctx.colliders.isBlocked(x, z, 1.2)) continue;
      ctx.lamps.add(x, z, rot);
    }
  }
  // carte : le périphérique dessiné comme les avenues
  ctx.minimapStatics.push((m) => {
    m.strokeStyle = '#6b6f78';
    m.lineWidth = half * 2;
    m.strokeRect(-c, -c, 2 * c, 2 * c);
  });
}
