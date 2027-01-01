import { Component, computed, input } from '@angular/core';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import {
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
} from 'fold-ng';

import { historyOf } from '../recap-gestures';

/** La pièce dont on lit l'historique. */
export interface RecapHistoryData {
  readonly row: InvoiceRecapRowView;
}

/** **L'historique d'une pièce** : qui l'a déclarée, retirée ou téléchargée, et quand. */
@Component({
  selector: 'app-recap-history-panel',
  imports: [
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPanelBodyComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './recap-history-panel.html',
  styleUrl: './recap-history-panel.scss',
})
export class RecapHistoryPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm', surface: 'solid' };

  readonly data = input.required<RecapHistoryData>();
  protected readonly title = computed(() => `Historique de ${this.data().row.number}`);
  protected readonly entries = computed(() => historyOf(this.data().row));
}
