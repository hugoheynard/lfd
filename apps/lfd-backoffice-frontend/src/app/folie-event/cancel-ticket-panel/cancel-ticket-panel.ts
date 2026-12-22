import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventGuestTicketView } from '@lfd/backoffice-contracts';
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
import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';

export interface CancelTicketPanelData {
  /** À qui le billet a été donné : le panneau le rappelle. */
  readonly holder: string;
  readonly ticket: FolieEventGuestTicketView;
  /** Le billet vient d'une commande payée : l'annuler garde l'argent. */
  readonly paid: boolean;
}

/** **Annuler un billet**, avec son motif. Ferme sur `true`. */
@Component({
  selector: 'app-fe-cancel-ticket-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './cancel-ticket-panel.html',
  styleUrl: './cancel-ticket-panel.scss',
})
export class CancelTicketPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<CancelTicketPanelData>();
  readonly reason = signal('');
  readonly canSubmit = computed(() => this.reason().trim() !== '' && !this.gesture.busy());
  protected readonly subtitle = computed(() => {
    const { holder, ticket } = this.data();
    return `${ticket.code} · ${holder} · ${startLabel(ticket.startsAt)}`;
  });

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { id } = this.data().ticket;
    const done = await this.gesture.run('Le billet n’a pas pu être annulé.', () =>
      this.api.cancelTicket(id, { reason: this.reason().trim() }),
    );
    if (done) {
      this.notify.success('Billet annulé.');
      this.ref.close(true);
    }
  }
}
