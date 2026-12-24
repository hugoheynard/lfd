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

/** **Une fois commencé** : prend-on encore un billet ? S'enregistre en cochant. */
@Component({
  selector: 'app-fe-event-late-sales-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './event-late-sales-card.html',
  styleUrl: './event-late-sales-card.scss',
})
export class EventLateSalesCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  async choose(sellsAfterStart: boolean): Promise<void> {
    const event = this.event();
    const done = await this.gesture.run('Ce réglage n’a pas pu être enregistré.', () =>
      this.api.correct(event.id, { ...savedDetails(event), sellsAfterStart }),
    );
    if (done) {
      this.notify.success(
        sellsAfterStart ? 'La vente court jusqu’à la fin.' : 'La vente s’arrête au début.',
      );
    }
    this.changed.emit();
  }
}
