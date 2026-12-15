import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des cartons fournisseur (`documentation/folie-shop/plan-stock.md`,
 * § 4.2). Chaque message nomme le cas et le geste de sortie.
 */

export class SupplierPackNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.supplier_pack.not_found",
      `Le carton fournisseur « ${id} » n'existe pas : rechargez les cartons du fournisseur.`,
    );
  }
}

export class InvalidPackReferenceError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier_pack.reference_invalid",
      "Un carton a la référence que lui donne le fournisseur : écrivez-la, 64 caractères au plus.",
    );
  }
}

export class InvalidPackBarcodeError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier_pack.barcode_invalid",
      "Le code-barres d'un carton tient en 64 caractères, sans espace : scannez-le, ou laissez-le vide.",
    );
  }
}

export class InvalidPackContentError extends DomainError {
  constructor(detail: string) {
    super("folie_shop.supplier_pack.content_invalid", `Le contenu du carton ne va pas : ${detail}`);
  }
}

export class SupplierPackArchivedError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.supplier_pack.archived",
      `Le carton « ${reference} » est archivé : commandez un carton en service, ou en pièces.`,
    );
  }
}
