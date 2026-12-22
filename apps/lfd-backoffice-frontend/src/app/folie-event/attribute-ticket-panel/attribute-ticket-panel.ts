import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type {
  FolieEventGuestTicketView,
  FolieEventTicketAttendee,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';

export interface AttributeTicketPanelData {
  /** L'acheteur, l'inscrit ou l'invité : le billet reste à lui. */
  readonly holder: string;
  readonly ticket: FolieEventGuestTicketView;
}

/** **Dire qui vient avec un billet**, ou retirer le nom. Ferme sur `true`. */
@Component({
  selector: 'app-fe-attribute-ticket-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './attribute-ticket-panel.html',
  styleUrl: './attribute-ticket-panel.scss',
})
export class AttributeTicketPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<AttributeTicketPanelData>();
  readonly name = linkedSignal(() => this.data().ticket.attendee?.name ?? '');
  readonly email = linkedSignal(() => this.data().ticket.attendee?.email ?? '');
  readonly canSubmit = computed(() => this.name().trim() !== '' && !this.gesture.busy());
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
    const email = this.email().trim();
    await this.save(
      { name: this.name().trim(), email: email === '' ? null : email },
      'Nom enregistré.',
    );
  }

  async remove(): Promise<void> {
    await this.save(null, 'Nom retiré.');
  }

  private async save(attendee: FolieEventTicketAttendee | null, success: string): Promise<void> {
    const { id } = this.data().ticket;
    const done = await this.gesture.run('Le nom n’a pas pu être enregistré.', () =>
      this.api.attributeTicket(id, { attendee }),
    );
    if (done) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}
