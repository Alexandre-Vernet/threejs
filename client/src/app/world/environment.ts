import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng, clamp, lerp, smoothstep } from '../core/rng';

export type Weather = 'clear' | 'rain' | 'snow';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 glowColor;
  uniform vec3 sunDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
    col = mix(col, horizonColor * 0.85, smoothstep(0.0, -0.25, h));
    float s = max(dot(dir, normalize(sunDir)), 0.0);
    col += glowColor * (pow(s, 6.0) * 0.35 + pow(s, 80.0) * 0.6);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const radialTexture = (inner: string, outer: string, size = 128) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
};

const moonTexture = () => {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  grad.addColorStop(0, 'rgba(220,230,255,0.5)');
  grad.addColorStop(1, 'rgba(220,230,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#eef2ff';
  g.beginPath();
  g.arc(64, 64, 26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(150,160,190,0.35)';
  [[56, 56, 6], [74, 70, 8], [60, 76, 4], [72, 52, 4]].forEach(([x, y, r]) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  });
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
};

const c = (hex: number) => new T.Color(hex);

/**
 * Cycle jour / nuit, ciel, soleil, lune, étoiles, nuages, brouillard et météo (pluie, neige).
 * La lumière directionnelle projette les ombres et suit le joueur.
 */
export class Environment {
  /** heure du jour, 0 → 24 */
  hour = 10.5;
  /** heures de jeu écoulées par seconde réelle */
  hoursPerSecond = 1 / 25;
  weather: Weather = 'clear';
  /** 0 → jour, 1 → nuit (pour lampadaires, phares, fenêtres…) */
  night = 0;
  /** intensité des précipitations lissée, 0 → 1 */
  precip = 0;
  /** élévation du soleil, -1 → 1 */
  sunElevation = 1;

  readonly fog = new T.Fog(0xaacdf5, 120, 700);
  readonly sunLight = new T.DirectionalLight(0xffffff, 3);
  readonly hemi = new T.HemisphereLight(0xaad0ff, 0x4d6a3a, 1);
  readonly skyGroup = new T.Group();
  /** direction (unitaire) de la planète à anneaux, visible la nuit à l'observatoire */
  readonly planetDir = new T.Vector3(-520, 620, 380).normalize();
  /** vrai quand le joueur est dans un intérieur : soleil coupé, éclairage d'ambiance chaud, pas de météo */
  indoor = false;
  /** sous un toit du village (hall de l'hôtel, nef de la cathédrale…) : ni pluie ni neige, mais l'éclairage du dehors */
  sheltered = false;

  private skyMat: T.ShaderMaterial;
  private stars: T.Points;
  private sunSprite: T.Sprite;
  private moonSprite: T.Sprite;
  private planetSprite: T.Sprite;
  private clouds: T.Mesh[] = [];
  private cloudMat = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true });
  private rain: T.LineSegments;
  private snow: T.Points;
  private rainPos: Float32Array;
  private snowPos: Float32Array;
  private sunDir = new T.Vector3();
  private lightDir = new T.Vector3();
  private lightRight = new T.Vector3();
  private lightUp = new T.Vector3();
  private tmpColor = new T.Color();
  private tmpColor2 = new T.Color();
  private wind = new T.Vector2(1, 0.3);

  constructor(scene: T.Scene, private renderer: T.WebGLRenderer, rng: Rng) {
    scene.fog = this.fog;
    scene.background = null;

    // Ciel
    this.skyMat = new T.ShaderMaterial({
      uniforms: {
        topColor: { value: c(0x2f78d2) },
        horizonColor: { value: c(0xa9d0f5) },
        glowColor: { value: c(0xffc070) },
        sunDir: { value: new T.Vector3(0, 1, 0) },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: T.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new T.Mesh(new T.SphereGeometry(1000, 32, 20), this.skyMat);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.skyGroup.add(dome);

    // Étoiles
    const starPos = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) {
      const u = rng.next() * 2 - 1, th = rng.next() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      starPos.set([r * Math.cos(th) * 950, Math.abs(u) * 950 * 0.98 + 20, r * Math.sin(th) * 950], i * 3);
    }
    const starGeo = new T.BufferGeometry();
    starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
    this.stars = new T.Points(
      starGeo,
      new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }),
    );
    this.stars.frustumCulled = false;
    this.skyGroup.add(this.stars);

    // Soleil et lune
    this.sunSprite = new T.Sprite(
      new T.SpriteMaterial({ map: radialTexture('rgba(255,248,220,1)', 'rgba(255,200,100,0)'), blending: T.AdditiveBlending, fog: false, depthWrite: false, transparent: true }),
    );
    this.sunSprite.scale.setScalar(230);
    this.moonSprite = new T.Sprite(new T.SpriteMaterial({ map: moonTexture(), fog: false, depthWrite: false, transparent: true }));
    this.moonSprite.scale.setScalar(110);
    // planète à anneaux, visible la nuit (observatoire)
    const planetTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.save();
      g.translate(64, 64);
      g.rotate(-0.4);
      g.strokeStyle = 'rgba(240,210,160,0.85)';
      g.lineWidth = 7;
      g.beginPath();
      g.ellipse(0, 0, 56, 14, 0, Math.PI, Math.PI * 2);
      g.stroke();
      const grad = g.createRadialGradient(-10, -10, 4, 0, 0, 30);
      grad.addColorStop(0, '#f7e1b4');
      grad.addColorStop(1, '#b5833e');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, 28, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(0, 0, 56, 14, 0, 0, Math.PI);
      g.stroke();
      g.restore();
      const tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      return tex;
    })();
    this.planetSprite = new T.Sprite(new T.SpriteMaterial({ map: planetTex, fog: false, depthWrite: false, transparent: true, opacity: 0 }));
    this.planetSprite.scale.setScalar(26);
    this.skyGroup.add(this.sunSprite, this.moonSprite, this.planetSprite);
    scene.add(this.skyGroup);

    // Lumières
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sc = this.sunLight.shadow.camera;
    sc.left = sc.bottom = -75;
    sc.right = sc.top = 75;
    sc.near = 10;
    sc.far = 500;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.06;
    scene.add(this.sunLight, this.sunLight.target, this.hemi);

    // Nuages low-poly fusionnés (1 draw call par nuage)
    for (let i = 0; i < 30; i++) {
      const parts: T.BufferGeometry[] = [];
      const n = rng.int(4, 7);
      for (let k = 0; k < n; k++) {
        const g = new T.IcosahedronGeometry(rng.range(9, 16), 1);
        g.scale(1.4, 0.7, 1);
        g.translate((k - n / 2) * 12 + rng.range(-4, 4), rng.range(-2, 4), rng.range(-8, 8));
        // dégradé vertical : dessous gris-bleu, dessus blanc
        const p = g.attributes['position'];
        const cols = new Float32Array(p.count * 3);
        for (let v = 0; v < p.count; v++) {
          const sh = 0.72 + 0.28 * T.MathUtils.clamp((p.getY(v) + 8) / 16, 0, 1);
          cols.set([sh, sh, sh * 1.03], v * 3);
        }
        g.setAttribute('color', new T.BufferAttribute(cols, 3));
        parts.push(g);
      }
      const mesh = new T.Mesh(mergeGeometries(parts)!, this.cloudMat);
      const ang = rng.range(0, Math.PI * 2), dist = rng.range(60, 520);
      mesh.position.set(Math.cos(ang) * dist, rng.range(95, 150), Math.sin(ang) * dist);
      mesh.scale.setScalar(rng.range(0.8, 1.6));
      mesh.rotation.y = rng.range(0, Math.PI);
      this.clouds.push(mesh);
      scene.add(mesh);
    }

    // Pluie (traînées) et neige (points) : coordonnées locales autour de la caméra
    const rainN = 5000;
    this.rainPos = new Float32Array(rainN * 6);
    for (let i = 0; i < rainN; i++) {
      const x = rng.range(-35, 35), y = rng.range(0, 40), z = rng.range(-35, 35);
      this.rainPos.set([x, y, z, x, y, z], i * 6);
    }
    const rainGeo = new T.BufferGeometry();
    rainGeo.setAttribute('position', new T.BufferAttribute(this.rainPos, 3).setUsage(T.DynamicDrawUsage));
    this.rain = new T.LineSegments(rainGeo, new T.LineBasicMaterial({ color: 0xaab8d0, transparent: true, opacity: 0.45, fog: true }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);

    const snowN = 4000;
    this.snowPos = new Float32Array(snowN * 3);
    for (let i = 0; i < snowN; i++) this.snowPos.set([rng.range(-35, 35), rng.range(0, 40), rng.range(-35, 35)], i * 3);
    const snowGeo = new T.BufferGeometry();
    snowGeo.setAttribute('position', new T.BufferAttribute(this.snowPos, 3).setUsage(T.DynamicDrawUsage));
    this.snow = new T.Points(
      snowGeo,
      new T.PointsMaterial({ color: 0xffffff, size: 0.22, map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32), transparent: true, depthWrite: false, fog: true }),
    );
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    scene.add(this.snow);
  }

  setWeather(w: Weather) {
    this.weather = w;
  }

  cycleWeather(): Weather {
    const order: Weather[] = ['clear', 'rain', 'snow'];
    this.weather = order[(order.indexOf(this.weather) + 1) % order.length];
    return this.weather;
  }

  get clockText() {
    const h = Math.floor(this.hour) % 24;
    const m = Math.floor((this.hour % 1) * 60);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  }

  update(dt: number, focus: T.Vector3, camera: T.Camera) {
    this.hour = (this.hour + dt * this.hoursPerSecond) % 24;

    // Lissage de la météo
    const target = this.weather === 'clear' ? 0 : 1;
    this.precip += clamp(target - this.precip, -dt * 0.25, dt * 0.25);

    // Position du soleil : lever à l'est (+x) à 6 h, coucher à l'ouest à 18 h
    const a = ((this.hour - 6) / 24) * Math.PI * 2;
    this.sunDir.set(Math.cos(a), Math.sin(a), 0.32).normalize();
    const e = this.sunDir.y;
    this.sunElevation = e;
    this.night = smoothstep(0.08, -0.14, e);

    // Couleurs du ciel selon l'élévation
    const night = { top: c(0x0a1538), hor: c(0x1e2f60) };
    const twi = { top: c(0x2a3a78), hor: c(0xf08a4b) };
    const day = { top: c(0x2f78d2), hor: c(0xa9d0f5) };
    const t1 = smoothstep(-0.22, 0.0, e), t2 = smoothstep(0.0, 0.32, e);
    const top = this.tmpColor.copy(night.top).lerp(twi.top, t1).lerp(day.top, t2);
    const hor = this.tmpColor2.copy(night.hor).lerp(twi.hor, t1).lerp(day.hor, t2);
    // temps couvert
    const grey = 0.85 * this.precip;
    const lum = lerp(0.45, 1, smoothstep(-0.2, 0.3, e));
    top.lerp(c(0x7a8591).multiplyScalar(lum), grey);
    hor.lerp(c(0xa3acb5).multiplyScalar(lum), grey);

    this.skyMat.uniforms['topColor'].value.copy(top);
    this.skyMat.uniforms['horizonColor'].value.copy(hor);
    this.skyMat.uniforms['sunDir'].value.copy(this.sunDir);
    this.skyMat.uniforms['glowColor'].value.copy(c(0xff9a50)).multiplyScalar(1 - grey).multiplyScalar(smoothstep(-0.15, 0.1, e));
    this.fog.color.copy(hor);
    this.fog.near = lerp(150, 25, this.precip);
    this.fog.far = lerp(750, 220, this.precip);

    // Le « ciel » suit la caméra
    this.skyGroup.position.copy(camera.position);
    this.sunSprite.position.copy(this.sunDir).multiplyScalar(850);
    this.moonSprite.position.copy(this.sunDir).multiplyScalar(-850);
    (this.sunSprite.material as T.SpriteMaterial).opacity = clamp(smoothstep(-0.1, 0.05, e) * (1 - grey), 0, 1);
    (this.moonSprite.material as T.SpriteMaterial).opacity = clamp(smoothstep(0.05, -0.1, e) * (1 - grey), 0, 1);
    (this.stars.material as T.PointsMaterial).opacity = this.night * (1 - grey);
    this.planetSprite.position.copy(this.planetDir).multiplyScalar(900);
    (this.planetSprite.material as T.SpriteMaterial).opacity = this.night * (1 - grey);
    this.stars.rotation.y += dt * 0.003;
    this.stars.rotation.z = 0.4;

    // Lumière directionnelle : soleil le jour, lune la nuit
    const useSun = e > -0.02;
    const dirV = useSun ? this.sunDir : this.sunDir.clone().negate();
    const sunI = 3.4 * smoothstep(-0.02, 0.22, e);
    const moonI = 1.6 * smoothstep(0.02, -0.14, e);
    this.sunLight.intensity = Math.max(sunI, moonI) * lerp(1, 0.35, grey);
    const warm = c(0xff8a3c).lerp(c(0xfff1dc), smoothstep(0.02, 0.4, e));
    this.sunLight.color.copy(useSun ? warm : c(0xa9bdff));
    // Ombres : la carte d'ombre suit le joueur. Pour qu'elles ne « nagent » pas quand on avance (bords qui scintillent,
    // textures qui clignotent), le centre de la carte est aligné sur la grille de texels *dans le repère de la lumière*
    // (l'ancien arrondi à 0,5 m dans le repère monde ne tombait jamais sur un multiple de la taille d'un texel).
    const ld = this.lightDir.set(dirV.x, Math.max(dirV.y, 0.12), dirV.z).normalize();
    const shadowCam = this.sunLight.shadow.camera;
    const texel = (shadowCam.right - shadowCam.left) / this.sunLight.shadow.mapSize.x;
    const right = this.lightRight.crossVectors(T.Object3D.DEFAULT_UP, ld).normalize();
    const upL = this.lightUp.crossVectors(ld, right);
    const sx = Math.round((focus.x * right.x + focus.z * right.z) / texel) * texel;
    const sy = Math.round((focus.x * upL.x + focus.z * upL.z) / texel) * texel;
    const depth = -(upL.y * sy) / ld.y; // on garde la cible au niveau du sol
    const fx = right.x * sx + upL.x * sy + ld.x * depth, fz = right.z * sx + upL.z * sy + ld.z * depth;
    this.sunLight.target.position.set(fx, 0, fz);
    this.sunLight.position.set(fx + ld.x * 200, ld.y * 200, fz + ld.z * 200);

    // La nuit, la lumière ambiante reste d'un bleu lunaire clair (et non celui, presque noir, du zénith) pour que l'on
    // distingue encore l'herbe, les murs et les arbres loin des lampadaires.
    this.hemi.color.copy(top).lerp(c(0xffffff), 0.35).lerp(c(0x8da2e0), this.night * 0.75);
    this.hemi.groundColor.set(0x4d6a3a).multiplyScalar(lerp(0.6, 1, 1 - this.night));
    this.hemi.intensity = lerp(1.05, 1.5, 1 - this.night) * lerp(1, 0.85, grey);
    this.renderer.toneMappingExposure = lerp(1.4, 1, 1 - this.night);

    // Nuages : dérivent avec le vent, plus sombres la nuit / sous la pluie
    const cloudLight = lerp(0.1, 1, 1 - this.night) * lerp(1, 0.6, grey);
    this.cloudMat.color.setRGB(cloudLight * 0.98, cloudLight, cloudLight * lerp(1, 1.08, this.night));
    for (const cl of this.clouds) {
      cl.position.x += this.wind.x * dt * 2.2;
      cl.position.z += this.wind.y * dt * 2.2;
      if (cl.position.x > 620) cl.position.x = -620;
      if (cl.position.z > 620) cl.position.z = -620;
      cl.scale.y = lerp(1, 1.5, this.precip);
    }

    if (this.indoor) {
      // à l'intérieur : lumière douce venant d'en haut (le plafond ne projette pas d'ombre), ambiance chaude, ni pluie ni neige
      this.sunLight.intensity = 1.25;
      this.sunLight.color.set(0xfff0d6);
      this.sunLight.position.set(fx + 30, 150, fz + 45);
      this.hemi.color.set(0xfff6e8);
      this.hemi.groundColor.set(0xb89c78);
      this.hemi.intensity = 1.5;
      this.renderer.toneMappingExposure = 1.05;
    }
    this.updatePrecipitation(dt, camera);
  }

  private updatePrecipitation(dt: number, camera: T.Camera) {
    const raining = this.weather === 'rain' && this.precip > 0.02 && !this.indoor && !this.sheltered;
    const snowing = this.weather === 'snow' && this.precip > 0.02 && !this.indoor && !this.sheltered;
    this.rain.visible = raining;
    this.snow.visible = snowing;
    (this.rain.material as T.LineBasicMaterial).opacity = 0.45 * this.precip;
    (this.snow.material as T.PointsMaterial).opacity = this.precip;

    if (raining) {
      this.rain.position.set(camera.position.x, camera.position.y - 5, camera.position.z);
      const p = this.rainPos;
      for (let i = 0; i < p.length; i += 6) {
        let y = p[i + 1] - 34 * dt;
        if (y < -5) y += 45;
        p[i + 1] = y;
        p[i + 4] = y + 0.9;
        p[i + 3] = p[i] - 0.15;
      }
      this.rain.geometry.attributes['position'].needsUpdate = true;
    }
    if (snowing) {
      this.snow.position.set(camera.position.x, camera.position.y - 5, camera.position.z);
      const p = this.snowPos;
      const t = performance.now() * 0.001;
      for (let i = 0; i < p.length; i += 3) {
        let y = p[i + 1] - 2.2 * dt;
        if (y < -5) y += 45;
        p[i + 1] = y;
        p[i] += Math.sin(t + i) * 0.3 * dt;
        p[i + 2] += Math.cos(t * 0.8 + i) * 0.3 * dt;
      }
      this.snow.geometry.attributes['position'].needsUpdate = true;
    }
  }
}
