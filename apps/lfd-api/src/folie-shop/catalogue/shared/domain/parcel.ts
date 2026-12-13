import { InvalidParcelError } from "./shared-errors.js";
import { STORED_INTEGER_MAX } from "./stored-integer.js";

/**
 * **Les dimensions d'un colis**, en millimètres entiers strictement positifs
 * (`plan-catalogue.md`, § 5.5) : jamais de flottant en centimètres, un arrondi
 * ne s'invite pas dans un tarif de transporteur.
 */
export class PackageDimensions {
  private constructor(
    readonly lengthMm: number,
    readonly widthMm: number,
    readonly heightMm: number,
  ) {}

  /** @throws {InvalidParcelError} une dimension nulle, négative, non entière ou au-delà de ce qu'une colonne tient. */
  static of(lengthMm: number, widthMm: number, heightMm: number): PackageDimensions {
    positiveInteger("la longueur", lengthMm);
    positiveInteger("la largeur", widthMm);
    positiveInteger("la hauteur", heightMm);
    return new PackageDimensions(lengthMm, widthMm, heightMm);
  }

  equals(other: PackageDimensions): boolean {
    return (
      this.lengthMm === other.lengthMm &&
      this.widthMm === other.widthMm &&
      this.heightMm === other.heightMm
    );
  }
}

/**
 * **Un colis** : ses dimensions et son poids en grammes entiers strictement
 * positifs. L'expédition a besoin des deux (§ 5.6) ; c'est ce que la catégorie
 * propose par défaut (§ 5.3) et qu'une déclinaison reprendra tant qu'elle n'en
 * déclare pas un à elle.
 */
export class Parcel {
  private constructor(
    readonly dimensions: PackageDimensions,
    readonly weightGrams: number,
  ) {}

  /** @throws {InvalidParcelError} une dimension ou un poids hors de la forme. */
  static of(input: {
    readonly lengthMm: number;
    readonly widthMm: number;
    readonly heightMm: number;
    readonly weightGrams: number;
  }): Parcel {
    const dimensions = PackageDimensions.of(input.lengthMm, input.widthMm, input.heightMm);
    positiveInteger("le poids", input.weightGrams);
    return new Parcel(dimensions, input.weightGrams);
  }

  equals(other: Parcel): boolean {
    return this.dimensions.equals(other.dimensions) && this.weightGrams === other.weightGrams;
  }
}

function positiveInteger(field: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0 || value > STORED_INTEGER_MAX) {
    throw new InvalidParcelError(`${field} vaut ${String(value)}`);
  }
}
