import * as T from 'three';

const cache = new Map<string, T.CanvasTexture>();

/** Texture d'un émoji (mise en cache) : pour les icônes flottantes (insectes, objets exposés…). */
export function emojiTexture(icon: string): T.CanvasTexture {
  let t = cache.get(icon);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 64, 72);
    t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    cache.set(icon, t);
  }
  return t;
}
