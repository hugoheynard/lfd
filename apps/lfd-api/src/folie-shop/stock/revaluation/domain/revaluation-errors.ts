import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Les achats citent une réception que le stock ne tient pas pour validée. */
export class EnteredReceiptMissingError extends TechnicalError {
  constructor(what: string) {
    super(
      "folie_shop.stock_revaluation.receipt_missing",
      `${what} n'a pas de réception validée au stock : rien n'est écrit. Prévenez l'équipe technique.`,
    );
  }
}
