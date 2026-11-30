/**
 * **Le canal que la livraison publie POUR le retrait** (2026-10-01,
 * `a-la-porte.md`, BQ) : des classes abstraites qu'il implémente.
 *
 * | Pièce                     | La question / l'annonce                     |
 * | ------------------------- | ------------------------------------------- |
 * | `DepartureHoldsReader`    | « lesquelles sont retenues ? », au départ   |
 * | `DeliveryRoundDepartedFact` | fait durable : « elles sont parties » (DD1) |
 * | `DoorstepHandoverAttestor`| « atteste cette remise », à la porte (B1)   |
 * | `DeclaredHandoverAttestor`| « atteste cette remise, constatée après coup » (rattrapage R2) |
 * | `DeliveryOrdersBroughtBackFact` | fait durable : « elles sont revenues » (B3, DD1) |
 * | `RoundPlacementsReader`   | « quelle tournée, quel rang ? » — implémenté par la livraison elle-même (2026-10-06) |
 * | `TransferStatusReader`    | « arrivée au site ? » — implémenté par la livraison elle-même (T2, 2026-10-13) |
 * | `TransferReceptionDesk`   | « réceptionner » — implémenté par la livraison elle-même (T2, 2026-10-13) |
 * | `ResupplyTransfersReader` | « quels transferts de réassort seul ? » — implémenté par la livraison elle-même (R3e, 2026-10-22) |
 * | `OrderRoundHistoryReader` | « déjà sur une tournée ? » — implémenté par la livraison elle-même, pour le retrait après coup |
 *
 * `lint:context-boundaries` n'autorise `handover → delivery` que par ce
 * chemin ; `delivery → handover` reste interdit.
 */
export { DepartureHoldsReader } from "./departure-holds.reader.js";
// Les deux faits durables (2026-10-06, `plan-depart-durable.md`, DD1) : ils
// remplacent les annonces `DepartedOrdersAnnouncer` / `BroughtBackOrdersAnnouncer`,
// appelées en mémoire après la validation et perdues à un redémarrage.
export {
  DELIVERY_ROUND_DEPARTED,
  DeliveryRoundDepartedFact,
  DeliveryRoundDepartedPayloadError,
} from "./delivery-round-departed.fact.js";
export {
  DELIVERY_ORDERS_BROUGHT_BACK,
  DeliveryOrdersBroughtBackFact,
  DeliveryOrdersBroughtBackPayloadError,
} from "./delivery-orders-brought-back.fact.js";
export {
  DoorstepHandoverAttestor,
  type DoorstepHandoverMode,
  type DoorstepHandoverRequest,
  type DoorstepProofImage,
  type DoorstepProofImages,
  type HandoverPublication,
  type StagedHandoverProofs,
} from "./doorstep-handover.attestor.js";
// Le rattrapage d'un arrêt resté ouvert (le-pointage-et-les-rattrapages.md).
export {
  DeclaredHandoverAttestor,
  type DeclaredHandover,
  type DeclaredHandoverRequest,
} from "./declared-handover.attestor.js";
export { OrderRoundHistoryReader } from "./order-round-history.reader.js";
export {
  RoundPlacementsReader,
  type RoundPlacement,
  type RoundPlacements,
} from "./round-placements.reader.js";
// Le transfert interne (lot T2, 2026-10-13) : déclarés ET implémentés par la
// livraison, lus par le comptoir — « arrivée au site ? », « réceptionner ».
export {
  type AwaitingTransferStatus,
  type CarriedTransferStatus,
  type OrderTransferStatus,
  TransferStatusReader,
} from "./transfer-status.reader.js";
// R3c, R3e (2026-10-22) : un transfert de réassort seul, vu et réceptionné au comptoir.
export {
  ResupplyTransfersReader,
  type ResupplyOnlyTransferStatus,
} from "./resupply-transfers.reader.js";
export {
  type TransferIdReceptionRequest,
  TransferReceptionDesk,
  type TransferReceptionRequest,
} from "./transfer-reception.desk.js";
