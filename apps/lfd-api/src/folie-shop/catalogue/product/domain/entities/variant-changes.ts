import type { ResolvedCombination } from "../services/axis-values.js";
import type { Variant } from "./variant.js";

/** Ce qui entre dans `ProductVariants` et ce qui en sort, à chaque geste. */

/** Une déclinaison modifiée : avant et après le geste. */
export interface VariantRevision {
  readonly before: Variant;
  readonly after: Variant;
}

/** Un prix changé : la déclinaison après, et le prix d'avant. */
export interface VariantPriceChanged {
  readonly variant: Variant;
  readonly fromCents: number | null;
}

/** Une déclinaison à créer. */
export interface NewVariant {
  readonly id: string;
  readonly productCode: string;
  readonly combination: ResolvedCombination;
  readonly priceCents: number | null;
  readonly at: Date;
}

/** Ce que partagent les déclinaisons d'une même génération. */
export interface VariantBatch {
  readonly newId: () => string;
  readonly productCode: string;
  readonly priceCents: number | null;
  readonly at: Date;
}
