import { STORED_INTEGER_MAX } from "../../../shared/domain/stored-integer.js";
import { InvalidPriceError } from "../errors/variant-errors.js";

/**
 * Le **prix public TTC** d'une déclinaison, en centimes entiers (`plan-catalogue.md`,
 * § 5.4, § 8.2) : jamais de flottant, jamais de hors taxe. Il s'entend au
 * taux unique du catalogue (`FOLIE_SHOP_VAT_RATE`, § 9.1).
 *
 * Borné à ce qu'une colonne `INTEGER` tient : au-delà, l'écriture échouerait
 * en erreur technique au lieu d'un refus qui nomme le champ.
 *
 * @throws {InvalidPriceError} un prix négatif, non entier ou trop grand.
 */
export function priceCents(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > STORED_INTEGER_MAX) {
    throw new InvalidPriceError(value, STORED_INTEGER_MAX);
  }
  return value;
}
