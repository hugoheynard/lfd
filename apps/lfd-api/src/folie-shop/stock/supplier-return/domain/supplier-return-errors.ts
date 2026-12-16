import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Les refus du stock pour un retour au fournisseur (`plan-stock.md`, § 4.8). */

export class TransitReturnError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_supplier_return.transit",
      `« ${name} » est le transit : réceptionnez le transfert, puis renvoyez les pièces depuis leur emplacement.`,
    );
  }
}

/** Les achats soldent un retour dont le registre ne porte aucune sortie. */
export class ReturnNotShippedError extends TechnicalError {
  constructor(returnId: string) {
    super(
      "folie_shop.stock_supplier_return.not_shipped",
      `Le stock n'a aucune sortie pour le retour ${returnId} : rien n'est écrit. Prévenez l'équipe technique.`,
    );
  }
}
