import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des détails d'une déclinaison et d'un produit : code-barres,
 * références (`plan-catalogue.md`, § 5.4, § 5.5). Le colis a les siens,
 * partagés avec la catégorie (`InvalidParcelError`).
 */

export class InvalidGtinError extends DomainError {
  constructor(value: string, reason: "form" | "check_digit" | "zeros") {
    super(
      "folie_shop.variant.gtin_invalid",
      reason === "check_digit"
        ? `Le code-barres « ${value} » est mal recopié : la clé de contrôle ne correspond pas (le dernier chiffre). Relisez les chiffres sous le code-barres.`
        : reason === "zeros"
          ? `« ${value} » n'est attribué à aucun article : un code fait de zéros sert de remplissage. Saisissez le code-barres imprimé sur l'étiquette, ou laissez le champ vide.`
          : `« ${value} » n'est pas un code-barres GTIN : saisissez 8, 12, 13 ou 14 chiffres, sans espace ni lettre (ex. un EAN-13 de 13 chiffres).`,
    );
  }
}

/** Un GTIN désigne un seul article : une seule déclinaison non supprimée du catalogue le porte. */
export class GtinTakenError extends BusinessError {
  constructor(
    gtin: string | null,
    holder: { readonly sku: string; readonly product: string } | null,
  ) {
    super(
      "folie_shop.variant.gtin_taken",
      gtin === null || holder === null
        ? "Ce code-barres vient d'être posé sur une autre déclinaison par une autre saisie : rechargez le produit et vérifiez le code."
        : `Le code-barres ${gtin} est déjà porté par la déclinaison ${holder.sku} du produit « ${holder.product} » : retirez-le de celle-ci d'abord, ou vérifiez le code.`,
    );
  }
}

export class InvalidReferenceError extends DomainError {
  constructor(field: string, reason: "empty" | "too_long", maxLength: number) {
    super(
      "folie_shop.reference_invalid",
      reason === "empty"
        ? `Le champ « ${field} » est vide : remplissez-le, ou effacez la référence entière.`
        : `Le champ « ${field} » dépasse ${String(maxLength)} caractères : raccourcissez-le.`,
    );
  }
}
