/** Prix convenu = milieu de la fourchette, arrondi à 50 MAD. */
export function agreedPrice(min: number, max: number) {
  if (min === max) return min;
  return Math.round((min + max) / 2 / 50) * 50;
}

/** Commission de la plateforme, prélevée côté entreprise. */
export function commissionOf(price: number, percent: number) {
  return Math.round((price * percent) / 100);
}
