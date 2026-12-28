import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import type { EventContactView, EventKind, EventOrderTermsView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { EventClientCard } from '../event-client-card/event-client-card';
import { EventContactCard } from '../event-contact-card/event-contact-card';
import { CONTACT_ERASURE_NOTICE } from '../event-format';
import { EventsService } from '../events.service';

type CustomerMode = 'account' | 'guest';

/**
 * **L'étape « Client et conditions »** : un client avec compte, ou sans. L'un
 * remplace l'autre. Les deux à la fois ne devraient pas exister, mais une
 * version plus ancienne de l'application a pu les écrire : l'écran le dit et
 * demande lequel garder.
 */
@Component({
  selector: 'app-event-customer-step',
  imports: [
    EventClientCard,
    EventContactCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './event-customer-step.html',
  styleUrl: './event-customer-step.scss',
})
export class EventCustomerStep {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);

  readonly eventId = input.required<string>();
  readonly kind = input.required<EventKind | null>();
  readonly terms = input.required<EventOrderTermsView | null>();
  readonly contact = input.required<EventContactView | null>();
  readonly orderCount = input.required<number>();
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** `events:write`, archivé ou non : les coordonnées doivent pouvoir s'effacer. */
  readonly canErase = input.required<boolean>();
  /** Le client a changé : la page relit l'événement. */
  readonly changed = output<void>();

  protected readonly modes: readonly FoldViewToggleOption[] = [
    { value: 'account', icon: 'customer-account', label: 'Client avec compte' },
    { value: 'guest', icon: 'edit', label: 'Client sans compte' },
  ];
  protected readonly saving = signal(false);
  protected readonly erasure = `Effacer le nom, le téléphone et l’e-mail de ce client ? ${CONTACT_ERASURE_NOTICE}`;
  protected readonly keepingAccount = `Garder le client avec compte, et effacer les coordonnées de l’autre ? ${CONTACT_ERASURE_NOTICE}`;

  protected readonly both = computed(() => this.terms() !== null && this.contact() !== null);
  /** Un événement interne n'a pas de client sans compte. */
  protected readonly internal = computed(() => this.kind() === 'internal');
  private readonly recorded = computed<CustomerMode>(() =>
    this.contact() !== null && this.terms() === null ? 'guest' : 'account',
  );
  private readonly chosen = linkedSignal<CustomerMode>(() => this.recorded());
  protected readonly mode = computed<CustomerMode>(() =>
    this.internal() ? 'account' : this.canWrite() ? this.chosen() : this.recorded(),
  );
  /** Chaque bloc reste monté une fois ouvert : basculer ne perd pas une saisie. */
  protected readonly opened = linkedSignal<CustomerMode, ReadonlySet<CustomerMode>>({
    source: this.mode,
    computation: (mode, previous) => new Set([...(previous?.value ?? []), mode]),
  });

  protected choose(value: string): void {
    if (value === 'account' || value === 'guest') {
      this.chosen.set(value);
    }
  }

  /** Effacer le client sans compte laisse le client avec compte tel quel. */
  protected keepAccount(): Promise<void> {
    return this.apply(() => this.api.clearContact(this.eventId()), 'Coordonnées effacées.');
  }

  /** Enregistrer de nouveau le client sans compte retire l'autre. */
  protected async keepContact(): Promise<void> {
    const contact = this.contact();
    if (contact !== null) {
      const { name, phone, email } = contact;
      await this.apply(
        () => this.api.setContact(this.eventId(), { name, phone, email }),
        'Client sans compte gardé.',
      );
    }
  }

  private async apply(send: () => Promise<void>, done: string): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      await send();
      this.notify.success(done);
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'Le client de l’événement n’a pas pu être changé.');
    } finally {
      this.saving.set(false);
    }
  }
}
