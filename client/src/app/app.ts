import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { Village } from './world/village';

@Component({
  selector: 'app-root',
  imports: [],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  private village?: Village;

  constructor(private zone: NgZone) {}

  ngAfterViewInit() {
    // La boucle de rendu tourne hors de la zone Angular : sinon chaque requestAnimationFrame / setInterval
    // déclenchait un cycle de détection de changements complet (60 fois par seconde).
    this.zone.runOutsideAngular(async () => {
      this.village = new Village(this.canvasRef.nativeElement);
      try {
        await this.village.init();
        this.village.start();
      } catch (err) {
        console.error(err);
      }
    });
  }

  ngOnDestroy() {
    this.village?.dispose();
  }
}
