import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la fiche textile et de la coupe (`plan-catalogue.md`, § 5.4,
 * § 5.5). Chaque message nomme le cas et le geste de sortie.
 */

/** Ce qui rend une composition fausse ; `detail` : la fibre, ou la somme obtenue. */
export type CompositionFault = "empty" | "unknown_fibre" | "duplicate_fibre" | "percent" | "sum";

const COMPOSITION_MESSAGES: Readonly<Record<CompositionFault, (detail: string) => string>> = {
  empty: () =>
    "La composition ne cite aucune fibre : ajoutez-en au moins une, ou effacez la composition.",
  unknown_fibre: (detail) =>
    `« ${detail} » n'est pas une fibre de la liste : choisissez-la dans la liste des fibres.`,
  duplicate_fibre: (detail) =>
    `La fibre « ${detail} » est citée deux fois : additionnez ses pourcentages sur une seule ligne.`,
  percent: (detail) =>
    `Le pourcentage de « ${detail} » doit être un nombre entier de 1 à 100 : retirez la fibre plutôt que de la mettre à zéro.`,
  sum: (detail) =>
    `Les pourcentages de la composition font ${detail} % : leur somme doit faire exactement 100 %.`,
};

/** Une composition qui ne dit pas une étiquette juste. */
export class InvalidCompositionError extends DomainError {
  constructor(reason: CompositionFault, detail: string) {
    super("folie_shop.product.composition_invalid", COMPOSITION_MESSAGES[reason](detail));
  }
}

/** Un symbole d'entretien hors de la liste, ou deux de la même famille. */
export class InvalidCareInstructionsError extends DomainError {
  constructor(reason: "unknown" | "same_family", detail: string) {
    super(
      "folie_shop.product.care_invalid",
      reason === "unknown"
        ? `« ${detail} » n'est pas un symbole d'entretien de la liste : choisissez-le dans la liste des symboles.`
        : `Deux symboles disent la même chose (${detail}) : une étiquette n'en porte qu'un par famille. Gardez le plus strict.`,
    );
  }
}

/** Un code de pays qui n'est pas un code ISO 3166-1 alpha-2 attribué. */
export class InvalidCountryCodeError extends DomainError {
  constructor(field: string, value: string) {
    super(
      "folie_shop.product.country_invalid",
      `« ${value} » n'est pas un pays connu (${field}) : choisissez le pays dans la liste, ou laissez le champ vide.`,
    );
  }
}

export class InvalidRecycledShareError extends DomainError {
  constructor(value: number) {
    super(
      "folie_shop.product.recycled_share_invalid",
      `La part de matière recyclée (${String(value)}) doit être un pourcentage entier de 0 à 100 : corrigez-la, ou laissez le champ vide.`,
    );
  }
}

export class InvalidFitError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.product.fit_invalid",
      `« ${value} » n'est pas une coupe de la liste (ajustée, droite, ample, oversize) : choisissez-en une, ou laissez la coupe vide.`,
    );
  }
}

export class InvalidModelHeightError extends DomainError {
  constructor(value: number, min: number, max: number) {
    super(
      "folie_shop.product.model_height_invalid",
      `La taille du mannequin (${String(value)} cm) doit être un nombre entier de ${String(min)} à ${String(max)} cm : corrigez-la.`,
    );
  }
}

/** La taille portée par le mannequin doit être une taille encore proposée de la grille du produit. */
export class ModelSizeNotUsableError extends BusinessError {
  constructor(reason: "no_chart" | "outside_chart" | "retired", sizeLabel: string) {
    super(
      "folie_shop.product.model_size_not_usable",
      reason === "no_chart"
        ? "Ce produit n'a pas de grille de tailles : déclarez-en une avant de dire la taille que porte le mannequin."
        : reason === "retired"
          ? `La taille ${sizeLabel} est retirée de la grille : choisissez une taille encore proposée.`
          : `La taille « ${sizeLabel} » n'est pas dans la grille du produit : choisissez-en une de sa grille.`,
    );
  }
}

/** Changer de grille laisserait le mannequin porter une taille d'une autre grille. */
export class ModelSizeInUseError extends BusinessError {
  constructor(productName: string) {
    super(
      "folie_shop.product.model_size_in_use",
      `Le mannequin du produit « ${productName} » porte une taille de la grille actuelle : effacez-la dans la coupe avant de changer de grille.`,
    );
  }
}
