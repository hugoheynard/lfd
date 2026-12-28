import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** `line` désigne la ligne comme l'écran la montre : « la ligne 3 (« Croissant ») ». */
export class InvalidEventLineError extends DomainError {
  constructor(
    readonly line: string,
    readonly reason: string,
  ) {
    super("events.line.invalid", `Lignes non enregistrées, ${line} est refusée : ${reason}.`);
  }
}

/** Quelqu'un a enregistré ces lignes entre la lecture et l'envoi. */
export class EventLinesOutdatedError extends BusinessError {
  constructor(readonly orderName: string) {
    super(
      "events.line.outdated",
      `Les lignes de « ${orderName} » ont été modifiées entre-temps par une autre personne : ` +
        "rechargez la page, puis refaites votre modification. Rien n'a été enregistré.",
    );
  }
}

/** Un produit du catalogue se fabrique à l'atelier : il lui faut ce fournisseur. */
export class EventLineArticleSupplierError extends BusinessError {
  constructor(readonly line: string) {
    super(
      "events.line.article_supplier",
      `Lignes non enregistrées, ${line} nomme un produit du catalogue, que seul notre atelier ` +
        "fournit : choisissez l'atelier comme fournisseur, ou retirez le produit et gardez le libellé.",
    );
  }
}

export class EventLineSupplierArchivedError extends BusinessError {
  constructor(
    readonly line: string,
    readonly supplierName: string,
  ) {
    super(
      "events.line.supplier_archived",
      `Lignes non enregistrées, ${line} choisit « ${supplierName} », un fournisseur archivé : ` +
        "choisissez-en un autre, ou rétablissez-le d'abord dans la liste des fournisseurs.",
    );
  }
}

/** La ligne n'est pas de cette commande, ou en a été retirée. */
export class EventLineNotFoundError extends ResourceNotFoundError {
  constructor(readonly lineId: string) {
    super(
      "events.line.not_found",
      `Aucune ligne « ${lineId} » en vigueur sur cette commande : elle a peut-être été retirée, rechargez la page.`,
    );
  }
}

export class EventLineArticleNotFoundError extends ResourceNotFoundError {
  constructor(
    readonly line: string,
    readonly sku: string,
  ) {
    super(
      "events.line.article_not_found",
      `Lignes non enregistrées, ${line} nomme le produit « ${sku} », qui n'est pas ou plus au ` +
        "catalogue : choisissez-en un autre, ou retirez le produit et gardez le libellé.",
    );
  }
}

export class EventLineSupplierNotFoundError extends ResourceNotFoundError {
  constructor(readonly line: string) {
    super(
      "events.line.supplier_not_found",
      `Lignes non enregistrées, ${line} choisit un fournisseur introuvable : rechargez la page et choisissez-en un autre.`,
    );
  }
}
