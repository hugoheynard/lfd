import type { Parcel } from "../../../shared/domain/parcel.js";
import { GtinTakenError } from "../errors/detail-errors.js";
import type { GtinHolder } from "../ports/gtin-holders.js";
import type { Gtin } from "../value-objects/gtin.js";
import type { SupplierReference } from "../value-objects/references.js";
import type { ProductVariants } from "./product-variants.js";
import type { Variant } from "./variant.js";
import type { VariantRevision } from "./variant-changes.js";

/**
 * **Les gestes de détail d'une déclinaison** (`plan-catalogue.md`, § 5.4),
 * délégués par le produit APRÈS qu'il a vérifié son propre état
 * (`Product.variantDetails()`). L'ensemble des déclinaisons refuse une
 * déclinaison arrêtée ou étrangère ; ici se tiennent les règles du détail.
 */
export class VariantDetails {
  constructor(
    private readonly variants: ProductVariants,
    private readonly productName: string,
  ) {}

  /** `null` reprend le colis par défaut de la catégorie. */
  setPackage(id: string, parcel: Parcel | null): VariantRevision | null {
    return this.variants.revise(id, (variant) => withParcel(variant, parcel));
  }

  /** Le même colis sur plusieurs déclinaisons : tout ou rien, une révision par déclinaison qui change. */
  setPackages(ids: readonly string[], parcel: Parcel | null): VariantRevision[] {
    return this.variants.reviseAll(ids, this.productName, (variant) => withParcel(variant, parcel));
  }

  /** @throws {GtinTakenError} une autre déclinaison non supprimée le porte, ici ou `holder` (lu par le geste). */
  setBarcode(id: string, gtin: Gtin | null, holder: GtinHolder | null): VariantRevision | null {
    return this.variants.revise(id, (variant) => {
      if (gtin !== null) {
        const context = { live: this.variants.live, productName: this.productName, holder };
        assertGtinFree(gtin, id, context);
      }
      return withGtin(variant, gtin);
    });
  }

  setSupplierReference(id: string, reference: SupplierReference | null): VariantRevision | null {
    return this.variants.revise(id, (variant) => withSupplierReference(variant, reference));
  }
}

/**
 * Les détails d'une déclinaison — colis, code-barres, référence fournisseur
 * (`plan-catalogue.md`, § 5.4). Chaque fonction rend la déclinaison modifiée,
 * ou `null` si la valeur est déjà la sienne : un geste rejoué n'écrit rien.
 * `null` en entrée efface.
 */

export function withParcel(variant: Variant, parcel: Parcel | null): Variant | null {
  return same(variant.parcel, parcel) ? null : { ...variant, parcel };
}

export function withGtin(variant: Variant, gtin: Gtin | null): Variant | null {
  // Comparé tel que saisi : le même article réécrit sous une autre longueur
  // (un UPC-A devenu EAN-13) change ce que l'écran montre.
  return (variant.gtin?.value ?? null) === (gtin?.value ?? null) ? null : { ...variant, gtin };
}

export function withSupplierReference(
  variant: Variant,
  supplierReference: SupplierReference | null,
): Variant | null {
  return same(variant.supplierReference, supplierReference)
    ? null
    : { ...variant, supplierReference };
}

/**
 * Un code-barres désigne un seul article : aucune AUTRE déclinaison non
 * supprimée ne le porte — ni du produit (lu dans l'agrégat), ni du reste du
 * catalogue (`holder`, lu par `GtinHolders`).
 *
 * @throws {GtinTakenError}
 */
export function assertGtinFree(
  gtin: Gtin,
  variantId: string,
  context: {
    readonly live: readonly Variant[];
    readonly productName: string;
    readonly holder: GtinHolder | null;
  },
): void {
  const sibling = context.live.find(
    (variant) => variant.id !== variantId && variant.gtin?.equals(gtin) === true,
  );
  if (sibling !== undefined) {
    throw new GtinTakenError(gtin.value, { sku: sibling.sku, product: context.productName });
  }
  const { holder } = context;
  if (holder !== null && holder.variantId !== variantId) {
    throw new GtinTakenError(gtin.value, { sku: holder.sku, product: holder.productName });
  }
}

/** Deux valeurs facultatives égales : absentes toutes deux, ou présentes et égales. */
export function same<T extends { equals(other: T): boolean }>(a: T | null, b: T | null): boolean {
  return a === null || b === null ? a === b : a.equals(b);
}
