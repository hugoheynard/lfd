import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des fournisseurs (`documentation/folie-shop/plan-stock.md`,
 * § 4.1). Chaque message nomme le cas et le geste de sortie : il est lu par
 * la personne des achats, sans le code sous les yeux.
 */

export class SupplierNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.supplier.not_found",
      `Le fournisseur « ${id} » n'existe pas : rechargez la liste des fournisseurs.`,
    );
  }
}

export class InvalidSupplierNameError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier.name_invalid",
      "Un fournisseur a un nom : écrivez-le (ex. « Atelier Ningbo »), 120 caractères au plus.",
    );
  }
}

export class InvalidSupplierCountryError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.supplier.country_invalid",
      `« ${value} » n'est pas un pays : écrivez son code ISO à deux lettres (CN, PT, TR, FR…).`,
    );
  }
}

export class InvalidSupplierContactError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier.contact_invalid",
      "Le contact d'un fournisseur tient en 300 caractères : gardez le nom, l'e-mail et le téléphone.",
    );
  }
}

export class InvalidLeadDaysError extends DomainError {
  constructor(which: "manufacturing" | "transit", value: number) {
    super(
      "folie_shop.supplier.lead_days_invalid",
      `${which === "manufacturing" ? "Le délai de fabrication" : "Le délai de transport"} « ${value} » n'est pas un nombre de jours : écrivez un nombre entier de 0 à 365.`,
    );
  }
}

/**
 * @param name `null` quand c'est la base qui a refusé (deux saisies
 *        simultanées) : on sait que le nom est pris, pas par qui.
 */
export class SupplierNameTakenError extends BusinessError {
  constructor(name: string | null) {
    super(
      "folie_shop.supplier.name_taken",
      name === null
        ? "Ce nom de fournisseur vient d'être pris par quelqu'un d'autre : rechargez la liste des fournisseurs."
        : `Un fournisseur en service s'appelle déjà « ${name} » : choisissez un autre nom, ou reprenez celui-là.`,
    );
  }
}

export class SupplierHasOpenOrdersError extends BusinessError {
  constructor(name: string, references: readonly string[]) {
    super(
      "folie_shop.supplier.has_open_orders",
      `Le fournisseur « ${name} » a des commandes ouvertes (${references.join(", ")}) : soldez-les ou annulez-les avant de l'archiver.`,
    );
  }
}

export class SupplierHasOpenInvoicesError extends BusinessError {
  constructor(name: string, numbers: readonly string[]) {
    super(
      "folie_shop.supplier.has_open_invoices",
      `Le fournisseur « ${name} » a des factures non validées (${numbers.join(", ")}) : validez-les ou annulez-les avant de l'archiver.`,
    );
  }
}

export class SupplierHasOpenReturnsError extends BusinessError {
  constructor(name: string, references: readonly string[]) {
    super(
      "folie_shop.supplier.has_open_returns",
      `Le fournisseur « ${name} » a des retours ouverts (${references.join(", ")}) : abandonnez ceux en brouillon, et soldez ceux qui sont partis, par un avoir ou un refus, avant de l'archiver.`,
    );
  }
}

export class SupplierArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.supplier.archived",
      `Le fournisseur « ${name} » est archivé : restaurez-le avant de lui déclarer un carton, de lui commander, de saisir sa facture ou de lui renvoyer des pièces.`,
    );
  }
}
