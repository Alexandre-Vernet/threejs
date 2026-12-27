import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const server = createApp(config);

server.listen(config.port, () => {
  console.log(
    `Serveur du village à l'écoute sur le port ${config.port} (${config.maxPlayers} joueurs max)`,
  );
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`${signal} reçu, arrêt du serveur`);
    server.close(() => process.exit(0));
  });
}
