/**
 * Récompenses des quêtes des habitants (pièces). Le serveur ne verse une récompense que pour une quête de cette table,
 * au montant exact, et une seule fois par joueur. Les définitions complètes des quêtes (étapes, dialogues) restent côté
 * client : cette table doit être tenue à jour avec `client/src/app/world/quests.ts` (le client le vérifie au chargement).
 */
export const QUEST_REWARDS: Readonly<Record<string, number>> = {
  croissants: 8,
  ordonnance: 8,
  bouquet: 8,
  gertrude: 12,
  cahiers: 8,
  oeufs: 10,
  minou: 12,
  voleur: 15,
  pompier: 18,
  tour: 15,
  courses: 10,
  musee: 10,
  jam: 10,
  epargne: 12,
  souvenir: 6,
  voeu: 8,
  cloches: 10,
  crepes: 10,
  train: 10,
};

/**
 * Ancienne table (avant le rééquilibrage de l'économie) : les joueurs qui avaient déjà terminé des quêtes reçoivent
 * la différence une fois (`upgradeEconomy`, serveur).
 */
export const QUEST_REWARDS_V1: Readonly<Record<string, number>> = {
  croissants: 2,
  ordonnance: 2,
  bouquet: 2,
  gertrude: 3,
  cahiers: 2,
  oeufs: 2,
  minou: 3,
  voleur: 3,
  pompier: 4,
  tour: 3,
  courses: 2,
  musee: 2,
  jam: 2,
  epargne: 3,
  souvenir: 1,
  voeu: 2,
  cloches: 2,
  crepes: 2,
  train: 2,
};
