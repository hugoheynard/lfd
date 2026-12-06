import type { PointageGapCode } from "@lfd/backoffice-contracts";

import { isBillable } from "../../../domain/services/invoice-billability.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";

/**
 * **Les écarts de v1** d'un bon que la facture prendrait
 * (`le-pointage-et-les-rattrapages.md`, « Les écarts de v1 ») — ceux que
 * le dépôt sait lire aujourd'hui, une liste fermée :
 *
 * - `unsettled` : remis, et son solde n'est pas posé (le bloqueur
 *   `order_unsettled`) ;
 * - `awaiting_remainder` : un reste est encore à livrer — la facture le
 *   laisse dehors jusqu'à son solde ;
 * - `delivery_unknown` : aucune date de livraison (`order_delivery_unknown`) ;
 * - `inconsistent` : le dossier ne sait pas le facturer (écart au centime,
 *   taux illisible) ;
 * - `open_stop` : un arrêt de tournée est resté ouvert sur lui ;
 * - `proposal_pending` : un rattrapage d'argent proposé attend sa validation
 *   (§ 29) — la validation peut défaire ce qu'on pointerait.
 *
 * Un bon qui en porte un ne se pointe pas : l'écart se règle d'abord, par le
 * geste qui le règle. Jamais réparé par la lecture.
 */
export function pointageGapsOf(
  order: InvoiceableOrder,
  openStop: boolean,
): readonly PointageGapCode[] {
  const gaps: PointageGapCode[] = [];
  if (order.settlement === "unsettled") {
    gaps.push("unsettled");
  }
  if (order.settlement === "awaiting_remainder") {
    gaps.push("awaiting_remainder");
  }
  if (order.receivedOn === null) {
    gaps.push("delivery_unknown");
  }
  if (order.settlement !== "awaiting_remainder" && !isBillable(order.frozen)) {
    gaps.push("inconsistent");
  }
  if (openStop) {
    gaps.push("open_stop");
  }
  if (order.adjustmentPendingSince !== null) {
    gaps.push("proposal_pending");
  }
  return gaps;
}

/** Le libellé d'un écart, pour la phrase qui refuse un pointage. */
export const POINTAGE_GAP_LABELS: Readonly<Record<PointageGapCode, string>> = {
  unsettled: "remis, solde non posé — lancer la réconciliation des bons de livraison",
  awaiting_remainder: "un reste est encore à livrer — décider le reliquat",
  delivery_unknown: "aucune date de livraison — enregistrer son retrait",
  inconsistent: "le dossier ne sait pas le facturer — le signaler à l'équipe technique",
  open_stop: "un arrêt de tournée est resté ouvert — le constater dans « Arrêts ouverts »",
  proposal_pending:
    "un rattrapage proposé attend sa validation — le faire valider, refuser ou retirer dans « À valider »",
};
