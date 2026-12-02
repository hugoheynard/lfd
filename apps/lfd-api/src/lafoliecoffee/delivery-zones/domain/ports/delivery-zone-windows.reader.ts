import type { DeliveryZoneWindowsView } from "@lfd/contracts";

/**
 * Port de **lecture** de la grille d'une zone, pour l'écran des réglages.
 * Séparé de {@link DeliveryZoneScheduleRepository} : un écran qui l'affiche
 * n'a rien à faire d'un port capable de la réécrire (ISP).
 */
export abstract class DeliveryZoneWindowsReader {
  /** La grille, ou `null` quand la zone n'existe pas. */
  abstract read(zoneId: string): Promise<DeliveryZoneWindowsView | null>;
}
