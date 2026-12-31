import type { OwnVisuals } from "../services/variant-visuals.js";

/** Une déclinaison qui a au moins une photo à elle. */
export interface VariantWithOwnVisuals {
  readonly productId: string;
  readonly variantId: string;
  readonly sku: string;
  readonly visuals: OwnVisuals;
}

/**
 * **Quelles déclinaisons de ces fiches ont leurs propres photos ?**
 *
 * Une déclinaison qui suit sa fiche est absente de la réponse, jamais présente
 * à vide. En lot : une projection de canal traverse tout le catalogue.
 */
export abstract class VariantVisualsReader {
  abstract ofProducts(productIds: readonly string[]): Promise<readonly VariantWithOwnVisuals[]>;
}
