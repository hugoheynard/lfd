import { weekdaySchema, type Weekday } from "@lfd/contracts";

import { TechnicalError } from "../../../platform/shared/errors/app-error.js";

/** Une règle en base porte un jour que le contrat ne connaît pas. */
export class DeliveryZoneWindowWeekdayCorruptError extends TechnicalError {
  constructor(value: string) {
    super(
      "delivery_zone.windows.weekday_corrupt",
      `Une règle de fenêtres de zone porte le jour « ${value} », inconnu : corrigez la ligne en base.`,
    );
  }
}

/** La colonne `weekday` relue : `null` = tous les jours. */
export function weekdayOfColumn(value: string | null): Weekday | null {
  if (value === null) {
    return null;
  }
  const parsed = weekdaySchema.safeParse(value);
  if (!parsed.success) {
    throw new DeliveryZoneWindowWeekdayCorruptError(value);
  }
  return parsed.data;
}

/** Les colonnes lues d'une règle, dans l'ordre où l'écran les rejoue. */
export const WINDOW_RULE_SELECT = {
  weekday: true,
  startTime: true,
  endTime: true,
  slotMinutes: true,
  badge: true,
} as const;
