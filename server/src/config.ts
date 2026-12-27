import { MAX_PLAYERS } from '@rivecourt/shared';

export interface ServerConfig {
  port: number;
  maxPlayers: number;
}

/** Lit la configuration depuis l'environnement (PORT, MAX_PLAYERS). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env['PORT'] ?? 3001);
  const maxPlayers = Number(env['MAX_PLAYERS'] ?? MAX_PLAYERS);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`PORT invalide : ${env['PORT']}`);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > MAX_PLAYERS) {
    throw new Error(`MAX_PLAYERS invalide (1 à ${MAX_PLAYERS}) : ${env['MAX_PLAYERS']}`);
  }
  return { port, maxPlayers };
}
