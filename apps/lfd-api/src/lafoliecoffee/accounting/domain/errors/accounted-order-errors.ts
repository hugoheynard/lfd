import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/** Aucune commande ne porte cet identifiant. */
export class AccountedOrderNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super(
      "accounting.order.not_found",
      `Commande « ${orderId} » introuvable : cet identifiant n'existe pas. La rouvrir depuis la ` +
        `liste des commandes.`,
    );
  }
}
