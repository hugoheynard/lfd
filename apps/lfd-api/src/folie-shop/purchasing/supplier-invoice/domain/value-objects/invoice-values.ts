import { addDays } from "@lfd/contracts";

import {
  InvalidInvoiceDayError,
  InvalidInvoiceNumberError,
} from "../errors/supplier-invoice-errors.js";

const NUMBER_MAX_LENGTH = 64;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
/** Un fournisseur d'Asie date déjà de demain quand il est encore aujourd'hui à Paris. */
const AHEAD_OF_PARIS_DAYS = 1;

/** Le numéro que porte la facture. @throws {InvalidInvoiceNumberError} */
export function invoiceNumber(value: string): string {
  const number = value.trim();
  if (number.length === 0 || number.length > NUMBER_MAX_LENGTH) {
    throw new InvalidInvoiceNumberError(NUMBER_MAX_LENGTH);
  }
  return number;
}

/**
 * Le jour que porte la facture, `AAAA-MM-JJ`.
 *
 * @param today le jour de Paris du geste.
 * @throws {InvalidInvoiceDayError} pas un jour du calendrier, ou un jour à venir.
 */
export function invoiceDay(value: string, today: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (
    !DAY_SHAPE.test(day) ||
    addDays(day, 0) !== day ||
    day > addDays(today, AHEAD_OF_PARIS_DAYS)
  ) {
    throw new InvalidInvoiceDayError(value);
  }
  return day;
}
