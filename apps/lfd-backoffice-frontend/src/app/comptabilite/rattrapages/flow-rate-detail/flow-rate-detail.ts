import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FlowRateCountsView, FlowRateDetailView } from '@lfd/backoffice-contracts';
import {
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import {
  FLOW_RATE_FULFILLMENT_LABELS,
  FLOW_RATE_SETTLEMENT_LABELS,
  gestureLabel,
  rateLabel,
  reasonLabel,
} from '../../flow-rate-wording';

/** Une ligne « combien de gestes, sur combien de commandes ». */
interface GestureRow {
  readonly key: string;
  readonly label: string;
  readonly gestures: number;
  readonly orders: number;
}

/** Une ligne « servies, passées, taux ». */
interface ShareRow {
  readonly key: string;
  readonly label: string;
  readonly served: number;
  readonly passed: number;
  /** « 92 % », ou « — » sans commande servie : jamais un « 0 % » qui n'a rien compté. */
  readonly rate: string;
}

const GESTURE_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'label', label: 'Geste' },
  { key: 'gestures', label: 'Gestes', numeric: true },
  { key: 'orders', label: 'Commandes', numeric: true },
];

const REASON_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'label', label: 'Motif' },
  { key: 'gestures', label: 'Gestes', numeric: true },
  { key: 'orders', label: 'Commandes', numeric: true },
];

/** Les colonnes d'un taux par catégorie ; la première nomme la catégorie. */
function shareColumns(category: string): readonly FoldTableColumn[] {
  return [
    { key: 'label', label: category },
    { key: 'served', label: 'Servies', numeric: true },
    { key: 'passed', label: 'Passées', numeric: true },
    { key: 'rate', label: 'Taux', numeric: true },
  ];
}

const NO_GESTURE: FoldTableEmpty = { title: 'Aucun rattrapage sur la période' };

function shareRow(key: string, label: string, counts: FlowRateCountsView): ShareRow {
  return {
    key,
    label,
    served: counts.served,
    passed: counts.passed,
    rate: rateLabel(counts.rate) ?? '—',
  };
}

/**
 * **Ce qui dit où ça casse** (plan `le-pointage-et-les-rattrapages.md`,
 * « Le détail ») : les gestes et leurs motifs — le motif dit quoi réparer
 * dans l'exploitation —, puis le taux par mode et par règlement. Un geste ou
 * un motif que l'écran ne connaît pas s'affiche par sa valeur brute.
 */
@Component({
  selector: 'app-flow-rate-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDataTableCellDirective, FoldDataTableComponent, FoldElementTitleComponent],
  templateUrl: './flow-rate-detail.html',
  styleUrl: './flow-rate-detail.scss',
})
export class FlowRateDetail {
  readonly detail = input.required<FlowRateDetailView>();

  protected readonly gestureColumns = GESTURE_COLUMNS;
  protected readonly reasonColumns = REASON_COLUMNS;
  protected readonly fulfillmentColumns = shareColumns('Mode');
  protected readonly settlementColumns = shareColumns('Règlement');
  protected readonly noGesture = NO_GESTURE;
  protected readonly rowKey = (row: { readonly key: string }): string => row.key;

  protected readonly gestures = computed<readonly GestureRow[]>(() =>
    this.detail().byGesture.map((row) => ({
      key: row.gesture,
      label: gestureLabel(row.gesture),
      gestures: row.gestures,
      orders: row.orders,
    })),
  );

  protected readonly reasons = computed<readonly GestureRow[]>(() =>
    this.detail().byReason.map((row) => ({
      key: row.reasonCode,
      label: reasonLabel(row.reasonCode),
      gestures: row.gestures,
      orders: row.orders,
    })),
  );

  protected readonly fulfillments = computed<readonly ShareRow[]>(() =>
    this.detail().byFulfillment.map((row) =>
      shareRow(row.fulfillment, FLOW_RATE_FULFILLMENT_LABELS[row.fulfillment], row),
    ),
  );

  protected readonly settlements = computed<readonly ShareRow[]>(() =>
    this.detail().bySettlement.map((row) =>
      shareRow(row.settlement, FLOW_RATE_SETTLEMENT_LABELS[row.settlement], row),
    ),
  );

  // Le contexte d'un `foldCell` n'est pas typé : on entre par des méthodes qui
  // rendent la ligne typée.
  protected gesture(row: GestureRow): GestureRow {
    return row;
  }

  protected share(row: ShareRow): ShareRow {
    return row;
  }
}
