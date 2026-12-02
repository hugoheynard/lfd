import type { DeliveryWindowSource } from "@lfd/contracts";

/**
 * **« D'où viennent les fenêtres de chaque zone ? »** — la source seule, pour
 * la liste des zones du back-office. Port étroit (ISP) : la liste n'a besoin ni
 * des règles ni du découpage d'un jour.
 */
export abstract class DeliveryZoneWindowSourcesReader {
  /** La source de chaque zone, par identifiant de zone. */
  abstract all(): Promise<ReadonlyMap<string, DeliveryWindowSource>>;
}
