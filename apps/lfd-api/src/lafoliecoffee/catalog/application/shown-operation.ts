import { DEFAULT_ORDER_OPENING } from "@lfd/contracts";

import type { OrderOpeningReader } from "../../order-opening/domain/ports/order-opening.reader.js";
import type { ShopAudience } from "../domain/ports/catalog.reader.js";

/** Le réglage que personne n'a posé : tout le catalogue. Pour les doubles des suites. */
export const UNSET_ORDER_OPENING: OrderOpeningReader = {
  current: () => Promise.resolve(DEFAULT_ORDER_OPENING),
};

/**
 * L'opération montrée seule à cette clientèle, ou `null` : tout le catalogue.
 * Le choix ne vise que les particuliers — le rayon pro ne lit pas le réglage.
 */
export async function operationShownAloneTo(
  audience: ShopAudience,
  opening: OrderOpeningReader,
): Promise<string | null> {
  return audience === "public" ? ((await opening.current()).b2cOperationKey ?? null) : null;
}
