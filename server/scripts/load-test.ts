/**
 * Test de charge : des joueurs automatiques se connectent au serveur, se promènent, discutent, font des émotes et
 * jouent au ballon, pendant qu'on mesure le trafic reçu par chacun et le retard de la boucle du serveur (/health).
 *
 *   npx tsx server/scripts/load-test.ts [url] [joueurs=16] [secondes=60]
 *   (serveur lancé avec MAX_PER_IP=32 et MAX_NEW_PROFILES_PER_HOUR=100 : tous les robots viennent de la même adresse)
 */
import { PITCH, POSITION_RATE_HZ, PROTOCOL_VERSION, parseServerMessage } from '@rivecourt/shared';
import { WebSocket } from 'ws';

const url = process.argv[2] ?? 'ws://127.0.0.1:3001/ws';
const count = Number(process.argv[3] ?? 16);
const seconds = Number(process.argv[4] ?? 60);
const httpBase = url.replace(/^ws/, 'http').replace(/\/ws$/, '');
const run = Date.now().toString(36).slice(-4);

interface Bot {
  ws: WebSocket;
  name: string;
  joined: boolean;
  bytes: number;
  messages: number;
  byType: Map<string, number>;
  angle: number;
  /** centre du cercle parcouru : tous près de la place, quelques-uns au terrain de foot */
  cx: number;
  cz: number;
  latencies: number[];
  pings: Map<number, number>;
}

const bots: Bot[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function spawn(i: number): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const foot = i % 4 === 0;
    const bot: Bot = {
      ws,
      name: `Robot${run}${i}`.slice(0, 16),
      joined: false,
      bytes: 0,
      messages: 0,
      byType: new Map(),
      angle: (i / count) * Math.PI * 2,
      cx: foot ? PITCH.cx : 60 + (i % 3) * 4,
      cz: foot ? PITCH.cz : -50,
      latencies: [],
      pings: new Map(),
    };
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          t: 'hello',
          v: PROTOCOL_VERSION,
          name: bot.name,
          avatar: i % 12,
          token: `charge-${run}-${i}-xxxxxxxx`,
        }),
      ),
    );
    ws.on('message', (data) => {
      const raw = data.toString();
      const msg = parseServerMessage(raw);
      if (!msg) return;
      if (bot.joined) {
        bot.bytes += raw.length;
        bot.messages++;
        bot.byType.set(msg.t, (bot.byType.get(msg.t) ?? 0) + raw.length);
      }
      if (msg.t === 'welcome') {
        bot.joined = true;
        resolve(bot);
      } else if (msg.t === 'rejected') reject(new Error(`${bot.name} refusé : ${msg.reason}`));
      else if (msg.t === 'pong') {
        const at = bot.pings.get(msg.n);
        if (at !== undefined) bot.latencies.push(Date.now() - at);
      }
    });
    ws.on('error', reject);
  });
}

async function health(): Promise<{
  online: number;
  tickLag: { avgMs: number; maxMs: number };
  memoryMb: number;
}> {
  return (await (await fetch(`${httpBase}/health`)).json()) as never;
}

const lags: { avg: number; max: number }[] = [];
const memory: number[] = [];

console.log(`Test de charge : ${count} joueurs pendant ${seconds} s sur ${url}`);
for (let i = 0; i < count; i++) {
  bots.push(await spawn(i));
  await sleep(50);
}
console.log(`${bots.length} joueurs connectés`);
for (const b of bots) {
  b.bytes = 0;
  b.messages = 0;
  b.byType.clear();
}

const started = Date.now();
let tick = 0;
let pingN = 0;
const moveTimer = setInterval(() => {
  tick++;
  for (const [i, b] of bots.entries()) {
    b.angle += 0.04;
    const r = b.cx === PITCH.cx ? 4 : 12;
    const x = b.cx + Math.cos(b.angle) * r;
    const z = b.cz + Math.sin(b.angle) * r;
    b.ws.send(JSON.stringify({ t: 'move', x, y: 0.14, z, yaw: b.angle, st: 'walk' }));
    if (tick % (POSITION_RATE_HZ * 20) === i % (POSITION_RATE_HZ * 20))
      b.ws.send(JSON.stringify({ t: 'chat', text: `Bonjour, je suis ${b.name} (${tick})` }));
    if (tick % (POSITION_RATE_HZ * 7) === i)
      b.ws.send(JSON.stringify({ t: 'emote', name: 'wave' }));
    if (b.cx === PITCH.cx && tick % 6 === 0)
      b.ws.send(
        JSON.stringify({ t: 'kick', dx: Math.cos(b.angle + 2), dz: Math.sin(b.angle + 2), p: 0.6 }),
      );
    if (tick % (POSITION_RATE_HZ * 5) === 0) {
      const n = ++pingN;
      b.pings.set(n, Date.now());
      b.ws.send(JSON.stringify({ t: 'ping', n }));
    }
  }
}, 1000 / POSITION_RATE_HZ);

while (Date.now() - started < seconds * 1000) {
  await sleep(5000);
  const h = await health();
  lags.push({ avg: h.tickLag.avgMs, max: h.tickLag.maxMs });
  memory.push(h.memoryMb);
  process.stdout.write(
    `  ${Math.round((Date.now() - started) / 1000)} s : ${h.online} en ligne, boucle ${h.tickLag.avgMs} ms (max ${h.tickLag.maxMs}), ${h.memoryMb} Mo\n`,
  );
}
clearInterval(moveTimer);
const elapsed = (Date.now() - started) / 1000;

const perBot = bots.map((b) => b.bytes / elapsed);
const avgKb = perBot.reduce((a, b) => a + b, 0) / perBot.length / 1024;
const maxKb = Math.max(...perBot) / 1024;
const msgs = bots.reduce((a, b) => a + b.messages, 0) / bots.length / elapsed;
const lat = bots.flatMap((b) => b.latencies).sort((a, b) => a - b);
const byType = new Map<string, number>();
for (const b of bots) for (const [t, n] of b.byType) byType.set(t, (byType.get(t) ?? 0) + n);
const totalBytes = [...byType.values()].reduce((a, b) => a + b, 0);

console.log('\nRésultats');
console.log(
  `  trafic reçu par joueur : ${avgKb.toFixed(1)} Ko/s en moyenne, ${maxKb.toFixed(1)} Ko/s au plus (${msgs.toFixed(1)} messages/s)`,
);
console.log(
  `  trafic sortant total du serveur : ${((avgKb * bots.length * 8) / 1024).toFixed(2)} Mbit/s`,
);
console.log(
  `  répartition : ${[...byType]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([t, n]) => `${t} ${Math.round((n / totalBytes) * 100)} %`)
    .join(', ')}`,
);
console.log(
  `  aller-retour (ping) : médiane ${lat[Math.floor(lat.length / 2)] ?? '?'} ms, max ${lat.at(-1) ?? '?'} ms`,
);
console.log(
  `  boucle du serveur : retard moyen ${Math.max(...lags.map((l) => l.avg)).toFixed(1)} ms au pire, pic ${Math.max(...lags.map((l) => l.max))} ms`,
);
console.log(`  mémoire du serveur : ${Math.min(...memory)} → ${Math.max(...memory)} Mo`);
for (const b of bots) b.ws.close();
await sleep(300);
process.exit(0);
