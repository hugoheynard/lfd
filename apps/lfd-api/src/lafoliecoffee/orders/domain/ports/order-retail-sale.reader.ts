/**
 * **La vente de cette commande est-elle enregistrée ?** — lu par l'écrivain du
 * solde, qui gèle alors les montants facturables : les corriger ferait diverger
 * la commande de la vente que la comptabilité tient. La fiche de l'équipe le lit
 * aussi : une vente enregistrée a son reçu.
 *
 * Déclaré par la commande, implémenté par la comptabilité
 * (`appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`). La
 * base tient le même gel (`orders_billable_frozen`).
 */
export abstract class OrderRetailSaleReader {
  abstract hasRetailSale(orderId: string): Promise<boolean>;
}
