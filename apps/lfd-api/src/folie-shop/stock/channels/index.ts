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
/** Les entrepôts en service : tous, ou ceux d'un lot d'identifiants (les achats). */
export { ActiveWarehousesReader } from "./active-warehouses.reader.js";
export type { ActiveWarehouse } from "./active-warehouses.reader.js";
/** Par lot de SKU : physique, réservé, disponible à chaque emplacement. */
export { StockOnHandReader } from "./stock-on-hand.reader.js";
export type { StockHolderKind, StockOnHand } from "./stock-on-hand.reader.js";
/** Par lot de SKU : ce qui arrive, où, et quand — achats et transferts. */
export { IncomingStockReader } from "./incoming-stock.reader.js";
export type { IncomingStock, IncomingStockSource } from "./incoming-stock.reader.js";
/** Par lot d'articles de commande : le reçu, réception par réception (les achats). */
export { ReceivedQuantitiesReader } from "./received-quantities.reader.js";
export type { ReceivedQuantity } from "./received-quantities.reader.js";
/** D'où des pièces peuvent repartir chez le fournisseur (les achats). */
export { DeparturePlacesReader } from "./departure-places.reader.js";
export type { DeparturePlace } from "./departure-places.reader.js";
/** Par période de jours de Paris : ce que vaut le stock, et pourquoi il a changé (la comptabilité, l'analytics). */
export { StockValuationReader } from "./stock-valuation.reader.js";
export type {
  StockAmount,
  StockDayRange,
  StockFlow,
  StockItemFlow,
  StockValuation,
} from "./stock-valuation.reader.js";
/** Par SKU et par période : ce que les pièces vendues avaient coûté (l'analytics, qui connaît le prix de vente). */
export { SalesCostReader } from "./sales-cost.reader.js";
export type { SalesCost, SoldCost } from "./sales-cost.reader.js";

/**
 * ## Ce qu'on peut demander au stock d'écrire
 */
/** Un frais tardif ou un écart de facture, et leur contre-passation : la valeur suit le coût réel (les achats). */
export { StockRevaluationDesk } from "./stock-revaluation.desk.js";
export type { LateApproachCost, ReceivedPriceGap } from "./stock-revaluation.desk.js";
/** Signaler les transferts en retard, dans la passe nocturne des conteneurs (les achats). */
export { LateTransfersSweep } from "./late-transfers.sweep.js";
/** Un retour au fournisseur : son numéro, la sortie de ses pièces, ce que l'avoir ne rend pas (les achats). */
export { SupplierReturnReferences } from "./supplier-return-references.js";
export { SupplierReturnDesk } from "./supplier-return.desk.js";
export type { ReturnCredit, ReturnedPieces, ReturnSettlement } from "./supplier-return.desk.js";
