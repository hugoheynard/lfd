import { isIssuedDay } from "../../../shared/domain/issued-day.js";
import {
  InvalidInvoiceDayError,
  InvalidInvoiceNumberError,
} from "../errors/supplier-invoice-errors.js";

const NUMBER_MAX_LENGTH = 64;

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
  if (!isIssuedDay(day, today)) {
    throw new InvalidInvoiceDayError(value);
  }
  return day;
}
