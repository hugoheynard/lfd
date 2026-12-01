import type { PendingProposalsReader } from "../adjustments/domain/ports/pending-proposals.reader.js";
import type { PointageReader } from "../adjustments/domain/ports/pointage.reader.js";
import type { CancelledOrdersReader } from "../domain/ports/cancelled-orders.reader.js";
import type { OrderBudgetCommitmentsReader } from "../domain/ports/order-budget-commitments.reader.js";
import type { OrderExternalNumbersReader } from "../domain/ports/order-external-numbers.reader.js";
import type { OrderRowsLock } from "../domain/ports/order-rows-lock.js";
import {
  groupOrderIds,
  groupWithPendingProposals,
  groupWithPointage,
  withCurrentExternalNumbers,
  withoutCancelled,
  withoutMovedCommitments,
} from "../domain/services/invoice-group-under-lock.js";
import type { PayerInvoicePlan } from "../domain/services/monthly-invoicing.js";

/** Ce que la relecture d'un groupe sous verrou lit. */
export interface LiveGroupReaders {
  readonly rows: OrderRowsLock;
  readonly cancelled: CancelledOrdersReader;
  readonly commitments: OrderBudgetCommitmentsReader;
  /** La référence de commande du client, relue sous le même verrou (X12). */
  readonly externalNumbers: OrderExternalNumbersReader;
  /** Ce que le pointage dit des bons, relu sous le même verrou (§ 28 du plan du pointage). */
  readonly pointage: PointageReader;
  /**
   * Les propositions vivantes des bons, relues sous le même verrou — une
   * lecture simple, sans verrou sur la proposition (§ 26 du plan du pointage).
   */
  readonly proposals: PendingProposalsReader;
}

/**
 * **Le groupe d'une clôture sous le verrou de ses lignes `orders`**, moins
 * ses annulées et moins les bons dont l'engagement a été corrigé depuis la
 * préparation (C5.3, E4″), ses bons portant la référence du client relue
 * (X12), marqués de ce que le pointage en dit maintenant et des propositions
 * qui les retiennent ; `null` s'il est vide. La facture et le devis rangé à
 * la clôture le relisent de la même façon. La correction d'engagement, celle
 * de la référence et le pointage prennent le même verrou : ils passent avant
 * (le bon sort d'ici, change de référence ou de marque) ou attendent la pièce.
 */
export async function liveGroupUnderLock(
  readers: LiveGroupReaders,
  planned: PayerInvoicePlan,
): Promise<PayerInvoicePlan | null> {
  const ids = groupOrderIds(planned);
  await readers.rows.lockAll(ids);
  // `cancelledAmong` rend des NUMÉROS de commande, pas des identifiants.
  const cancelledNumbers = await readers.cancelled.cancelledAmong(ids);
  const live = withoutCancelled(planned, new Set(cancelledNumbers));
  if (live === null) {
    return null;
  }
  const kept = withoutMovedCommitments(live, await readers.commitments.commitmentsOf(ids));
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
