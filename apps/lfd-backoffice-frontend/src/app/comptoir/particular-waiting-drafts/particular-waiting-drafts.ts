import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import type {
  CounterParticularCard,
  ParticularOrderDraftSummaryView,
} from '@lfd/backoffice-contracts';
import { formatOrderDay, formatOrderInstant } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { contactLineOf } from '../particular-contact';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';

/**
 * **Les commandes de particuliers mises de côté**, avant la recherche de la
 * personne : on reprend sans se rappeler pour qui. Rien ne s'affiche quand il
 * n'y en a pas ; un échec de lecture se dit, sans gêner la recherche.
 */
@Component({
  selector: 'app-particular-waiting-drafts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './particular-waiting-drafts.html',
  styleUrl: './particular-waiting-drafts.scss',
})
export class ParticularWaitingDrafts {
  private readonly api = inject(ParticularOrderDraftsService);

  /** La personne dont on reprend le brouillon. */
  readonly chosen = output<CounterParticularCard>();

  protected readonly drafts = signal<readonly ParticularOrderDraftSummaryView[]>([]);
  protected readonly failed = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.drafts.set(await this.api.list());
    } catch {
      this.failed.set(true);
    }
  }

  protected nameOf({ person }: ParticularOrderDraftSummaryView): string {
    return `${person.firstName} ${person.lastName}`.trim();
  }

  /** « 06 •• •• •• 12 · 3 articles · pour le … · mis de côté le … par … ». */
  protected detailOf(draft: ParticularOrderDraftSummaryView): string {
    const { content, savedByName } = draft;
    const itemCount = content?.itemCount ?? null;
    const requestedDeliveryDate = content?.requestedDeliveryDate ?? null;
    const by = savedByName === null ? '' : ` par ${savedByName}`;
    return [
      contactLineOf(draft.person),
      ...(itemCount === null ? [] : [`${String(itemCount)} article${itemCount > 1 ? 's' : ''}`]),
      ...(requestedDeliveryDate === null
        ? []
        : [`pour le ${formatOrderDay(requestedDeliveryDate)}`]),
      `mis de côté le ${formatOrderInstant(draft.savedAt)}${by}`,
    ].join(' · ');
  }
}
