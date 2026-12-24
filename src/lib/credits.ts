/** Configuration unique des prix et coûts de crédits. Modifiez ici uniquement. */
export const CREDIT_PACKS = [
  { id: "pack_50", name: "50 crédits", credits: 50, priceMad: 50 },
  { id: "pack_100", name: "100 crédits", credits: 100, priceMad: 90 },
  { id: "pack_200", name: "200 crédits", credits: 200, priceMad: 160 },
] as const;

export const CREDIT_COSTS = {
  unlock_candidate: 10, // PME voit les détails d'un candidat
  unlock_offer: 5,       // étudiant voit les détails avancés d'une offre
} as const;

export const DEV_BONUS_CREDITS = 100;

/** Dev uniquement, activé par variable explicite. */
export function devBonusEnabled(): boolean {
  return process.env.ENABLE_DEV_CREDITS === "true";
}