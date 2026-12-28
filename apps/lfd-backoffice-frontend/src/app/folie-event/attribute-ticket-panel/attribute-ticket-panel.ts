import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type {
  AttributeFolieEventTicketPayload,
  FolieEventGuestTicketView,
  FolieEventTicketAttendee,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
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

/** La même personne, mieux écrite, ou quelqu'un d'autre. */
type Identity = 'same' | 'other';

/** **Dire qui vient avec un billet**, ou retirer le nom. Ferme sur `true`. */
@Component({
  selector: 'app-fe-attribute-ticket-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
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
  private readonly typed = computed<FolieEventTicketAttendee>(() => {
    const email = this.email().trim();
    return { name: this.name().trim(), email: email === '' ? null : email };
  });
  private readonly renamed = computed(
    () => this.typed().name !== this.data().ticket.attendee?.name,
  );
  private readonly changed = computed(
    () => this.renamed() || this.typed().email !== this.data().ticket.attendee?.email,
  );
  /** Deux « Marie » sont deux personnes : l'écran demande, il ne compare pas des noms. */
  protected readonly asksWho = computed(
    () => this.data().ticket.attendee !== null && this.typed().name !== '',
  );
  protected readonly identities = computed<readonly { value: Identity; label: string }[]>(() => [
    { value: 'same', label: this.sameLabel() },
    { value: 'other', label: 'Une autre personne vient' },
  ]);
  private readonly sameLabel = computed(() => {
    if (!this.changed()) {
      return 'La même personne, rien ne change';
    }
    return this.renamed() ? 'Correction du nom' : 'Correction de l’e-mail';
  });
  /** Rien d'écrit ne change : la même, sauf si on dit le contraire. Sinon, à dire. */
  readonly identity = linkedSignal<boolean, Identity | null>({
    source: this.changed,
    computation: (changed, before) => {
      if (before?.value === 'other') {
        return 'other';
      }
      return changed ? null : 'same';
    },
  });
  readonly canSubmit = computed(
    () =>
      this.typed().name !== '' &&
      !this.gesture.busy() &&
      (!this.asksWho() || this.identity() !== null),
  );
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
    const attendee = this.typed();
    await this.save(
      this.asksWho() ? { attendee, samePerson: this.identity() === 'same' } : { attendee },
      'Nom enregistré.',
    );
  }

  async remove(): Promise<void> {
    await this.save({ attendee: null }, 'Nom retiré.');
  }

  private async save(payload: AttributeFolieEventTicketPayload, success: string): Promise<void> {
    const { id } = this.data().ticket;
    const done = await this.gesture.run('Le nom n’a pas pu être enregistré.', () =>
      this.api.attributeTicket(id, payload),
    );
    if (done) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}
