import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import type { EventContactView, SetEventContactPayload } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { CONTACT_ERASURE_NOTICE } from '../event-format';
import { EventsService } from '../events.service';

/**
 * **Le client sans compte** (`documentation/evenements/plan-bons-de-commande.md`,
 * § 3.1) : un nom, et de quoi le joindre. Il est facturé hors de l'application.
 * L'enregistrer remplace le client avec compte ; l'effacer ne garde rien de lui.
 */
@Component({
  selector: 'app-event-contact-card',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './event-contact-card.html',
  styleUrl: './event-contact-card.scss',
})
export class EventContactCard {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);

  readonly eventId = input.required<string>();
  readonly contact = input.required<EventContactView | null>();
  /** Le client avec compte que l'enregistrement remplacerait ; `null` s'il n'y en a pas. */
  readonly replaces = input<string | null>(null);
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Effacer reste permis sur un événement archivé : c'est une donnée personnelle. */
  readonly canErase = input.required<boolean>();
  /** Les coordonnées ont changé : la page relit l'événement. */
  readonly changed = output<void>();

  // Des sources en texte : une relecture qui ne change rien garde la saisie.
  private readonly recordedName = computed(() => this.contact()?.name ?? '');
  private readonly recordedPhone = computed(() => this.contact()?.phone ?? '');
  private readonly recordedEmail = computed(() => this.contact()?.email ?? '');
  protected readonly name = linkedSignal(() => this.recordedName());
  protected readonly phone = linkedSignal(() => this.recordedPhone());
  protected readonly email = linkedSignal(() => this.recordedEmail());
  protected readonly saving = signal(false);
  protected readonly erasure = `Effacer le nom, le téléphone et l’e-mail de ce client ? ${CONTACT_ERASURE_NOTICE}`;

  protected readonly savable = computed(
    () =>
      this.name().trim() !== '' &&
      (this.name().trim() !== this.recordedName() ||
        this.phone().trim() !== this.recordedPhone() ||
        this.email().trim() !== this.recordedEmail()),
  );
  protected readonly replacement = computed(
    () =>
      `Remplacer ${this.replaces() ?? ''} et son règlement par ce client sans compte ? L’événement sera facturé hors de l’application.`,
  );

  protected async save(): Promise<void> {
    if (!this.savable()) {
      return;
    }
    const payload: SetEventContactPayload = {
      name: this.name().trim(),
      phone: this.phone().trim() || null,
      email: this.email().trim() || null,
    };
    await this.apply(
      () => this.api.setContact(this.eventId(), payload),
      'Client sans compte enregistré.',
      'Le client sans compte n’a pas pu être enregistré.',
    );
  }

  protected clear(): Promise<void> {
    return this.apply(
      () => this.api.clearContact(this.eventId()),
      'Coordonnées effacées.',
      'Les coordonnées n’ont pas pu être effacées.',
    );
  }

  private async apply(send: () => Promise<void>, done: string, failed: string): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      await send();
      this.notify.success(done);
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, failed);
    } finally {
      this.saving.set(false);
    }
  }
}
