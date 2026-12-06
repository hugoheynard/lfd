import { z } from "zod";

/**
 * **La récupération de contenant** d'une adresse — une consigne que le commercial
 * coche sur la fiche de l'adresse : la marchandise est laissée dans un
 * contenant, qu'on récupère à une heure fixe, dans un créneau ou avant une
 * échéance, le jour même ou le lendemain.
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

/**
 * **Comment se dit le moment de la récupération** :
 * - `fixed` — à une heure fixe (`pickupTime`) ;
 * - `slot` — dans un créneau, de `pickupTime` à `pickupEnd` ;
 * - `deadline` — au plus tard à `pickupTime`, l'échéance.
 */
export const CRATE_PICKUP_MODES = ["fixed", "slot", "deadline"] as const;
export type CratePickupMode = (typeof CRATE_PICKUP_MODES)[number];

/** On coche la case : le créneau est proposé d'abord (Hugo, 2026-12-06). */
export const DEFAULT_CRATE_PICKUP_MODE: CratePickupMode = "slot";

/** Une heure d'horloge, `HH:MM` sur 24 heures. */
export const CRATE_PICKUP_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const cratePickupDaySchema = z.enum(CRATE_PICKUP_DAYS);
export const cratePickupModeSchema = z.enum(CRATE_PICKUP_MODES);

const clockTime = z.string().regex(CRATE_PICKUP_TIME_PATTERN);

/**
 * La forme seulement : qu'un créneau porte une fin postérieure à son début,
 * et que les autres modes n'en portent pas, est la règle du domaine.
 */
export const crateDeliverySchema = z.object({
  mode: cratePickupModeSchema,
  /** L'heure fixe, le début du créneau, ou l'échéance. */
  pickupTime: clockTime,
  /** La fin du créneau ; `null` hors créneau. */
  pickupEnd: clockTime.nullable(),
  pickupDay: cratePickupDaySchema,
});
export type CrateDelivery = z.infer<typeof crateDeliverySchema>;

/** `crate: null` : aucun contenant à récupérer à cette adresse. */
export const addressCrateDeliveryPayloadSchema = z.object({
  crate: crateDeliverySchema.nullable(),
});
export type AddressCrateDeliveryPayload = z.infer<typeof addressCrateDeliveryPayloadSchema>;

/** `crate: null` : aucun contenant à récupérer à cette adresse. */
export interface AddressCrateDeliveryView {
  readonly crate: CrateDelivery | null;
}
