import type { DeliveryZoneWindowsPayload } from "@lfd/contracts";

/**
 * Enregistre **en bloc** la grille de fenêtres d'une zone : sa source et ses
 * règles. En bloc parce que le chevauchement se juge sur l'ensemble, et parce
 * que l'écran édite une grille entière.
 */
export class SaveDeliveryZoneWindowsCommand {
  constructor(
    readonly zoneId: string,
    readonly payload: DeliveryZoneWindowsPayload,
  ) {}
}
