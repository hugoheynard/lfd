import type { DeliveryFeeTotals, RevenueReportView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

import { deltaOf } from './revenue-format';

export interface DeliveryRow {
  readonly key: string;
  readonly label: string;
  readonly current: string;
  readonly previous: string;
  readonly delta: string;
}

/**
 * **Ce que la livraison rapporte, et ce qu'elle laisse filer.** L'évolution
 * d'une part ne se dit pas en pourcentage de pourcentage : les deux valeurs
 * côte à côte suffisent.
 */
export function deliveryRowsOf({
  current,
  previous,
}: RevenueReportView['deliveryFees']): readonly DeliveryRow[] {
  const money = (key: string, label: string, pick: (totals: DeliveryFeeTotals) => number) => ({
    key,
    label,
    current: formatCents(pick(current)),
    previous: formatCents(pick(previous)),
    delta: deltaOf(pick(current), pick(previous)).label,
  });
  const text = (key: string, label: string, say: (totals: DeliveryFeeTotals) => string) => ({
    key,
    label,
    current: say(current),
    previous: say(previous),
    delta: '—',
  });
  return [
    money('revenue', 'CA des commandes livrées', (totals) => totals.revenueHtCents),
    money('fees', 'Frais de livraison facturés', (totals) => totals.feesHtCents),
    text('share', 'Part des frais dans ce CA', feeShare),
    text(
      'offered',
      'Livraisons offertes',
      (totals) => `${String(totals.offeredOrders)} sur ${String(totals.orders)}`,
    ),
    text('clients', 'Clients exemptés', offeredClients),
    money('waived', 'Manque à gagner', (totals) => totals.waivedHtCents),
    // Sans rien d'offert, deux lignes à zéro ne diraient rien de plus.
    ...(current.offeredOrders === 0 && previous.offeredOrders === 0
      ? []
      : [
          money(
            'threshold',
            '· seuil de la zone atteint',
            (totals) => totals.waivedByThresholdHtCents,
          ),
          money('promotion', '· promotion', (totals) => totals.waivedByPromotionHtCents),
        ]),
  ];
}

function feeShare({ feesHtCents, revenueHtCents }: DeliveryFeeTotals): string {
  if (revenueHtCents === 0) {
    return '—';
  }
  return (feesHtCents / revenueHtCents).toLocaleString('fr-FR', {
    style: 'percent',
    maximumFractionDigits: 1,
  });
}

/** « 8, dont 6 sociétés » : un particulier exempté n'est pas un compte à renégocier. */
function offeredClients({ offeredClients: clients, offeredCompanies }: DeliveryFeeTotals): string {
  if (clients === 0) {
    return '0';
  }
  return `${String(clients)}, dont ${String(offeredCompanies)} société${offeredCompanies > 1 ? 's' : ''}`;
}
