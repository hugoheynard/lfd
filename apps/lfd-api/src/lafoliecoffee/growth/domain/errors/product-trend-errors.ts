import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Le SKU demandé n'a jamais été commandé et n'est pas au catalogue servi
 * (404) : sans ce refus, un SKU mal recopié se lirait « jamais vendu ».
 */
export class UnknownProductSkuError extends ResourceNotFoundError {
  constructor(readonly sku: string) {
    super(
      "growth.product.unknown_sku",
      `Le produit « ${sku} » n'a aucune ligne de commande et n'est pas au catalogue : vérifiez le SKU, ou ouvrez-le depuis la liste des ventes par produit.`,
    );
  }
}
