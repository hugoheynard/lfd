/**
 * La porte des achats de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 11) : ce qu'ils savent répondre aux autres sous-contextes du bloc. Aucun
 * d'eux ne lit les tables des achats : ils demandent une lecture ici.
 *
 * Ce fichier ne fait que réexporter.
 */

/**
 * ## Ce que les achats savent répondre
 */
/** Par lot de SKU : ce qui arrive, dans quel entrepôt, et quand (le stock). */
export { IncomingSupplyReader } from "./incoming-supply.reader.js";
export type { IncomingSupply, IncomingSupplySource } from "./incoming-supply.reader.js";
/** Par fournisseur et par devise : ce qui est facturé et validé (la comptabilité). */
export { SupplierLiabilityReader } from "./supplier-liability.reader.js";
export type { SupplierLiability } from "./supplier-liability.reader.js";

/**
 * ## Ce que les achats annoncent
 *
 * Écrits dans la boîte d'envoi, dans la transaction du geste ; un abonné s'y
 * branche par `@DurableHandler`.
 */
export { PURCHASING_DURABLE_FACTS } from "./purchasing-facts.js";
