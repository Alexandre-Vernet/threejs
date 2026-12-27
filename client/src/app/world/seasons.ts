import * as T from 'three';
import type { Season } from '@rivecourt/shared';
import type { Ctx } from './context';

/**
 * Teinte saisonnière : seuls les texels à dominante verte (feuillage, herbe) sont reteintés, le reste (troncs,
 * terre) garde sa couleur. `tint` : couleur visée (multipliée par la luminosité du texel), `mix` : intensité.
 */
const LOOK: Record<Season, { leaf: [number, number, number, number]; grass: [number, number, number, number] }> = {
  spring: { leaf: [0.8, 1.0, 0.62, 0.3], grass: [0.72, 1.0, 0.5, 0.15] },
  summer: { leaf: [1, 1, 1, 0], grass: [1, 1, 1, 0] },
  autumn: { leaf: [1.0, 0.52, 0.14, 0.85], grass: [0.95, 0.78, 0.38, 0.55] },
  winter: { leaf: [0.86, 0.92, 1.0, 0.62], grass: [0.93, 0.96, 1.0, 0.9] },
};

type Tint = { color: { value: T.Color }; mix: { value: number } };

const tints = { leaf: newTint(), grass: newTint() };

function newTint(): Tint {
  return { color: { value: new T.Color(1, 1, 1) }, mix: { value: 0 } };
}

const installed = new WeakSet<T.Material>();

/** Ajoute la teinte saisonnière au shader du matériau (une seule fois ; les uniformes sont partagés). */
function install(m: T.MeshStandardMaterial, tint: Tint, key: string) {
  if (installed.has(m)) return;
  installed.add(m);
  m.onBeforeCompile = (shader) => {
    shader.uniforms['uSeasonTint'] = tint.color;
    shader.uniforms['uSeasonMix'] = tint.mix;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uSeasonTint;\nuniform float uSeasonMix;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float green = smoothstep(0.0, 0.06, c.g - max(c.r, c.b));
          float lum = dot(c, vec3(0.3, 0.59, 0.11));
          vec3 seasonal = uSeasonTint * clamp(lum * 1.9, 0.0, 1.0);
          diffuseColor.rgb = mix(c, seasonal, green * uSeasonMix);
        }`,
      );
  };
  m.customProgramCacheKey = () => `season-${key}`;
  m.needsUpdate = true;
}

/** Applique la saison au village : feuillage des arbres et herbe. */
export function applySeason(ctx: Ctx, season: Season) {
  const s = ctx.seasonal;
  if (!s) return;
  for (const m of s.foliage) install(m, tints.leaf, 'leaf');
  if (s.ground) install(s.ground, tints.grass, 'grass');
  const look = LOOK[season];
  for (const [tint, v] of [
    [tints.leaf, look.leaf],
    [tints.grass, look.grass],
  ] as const) {
    tint.color.value.setRGB(v[0], v[1], v[2]);
    tint.mix.value = v[3];
  }
}
