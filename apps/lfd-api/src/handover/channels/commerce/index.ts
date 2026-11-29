/**
 * **Le canal que le retrait publie POUR le commerce.**
 *
 * Deux sens y passent, et ce n'est pas une incohérence :
 *
 * - `HandoverSubjectReader`, `HandoverQueueReader` et `DeliveryRunSheetReader`
 *   sont des classes **abstraites que le commerce implémente** — le retrait déclare ce dont il a besoin pour afficher et
 *   pour juger, il ne va pas le chercher ;
 * - `OrderHandedOverEvent` est un **fait qu'elle publie**, et que le commerce
 *   consomme pour basculer la commande en `fulfilled` — durable depuis le
 *   2026-10-04 (`handover.handed_over`, lot E2) ;
 * - `HandoverProofReader` (2026-10-02) est un port qu'elle publie ET
 *   implémente : le commerce y lit les preuves de remise à la porte, sans
 *   toucher à leur table ni à leurs clés.
 * - `OrderHandoverHistoryReader` (2026-10-08, plan simulateur de dossier de
 *   facturation, DF3) : même sens — publié ET implémenté par le retrait, lu
 *   par la comptabilité du commerce pour l'historique de chaque bon.
 *
 * - `ShipmentHandoverReader` (2026-10-26, plan E7 reliquat, L4c) : publié ET
 *   implémenté par le retrait, lu par l'annulation — un envoi, quel qu'il
 *   soit, est-il déjà retiré ?
 *
 * - `CounterHandoverDesk` (2026-11-03, plan
 *   `documentation/commandes/reliquat/reliquat.md`) : publié
 *   ET implémenté par le retrait, appelé par le commerce dans la transaction
 *   du départ incomplet décidé au comptoir — juger, puis remettre.
 *
 * - `CounterHandoverPreviewReader` (2026-11-03, lot C1b) : publié ET
 *   implémenté par le retrait, lu par le commerce — la même garde, lue sans
 *   verrou, pour dire les refus avant le geste.
 *
 * - `HandoverAdjustmentDesk` (2026-11-29, plan
 *   `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 *   § 19) : publié ET implémenté par le retrait, appelé par la comptabilité
 *   dans l'unité de travail de sa trace — enregistrer après coup un retrait
 *   que personne n'a enregistré.
 *
 * - `HandoverOrderLock` (2026-10-25) : déclaré par le retrait, implémenté par
 *   le commerce — la ligne `orders` verrouillée avant d'attester, pour que
 *   remise et annulation ne passent jamais toutes les deux (C3.6).
 *
 * Les deux sont de la surface, donc les deux vivent ici : un événement qu'un
 * autre bloc consomme fait partie de ce qui est publié, au même titre qu'un
 * port. La porte l'a imposé une fois déjà, du côté du fournil.
 *
 * `lint:context-boundaries` n'autorise `b2b → handover` que par ce chemin.
 */
export { RunSheetColorsReader, type RunSheetDeliveryColors } from "./delivery-colors.reader.js";
export {
  DeliveryRunSheetReader,
  type DeliveryRunSheetAddressBook,
  type DeliveryRunSheetEntry,
  type DeliveryRunSheetShortfall,
  type DeliveryRunSheetStep,
} from "./delivery-run-sheet.reader.js";
export {
  HandoverQueueReader,
  type HandoverAbandonedLine,
  type HandoverQueueEntry,
  type HandoverWindow,
} from "./handover-queue.reader.js";
export {
  HandoverSubjectReader,
  type HandoverSubject,
  type HandoverSubjectLine,
} from "./handover-subject.reader.js";
export { HandoverProofReader } from "./handover-proof.reader.js";
export { HandoverOrderLock } from "./handover-order.lock.js";
export { CounterHandoverDesk } from "./counter-handover.desk.js";
export { AFTER_THE_FACT_REASON_MAX } from "../../domain/value-objects/handover-after-the-fact.js";
export {
  HandoverAdjustmentDesk,
  type HandoverAdjustmentDeclaration,
  type RecordedHandoverAdjustment,
} from "./handover-adjustment.desk.js";
export {
  CounterHandoverPreviewReader,
  type CounterHandoverPreview,
} from "./counter-handover-preview.reader.js";
export type { CounterReachRefusal } from "../../domain/services/counter-reach.js";
export { ShipmentHandoverReader } from "./shipment-handover.reader.js";
export {
  OrderHandoverHistoryReader,
  type OrderHandoverAfterTheFact,
  type OrderHandoverHistoryFact,
} from "./order-handover-history.reader.js";
export type {
  HandoverProofExhibit,
  HandoverProofMode,
  HandoverProofPieces,
} from "../../domain/services/handover-proof-exhibit.js";
export type { HandoverProofPiece } from "../../domain/value-objects/handover-proof-image.js";
export {
  HANDOVER_HANDED_OVER,
  OrderHandedOverEvent,
  OrderHandedOverPayloadError,
} from "./order-handed-over.event.js";
export type { HandoverVia } from "../../domain/services/handover.js";
