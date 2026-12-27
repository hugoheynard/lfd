/**
 * **Le canal que la production publie POUR le commerce.**
 *
 * Tout ce qui sort d'ici est fait pour être consommé de l'extérieur, et rien
 * d'autre ne doit l'être : `lint:context-boundaries` n'autorise `b2b →
 * production` que par ce chemin. Le reste du contexte — l'agrégat, les tables,
 * les règles de clôture — est son intérieur.
 *
 * Ce que le commerce y trouve : une classe abstraite à implémenter, et les faits
 * qu'elle rend. Aucune classe concrète, aucun accès aux tables.
 *
 * ⚠️ **Le retrait n'est plus ici** depuis le 2026-09-10. `HandoverSubjectReader`,
 * `OrderHandedOverEvent` et `HandoverVia` ont suivi leur contexte dans
 * `handover/channels/commerce/`. Ce fichier publiait deux surfaces sous un seul
 * nom, ce qui rendait la frontière illisible : le commerce importait « la
 * production » pour parler au retrait.
 */
export {
  type Clientele,
  DayOrdersReader,
  type OrderSheetDetails,
  type SheetCrate,
  SHEET_SETTLEMENT_KINDS,
  type SheetSettlement,
  type SheetProcedureStep,
  type SheetSettlementKind,
  type ProducibleLine,
  type ProductionLineOption,
  type ProducibleOrder,
  type SheetAddress,
  type SheetContact,
  type SheetWindow,
} from "./day-orders.reader.js";
export { lineOptionKey, summedLineOptions } from "./line-options-sum.js";
export { ServiceDay } from "../../day/domain/value-objects/service-day.value-object.js";
// La version d'une journée du commerce, pour l'impression provisoire
// (`documentation/fournil/dossier-prod-du-jour.md`).
export { CommerceDayVersionReader } from "./commerce-day-version.reader.js";
export { ServiceRange } from "../../day/domain/value-objects/service-range.value-object.js";
export {
  ExpectedProductionReader,
  type ExpectedDayProduction,
  type ExpectedItem,
} from "./expected-production.reader.js";
export {
  PRODUCTION_DAY_CLOSED,
  ProductionDayClosedEvent,
  ProductionDayClosedPayloadError,
} from "./production-day-closed.event.js";
// Le retirage (2026-11-28) : déclaré dans le canal de la livraison, relu ici
// par le commerce, qui confirme les commandes absorbées à l'arrêt en vigueur.
export {
  PRODUCTION_DAY_RETAKEN,
  ProductionDayRetakenEvent,
  ProductionDayRetakenPayloadError,
} from "../delivery/production-day-retaken.event.js";
export { PendingCommerceOrdersReader } from "./pending-orders.reader.js";
export { PendingSettlementSweeper } from "./pending-settlement.sweeper.js";
// Le bac fermé AU COLISAGE : déclaré dans le canal du colisage, relu ici par
// le commerce, dont la seule surface vers le fournil est ce dossier. Le seul
// fait « bac fait » depuis K3c (`production.order_packed` est retiré).
export { type SellableArticle, SellableArticlesReader } from "./sellable-articles.reader.js";
export { type ProductionArticle, ProductionArticlesReader } from "./production-articles.reader.js";
export {
  DueThresholdsReader,
  type DayDueThresholds,
  type DueThreshold,
  type DueThresholdKind,
  type SkuDueThresholds,
} from "./due-thresholds.reader.js";
// L'heure limite générale, qui déclenche l'arrêt automatique du plan (2026-10-21).
export { OrderCutoffRulesReader } from "./order-cutoff-rules.reader.js";
export type { OrderCutoffRule } from "../../day/domain/services/latest-order-cutoff.js";
// Le réassort au plan figé (lot R3a, 2026-10-21) : l'heure du réassort, qui
// repousse l'arrêt, et les réassorts envoyés pour la journée, figés à l'arrêt.
export { ResupplyCutoffTimeReader } from "./resupply-cutoff-time.reader.js";
export {
  DayResuppliesReader,
  type PlacedResupply,
  type PlacedResupplyLine,
} from "./day-resupplies.reader.js";
// Le prévisionnel compte les réassorts pour demain, à part (lot R3d, 2026-10-21).
export {
  ExpectedResuppliesReader,
  type ExpectedDayResupplies,
} from "./expected-resupplies.reader.js";
// La couche « planifié, non commandé » : les brouillons du planificateur des pros, à part.
export { ExpectedPlannedReader, type ExpectedDayPlanned } from "./expected-planned.reader.js";
// L'annulation staff (doc `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.4,
// 2026-10-12) : deux ports que le fournil DÉCLARE et IMPLÉMENTE pour le
// commerce — retirer une commande sous le verrou de la journée, et dire si
// elle est inscrite (affichage).
// L'auteur que les deux guichets ci-dessous reçoivent : la version du plan le garde.
export type { DeskActor } from "./desk-actor.js";
export {
  OrderWithdrawalDesk,
  type OrderWithdrawalAllowance,
  type OrderWithdrawalOutcome,
} from "./order-withdrawal.desk.js";
export { OrderInscriptionReader } from "./order-inscription.reader.js";
// La liste staff éteint le badge « hors plan » d'une commande déjà inscrite.
export { InscribedOrdersReader } from "./inscribed-orders.reader.js";
// La modification d'une commande (voir `documentation/commandes/modification/modifier-une-commande.md`,
// § 2.8 « Les autres blocs », 2026-10-23) : le guichet que le fournil DÉCLARE et IMPLÉMENTE pour
// noter une révision sous le verrou de chaque journée qu'elle touche.
// Depuis A2 (2026-10-25), il révise aussi le dû d'une commande inscrite sous
// `staff_quantities` (`documentation/commandes/modification/modifier-une-commande.md`, § 2.4 « Après l'inscription » (A2)).
export {
  OrderRevisionDesk,
  type OrderRevisionAllowance,
  type OrderRevisionOutcome,
  type RevisedOrderLine,
} from "./order-revision.desk.js";
// L'arrêt du plan devient une limite (lot O3 de
// `documentation/commandes/passation/plan-reglages-commandes.md`, 2026-10-14) : deux
// ports que le fournil DÉCLARE et IMPLÉMENTE — lire les journées arrêtées
// (proposer, refuser tôt), et admettre une commande sous le verrou de la journée.
export { ClosedPlansReader } from "./closed-plans.reader.js";
// En mode manuel, l'équipe saisit après l'heure tant que le plan attend.
export { PlanAwaitingArrestReader } from "./plan-awaiting-arrest.reader.js";
export { PlanAdmissionDesk, type PlanAdmission } from "./plan-admission.desk.js";
// La réouverture d'une journée (Hugo, 2026-10-14) : le fait que le commerce
// écoute pour rendre `placed` les commandes que l'arrêt défait avait confirmées.
export {
  PRODUCTION_DAY_REOPENED,
  ProductionDayReopenedEvent,
  ProductionDayReopenedPayloadError,
} from "./production-day-reopened.event.js";
// Le nouvel arrêt attend que le commerce ait remis les commandes de l'arrêt
// défait (`les-versions-du-plan.md`) : le fournil DÉCLARE, le
// commerce IMPLÉMENTE, avec la condition de la remise.
export { ReopenReleasePending } from "./reopen-release.pending.js";
// Le commerce ne confirme les commandes d'un arrêt que s'il est toujours celui
// de la journée, lu sous le verrou partagé : le fournil DÉCLARE et IMPLÉMENTE.
export { CurrentArrestHold } from "./current-arrest.hold.js";
// Le réassort « au plus tôt » lancé (R4a, `reassort-boutiques/au-plus-tot.md`,
// 2026-10-22) : le port que le fournil DÉCLARE et IMPLÉMENTE pour refuser,
// sous le verrou de la journée, l'annulation d'un réassort lancé ; et le fait
// que le commerce écoute pour afficher « Lancé par X à HH:MM ».
export { LaunchedResupplies } from "./launched-resupplies.js";
export {
  PRODUCTION_RESUPPLY_LAUNCHED,
  ResupplyLaunchedEvent,
  ResupplyLaunchedPayloadError,
} from "./resupply-launched.event.js";
// La pastille par commande sur les papiers du fournil (plan de la planche des
// documents v2, §0 bis, 2026-10-22) : la couleur lue au tirage, par le commerce.
export { OrderPrintColorsReader } from "./order-print-colors.reader.js";
export { ResupplyPrintColorsReader } from "./resupply-print-colors.reader.js";
// Le BL de transport joint à chaque bon du dossier du jour (Hugo,
// 2026-10-25) : dessiné par le commerce, posé par le fournil.
export {
  type DeliveryNoteDrawing,
  DeliveryNotesBornReader,
  PlannedDeliveryNotesReader,
  type PlannedDeliveryNotesOptions,
  SpecimenDeliveryNoteReader,
} from "./planned-delivery-notes.reader.js";
// L'envoi `(commande, rang)` (plan E7 reliquat, L3a, 2026-10-26) : une seule
// définition, réexportée par chaque canal du fournil, comme `ServiceDay`.
export {
  FIRST_SHIPMENT_RANK,
  ShipmentRef,
  shipmentKeySuffix,
  shipmentRankOf,
} from "../../day/domain/value-objects/shipment-ref.value-object.js";
