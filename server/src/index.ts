import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const log = (line: string) => console.log(`[${new Date().toISOString()}] ${line}`);
const app = createApp(config, log);
const stop = app.start();

app.server.listen(config.port, () => {
  log(
    `Serveur de Rivecourt à l'écoute sur le port ${config.port} (${config.maxPlayers} joueurs max, profils : ${config.dbPath ?? 'en mémoire'})`,
  );
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log(`${signal} reçu, arrêt du serveur`);
    stop();
    app.server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
