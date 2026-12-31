// Détecteur de scintillement (« z-fighting ») des meubles, exécuté dans la page (?debug) : pour chaque article du
// catalogue, deux faces de couleurs différentes, dans le même plan, orientées du même côté et qui se recouvrent se
// disputent les pixels et clignotent. Renvoie les articles fautifs et la plus grande surface en cause (cm²).
export function scanFlicker() {
  const T = window.__three,
    F = window.__furniture;
  const area2 = (poly) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  };
  const clip = (subject, clipPoly) => {
    // Sutherland–Hodgman, clipPoly convexe orienté (sens trigonométrique)
    let out = subject;
    for (let i = 0; i < clipPoly.length && out.length; i++) {
      const a = clipPoly[i],
        b = clipPoly[(i + 1) % clipPoly.length];
      const inside = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9;
      const inter = (p, q) => {
        const x1 = p[0],
          y1 = p[1],
          x2 = q[0],
          y2 = q[1],
          x3 = a[0],
          y3 = a[1],
          x4 = b[0],
          y4 = b[1];
        const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
        if (Math.abs(den) < 1e-12) return p;
        const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
        return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
      };
      const inp = out;
      out = [];
      for (let k = 0; k < inp.length; k++) {
        const p = inp[k],
          q = inp[(k + 1) % inp.length];
        if (inside(q)) {
          if (!inside(p)) out.push(inter(p, q));
          out.push(q);
        } else if (inside(p)) out.push(inter(p, q));
      }
    }
    return out;
  };
  const colorKey = (m) => {
    const c = m.color ? m.color.getHexString() : '';
    return `${c}|${m.map ? m.map.uuid : ''}|${m.emissive ? m.emissive.getHexString() : ''}`;
  };
  const results = [];
  for (const def of F.all) {
    let root;
    try {
      root = F.make(def, 0, 3.4);
    } catch {
      continue;
    }
    if (!root) continue;
    root.updateMatrixWorld(true);
    const buckets = new Map();
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3(),
      n = new T.Vector3(),
      e1 = new T.Vector3(),
      e2 = new T.Vector3();
    let meshId = 0;
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.visible) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const g = o.geometry;
      const pos = g.attributes.position;
      if (!pos) return;
      const idx = g.index ? g.index.array : null;
      const triCount = idx ? idx.length / 3 : pos.count / 3;
      const groups = g.groups.length
        ? g.groups
        : [{ start: 0, count: idx ? idx.length : pos.count, materialIndex: 0 }];
      const id = meshId++;
      for (const grp of groups) {
        const m = mats[grp.materialIndex ?? 0] ?? mats[0];
        if (!m || (m.transparent && m.opacity < 0.95) || m.polygonOffset) continue;
        const ck = colorKey(m);
        for (let t = grp.start / 3; t < (grp.start + grp.count) / 3 && t < triCount; t++) {
          const i0 = idx ? idx[t * 3] : t * 3,
            i1 = idx ? idx[t * 3 + 1] : t * 3 + 1,
            i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
          a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
          b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
          c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
          n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
          const len = n.length();
          if (len < 1e-8) continue;
          n.divideScalar(len);
          if (m.side === T.DoubleSide && n.y < 0) n.negate(); // une face double se voit des deux côtés
          const d = n.dot(a);
          if (n.y < -0.9 && Math.abs(d) < 0.006) continue; // dessous posé au sol : jamais vu
          const key = `${Math.round(n.x * 200)},${Math.round(n.y * 200)},${Math.round(n.z * 200)},${Math.round(d * 400)}`;
          // projection 2D sur le plan (axes dominants)
          const ax = Math.abs(n.x),
            ay = Math.abs(n.y),
            az = Math.abs(n.z);
          const pr =
            ax >= ay && ax >= az
              ? (v) => [v.y, v.z]
              : ay >= az
                ? (v) => [v.x, v.z]
                : (v) => [v.x, v.y];
          let tri = [pr(a), pr(b), pr(c)];
          if (area2(tri) < 0) tri = [tri[0], tri[2], tri[1]];
          const list = buckets.get(key) ?? buckets.set(key, []).get(key);
          list.push({ tri, ck, id, d });
        }
      }
    });
    let worst = 0,
      sample = '';
    for (const list of buckets.values()) {
      if (list.length < 2 || list.length > 4000) continue;
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const p = list[i],
            q = list[j];
          if (p.ck === q.ck || p.id === q.id || Math.abs(p.d - q.d) > 2e-4) continue;
          const inter = clip(p.tri, q.tri);
          if (inter.length < 3) continue;
          const ar = Math.abs(area2(inter));
          if (ar > worst) {
            worst = ar;
            sample = `${p.ck.split('|')[0]} / ${q.ck.split('|')[0]}`;
          }
        }
    }
    if (worst > 2e-4) results.push({ id: def.id, cm2: Math.round(worst * 1e4), sample });
  }
  return results;
}
