import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Ni le catalogue ni le stock ne connaissent ce SKU. Un article du catalogue
 * jamais entré, ou retiré du catalogue mais encore en stock, se lit.
 */
export class UnknownArticleError extends ResourceNotFoundError {
  constructor(readonly sku: string) {
    super(
      "folie_shop.stock.article_unknown",
      `Ni le catalogue ni le stock ne connaissent « ${sku} » : vérifiez le SKU sur la fiche du produit.`,
    );
  }
}
