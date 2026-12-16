import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

export class StockDocumentNumberingError extends TechnicalError {
  constructor(year: number) {
    super(
      "folie_shop.stock.numbering_failed",
      `Le compteur des pièces du stock de ${String(year)} (inventaires, pertes, retours au fournisseur, assemblages, retours clients) n'a rendu aucun numéro : réessayez, et signalez-le si cela recommence.`,
    );
  }
}
