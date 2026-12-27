/**
 * Récompenses des quêtes des habitants (pièces). Le serveur ne verse une récompense que pour une quête de cette table,
 * au montant exact, et une seule fois par joueur. Les définitions complètes des quêtes (étapes, dialogues) restent côté
 * client : cette table doit être tenue à jour avec `client/src/app/world/quests.ts` (le client le vérifie au chargement).
 */
export const QUEST_REWARDS: Readonly<Record<string, number>> = {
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
