import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { savedDetails } from '../data/event-details';
import { Gesture } from '../data/gesture';
import { choiceOptions } from '../data/labels';
import type { ProgrammeChoices } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';

/** **L'organisation** : le lieu, et s'il faut placer les convives à table. */
@Component({
  selector: 'app-fe-event-organisation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
  ],
  templateUrl: './event-organisation-card.html',
  styleUrl: './event-organisation-card.scss',
})
export class EventOrganisationCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly venues = input.required<ProgrammeChoices['venues']>();
  readonly editable = input(false);
  /** En brouillon seulement : des billets portent déjà le lieu. */
  readonly venueEditable = input(false);
  readonly changed = output();

  private readonly savedVenue = computed(() => this.event().venue?.id ?? null);
  private readonly savedSeating = computed(() => this.event().needsSeatingPlan);
  readonly venueId = linkedSignal(() => this.savedVenue());
  readonly needsSeatingPlan = linkedSignal(() => this.savedSeating());

  protected readonly options = computed(() => choiceOptions(this.venues(), this.event().venue));
  readonly canSave = computed(
    () =>
      this.editable() &&
      !this.gesture.busy() &&
      (this.venueId() !== this.savedVenue() || this.needsSeatingPlan() !== this.savedSeating()),
  );

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const event = this.event();
    const done = await this.gesture.run('L’organisation n’a pas pu être enregistrée.', () =>
      this.api.correct(event.id, {
        ...savedDetails(event),
        venueId: this.venueId(),
        needsSeatingPlan: this.needsSeatingPlan(),
      }),
    );
    if (done) {
      this.notify.success('Organisation enregistrée.');
      this.changed.emit();
    }
  }
}
