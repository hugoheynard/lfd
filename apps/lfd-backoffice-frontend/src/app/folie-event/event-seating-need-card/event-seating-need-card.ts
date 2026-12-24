import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { savedDetails } from '../data/event-details';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';

/** **À table** : faut-il placer les convives ? S'enregistre en cochant. */
@Component({
  selector: 'app-fe-event-seating-need-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './event-seating-need-card.html',
  styleUrl: './event-seating-need-card.scss',
})
export class EventSeatingNeedCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  async choose(needsSeatingPlan: boolean): Promise<void> {
    const event = this.event();
    const done = await this.gesture.run('Ce réglage n’a pas pu être enregistré.', () =>
      this.api.correct(event.id, { ...savedDetails(event), needsSeatingPlan }),
    );
    if (done) {
      this.notify.success(
        needsSeatingPlan ? 'Le plan de table est ouvert.' : 'Le plan de table est caché.',
      );
    }
    this.changed.emit();
  }
}
