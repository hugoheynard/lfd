import { Component, computed, input } from '@angular/core';
import { FoldFieldComponent, FoldFieldListComponent } from 'fold-ng';

import { linesCountLabel, summaryOf, type EventLineDraft } from '../event-line-draft';

/** **Qui fournit combien de lignes**, et ce qui reste à compléter ou à confier. */
@Component({
  selector: 'app-event-lines-summary',
  imports: [FoldFieldComponent, FoldFieldListComponent],
  templateUrl: './event-lines-summary.html',
})
export class EventLinesSummary {
  readonly lines = input.required<readonly Pick<EventLineDraft, 'supplierId' | 'incomplete'>[]>();
  /** Le nom de chaque fournisseur, archivés compris. */
  readonly names = input.required<ReadonlyMap<string, string>>();

  protected readonly rows = computed(() =>
    summaryOf(this.lines()).map(({ supplierId, count, incomplete }) => ({
      key: supplierId ?? '',
      name:
        supplierId === null
          ? 'Sans fournisseur'
          : (this.names().get(supplierId) ?? 'Fournisseur inconnu'),
      count: linesCountLabel(count, incomplete),
    })),
  );
}
