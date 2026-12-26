/**
 * Port de **lecture** : la période de la facture qui prendra une commande pas
 * encore facturée, en clair. Déclaré par la commande, implémenté par la
 * comptabilité, qui possède le calendrier ; relié par
 * `appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`.
 */
export abstract class ExpectedInvoicePeriodReader {
  /**
   * « du 1er au 31 octobre 2026 » ; `null` : pas encore soldée, ou qu'aucune
   * facture de période ne prendra.
   */
  abstract periodLabelOf(orderId: string): Promise<string | null>;
}
