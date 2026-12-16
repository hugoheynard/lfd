import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des pertes (`documentation/folie-shop/plan-stock.md`, § 5.8).
 * Chaque message nomme le cas et le geste de sortie.
 */

export class WriteOffNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_write_off.not_found",
      `La perte « ${id} » n'existe pas : rechargez la liste des pertes.`,
    );
  }
}

export class WriteOffDecidedError extends BusinessError {
  constructor(reference: string, state: "écrite" | "refusée") {
    super(
      "folie_shop.stock_write_off.decided",
      `La perte ${reference} est déjà ${state} : elle n'attend plus de décision. Rechargez-la.`,
    );
  }
}

export class TransitWriteOffError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_write_off.transit",
      `« ${name} » est le transit : une pièce perdue en route se constate en réceptionnant son transfert.`,
    );
  }
}

export class EmptyWriteOffError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock_write_off.empty",
      "Cette perte n'a aucune ligne : dites au moins un article, son adresse et sa quantité.",
    );
  }
}

export class DuplicateWriteOffLineError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_write_off.line_twice",
      `« ${sku} » est deux fois à la même adresse dans cette perte : gardez une seule ligne, avec la quantité totale.`,
    );
  }
}

export class WriteOffNoteMissingError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock_write_off.note_missing",
      "Une perte « autre » s'explique : écrivez ce qui est arrivé, en 500 caractères au plus.",
    );
  }
}

export class WriteOffRejectionReasonError extends DomainError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_write_off.rejection_reason",
      `Dites pourquoi la perte ${reference} est refusée, en 500 caractères au plus.`,
    );
  }
}

/** Les quatre yeux : qui déclare une perte importante ne l'approuve pas. */
export class OwnWriteOffApprovalError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_write_off.own_approval",
      `Vous avez déclaré la perte ${reference} : une autre personne doit l'approuver.`,
    );
  }
}
