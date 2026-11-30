/**
 * Retire les données personnelles avant l'envoi au modèle (loi 09-08) :
 * e-mails, téléphones marocains, numéros ICE.
 */
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  const out = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, () => {
      count++;
      return "[email retiré]";
    })
    .replace(/(\+212|0)[\s.-]?[5-7](?:[\s.-]?\d{2}){4}/g, () => {
      count++;
      return "[téléphone retiré]";
    })
    .replace(/\bICE\s*[:-]?\s*[\d\s]{9,}/gi, () => {
      count++;
      return "[ICE retiré]";
    });
  return { text: out, count };
}
