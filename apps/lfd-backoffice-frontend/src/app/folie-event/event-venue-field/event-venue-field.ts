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
import { FoldCalloutComponent, FoldListboxComponent } from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { savedDetails } from '../data/event-details';
import { Gesture } from '../data/gesture';
import { choiceOptions } from '../data/labels';
import type { ProgrammeChoices } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';

/**
 * **Le lieu**, au-dessus de ses espaces. Il s'enregistre dès qu'on le choisit : les espaces
 * proposés en dépendent, et revenir à l'ancien lieu retrouve ceux qu'on y avait choisis.
 */
@Component({
  selector: 'app-fe-event-venue-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldListboxComponent],
  templateUrl: './event-venue-field.html',
  styleUrl: './event-venue-field.scss',
})
export class EventVenueField {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly venues = input.required<ProgrammeChoices['venues']>();
  /** Un droit d'écrire ne suffit pas : hors brouillon, des billets portent déjà le lieu. */
  readonly editable = input(false);
  readonly changed = output();

  private readonly saved = computed(() => this.event().venue?.id ?? null);
  protected readonly shown = linkedSignal(() => this.saved());
  protected readonly options = computed(() => choiceOptions(this.venues(), this.event().venue));

  async choose(venueId: string | null): Promise<void> {
    if (venueId === this.saved() || !this.editable() || this.gesture.busy()) {
      return;
    }
    this.shown.set(venueId);
    const event = this.event();
    const done = await this.gesture.run('Le lieu n’a pas pu être enregistré.', () =>
      this.api.correct(event.id, { ...savedDetails(event), venueId }),
    );
    if (done) {
      this.notify.success(venueId === null ? 'Lieu retiré.' : 'Lieu enregistré.');
    } else {
      this.shown.set(this.saved());
    }
    this.changed.emit();
  }
}
