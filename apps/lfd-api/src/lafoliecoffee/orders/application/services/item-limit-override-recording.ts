import type { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { Clock } from "../../../../platform/time/clock.js";
import type { ExceededItemLimit } from "../../../order-cutoffs/index.js";
import type { ItemLimitOverrideRecorder } from "../../domain/ports/item-limit-override.recorder.js";
import { itemLimitOverridesOf } from "../../domain/services/item-limit-overrides.js";

/** Ce que consigner une limite passée écrit. */
export interface ItemLimitOverridePorts {
  readonly overrides: ItemLimitOverrideRecorder;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/** Les limites passées d'une commande, et pourquoi ; `reason` nul : rien n'est dépassé. */
export interface PlacementOverrides {
  readonly orderId: string;
  readonly staffUserId: string;
  readonly serviceDay: string | null;
  readonly exceeded: readonly ExceededItemLimit[];
  readonly reason: string | null;
}

/**
 * **Consigne les limites de produit passées à la saisie**, une ligne par SKU :
 * qui, pourquoi, et la limite telle qu'elle jugeait. Partagé par toutes les
 * passations de l'équipe — société ou particulier — et appelé dans leur
 * transaction : une commande dépassée a toujours sa trace.
 */
export async function recordPlacementOverrides(
  ports: ItemLimitOverridePorts,
  { orderId, staffUserId, serviceDay, exceeded, reason }: PlacementOverrides,
): Promise<void> {
  if (reason === null || serviceDay === null) {
    return;
  }
  await ports.overrides.record(
    itemLimitOverridesOf({
      exceeded,
      orderId,
      staffUserId,
      reason,
      serviceDay,
      origin: "placement",
      at: ports.clock.now(),
      nextId: () => ports.ids.next(),
    }),
  );
}
