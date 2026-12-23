import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

import { startLabel } from '../data/labels';

/** **Le plan de table de chaque séance** : un lien par séance, rien de plus. */
@Component({
  selector: 'app-fe-event-seating-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, RouterLink],
  templateUrl: './event-seating-card.html',
  styleUrl: './event-seating-card.scss',
})
export class EventSeatingCard {
  readonly event = input.required<FolieEventEventView>();

  protected readonly sessions = computed(() =>
    this.event().sessions.map(({ id, startsAt }) => ({
      id,
      label: startLabel(startsAt),
      link: ['/folie-event/evenements', this.event().id, 'seances', id, 'plan-de-table'],
    })),
  );
}
