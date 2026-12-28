import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface CancelEventPanelData {
  readonly event: FolieEventEventView;
}

/** **Annuler un événement**, pour de bon, avec son motif. Ferme sur `true`. */
@Component({
  selector: 'app-fe-cancel-event-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './cancel-event-panel.html',
  styleUrl: './cancel-event-panel.scss',
})
export class CancelEventPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<CancelEventPanelData>();
  readonly reason = signal('');
  readonly canSubmit = computed(() => this.reason().trim() !== '' && !this.gesture.busy());

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { id, version } = this.data().event;
    const done = await this.gesture.run('L’événement n’a pas pu être annulé.', () =>
      this.api.cancel(id, { version, reason: this.reason().trim() }),
    );
    if (done) {
      this.notify.success('Événement annulé.');
      this.ref.close(true);
    }
  }
}
