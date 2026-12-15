import { addDays } from "@lfd/contracts";

import {
  InvalidEstimatedArrivalError,
  InvalidSupplierOrderReferenceError,
} from "../errors/purchase-order-errors.js";

const SUPPLIER_REFERENCE_MAX_LENGTH = 64;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * La date d'arrivée estimée : un jour du calendrier, `AAAA-MM-JJ`.
 *
 * @throws {InvalidEstimatedArrivalError}
 */
export function arrivalDay(value: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day) {
    throw new InvalidEstimatedArrivalError(value);
  }
  return day;
}

/**
 * La référence que le fournisseur donne à la commande ; vide : aucune.
 *
 * @throws {InvalidSupplierOrderReferenceError} plus de 64 caractères.
 */
export function supplierOrderReference(value: string | null): string | null {
  const reference = value?.trim() ?? "";
  if (reference.length > SUPPLIER_REFERENCE_MAX_LENGTH) {
    throw new InvalidSupplierOrderReferenceError();
  }
  return reference.length === 0 ? null : reference;
}
