// Outils communs des tests dans le navigateur (voir e2e/README.md).
import fs from 'node:fs';
import path from 'node:path';
import puppeteer, { KnownDevices } from 'puppeteer-core';

export { KnownDevices };
export const CLIENT_URL = process.env.E2E_URL ?? 'http://localhost:4200';
export const OUT = path.resolve(process.env.E2E_OUT ?? 'e2e/out');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** suffixe unique : les pseudos doivent changer d'un essai à l'autre (un pseudo pris est refusé) */
export const RUN = Date.now().toString(36).slice(-4);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/opt/pw-browsers/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function chromePath() {
  const found = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome introuvable : indiquez son chemin dans CHROME_PATH');
  return found;
}

/** Un navigateur sans écran, rendu WebGL logiciel (lent : 1 à 2 images par seconde). */
export async function launch() {
  return puppeteer.launch({
    executablePath: chromePath(),
    headless: 'new',
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--autoplay-policy=no-user-gesture-required',
    ],
    defaultViewport: { width: 1000, height: 640 },
  });
}

/** Suite de vérifications : résultats affichés au fil de l'eau, bilan à la fin. */
export class Suite {
  constructor(name) {
    this.name = name;
    this.results = [];
    this.errors = [];
  }
  check(label, ok, extra = '') {
    this.results.push({ label, ok: !!ok });
    console.log(`  ${ok ? 'OK  ' : 'ÉCHEC'} ${label}${extra ? ' — ' + extra : ''}`);
    return !!ok;
  }
  get failed() {
    return this.results.filter((r) => !r.ok);
  }
  /** suit les erreurs JavaScript d'une page */
  watch(page, who) {
    page.on('pageerror', (e) => this.errors.push(`${who}: ${e}`));
    return page;
  }
  checkNoErrors() {
    const real = this.errors.filter((e) => !/WebGL|GPU|swiftshader/i.test(e));
    this.check('aucune erreur JavaScript', real.length === 0, real.slice(0, 3).join(' | '));
  }
}

/** Nouvelle page dans un contexte isolé (localStorage à part : un autre joueur). */
export async function newPage(browser, suite, who, device) {
  const ctx = await browser.createBrowserContext();
  const page = suite.watch(await ctx.newPage(), who);
  if (device) await page.emulate(KnownDevices[device]);
  return page;
}

/** Ouvre le jeu et rejoint le village en ligne sous ce pseudo. */
export async function join(page, name, { query = '?debug', tap = false } = {}) {
  await gotoGame(page, query);
  await page.waitForSelector('.rv-join-name', { timeout: 240000 });
  await page.type('.rv-join-name', name);
  if (tap) await page.tap('.rv-join-go');
  else await page.click('.rv-join-go');
  await page.waitForFunction(() => !document.querySelector('.rv-join'), { timeout: 30000 });
  await page.waitForFunction(() => window.__village?.multiplayer?.selfId > 0, { timeout: 30000 });
  await sleep(1500);
}

/**
 * Charge le jeu. Le serveur de développement affiche parfois une erreur passagère (`vite-error-overlay`) pendant
 * qu'il recompile : on recharge alors la page.
 */
export async function gotoGame(page, query) {
  for (let i = 0; i < 6; i++) {
    await page.goto(`${CLIENT_URL}/${query}`, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    if (!(await page.evaluate(() => !!document.querySelector('vite-error-overlay')))) return;
    await sleep(5000);
  }
  throw new Error('le serveur de développement affiche une erreur de compilation');
}

/** Ouvre le jeu hors ligne. */
export async function openOffline(page) {
  await gotoGame(page, '?offline&debug');
  await page.waitForFunction(() => window.__village?.ctx?.player, { timeout: 240000 });
  await sleep(1500);
}

/** Attend qu'une condition devienne vraie dans la page ; `false` en cas de délai dépassé. */
export const waitFor = (page, fn, arg, timeout = 20000) =>
  page.waitForFunction(fn, { timeout }, arg).then(
    () => true,
    () => false,
  );

/** Envoie un message brut au serveur depuis la page. */
export const send = (page, msg) =>
  page.evaluate((m) => window.__village.multiplayer.net.send(m), msg);

/**
 * Déclenche l'interaction dont le libellé commence par `prefix` (la plus proche du joueur, comme au clavier) ;
 * renvoie le libellé ou null.
 */
export const interact = (page, prefix) =>
  page.evaluate((prefix) => {
    const v = window.__village;
    const me = v.player.pos;
    const label = (i) => {
      try {
        return i.label() ?? '';
      } catch {
        return '';
      }
    };
    const near = v.ctx.interactables
      .filter((i) => label(i).startsWith(prefix))
      .sort(
        (a, b) =>
          Math.hypot(a.pos.x - me.x, a.pos.z - me.z) - Math.hypot(b.pos.x - me.x, b.pos.z - me.z),
      );
    const it = near[0];
    if (!it) return null;
    const text = label(it);
    it.action();
    return text;
  }, prefix);

/** Téléporte le joueur (et prévient le serveur tout de suite : il vérifie les distances). */
export async function teleport(page, x, z, yawDeg = 0) {
  await page.evaluate(
    ([x, z, yaw]) => {
      const v = window.__village;
      v.teleport(x, z, yaw);
      v.multiplayer.sendPosition?.(true);
    },
    [x, z, yawDeg],
  );
  await sleep(600);
}

/** Maintient une touche assez longtemps pour qu'une image (lente) la voie. */
export async function holdKey(page, code, ms = 1200) {
  await page.keyboard.down(code);
  await sleep(ms);
  await page.keyboard.up(code);
}

/** Capture du rendu 3D (et non de la page) dans e2e/out. */
export async function shot(page, file) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, file) });
}
