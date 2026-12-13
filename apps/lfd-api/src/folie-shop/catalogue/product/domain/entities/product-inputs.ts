import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import type { AxisFacts } from "../ports/product-axis-sources.js";
import type { ProductCategoryFacts } from "../ports/product-categories.js";
import type { AxisRequest } from "../services/axis-values.js";
import type { AxesDeclaration } from "./product-axes.js";

/** Ce qu'un produit neuf reçoit ; identifiants et racine frappés par le geste. */
export interface DraftProductInput {
  readonly id: string;
  /** La racine de ses SKU, libre en base (`proposeProductCode`). */
  readonly code: string;
  readonly name: LocalizedInput;
  readonly category: ProductCategoryFacts;
  /** Les axes, lus par le geste ; `null` ou vides : un produit sans axe. */
  readonly axes: AxesDeclaration | null;
  /** L'identifiant de la déclinaison créée avec lui s'il n'a pas d'axe. */
  readonly defaultVariantId: string;
  readonly at: Date;
  /** L'adresse de sa page ; facultative au brouillon, exigée à la publication. */
  readonly slug?: string | null | undefined;
}

/** Une ou plusieurs déclinaisons à créer, axe par axe. */
export interface VariantsRequest extends AxisRequest {
  readonly priceCents: number | null;
  readonly facts: AxisFacts;
  readonly at: Date;
}
