import { Logger } from "@nestjs/common";

import type { PendingProposalsReader } from "../adjustments/domain/ports/pending-proposals.reader.js";
import type { PointageReader } from "../adjustments/domain/ports/pointage.reader.js";
import type { CancelledOrdersReader } from "../domain/ports/cancelled-orders.reader.js";
import type { OrderBudgetCommitmentsReader } from "../domain/ports/order-budget-commitments.reader.js";
import type { OrderExternalNumbersReader } from "../domain/ports/order-external-numbers.reader.js";
import type { OrderRowsLock } from "../domain/ports/order-rows-lock.js";
import type { PeriodQuoteOrdersReader } from "../domain/ports/period-quote-orders.reader.js";
import {
  groupOrderIds,
  groupWithPendingProposals,
  groupWithPointage,
  withCurrentExternalNumbers,
  withoutCancelled,
  withoutChangedContent,
  withoutMovedCommitments,
  withoutMovedSeparations,
} from "../domain/services/invoice-group-under-lock.js";
import type { PayerInvoicePlan } from "../domain/services/monthly-invoicing.js";
import type { PayerCommitmentSheet } from "../domain/services/public-commitment-blocker.js";
import { separationIsNeutral } from "../domain/services/separate-invoices.js";

/** Ce que la relecture d'un groupe sous verrou lit. */
export interface LiveGroupReaders {
  readonly rows: OrderRowsLock;
  readonly cancelled: CancelledOrdersReader;
  readonly commitments: OrderBudgetCommitmentsReader;
  /** Les bons tels qu'ils se factureraient maintenant, en une lecture pour le groupe. */
  readonly contents: PeriodQuoteOrdersReader;
  /** La référence de commande du client, relue sous le même verrou (§ 5). */
  readonly externalNumbers: OrderExternalNumbersReader;
  /** Ce que le pointage dit des bons, relu sous le même verrou (§ 28 du plan du pointage). */
  readonly pointage: PointageReader;
  /**
   * Les propositions vivantes des bons, relues sous le même verrou — une
   * lecture simple, sans verrou sur la proposition (§ 26 du plan du pointage).
   */
  readonly proposals: PendingProposalsReader;
}

const logger = new Logger("LiveInvoiceGroup");

/**
 * **Le groupe d'une clôture sous le verrou de ses lignes `orders`**, moins
 * ses annulées, moins les bons dont l'engagement a été corrigé (C5.3, E4″),
 * moins ceux mis à part ou rendus à la facture habituelle, et moins ceux dont
 * le contenu facturable a changé depuis la préparation — ils
 * repartent à la prochaine émission —, ses bons portant la référence du client relue
 * (§ 5), marqués de ce que le pointage en dit maintenant et des propositions
 * qui les retiennent ; `null` s'il est vide. La facture et le devis rangé à
 * la clôture le relisent de la même façon. La correction du livré, celle de
 * l'engagement, celle de la référence, la mise à part et le pointage prennent le même verrou :
 * ils passent avant (le bon sort d'ici, change de référence ou de marque) ou attendent la pièce.
 *
 * @param sheets les fiches des payeurs publics lues à la préparation : la
 *   marque « à part » se compare neutralisée comme elle a été rangée.
 */
export async function liveGroupUnderLock(
  readers: LiveGroupReaders,
  planned: PayerInvoicePlan,
  sheets: ReadonlyMap<string, PayerCommitmentSheet>,
): Promise<PayerInvoicePlan | null> {
  const ids = groupOrderIds(planned);
  await readers.rows.lockAll(ids);
  // `cancelledAmong` rend des NUMÉROS de commande, pas des identifiants.
  const cancelledNumbers = await readers.cancelled.cancelledAmong(ids);
  const live = withoutCancelled(planned, new Set(cancelledNumbers));
  if (live === null) {
    return null;
  }
  const committed = withoutMovedCommitments(live, await readers.commitments.commitmentsOf(ids));
  if (committed === null) {
    return null;
  }
  const current = await readers.contents.liveOrdersOf(groupOrderIds(committed));
  const neutral = separationIsNeutral(committed.payerId, sheets);
  const separated = withoutMovedSeparations(committed, current, neutral);
  if (separated === null) {
    return null;
  }
  const kept = withoutChangedContent(separated, current);
  warnOfChangedContent(separated, kept);
  if (kept === null) {
    return null;
  }
  const keptIds = groupOrderIds(kept);
  const named = withCurrentExternalNumbers(
    kept,
    await readers.externalNumbers.externalNumbersOf(keptIds),
  );
  const pointed = groupWithPointage(named, await readers.pointage.unpointedAmong(keptIds));
  return groupWithPendingProposals(pointed, await readers.proposals.pendingAmong(keptIds));
}

/** Les bons sortis parce qu'ils ont changé se disent : rien d'autre ne les nomme dans ce passage. */
function warnOfChangedContent(before: PayerInvoicePlan, kept: PayerInvoicePlan | null): void {
  const stayed = new Set(kept === null ? [] : groupOrderIds(kept));
  const orders = [...before.billable, ...before.unbillable]
    .filter((order) => !stayed.has(order.orderId))
    .map((order) => order.orderNumber);
  if (orders.length > 0) {
    logger.warn({ message: "invoice_order_content_changed", payerId: before.payerId, orders });
  }
}
