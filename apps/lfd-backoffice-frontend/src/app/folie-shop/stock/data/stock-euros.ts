import { formatCents } from '@lfd/b2b-ui/order';

const MILLICENTS_PER_CENT = 1000n;

/**
 * Des millicentimes d'euro écrits en texte par l'API → « 12,50 € ». L'arrondi
 * au centime, la moitié vers l'extérieur comme `@lfd/money`, se fait sur
 * l'entier : un total de stock peut dépasser ce qu'un flottant tient juste.
 */
export function eurosLabel(millicents: string): string {
  const exact = BigInt(millicents);
  const size = exact < 0n ? -exact : exact;
  const cents = (size + MILLICENTS_PER_CENT / 2n) / MILLICENTS_PER_CENT;
  return formatCents(Number(exact < 0n ? -cents : cents));
}

/** Ce qui entre porte un « + » ; ce qui sort garde son « - ». */
export function signedEurosLabel(millicents: string): string {
  return BigInt(millicents) > 0n ? `+ ${eurosLabel(millicents)}` : eurosLabel(millicents);
}
