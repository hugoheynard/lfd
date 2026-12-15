import { addDays } from "@lfd/contracts";

import {
  InvalidCarrierError,
  InvalidShipmentDayError,
  InvalidShipmentReferenceError,
} from "../errors/shipment-errors.js";

const TEXT_MAX_LENGTH = 64;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/** Le numéro du conteneur, du connaissement ou du suivi. @throws {InvalidShipmentReferenceError} */
export function shipmentReference(value: string): string {
  const reference = value.trim();
  if (reference.length === 0 || reference.length > TEXT_MAX_LENGTH) {
    throw new InvalidShipmentReferenceError(TEXT_MAX_LENGTH);
  }
  return reference;
}

/** Le transporteur en texte libre ; vide : pas encore connu. @throws {InvalidCarrierError} */
export function carrierName(value: string | null): string | null {
  const carrier = value?.trim() ?? "";
  if (carrier.length > TEXT_MAX_LENGTH) {
    throw new InvalidCarrierError(TEXT_MAX_LENGTH);
  }
  return carrier.length === 0 ? null : carrier;
}

/** Un jour du calendrier, `AAAA-MM-JJ`. @throws {InvalidShipmentDayError} */
export function shipmentDay(value: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day) {
    throw new InvalidShipmentDayError(value);
  }
  return day;
}
