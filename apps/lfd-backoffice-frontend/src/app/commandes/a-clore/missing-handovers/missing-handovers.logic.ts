import type { PointageClosureView, UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';

import { countOf } from '../../../comptabilite/pointage-wording';
import { matchesClient } from '../../../comptabilite/rattrapages/client-search';

/** Un bon servi sans retrait ni livraison enregistrés, tel que la table l'écrit. */
export interface MissingHandoverLine {
  readonly order: UnconfirmedDeliveryView;
  readonly orderId: string;
  /** L'enseigne, ou la raison sociale ; aussi ce que « À constater » cherchera. */
  readonly clientName: string;
  /** Prévu un jour passé : un oubli. Sinon, un bon du jour encore à remettre. */
  readonly late: boolean;
}

/**
 * Les bons qui manqueront aux factures, le plus ancien d'abord. Sans la
 * commande d'un particulier (elle ne se pointe pas), ni celle qu'une facture
 * montre déjà avec son écart, comme un reste à livrer.
 */
export function missingHandovers(
  orders: readonly UnconfirmedDeliveryView[],
  closures: readonly PointageClosureView[],
  today: string,
): readonly MissingHandoverLine[] {
  const shown = new Set(
    closures.flatMap((closure) =>
      closure.groups.flatMap((group) => (group.orders ?? []).map((order) => order.orderId)),
    ),
  );
  return orders
    .filter((order) => order.companyId !== null && !shown.has(order.orderId))
    .map((order) => ({
      order,
      orderId: order.orderId,
      clientName:
        order.companyTradeName.trim() === '' ? order.companyName : order.companyTradeName.trim(),
      late: order.serviceDay < today,
    }))
    .sort(
      (a, b) =>
        a.order.serviceDay.localeCompare(b.order.serviceDay) ||
        a.order.orderNumber.localeCompare(b.order.orderNumber),
    );
}

export function searchMissing(
  lines: readonly MissingHandoverLine[],
  search: string,
): readonly MissingHandoverLine[] {
  return lines.filter((line) => matchesClient(search, [line.clientName, line.order.companyName]));
}

/** « 3 bons en retard, 78 prévus aujourd'hui ». */
export function missingSentence(lines: readonly MissingHandoverLine[]): string {
  const late = lines.filter((line) => line.late).length;
  const today = lines.length - late;
  return [
    ...(late > 0 ? [countOf(late, 'bon en retard', 'bons en retard')] : []),
    ...(today > 0 ? [countOf(today, 'bon prévu aujourd’hui', 'bons prévus aujourd’hui')] : []),
  ].join(', ');
}
