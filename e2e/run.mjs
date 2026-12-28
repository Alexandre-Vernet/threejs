// Lance les tests dans le navigateur : npm run e2e [-- suite1 suite2 …]
// Prérequis : le client tourne (npm start, port 4200). Le serveur de jeu est démarré ici, sur le port 3001 (ou
// E2E_PORT, si le client est lancé avec un proxy vers ce port), avec
// une base en mémoire (monde neuf à chaque fois) et des limites relevées (tous les joueurs viennent de la même adresse).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT_URL, Suite, launch, sleep } from './lib.mjs';

const PORT = process.env.E2E_PORT ?? '3001';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const all = fs
  .readdirSync(path.join(here, 'suites'))
  .filter((f) => f.endsWith('.mjs'))
  .map((f) => f.replace(/\.mjs$/, ''))
  .sort();
const wanted = process.argv.slice(2);
const suites = wanted.length ? all.filter((s) => wanted.includes(s)) : all;
if (!suites.length) {
  console.error(`Aucune suite ne correspond. Suites : ${all.join(', ')}`);
  process.exit(2);
}

async function reachable(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

if (!(await reachable(CLIENT_URL))) {
  console.error(
    `Le client ne répond pas sur ${CLIENT_URL} : lancez « npm start » (ou indiquez E2E_URL).`,
  );
  process.exit(2);
}

let server;
if (process.env.E2E_REUSE_SERVER) {
  console.log('Serveur de jeu existant réutilisé (E2E_REUSE_SERVER).');
} else {
  if (await reachable(`http://127.0.0.1:${PORT}/health`)) {
    console.error(
      `Un serveur de jeu tourne déjà sur le port ${PORT} : arrêtez-le, ou relancez avec E2E_REUSE_SERVER=1 ` +
        '(il doit alors avoir MAX_NEW_PROFILES_PER_HOUR et MAX_PER_IP relevés).',
    );
    process.exit(2);
  }
  server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: path.join(root, 'server'),
    env: {
      ...process.env,
      PORT,
      MAX_NEW_PROFILES_PER_HOUR: '1000',
      MAX_PER_IP: '64',
      DB_PATH: '',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 60 && !(await reachable(`http://127.0.0.1:${PORT}/health`)); i++)
    await sleep(500);
  if (!(await reachable(`http://127.0.0.1:${PORT}/health`))) {
    console.error('Le serveur de jeu n’a pas démarré.');
    server.kill();
    process.exit(2);
  }
}

const browser = await launch();
const summary = [];
try {
  for (const name of suites) {
    console.log(`\n▶ ${name}`);
    const suite = new Suite(name);
    const started = Date.now();
    try {
      const mod = await import(`./suites/${name}.mjs`);
      await mod.default(browser, suite);
    } catch (e) {
      suite.check(
        'exception',
        false,
        String(e?.stack ?? e)
          .split('\n')
          .slice(0, 3)
          .join(' / '),
      );
    }
    suite.checkNoErrors();
    // les contextes ouverts par la suite sont refermés : chaque suite part de pages neuves
    for (const ctx of browser.browserContexts())
      if (ctx !== browser.defaultBrowserContext()) await ctx.close();
    summary.push({
      name,
      ok: suite.results.length - suite.failed.length,
      total: suite.results.length,
      s: (Date.now() - started) / 1000,
    });
  }
} finally {
  await browser.close();
  server?.kill();
}

console.log('\nBilan');
let failed = 0;
for (const r of summary) {
  failed += r.total - r.ok;
  console.log(
    `  ${r.ok === r.total ? '✔' : '✘'} ${r.name} : ${r.ok}/${r.total} (${r.s.toFixed(0)} s)`,
  );
}
process.exit(failed ? 1 : 0);
