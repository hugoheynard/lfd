import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des déclinaisons et des axes (`plan-catalogue.md`, § 5.4, § 9.3).
 * Un axe se nomme comme l'écran le dit : la taille, la couleur, le format.
 */

/** Le nom d'un axe dans une phrase. */
export const AXIS_WORDS = { size: "taille", colour: "couleur", format: "format" } as const;
export type AxisWord = keyof typeof AXIS_WORDS;

export class VariantNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.variant.not_found",
      `La déclinaison « ${id} » n'existe pas sur ce produit ou a été supprimée : rechargez le produit.`,
    );
  }
}

/** Une déclinaison arrêtée ne se modifie pas : on la réactive d'abord (§ 5.7). */
export class VariantDiscontinuedError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.variant.discontinued",
      `La déclinaison ${sku} est arrêtée : réactivez-la avant de la modifier.`,
    );
  }
}

export class VariantNotDiscontinuedError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.variant.not_discontinued",
      `La déclinaison ${sku} est en vente : seule une déclinaison arrêtée se supprime. Arrêtez-la d'abord.`,
    );
  }
}

/** La déclinaison par défaut ne s'arrête pas tant qu'une autre n'a pas pris sa place. */
export class DefaultVariantDiscontinueError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.variant.default_discontinue",
      `La déclinaison ${sku} est celle par défaut du produit : choisissez d'abord une autre déclinaison en vente comme défaut, puis arrêtez celle-ci.`,
    );
  }
}

/** Une combinaison (taille, couleur, format) n'est portée que par une déclinaison non supprimée. */
export class CombinationTakenError extends BusinessError {
  constructor(sku: string | null) {
    super(
      "folie_shop.variant.combination_taken",
      sku === null
        ? "Cette combinaison vient d'être créée par une autre saisie : rechargez le produit, elle y est déjà."
        : `Cette combinaison existe déjà sur le produit (déclinaison ${sku}) : modifiez-la, ou réactivez-la si elle est arrêtée.`,
    );
  }
}

export class AxisNotDeclaredError extends BusinessError {
  constructor(axis: AxisWord) {
    super(
      "folie_shop.variant.axis_not_declared",
      `Le produit ne se décline pas en ${AXIS_WORDS[axis]} : déclarez cet axe sur le produit, ou retirez la ${AXIS_WORDS[axis]} de la saisie.`,
    );
  }
}

export class AxisLeftEmptyError extends BusinessError {
  constructor(axis: AxisWord) {
    super(
      "folie_shop.variant.axis_left_empty",
      `Le produit se décline en ${AXIS_WORDS[axis]} : choisissez au moins une valeur pour cet axe.`,
    );
  }
}

/** Une valeur qui n'est pas dans l'axe du produit, ou qui n'est plus proposée. */
export class AxisValueNotUsableError extends BusinessError {
  constructor(axis: AxisWord, value: string, reason: "unknown" | "retired") {
    super(
      "folie_shop.variant.axis_value_not_usable",
      reason === "retired"
        ? `La ${AXIS_WORDS[axis]} « ${value} » n'est plus proposée (retirée ou archivée) : elle ne sert plus à créer une déclinaison. Choisissez-en une autre, ou restaurez-la d'abord.`
        : `« ${value} » n'est pas une valeur de l'axe ${AXIS_WORDS[axis]} de ce produit : rechargez le produit et choisissez parmi ses valeurs.`,
    );
  }
}

/** `declareAxes` : retirer une valeur qu'une déclinaison non supprimée porte la laisserait sans sens. */
export class AxisValueInUseError extends BusinessError {
  constructor(axis: AxisWord, value: string, sku: string) {
    super(
      "folie_shop.variant.axis_value_in_use",
      `La ${AXIS_WORDS[axis]} « ${value} » est portée par la déclinaison ${sku} : arrêtez puis supprimez cette déclinaison avant de la retirer du produit.`,
    );
  }
}

/** La grille ou la couleur choisie pour un axe n'est pas en service. */
export class AxisSourceNotActiveError extends BusinessError {
  constructor(axis: "size" | "colour", name: string) {
    super(
      "folie_shop.variant.axis_source_not_active",
      axis === "size"
        ? `La grille de tailles « ${name} » est archivée : restaurez-la d'abord, ou choisissez-en une autre.`
        : `La couleur « ${name} » est archivée : restaurez-la d'abord, ou choisissez-en une autre.`,
    );
  }
}

/** La grille ou la couleur désignée n'existe pas du tout. */
export class AxisSourceNotFoundError extends ResourceNotFoundError {
  constructor(axis: "size" | "colour", id: string) {
    super(
      "folie_shop.variant.axis_source_not_found",
      axis === "size"
        ? `La grille de tailles « ${id} » n'existe pas : rechargez la liste des grilles.`
        : `La couleur « ${id} » n'existe pas : rechargez la liste des couleurs.`,
    );
  }
}

export class DuplicateAxisValueError extends DomainError {
  constructor(axis: AxisWord, value: string) {
    super(
      "folie_shop.variant.duplicate_axis_value",
      `La ${AXIS_WORDS[axis]} « ${value} » est citée deux fois dans l'axe : gardez-la une seule fois.`,
    );
  }
}

export class InvalidPriceError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.variant.price_invalid",
      `Le prix ${String(value)} n'est pas valable : saisissez un prix TTC en centimes, nombre entier de 0 à ${String(max)} (ex. 2500 pour 25,00 €).`,
    );
  }
}

/** `changePrices` : une déclinaison citée n'est pas de ce produit. */
export class VariantOfAnotherProductError extends BusinessError {
  constructor(id: string, productName: string) {
    super(
      "folie_shop.variant.of_another_product",
      `La déclinaison « ${id} » n'appartient pas au produit « ${productName} » : rechargez le produit et ne cochez que ses déclinaisons.`,
    );
  }
}

/** `addVariant` : une déclinaison, une valeur par axe ; plusieurs se génèrent (`generateVariants`). */
export class SingleCombinationExpectedError extends DomainError {
  constructor() {
    super(
      "folie_shop.variant.single_combination_expected",
      "Une déclinaison porte une seule valeur par axe : pour en créer plusieurs d'un coup, générez la grille.",
    );
  }
}
