import { z } from "zod";

import { Prisma } from "../../../platform/database/client/client.js";
import type { DepartingGesture } from "../../orders/domain/value-objects/departing-gesture.js";
import { CorrectedDepartingUnreadableError } from "./delivered-correction.rows.js";

const gesturesSchema = z.array(
  z.strictObject({
    rank: z.number().int().min(1),
    sku: z.string().min(1),
    quantity: z.number().int().min(1),
    mode: z.enum(["offered", "percent", "unit_price"]),
    value: z.number().int().min(0).nullable(),
    reasonCode: z.string().min(1),
    reasonNote: z.string(),
    chainUnitMillicents: z.number().int().min(0),
    unitPriceMillicents: z.number().int().min(0),
  }),
);

/**
 * Relit `delivery_note_correction.gestures` ; `NULL` : aucun geste. Refuse une
 * forme inconnue : un geste oublié rendrait au client le plein tarif.
 *
 * @throws {CorrectedDepartingUnreadableError}
 */
export function correctedGesturesOf(
  orderId: string,
  value: Prisma.JsonValue,
): readonly DepartingGesture[] {
  if (value === null) {
    return [];
  }
  const parsed = gesturesSchema.safeParse(value);
  if (!parsed.success) {
    throw new CorrectedDepartingUnreadableError(orderId);
  }
  return parsed.data;
}

/** Les gestes, tels que la colonne les garde ; `NULL` sans geste. */
export function gesturesColumnOf(gestures: readonly DepartingGesture[]) {
  return gestures.length === 0
    ? Prisma.DbNull
    : gestures.map((gesture) => ({
        rank: gesture.rank,
        sku: gesture.sku,
        quantity: gesture.quantity,
        mode: gesture.mode,
        value: gesture.value,
        reasonCode: gesture.reasonCode,
        reasonNote: gesture.reasonNote,
        chainUnitMillicents: gesture.chainUnitMillicents,
        unitPriceMillicents: gesture.unitPriceMillicents,
      }));
}
