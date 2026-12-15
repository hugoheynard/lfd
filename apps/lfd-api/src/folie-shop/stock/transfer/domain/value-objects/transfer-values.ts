import { addDays } from "@lfd/contracts";

import { InvalidTransferDayError } from "../errors/transfer-errors.js";

const SEQUENCE_DIGITS = 4;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Le numéro d'un transfert : `TR-<année>-<numéro>`, le numéro sur quatre
 * chiffres au moins. L'année est celle de Paris au brouillon.
 */
export function transferReference(year: number, sequence: number): string {
  return `TR-${String(year)}-${String(sequence).padStart(SEQUENCE_DIGITS, "0")}`;
}

/** Un jour du calendrier, `AAAA-MM-JJ`. @throws {InvalidTransferDayError} */
export function transferDay(value: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day) {
    throw new InvalidTransferDayError(value);
  }
  return day;
}
