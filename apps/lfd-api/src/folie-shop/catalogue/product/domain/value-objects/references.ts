import { InvalidReferenceError } from "../errors/detail-errors.js";

/** Une référence d'article : un code d'atelier ou de catalogue fournisseur, pas une phrase. */
export const REFERENCE_MAX_LENGTH = 64;
/** Un nom d'atelier ou de fournisseur. */
export const MAKER_NAME_MAX_LENGTH = 120;

/**
 * **La référence de modèle** d'un produit que la Folie Shop produit
 * (`plan-catalogue.md`, § 5.4) : celle de son patron ou de sa fiche
 * technique, et l'atelier qui le fabrique s'il faut le dire.
 */
export class ProductionReference {
  private constructor(
    readonly reference: string,
    readonly workshop: string | null,
  ) {}

  /**
   * L'atelier est facultatif : laissé blanc, il est absent.
   *
   * @throws {InvalidReferenceError} une référence vide, ou un texte trop long.
   */
  static of(reference: string, workshop: string | null): ProductionReference {
    return new ProductionReference(
      boundedText("référence de modèle", reference, REFERENCE_MAX_LENGTH),
      workshop === null || workshop.trim().length === 0
        ? null
        : boundedText("atelier", workshop, MAKER_NAME_MAX_LENGTH),
    );
  }

  equals(other: ProductionReference): boolean {
    return this.reference === other.reference && this.workshop === other.workshop;
  }
}

/**
 * **La référence fournisseur** d'une déclinaison achetée (§ 5.4) : un
 * goodie, un vêtement sous-traité, un modèle fait chez un façonnier. Le
 * fournisseur et sa référence vont ensemble : l'un sans l'autre ne permet
 * pas de recommander.
 */
export class SupplierReference {
  private constructor(
    readonly supplier: string,
    readonly reference: string,
  ) {}

  /** @throws {InvalidReferenceError} un texte vide ou trop long. */
  static of(supplier: string, reference: string): SupplierReference {
    return new SupplierReference(
      boundedText("fournisseur", supplier, MAKER_NAME_MAX_LENGTH),
      boundedText("référence fournisseur", reference, REFERENCE_MAX_LENGTH),
    );
  }

  equals(other: SupplierReference): boolean {
    return this.supplier === other.supplier && this.reference === other.reference;
  }
}

/** Rogné, non vide, borné. */
function boundedText(field: string, value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new InvalidReferenceError(field, "empty", maxLength);
  }
  if (trimmed.length > maxLength) {
    throw new InvalidReferenceError(field, "too_long", maxLength);
  }
  return trimmed;
}
