import { MAX_PLAYERS } from '@rivecourt/shared';

export interface ServerConfig {
  port: number;
  maxPlayers: number;
  /** origines autorisées pour la connexion WebSocket (vide = toutes, pratique en développement) */
  allowedOrigins: string[];
  /** lit l'adresse du client dans `X-Forwarded-For` (derrière nginx) */
  trustProxy: boolean;
  /** connexions simultanées maximum par adresse IP */
  maxPerIp: number;
  /** fichier SQLite des profils (absent : les profils ne survivent pas à un redémarrage) */
  dbPath?: string;
}

/** Lit la configuration depuis l'environnement (PORT, MAX_PLAYERS, ALLOWED_ORIGINS, TRUST_PROXY, MAX_PER_IP, DB_PATH). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env['PORT'] ?? 3001);
  const maxPlayers = Number(env['MAX_PLAYERS'] ?? MAX_PLAYERS);
  const maxPerIp = Number(env['MAX_PER_IP'] ?? 4);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`PORT invalide : ${env['PORT']}`);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > MAX_PLAYERS) {
    throw new Error(`MAX_PLAYERS invalide (1 à ${MAX_PLAYERS}) : ${env['MAX_PLAYERS']}`);
  }
  if (!Number.isInteger(maxPerIp) || maxPerIp < 1)
    throw new Error(`MAX_PER_IP invalide : ${env['MAX_PER_IP']}`);
  const allowedOrigins = (env['ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const trustProxy = env['TRUST_PROXY'] === '1' || env['TRUST_PROXY'] === 'true';
  const dbPath = env['DB_PATH']?.trim() || undefined;
  return { port, maxPlayers, allowedOrigins, trustProxy, maxPerIp, ...(dbPath ? { dbPath } : {}) };
}
