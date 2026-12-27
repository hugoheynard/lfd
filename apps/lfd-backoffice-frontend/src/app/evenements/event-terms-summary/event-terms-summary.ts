import { Component, computed, input } from '@angular/core';
import type { EventOrderTermsView } from '@lfd/backoffice-contracts';
import {
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
} from 'fold-ng';

import { depositLabel, takesDeposit } from '../event-deposit';
import { EVENT_SETTLEMENT_LABELS } from '../event-order-terms';

/** **Le bloc enregistré, en lecture** : les noms sont ceux du dernier enregistrement. */
@Component({
  selector: 'app-event-terms-summary',
  imports: [FoldEmptyStateComponent, FoldFieldComponent, FoldFieldListComponent, FoldIconComponent],
  templateUrl: './event-terms-summary.html',
})
export class EventTermsSummary {
  readonly terms = input.required<EventOrderTermsView | null>();

  protected readonly settlement = computed(() => {
    const terms = this.terms();
    return terms === null ? '' : EVENT_SETTLEMENT_LABELS[terms.settlement];
  });
  /** `null` pour un règlement qui n'en prend pas : la ligne ne dirait rien. */
  protected readonly deposit = computed(() => {
    const terms = this.terms();
    return terms !== null && takesDeposit(terms.settlement) ? depositLabel(terms.deposit) : null;
  });
}
