import type { BillingCycle } from "../services/billing-cycle.js";

/**
 * Port de LECTURE de **l'assiette de la facture regroupée**
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.5) : les commandes pro
 * encaissées par carte, non annulées, soldées dans la période du payeur,
 * sans facture 380. Rattachées au payeur par tous ses chemins (site, payeur
 * désigné, principal) : l'appelant confirme le payeur facturé de chacune
 * sous son verrou, et rejuge son argent.
 */
export abstract class CardGroupedOrdersReader {
  /** Les identifiants, dans l'ordre croissant — l'ordre des verrous. */
  abstract uninvoicedOf(payerCompanyId: string, period: BillingCycle): Promise<readonly string[]>;
}
