import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ProfileStore } from './store';

const PREFIX = 'rivecourt-';
const SUFFIX = '.db';

/** Nom de fichier horodaté et triable : rivecourt-2026-12-27T21-30-00.db */
export function backupName(at: number): string {
  return `${PREFIX}${new Date(at).toISOString().slice(0, 19).replace(/:/g, '-')}${SUFFIX}`;
}

/**
 * Écrit une sauvegarde de la base dans `dir` et ne garde que les `keep` plus récentes.
 * Renvoie le chemin écrit (ou `null` si le stockage n'est pas une base SQLite).
 */
export function runBackup(
  store: ProfileStore,
  dir: string,
  keep: number,
  now = Date.now(),
): string | null {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, backupName(now));
  if (!store.backup(path)) return null;
  const old = readdirSync(dir)
    .filter((f) => f.startsWith(PREFIX) && f.endsWith(SUFFIX))
    .sort()
    .reverse()
    .slice(keep);
  for (const f of old) rmSync(join(dir, f), { force: true });
  return path;
}
