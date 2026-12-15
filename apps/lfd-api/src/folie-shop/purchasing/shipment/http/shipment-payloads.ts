import { z } from "zod";

import {
  NOT_RECEIVED,
  SHIPMENT_STATUSES,
  type ShipmentStatus,
} from "../domain/entities/shipment.js";

/**
 * Forme des corps des gestes sur un conteneur. Les références, les dates et
 * les quantités ne sont PAS vérifiées ici : l'agrégat les refuse dans ses mots.
 */

export const planShipmentSchema = z.strictObject({
  reference: z.string(),
  carrier: z.string().nullable(),
  destinationLocationId: z.string().min(1),
  expectedArrivalOn: z.string().nullable(),
});
export type PlanShipmentBody = z.infer<typeof planShipmentSchema>;

export const shipmentDetailsSchema = z.strictObject({
  reference: z.string(),
  carrier: z.string().nullable(),
});
export type ShipmentDetailsBody = z.infer<typeof shipmentDetailsSchema>;

export const shipmentDestinationSchema = z.strictObject({
  destinationLocationId: z.string().min(1),
});
export type ShipmentDestinationBody = z.infer<typeof shipmentDestinationSchema>;

export const shipmentEtaSchema = z.strictObject({ expectedArrivalOn: z.string() });
export type ShipmentEtaBody = z.infer<typeof shipmentEtaSchema>;

export const shipmentDepartureSchema = z.strictObject({ departedOn: z.string() });
export type ShipmentDepartureBody = z.infer<typeof shipmentDepartureSchema>;

export const shipmentArrivalSchema = z.strictObject({ arrivedOn: z.string() });
export type ShipmentArrivalBody = z.infer<typeof shipmentArrivalSchema>;

export const shipmentLineSchema = z.strictObject({ pieces: z.number() });
export type ShipmentLineBody = z.infer<typeof shipmentLineSchema>;

/** `open`, par défaut : ce qui n'est pas encore au stock. */
export const shipmentStatusQuerySchema = z.strictObject({
  status: z.enum(["open", ...SHIPMENT_STATUSES]).default("open"),
});
export type ShipmentStatusQuery = z.infer<typeof shipmentStatusQuerySchema>;

export function statusesOf(query: ShipmentStatusQuery): readonly ShipmentStatus[] {
  return query.status === "open" ? NOT_RECEIVED : [query.status];
}
