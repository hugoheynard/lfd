import { formatCents } from '@lfd/b2b-ui/order';

import { minusLabel, signedLabel } from '../../data/signed-label';

const MILLICENTS_PER_CENT = 1000n;

/** Des centimes → « 12,50 € », et « − 12,50 € » pour un dépassement. */
export function centsLabel(cents: number): string {
  return minusLabel(formatCents(Math.abs(cents)), cents);
}

/**
 * Des millicentimes d'euro écrits en texte par l'API → « 12,50 € ». L'arrondi
 * au centime, la moitié vers l'extérieur comme `@lfd/money`, se fait sur
 * l'entier : un total de stock peut dépasser ce qu'un flottant tient juste.
 */
export function eurosLabel(millicents: string): string {
  const { size, cents } = rounded(millicents);
  return minusLabel(size, cents);
}

/** Ce qui entre porte un « + », ce qui sort un « − ». */
export function signedEurosLabel(millicents: string): string {
  const { size, cents } = rounded(millicents);
  return signedLabel(size, cents);
}

function rounded(millicents: string): { readonly size: string; readonly cents: bigint } {
  const exact = BigInt(millicents);
  const magnitude = exact < 0n ? -exact : exact;
  const cents = (magnitude + MILLICENTS_PER_CENT / 2n) / MILLICENTS_PER_CENT;
  return { size: formatCents(Number(cents)), cents: exact < 0n ? -cents : cents };
}
