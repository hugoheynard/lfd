import { BusinessError } from "../../../../../../platform/shared/errors/app-error.js";

/** Les refus d'une proposition de commande (`documentation/folie-shop/plan-stock.md`, § 10.3). */

export class NothingToBuyError extends BusinessError {
  constructor() {
    super(
      "folie_shop.purchase_proposal.nothing_to_buy",
      "Il n'y a plus rien à commander parmi ces articles : un brouillon ou une commande les couvre peut-être déjà. Rechargez les propositions et la liste des commandes.",
    );
  }
}
