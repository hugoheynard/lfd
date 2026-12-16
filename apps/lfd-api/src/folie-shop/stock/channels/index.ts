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
/** Par lot de SKU et par point de vente : les ventes de chaque semaine, et ses ruptures (les achats, qui prévoient). */
export { WeeklySalesReader } from "./weekly-sales.reader.js";
export type { LocationSales, WeekOfSales } from "./weekly-sales.reader.js";
/** Par lot de SKU et entre deux jours : le vendu et le reçu (les achats, qui suivent une saison). */
export { ReceivedPiecesReader, SoldPiecesReader } from "./weekly-pieces.readers.js";
export type { WeeklyPieces } from "./weekly-pieces.readers.js";
/** Par lot de SKU : les kits virtuels en service, et leur contenu (les achats, qui ne les commandent pas). */
export { VirtualKitsReader } from "./virtual-kits.reader.js";
export type { VirtualKitComponent } from "./virtual-kits.reader.js";
/** Par lot d'articles de commande : ce que le reçu a coûté, frais d'approche compris (les achats, qui tiennent un budget). */
export { ReceivedValuesReader } from "./received-values.reader.js";
/** Par lot de SKU et par source : ce que la boutique en ligne peut vendre ou précommander. Personne ne l'appelle encore. */
export { AvailableStockReader } from "./available-stock.reader.js";
export type { AvailableStock, StockSource } from "./available-stock.reader.js";

/**
 * ## Le calcul que le stock partage
 *
 * Un prix en devise se convertit et un total se répartit d'une seule façon : ce
 * qu'un budget engage se lit comme la réception le valorisera.
 */
export { goodsInMillicents } from "../receipt/domain/services/receipt-valuation.js";
export { splitByLargestRemainder } from "../receipt/domain/services/largest-remainder.js";
export {
  EURO,
  microsOf,
  RATE_SCALE,
  rateText,
} from "../receipt/domain/value-objects/exchange-rate.js";
/**
 * D'où part chaque ligne d'une commande, sur ce que rend `AvailableStockReader` :
 * une seule source si l'une d'elles sert tout. Pur ; la réservation tranche.
 */
export { FulfillmentRouting } from "../fulfillment/domain/services/fulfillment-routing.js";
export type {
  FulfillmentPlan,
  LineToServe,
  ServedLine,
} from "../fulfillment/domain/services/fulfillment-routing.js";

/**
 * ## Ce qu'on peut demander au stock d'écrire
 */
/**
 * Réserver, relâcher et vendre une ligne de commande, et précommander (la
 * boutique en ligne). Personne ne les appelle encore : chaque port dit ce que
 * la boutique devra fournir.
 */
export { OnlineSaleDesk } from "./online-sale.desk.js";
export type { OrderLineDelivery, OrderLineToReserve, PickedPieces } from "./online-sale.desk.js";
export { PreorderDesk } from "./preorder.desk.js";
export type { PreorderToPlace } from "./preorder.desk.js";
/** Un frais tardif ou un écart de facture, et leur contre-passation : la valeur suit le coût réel (les achats). */
export { StockRevaluationDesk } from "./stock-revaluation.desk.js";
export type { LateApproachCost, ReceivedPriceGap } from "./stock-revaluation.desk.js";
/** Signaler les transferts en retard, dans la passe nocturne des conteneurs (les achats). */
export { LateTransfersSweep } from "./late-transfers.sweep.js";
/** Un retour au fournisseur : son numéro, la sortie de ses pièces, ce que l'avoir ne rend pas (les achats). */
export { SupplierReturnReferences } from "./supplier-return-references.js";
export { SupplierReturnDesk } from "./supplier-return.desk.js";
export type { ReturnCredit, ReturnedPieces, ReturnSettlement } from "./supplier-return.desk.js";

/**
 * ## Ce que le stock annonce
 *
 * Écrits dans la boîte d'envoi, dans la transaction du geste ; la boutique en
 * ligne s'y branchera par `@DurableHandler`.
 */
export { STOCK_DURABLE_FACTS } from "./stock-facts.js";
