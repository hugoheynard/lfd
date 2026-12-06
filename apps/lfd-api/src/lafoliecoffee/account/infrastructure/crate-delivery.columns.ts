import { type CrateDelivery, crateDeliverySchema } from "@lfd/backoffice-contracts";

/** Les colonnes de la récupération de contenant sur `addresses`. */
export const CRATE_COLUMNS = {
  cratePickupMode: true,
  cratePickupTime: true,
  cratePickupEnd: true,
  cratePickupDay: true,
} as const;

/** Les colonnes telles que la base les rend. */
export interface CrateRow {
  readonly cratePickupMode: string | null;
  readonly cratePickupTime: string | null;
  readonly cratePickupEnd: string | null;
  readonly cratePickupDay: string | null;
}

/**
 * Ligne → récupération de contenant ; `null` quand l'heure est nulle. Les
 * CHECK tiennent la forme en base : une ligne d'une autre forme lève plutôt
 * que d'être devinée.
 */
export function crateDeliveryOfRow(row: CrateRow): CrateDelivery | null {
  if (row.cratePickupTime === null) {
    return null;
  }
  return crateDeliverySchema.parse({
    mode: row.cratePickupMode,
    pickupTime: row.cratePickupTime,
    pickupEnd: row.cratePickupEnd,
    pickupDay: row.cratePickupDay,
  });
}

/** Récupération de contenant → colonnes ; toutes nulles sans contenant. */
export function crateRowOf(crate: CrateDelivery | null): CrateRow {
  return {
    cratePickupMode: crate?.mode ?? null,
    cratePickupTime: crate?.pickupTime ?? null,
    cratePickupEnd: crate?.pickupEnd ?? null,
    cratePickupDay: crate?.pickupDay ?? null,
  };
}
