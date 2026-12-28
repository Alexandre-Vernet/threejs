import { Ctx } from '../world/context';
import { ARMS, L, POIS, armPoint } from '../world/layout';

/** Minimap ronde qui tourne avec le regard du joueur (le haut = devant soi). */
export class Minimap {
  private bg: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private view = 125; // rayon visible en mètres

  constructor(private canvas: HTMLCanvasElement, private ctx: Ctx) {
    this.g = canvas.getContext('2d')!;
    this.bg = document.createElement('canvas');
    this.bg.width = this.bg.height = 2 * (L.mapLimit + 12);
    const g = this.bg.getContext('2d')!;
    g.translate(this.bg.width / 2, this.bg.height / 2);
    this.paintBackground(g);
  }

  /** Dessine le fond de carte en coordonnées monde (origine déjà placée au centre, échelle au choix). */
  paintBackground(g: CanvasRenderingContext2D) {
    const half = L.mapLimit + 12;
    g.fillStyle = '#5f8f4a';
    g.fillRect(-half, -half, half * 2, half * 2);
    // routes
    g.strokeStyle = '#6b6f78';
    g.lineCap = 'butt';
    g.lineWidth = L.roadHalf * 2;
    for (const a of ARMS) {
      const p = armPoint(a, L.armEnd);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(p.x, p.z);
      g.stroke();
    }
    g.fillStyle = '#6b6f78';
    g.beginPath();
    g.arc(0, 0, L.ringOuter, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6aa35a';
    g.beginPath();
    g.arc(0, 0, L.ringInner, 0, Math.PI * 2);
    g.fill();
    for (const draw of this.ctx.minimapStatics) draw(g);
    g.font = '14px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const p of POIS) g.fillText(p.icon, p.x, p.z);
  }

  draw() {
    const { g, canvas } = this;
    const size = canvas.width;
    const k = size / 2 / this.view;
    const pl = this.ctx.player.pos;
    const yaw = this.ctx.camera.rotation.y;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    g.clip();
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const e = size / 2 - k * (cos * pl.x - sin * pl.z);
    const f = size / 2 - k * (sin * pl.x + cos * pl.z);
    g.setTransform(k * cos, k * sin, -k * sin, k * cos, e, f);
    const half = this.bg.width / 2;
    g.drawImage(this.bg, -half, -half);
    for (const src of this.ctx.minimapSources) {
      for (const d of src()) {
        g.fillStyle = d.color;
        g.beginPath();
        g.arc(d.x, d.z, d.size / k, 0, Math.PI * 2);
        g.fill();
        if (d.ring) {
          g.strokeStyle = d.ring;
          g.lineWidth = 1.5 / k;
          g.stroke();
        }
      }
    }
    g.restore();
    // flèche du joueur
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#ff3b30';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(size / 2, size / 2 - 9);
    g.lineTo(size / 2 + 6, size / 2 + 7);
    g.lineTo(size / 2, size / 2 + 3);
    g.lineTo(size / 2 - 6, size / 2 + 7);
    g.closePath();
    g.fill();
    g.stroke();
    // N
    g.fillStyle = '#fff';
    g.font = 'bold 14px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // le nord (-z monde) se projette en (sin yaw, -cos yaw)
    g.fillText('N', size / 2 + Math.sin(yaw) * (size / 2 - 13), size / 2 - Math.cos(yaw) * (size / 2 - 13));
  }
}
