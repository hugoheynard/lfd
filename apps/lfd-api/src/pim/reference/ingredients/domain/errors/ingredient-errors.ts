import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** L'identité d'un référentiel a une forme : c'est la base qui la cite. */
export class ReferenceKeyInvalidError extends DomainError {
  constructor(what: string, raw: string) {
    super(
      "catalogue.reference.key_invalid",
      `Identité de ${what} invalide : « ${raw} ». Minuscules, chiffres et ` +
        `tirets — c'est une identité, pas un libellé.`,
    );
  }
}

/** Le nom est ce qu'un humain lit : au moins la langue source. */
export class LocalizedNameRequiredError extends DomainError {
  constructor(what: string) {
    super("catalogue.reference.name_required", `Le nom de ${what} est obligatoire.`);
  }
}

/** Deux appellations ne portent pas le même code — les ingrédients le citent. */
export class AppellationCodeTakenError extends BusinessError {
  constructor(code: string) {
    super("catalogue.appellation.code_taken", `Une appellation porte déjà le code « ${code} ».`);
  }
}

/** L'appellation visée n'existe pas (→ 404). */
export class AppellationNotFoundError extends ResourceNotFoundError {
  constructor(code: string) {
    super("catalogue.appellation.not_found", `Appellation introuvable : ${code}.`);
  }
}

/**
 * Une appellation archivée ne se pose plus sur un ingrédient. Ceux qui la
 * portaient déjà la gardent : l'archive ne retire pas une affirmation faite.
 */
export class AppellationArchivedError extends BusinessError {
  constructor(code: string) {
    super(
      "catalogue.appellation.archived",
      `L'appellation « ${code} » est archivée : elle ne se pose plus sur un ingrédient. ` +
        `Restaurez-la depuis l'écran des provenances pour la citer.`,
    );
  }
}

/** Deux ingrédients ne portent pas la même clé — les fiches la citent. */
export class IngredientKeyTakenError extends BusinessError {
  constructor(key: string) {
    super("catalogue.ingredient.key_taken", `Un ingrédient porte déjà la clé « ${key} ».`);
  }
}

/** L'ingrédient visé n'existe pas (→ 404). */
export class IngredientNotFoundError extends ResourceNotFoundError {
  constructor(key: string) {
    super("catalogue.ingredient.not_found", `Ingrédient introuvable : ${key}.`);
  }
}

/**
 * Un ingrédient archivé ne se cite plus sur une fiche qui ne le citait pas. Une
 * composition qui le cite déjà le garde.
 */
export class IngredientArchivedError extends BusinessError {
  constructor(key: string) {
    super(
      "catalogue.ingredient.archived",
      `L'ingrédient « ${key} » est archivé : il ne s'ajoute plus à une fiche. ` +
        `Restaurez-le depuis l'écran des provenances pour le citer.`,
    );
  }
}

/**
 * Un code que le référentiel d'allergènes ne connaît pas.
 *
 * Le pendant, côté matière, de ce que `NutritionDeclaration` refuse sur une
 * fiche : les codes sont des identités de stockage, et un code inventé sur un
 * ingrédient remonterait tel quel dans l'ensemble dérivé proposé aux fiches.
 */
export class UnknownIngredientAllergenError extends DomainError {
  constructor(code: string) {
    super(
      "catalogue.ingredient.allergen_unknown",
      `Code allergène inconnu du référentiel : « ${code} ». Rechargez l'écran, ` +
        `ou faites créer cette entrée depuis le référentiel des allergènes.`,
    );
  }
}

/**
 * On n'AJOUTE pas un code archivé sur une matière.
 *
 * Exactement la règle que D2 bis impose à la déclaration, et pour la même
 * raison : l'archivage retire une entrée de ce qu'on PROPOSE, jamais de ce
 * qu'on reconnaît. Une matière qui porte déjà ce code se réenregistre donc sans
 * encombre — sinon corriger l'origine d'un ingrédient échouerait sur un
 * allergène que personne n'a touché. C'est l'ajout à neuf, et lui seul, qui est
 * refusé.
 */
export class ArchivedIngredientAllergenError extends BusinessError {
  constructor(code: string) {
    super(
      "catalogue.ingredient.allergen_archived",
      `L'allergène « ${code} » a été retiré du référentiel : il ne se pose plus ` +
        `sur une matière. Choisissez un allergène proposé, ou faites restaurer ` +
        `celui-ci depuis l'écran du référentiel.`,
    );
  }
}

/**
 * « Aucun allergène » et des codes à la fois (décision de Hugo, 2026-10-26).
 * L'affirmation est exclusive : décocher les allergènes, ou décocher « aucun ».
 */
export class NoAllergenWithCodesError extends DomainError {
  constructor(key: string) {
    super(
      "catalogue.ingredient.no_allergen_with_codes",
      `L'ingrédient « ${key} » ne peut pas être déclaré « aucun allergène » et porter ` +
        `des allergènes : retirez les allergènes cochés, ou décochez « Aucun allergène ».`,
    );
  }
}

/** On demande la composition d'une fiche que le référentiel ne connaît pas. */
export class ComposedProductNotFoundError extends ResourceNotFoundError {
  constructor(readonly productId: string) {
    super(
      "ingredients.product.not_found",
      `Produit « ${productId} » inconnu : rouvrir sa fiche depuis la liste des produits.`,
    );
  }
}
