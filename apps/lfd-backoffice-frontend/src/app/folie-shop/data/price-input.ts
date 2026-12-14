import { centsFromMillicents, MILLICENTS_PER_CENT } from '@lfd/money';
import { formatCents } from '@lfd/b2b-ui/order';

import { millicentsOf } from '../../commercial/tarification/grille/price-field';

/**
 * Un prix TTC saisi en euros → des **centimes entiers**, zéro compris : un
 * goodie offert a un prix de 0 € (`plan-catalogue.md`, § 9.7). `null` si
 * illisible ou plus fin que le centime — « 12,345 » est une saisie à reprendre,
 * pas un prix à arrondir. La lecture chiffre à chiffre est celle des grilles
 * du café (`millicentsOf`), sans flottant.
 */
export function priceCentsOf(raw: string): number | null {
  const millicents = millicentsOf(raw);
  if (millicents === null || millicents % MILLICENTS_PER_CENT !== 0) {
    return null;
  }
  return centsFromMillicents(millicents);
}

/** Un prix de déclinaison tel que l'écran le montre ; `null` : pas encore de prix. */
export function priceLabel(cents: number | null): string {
  return cents === null ? 'Sans prix' : formatCents(cents);
}
