import { Parcel } from "../../shared/domain/parcel.js";

/** Un colis saisi ; `null` : la déclinaison reprend celui de sa catégorie. */
export type ParcelInput = {
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly weightGrams: number;
} | null;

/** @throws {InvalidParcelError} une dimension ou un poids hors de la forme. */
export function parcelFrom(input: ParcelInput): Parcel | null {
  return input === null ? null : Parcel.of(input);
}

/**
 * Ce qu'un fait de colis dit : les dimensions et le poids posés, ou `null`
 * partout quand la déclinaison reprend le colis de sa catégorie.
 */
export function parcelDetails(parcel: Parcel | null): Record<string, number | null> {
  return {
    lengthMm: parcel?.dimensions.lengthMm ?? null,
    widthMm: parcel?.dimensions.widthMm ?? null,
    heightMm: parcel?.dimensions.heightMm ?? null,
    weightGrams: parcel?.weightGrams ?? null,
  };
}
