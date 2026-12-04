import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Le panier visé n'est pas — ou plus — un panier pro : il n'existe pas, ou il
 * est le panier personnel d'un client, que le staff ne vide pas.
 */
export class OpenShopCartNotFoundError extends ResourceNotFoundError {
  constructor(readonly cartId: string) {
    super(
      "orders.open_shop_cart.not_found",
      "Ce panier pro est introuvable : il n'existe pas ou n'est pas rattaché à une société. Rechargez la liste des paniers en cours.",
    );
  }
}
