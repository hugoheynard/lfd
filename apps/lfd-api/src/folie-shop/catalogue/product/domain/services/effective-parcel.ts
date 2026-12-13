import type { Parcel } from "../../../shared/domain/parcel.js";

/** D'où vient le colis d'une déclinaison. */
export type ParcelSource = "variant" | "category";

export interface EffectiveParcel {
  readonly parcel: Parcel;
  readonly source: ParcelSource;
}

/**
 * **Le colis d'une déclinaison, tel que l'expédition le prendra**
 * (`plan-catalogue.md`, § 5.6) : le sien s'il en déclare un, sinon le colis
 * par défaut de la catégorie de son produit, sinon aucun — et la règle de
 * publication réclamera alors un poids.
 */
export function effectiveParcel(
  variant: { readonly parcel: Parcel | null },
  categoryDefault: Parcel | null,
): EffectiveParcel | null {
  if (variant.parcel !== null) {
    return { parcel: variant.parcel, source: "variant" };
  }
  return categoryDefault === null ? null : { parcel: categoryDefault, source: "category" };
}
