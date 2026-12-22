import { retailOrderStanding, type RetailOrder } from "../domain/services/retail-order.js";

/** Payée et livrée, sans vente : la comptabilité sait pourquoi, et peut la reprendre. */
const SEE_ACCOUNTING =
  "Voir « Ventes aux particuliers » dans Finance › Récap des factures : si elle y est à reprendre, la raison y est écrite ; sinon, elle a été passée avant la date de départ, ou remboursée en totalité.";

/** Pourquoi la commande n'a pas de vente, par la règle même qui l'enregistre. */
export function whyNoRetailSale(order: RetailOrder): string {
  const standing = retailOrderStanding(order);
  return standing.kind === "settled" ? SEE_ACCOUNTING : standing.message;
}
