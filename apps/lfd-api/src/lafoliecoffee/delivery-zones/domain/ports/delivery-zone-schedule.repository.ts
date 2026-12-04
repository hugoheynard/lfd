import type { DeliveryZoneSchedule } from "../delivery-zone-schedule.js";

/**
 * Port d'**écriture** de la grille de fenêtres d'une zone : il prend et rend
 * l'agrégat. Séparé de {@link DeliveryZoneWindowsReader} (ISP).
 */
export abstract class DeliveryZoneScheduleRepository {
  /** La grille de la zone, ou `null` quand la zone n'existe pas. */
  abstract load(zoneId: string): Promise<DeliveryZoneSchedule | null>;

  /** Écrit la source et réécrit les règles en bloc, dans une transaction. */
  abstract save(schedule: DeliveryZoneSchedule): Promise<void>;
}
