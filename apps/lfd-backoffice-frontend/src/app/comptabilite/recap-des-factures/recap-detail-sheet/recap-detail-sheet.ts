import { Component, computed, inject, input } from '@angular/core';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { day, euros } from '../../invoice-dossier-format';
import { kindLabel } from '../../issued-invoice-format';
import { type SettlementGesture, settlementGestureOf } from '../recap-gestures';
import { meansLabel, settlementBadge } from '../recap-wording';

export interface RecapDetailData {
  readonly row: InvoiceRecapRowView;
  readonly canDeclare: boolean;
}

/** Ce que la personne a choisi de faire de la pièce ; la page l'exécute. */
export type RecapDetailAction = 'download' | 'history' | SettlementGesture;

/** **Une pièce au téléphone** : son détail, puis ses actions pleine largeur. */
@Component({
  selector: 'app-recap-detail-sheet',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldPanelBodyComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './recap-detail-sheet.html',
  styleUrl: './recap-detail-sheet.scss',
})
export class RecapDetailSheet {
  static readonly foldPanel: FoldPanelDefaults = { side: 'bottom', surface: 'solid' };

  private readonly ref = inject<FoldPanelRef<RecapDetailAction>>(FoldPanelRef);
  readonly data = input.required<RecapDetailData>();

  protected readonly row = computed(() => this.data().row);
  protected readonly client = computed(() => this.row().clientName ?? this.row().legalName);
  protected readonly badge = computed(() => settlementBadge(this.row()));
  protected readonly gesture = computed(() =>
    this.data().canDeclare ? settlementGestureOf(this.row()) : null,
  );
  protected readonly facts = computed(() => {
    const row = this.row();
    const due = row.cycle?.collectionDay ?? null;
    return [
      { label: kindLabel(row.kind), value: row.number },
      { label: 'Émise le', value: day(row.issuedOn) },
      { label: 'Période', value: row.periodLabel ?? '—' },
      { label: 'Paiement', value: meansLabel(row) },
      ...(row.cycle === null
        ? []
        : [
            {
              label: 'Lot',
              value: due === null ? row.cycle.code : `${row.cycle.code} · échéance ${day(due)}`,
            },
          ]),
    ];
  });
  protected readonly euros = euros;

  protected act(action: RecapDetailAction): void {
    this.ref.close(action);
  }
}
