import { httpErrorCode } from '@lfd/endpoints';

/**
 * Le refus « une ligne est sous la quantité minimale de l'article » (409,
 * plan `documentation/catalogue/plan-quantite-minimale.md`, M4).
 *
 * Le code, jamais le message : le message du serveur nomme déjà l'article et
 * le minimum, et c'est lui que le toast montre.
 */
const QUANTITY_BELOW_MINIMUM = 'orders.line.quantity_below_minimum';

/**
 * Ce refus se corrige à la saisie : il se dit dans un toast qui s'efface,
 * pas comme une panne qui reste en travers de l'écran.
 */
export function isBelowMinimumRefusal(error: unknown): boolean {
  return httpErrorCode(error) === QUANTITY_BELOW_MINIMUM;
}

/**
 * Le refus « une ligne n'est pas un multiple du multiple de commande de
 * l'article » (409, `documentation/catalogue/plan-multiple-de-commande.md`,
 * Q8) — son jumeau : le message du serveur nomme l'article et les deux
 * quantités qui passeraient, et il se corrige à la saisie de même.
 */
const QUANTITY_OFF_MULTIPLE = 'orders.line.quantity_off_multiple';

export function isOffMultipleRefusal(error: unknown): boolean {
  return httpErrorCode(error) === QUANTITY_OFF_MULTIPLE;
}
