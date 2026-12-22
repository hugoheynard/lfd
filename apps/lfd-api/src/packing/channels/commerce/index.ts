/**
 * **Le canal que le colisage publie POUR le commerce** (réassort, lot R3b,
 * 2026-10-21 ; le manque, lot E6a, 2026-10-25).
 *
 * | Pièce                           | Nature                         | Ce qu'elle porte                        |
 * | ------------------------------- | ------------------------------ | --------------------------------------- |
 * | `PackedResuppliesReader`        | port déclaré ET implémenté ici | l'emballé d'un réassort, une fois clos  |
 * | `PackingOrderPackedEvent`       | fait durable publié ici        | la commande colisée — le commerce la rend prête |
 * | `PackingShortfallReportedEvent` | fait durable publié ici        | « il manque » : les quantités au bac    |
 * | `PackingShortfallClearedEvent`  | fait durable publié ici        | le bac s'est fermé complet, signal levé |
 * | `ShortfallDesk`                 | port déclaré ET implémenté ici | le départ incomplet décidé (E6b)        |
 * | `ShortfallFreezeDesk`           | port déclaré ET implémenté ici | le bac figé sans fait, au comptoir      |
 * | `ShortfallPreviewReader`        | port déclaré ET implémenté ici | l'aperçu du bac avant le geste (C1b)    |
 * | `PackingWithdrawalDesk`         | port déclaré ET implémenté ici | la feuille retirée par l'annulation (A1), ou fermée par l'annulation constatée |
 * | `UndeliveredClosurePreviewReader` | port déclaré ET implémenté ici | l'aperçu de l'annulation constatée |
 * | `OrderPackingStateReader`       | port déclaré ET implémenté ici | bac fermé, feuille retirée (A1.3)       |
 * | `DeliveryNoteReprintsReader`    | port déclaré ici, implémenté par le commerce | BL à réimprimer (§ 14) |
 * | `ShortfallAftermathReader`      | port déclaré ici, implémenté par le commerce | reste abandonné, BL réimprimé |
 * | `OrderBagLabelReader`           | port déclaré ici, implémenté par le commerce | couleur et QR de l'étiquette d'un sac |
 * | `ReserveShopRelease`            | port déclaré ET implémenté ici | la sortie de réserve en boutique (A1.4) |
 * | `PackingRevisionDesk`           | port déclaré ET implémenté ici | les lignes dues révisées après l'arrêt (A2) |
 *
 * `lint:context-boundaries` n'autorise `b2b → packing` que par ce dossier ;
 * `packing → b2b` reste interdit : le colisage ne sait pas qui le lit.
 */
export {
  PackedResuppliesReader,
  type PackedResupplyLines,
  type PackedResupplyQuantity,
} from "./packed-resupplies.reader.js";
export {
  PACKING_SHORTFALL_REPORTED,
  PackingShortfallPayloadError,
  PackingShortfallReportedEvent,
  missingOptionsFrom,
  reportedLineOf,
  type MissingLineOption,
  type ShortfallReportedLine,
} from "./packing-shortfall-reported.event.js";
export {
  PACKING_ORDER_PACKED,
  PackingOrderPackedEvent,
  PackingOrderPackedPayloadError,
} from "./packing-order-packed.event.js";
export {
  PACKING_SHORTFALL_CLEARED,
  PackingShortfallClearedEvent,
} from "./packing-shortfall-cleared.event.js";
export { ShortfallDesk, type DepartingLine } from "./shortfall-desk.js";
export { ShortfallFreezeDesk } from "./shortfall-freeze.desk.js";
export {
  ShortfallPreviewReader,
  type PackingBinLine,
  type PackingShortfallPreview,
  type PackingShortfallRefusal,
} from "./shortfall-preview.reader.js";
export {
  PackingWithdrawalDesk,
  type PackingWithdrawalOutcome,
  type UndeliveredClosureOutcome,
} from "./packing-withdrawal.desk.js";
export {
  UndeliveredClosurePreviewReader,
  type UndeliveredClosurePreview,
  type UndeliveredGoods,
  type UndeliveredSheetPreview,
} from "./undelivered-closure-preview.reader.js";
export { OrderPackingStateReader, type OrderPackingState } from "./order-packing-state.reader.js";
export { DeliveryNoteReprintsReader } from "./delivery-note-reprints.reader.js";
export {
  ShortfallAftermathReader,
  type AbandonedLine,
  type ShortfallDecisionMark,
  type ShortfallAftermath,
  type ShipmentAftermath,
} from "./shortfall-aftermath.reader.js";
export { OrderBagLabelReader, type OrderBagLabelFacts } from "./order-bag-label.reader.js";
export {
  ReserveShopRelease,
  type ShopRelease,
  type ShopReleaseLine,
} from "./reserve-shop-release.js";
export {
  PackingRevisionDesk,
  type PackingDueLine,
  type PackingRevisionOutcome,
} from "./packing-revision.desk.js";
