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
  /** codes de récupération des administrateurs (commandes « / » dans le chat) */
  adminTokens: string[];
  /** clé de la route de supervision `/admin/status` (en-tête `Authorization: Bearer …`) ; absente : route fermée */
  adminKey?: string;
  /** nouveaux profils par heure et par adresse IP */
  maxNewProfilesPerHour: number;
  /** jours d'absence au bout desquels une maison est libérée */
  inactiveDays: number;
  /** dossier des sauvegardes automatiques de la base (absent : pas de sauvegarde) */
  backupDir?: string;
  backupHours: number;
  backupKeep: number;
}

/**
 * Lit la configuration depuis l'environnement : PORT, MAX_PLAYERS, ALLOWED_ORIGINS, TRUST_PROXY, MAX_PER_IP, DB_PATH,
 * ADMIN_TOKENS, ADMIN_KEY, MAX_NEW_PROFILES_PER_HOUR, INACTIVE_DAYS, BACKUP_DIR, BACKUP_HOURS, BACKUP_KEEP.
 */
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
  const positive = (name: string, def: number) => {
    const v = Number(env[name] ?? def);
    if (!Number.isFinite(v) || v <= 0) throw new Error(`${name} invalide : ${env[name]}`);
    return v;
  };
  const adminTokens = (env['ADMIN_TOKENS'] ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length >= 8);
  const adminKey = env['ADMIN_KEY']?.trim() || undefined;
  if (adminKey && adminKey.length < 16)
    throw new Error('ADMIN_KEY trop courte (16 caractères minimum)');
  const backupDir = env['BACKUP_DIR']?.trim() || undefined;
  return {
    port,
    maxPlayers,
    allowedOrigins,
    trustProxy,
    maxPerIp,
    ...(dbPath ? { dbPath } : {}),
    adminTokens,
    ...(adminKey ? { adminKey } : {}),
    maxNewProfilesPerHour: positive('MAX_NEW_PROFILES_PER_HOUR', 10),
    inactiveDays: positive('INACTIVE_DAYS', 60),
    ...(backupDir ? { backupDir } : {}),
    backupHours: positive('BACKUP_HOURS', 6),
    backupKeep: Math.round(positive('BACKUP_KEEP', 28)),
  };
}
