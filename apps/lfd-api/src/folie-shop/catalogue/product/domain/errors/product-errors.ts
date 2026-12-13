import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du produit lui-même (`plan-catalogue.md`, § 5.4, § 5.7). Chaque
 * message nomme le cas et le geste de sortie : il est lu par l'équipe du
 * catalogue, sans le code sous les yeux.
 */

export class ProductNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.product.not_found",
      `Le produit « ${id} » n'existe pas ou a été supprimé : rechargez la liste des produits.`,
    );
  }
}

/** Un produit archivé ne se modifie pas : on le restaure d'abord (§ 5.7). */
export class ProductArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.product.archived",
      `Le produit « ${name} » est archivé : restaurez-le avant de le modifier.`,
    );
  }
}

/** Restaurer et supprimer ne valent que pour un produit archivé. */
export class ProductNotArchivedError extends BusinessError {
  constructor(name: string, gesture: "restaurer" | "supprimer") {
    super(
      "folie_shop.product.not_archived",
      gesture === "supprimer"
        ? `Le produit « ${name} » n'est pas archivé : seul un produit archivé se supprime. Archivez-le d'abord.`
        : `Le produit « ${name} » n'est pas archivé : il n'y a rien à restaurer.`,
    );
  }
}

/** La catégorie désignée n'existe pas du tout ; une catégorie supprimée, elle, est refusée par l'agrégat. */
export class ProductCategoryNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.product.category_not_found",
      `La catégorie « ${id} » n'existe pas : rechargez la liste des catégories et choisissez-en une autre.`,
    );
  }
}

/** Un produit ne se range ni ne se restaure dans une catégorie archivée ou supprimée. */
export class ProductCategoryNotActiveError extends BusinessError {
  constructor(categoryName: string, status: "archived" | "deleted") {
    super(
      "folie_shop.product.category_not_active",
      status === "archived"
        ? `La catégorie « ${categoryName} » est archivée : restaurez-la d'abord, ou rangez le produit dans une autre catégorie.`
        : `La catégorie « ${categoryName} » a été supprimée : rangez le produit dans une autre catégorie.`,
    );
  }
}

/**
 * Aucune racine de SKU libre après tous les essais. Ne se produit qu'avec un
 * générateur d'identifiants cassé : la racine dérive de l'identifiant du
 * produit, et ses suffixes couvrent les collisions ordinaires.
 */
export class ProductCodeExhaustedError extends TechnicalError {
  constructor(base: string, attempts: number) {
    super(
      "folie_shop.product.code_exhausted",
      `Aucune référence libre pour le produit après ${String(attempts)} essais à partir de « ${base} » : réessayez ; si le refus revient, prévenez l'équipe technique.`,
    );
  }
}

/**
 * Une écriture concurrente a pris la même référence (SKU ou racine) entre la
 * lecture et l'écriture : la base a refusé, rien n'est écrit.
 */
export class ProductWrittenElsewhereError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.product.written_elsewhere",
      `Le produit « ${name} » vient d'être modifié par une autre saisie : rechargez-le, vérifiez ses déclinaisons, puis refaites le geste.`,
    );
  }
}
