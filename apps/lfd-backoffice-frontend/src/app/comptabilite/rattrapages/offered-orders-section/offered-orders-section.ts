import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { PointageOfferedOrderView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldLinkComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { day, euros } from '../../invoice-dossier-format';
import { draftMarksOf } from '../../pointage-wording';
import { OrderAdjustmentGestures } from '../../../commandes/rattrapages/order-adjustment-gestures/order-adjustment-gestures';
import { openOrderSheet } from '../../../commandes/rattrapages/order-sheet-panel/open-order-sheet';
import type { GestureOutcome } from '../../../commandes/rattrapages/gesture-outcome';

/** Une offerte telle que la table l'écrit : le gabarit n'indexe rien. */
interface OfferedLine {
  readonly order: PointageOfferedOrderView;
  readonly orderId: string;
  readonly orderNumber: string;
  /** L'enseigne du payeur, sinon sa raison sociale. */
  readonly client: string;
  /** Le sous-compte qui a commandé, quand ce n'est pas le payeur. */
  readonly site: string | null;
  readonly received: string;
  readonly value: string;
  readonly draftMarks: readonly string[];
}

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'client', label: 'Client' },
  { key: 'received', label: 'Reçu le' },
  { key: 'order', label: 'Bon' },
  { key: 'value', label: 'Valeur offerte', numeric: true },
  { key: 'actions', label: 'Rattrapages' },
];

/** Par client, puis par date de réception et numéro. */
function linesOf(orders: readonly PointageOfferedOrderView[]): readonly OfferedLine[] {
  return orders
    .map((order) => ({
      order,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      client: order.payerTradeName ?? order.payerName,
      site:
        order.site === undefined || order.site === null
          ? null
          : (order.site.tradeName ?? order.site.legalName),
      received: order.receivedOn === null ? '—' : day(order.receivedOn),
      value: order.offeredValueCents === null ? '—' : euros(order.offeredValueCents),
      draftMarks: draftMarksOf(order.draftGestures),
    }))
    .sort(
      (a, b) =>
        a.client.localeCompare(b.client) ||
        (a.order.receivedOn ?? '').localeCompare(b.order.receivedOn ?? '') ||
        a.orderNumber.localeCompare(b.orderNumber),
    );
}

/**
 * **Les offertes d'une clôture, sous leur client** (voir
 * `commandes-a-zero-et-offertes.md`, § 7) : à côté des factures, jamais
 * dedans — ni facturées, ni pointées, ni comptées. Elles ne sont là que pour
 * leurs gestes : « Corriger le livré », « Des articles en plus », « Un
 * article remplacé », qui disent « sans argent ».
 */
@Component({
  selector: 'app-offered-orders-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldLinkComponent,
    FoldBadgeComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    OrderAdjustmentGestures,
  ],
  templateUrl: './offered-orders-section.html',
  styleUrl: './offered-orders-section.scss',
})
export class OfferedOrdersSection {
  readonly orders = input.required<readonly PointageOfferedOrderView[]>();
  readonly disabled = input(false);
  /** Une proposition est faite. */
  readonly proposed = output<GestureOutcome>();
  /** La fiche ouverte depuis un numéro s'est fermée : le pointage se relit. */
  readonly sheetClosed = output();

  private readonly sheetPanels = inject(FoldPanelHostService);

  /**
   * Le numéro : la fiche dans un panneau, le pointage reste derrière ; la
   * section parente relit le pointage à la fermeture
   * (`plan-rattrapages-dans-commandes.md`, lot R4).
   */
  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.sheetPanels, orderId);
    this.sheetClosed.emit();
  }

  protected readonly columns = COLUMNS;
  protected readonly lines = computed(() => linesOf(this.orders()));
  protected readonly lineKey = (line: OfferedLine): string => line.orderId;

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected line(line: OfferedLine): OfferedLine {
    return line;
  }
}
