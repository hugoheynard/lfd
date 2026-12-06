import { z } from "zod";

/**
 * **la récupération de contenant** d'une adresse — une consigne que le commercial
 * coche sur la fiche de l'adresse : la marchandise est laissée dans un contenant, et
 * le contenant se récupère à une heure dite, le jour même ou le lendemain.
 *
 * Une consigne AFFICHÉE seulement (décidé par Hugo le 2026-12-06) : elle ne
 * change ni la composition des tournées ni le départ.
 *
 * Route : `GET|PUT admin/companies/:companyId/delivery-addresses/:addressId/crate-delivery`
 * → {@link AddressCrateDeliveryView} / {@link AddressCrateDeliveryPayload},
 * sous `delivery_procedures` (le commercial, comme la règle de porte).
 */
export const CRATE_PICKUP_DAYS = ["same_day", "next_day"] as const;
export type CratePickupDay = (typeof CRATE_PICKUP_DAYS)[number];

/** Sans autre précision, le contenant se récupère le jour même (Hugo). */
export const DEFAULT_CRATE_PICKUP_DAY: CratePickupDay = "same_day";

/** Une heure d'horloge, `HH:MM` sur 24 heures. */
export const CRATE_PICKUP_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const cratePickupDaySchema = z.enum(CRATE_PICKUP_DAYS);

export const crateDeliverySchema = z.object({
  pickupTime: z.string().regex(CRATE_PICKUP_TIME_PATTERN),
  pickupDay: cratePickupDaySchema,
});
export type CrateDelivery = z.infer<typeof crateDeliverySchema>;

/** `crate: null` : l'adresse n'est aucun contenant à récupérer. */
export const addressCrateDeliveryPayloadSchema = z.object({
  crate: crateDeliverySchema.nullable(),
});
export type AddressCrateDeliveryPayload = z.infer<typeof addressCrateDeliveryPayloadSchema>;

/** `crate: null` : l'adresse n'est aucun contenant à récupérer. */
export interface AddressCrateDeliveryView {
  readonly crate: CrateDelivery | null;
}
