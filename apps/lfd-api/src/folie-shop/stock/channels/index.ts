/**
 * La porte du stock de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 11) : ce qu'il sait répondre aux autres sous-contextes du bloc. Aucun
 * d'eux ne lit les tables du stock : ils demandent une lecture ici.
 *
 * Ce fichier ne fait que réexporter. Ce que le stock demande aux achats pour
 * une réception a sa porte à part (`channels/purchasing/`).
 */

/**
 * ## Ce que le stock sait répondre
 */
/** Par lot d'identifiants : les entrepôts en service, par nom (les achats). */
export { ActiveWarehousesReader } from "./active-warehouses.reader.js";
/** Par lot de SKU : physique, réservé, disponible à chaque emplacement. */
export { StockOnHandReader } from "./stock-on-hand.reader.js";
export type { StockHolderKind, StockOnHand } from "./stock-on-hand.reader.js";
/** Par lot de SKU : ce qui arrive, où, et quand — achats et transferts. */
export { IncomingStockReader } from "./incoming-stock.reader.js";
export type { IncomingStock, IncomingStockSource } from "./incoming-stock.reader.js";
/** Par lot d'articles de commande : le reçu, réception par réception (les achats). */
export { ReceivedQuantitiesReader } from "./received-quantities.reader.js";
export type { ReceivedQuantity } from "./received-quantities.reader.js";

/**
 * ## Ce qu'on peut demander au stock d'écrire
 */
/** Un frais tardif ou un écart de facture : la valeur suit le coût réel (les achats). */
export { StockRevaluationDesk } from "./stock-revaluation.desk.js";
export type { LateApproachCost, ReceivedPriceGap } from "./stock-revaluation.desk.js";
