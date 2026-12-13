import { Parcel } from "../../../shared/domain/parcel.js";
import { InvalidCategoryTemplateError } from "../errors/category-errors.js";

/**
 * Les axes sur lesquels un produit se décline (`plan-catalogue.md`, § 9.3),
 * dans leur ordre canonique : la taille, la couleur, le format.
 */
export const VARIANT_AXES = ["size", "colour", "format"] as const;
export type VariantAxis = (typeof VARIANT_AXES)[number];

function isVariantAxis(value: string): value is VariantAxis {
  return (VARIANT_AXES as readonly string[]).includes(value);
}

/** Le gabarit à plat : ce qu'on saisit, et ce que l'adaptateur range. */
export interface CategoryTemplateInput {
  readonly requiredAxes: readonly string[];
  readonly requiresComposition: boolean;
  readonly defaultParcel: {
    readonly lengthMm: number;
    readonly widthMm: number;
    readonly heightMm: number;
    readonly weightGrams: number;
  } | null;
}

/**
 * **Le gabarit d'une catégorie** (§ 5.3) : ce qu'elle exige d'un produit pour
 * qu'il soit mis en ligne — les axes de déclinaison, une composition ou non —
 * et le colis par défaut que ses déclinaisons reprennent tant qu'elles n'en
 * déclarent pas un à elles.
 *
 * Il ne porte PAS de taux de TVA : le taux est unique pour tout le catalogue
 * (§ 9.1). Un goodie n'exige rien : aucun axe est un gabarit valable.
 */
export class CategoryTemplate {
  private constructor(
    readonly requiredAxes: readonly VariantAxis[],
    readonly requiresComposition: boolean,
    readonly defaultParcel: Parcel | null,
  ) {}

  /**
   * Les axes sont rangés dans l'ordre canonique, sans doublon : deux saisies
   * du même gabarit dans un ordre différent sont le même gabarit.
   *
   * @throws {InvalidCategoryTemplateError} un axe hors de `size | colour | format`.
   * @throws {InvalidParcelError} un colis par défaut mal décrit.
   */
  static of(input: CategoryTemplateInput): CategoryTemplate {
    for (const axis of input.requiredAxes) {
      if (!isVariantAxis(axis)) {
        throw new InvalidCategoryTemplateError(axis);
      }
    }
    const axes = VARIANT_AXES.filter((axis) => input.requiredAxes.includes(axis));
    const parcel = input.defaultParcel === null ? null : Parcel.of(input.defaultParcel);
    return new CategoryTemplate(axes, input.requiresComposition, parcel);
  }

  equals(other: CategoryTemplate): boolean {
    return (
      this.requiredAxes.join(",") === other.requiredAxes.join(",") &&
      this.requiresComposition === other.requiresComposition &&
      (this.defaultParcel === null || other.defaultParcel === null
        ? this.defaultParcel === other.defaultParcel
        : this.defaultParcel.equals(other.defaultParcel))
    );
  }

  toInput(): CategoryTemplateInput {
    const parcel = this.defaultParcel;
    return {
      requiredAxes: this.requiredAxes,
      requiresComposition: this.requiresComposition,
      defaultParcel:
        parcel === null
          ? null
          : {
              lengthMm: parcel.dimensions.lengthMm,
              widthMm: parcel.dimensions.widthMm,
              heightMm: parcel.dimensions.heightMm,
              weightGrams: parcel.weightGrams,
            },
    };
  }
}
