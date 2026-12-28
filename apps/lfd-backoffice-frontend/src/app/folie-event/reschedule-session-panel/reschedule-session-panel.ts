import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventSessionView,
  FolieEventVenueView,
  RescheduleFolieEventSessionPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { endHint, hoursFrom, minutesOf, type Hours } from '../data/end-time';
import { Gesture } from '../data/gesture';
import { choiceLabel, choiceOptions, startLabel } from '../data/labels';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface RescheduleSessionPanelData {
  readonly event: FolieEventEventView;
  readonly session: FolieEventSessionView;
  /** Les lieux en service de la société. */
  readonly venues: readonly FolieEventVenueView[];
}

interface RescheduleDraft extends Hours {
  readonly day: string;
  readonly doors: number | null;
  readonly capacity: number | null;
  readonly venueId: string | null;
}

/**
 * **Reporter une séance** d'un événement suspendu : une nouvelle date, ses
 * places, et son lieu si elle est la seule séance — le lieu est celui de
 * l'événement, il changerait pour les autres. Ferme sur `true`.
 */
@Component({
  selector: 'app-fe-reschedule-session-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
  ],
  templateUrl: './reschedule-session-panel.html',
  styleUrl: './reschedule-session-panel.scss',
})
export class RescheduleSessionPanel {
  protected readonly endHint = endHint;
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<RescheduleSessionPanelData>();
  readonly draft = linkedSignal(() => draftOf(this.data()));
  readonly venueEditable = computed(() => this.data().event.sessions.length === 1);
  protected readonly venueName = computed(() => choiceLabel(this.data().event.venue));
  protected readonly venueOptions = computed(() =>
    choiceOptions(this.data().venues, this.data().event.venue),
  );
  protected readonly subtitle = computed(() => {
    const { event, session } = this.data();
    return `${event.title.fr} · ${startLabel(session.startsAt)}`;
  });
  readonly canSubmit = computed(() => sessionOf(this.draft()) !== null && !this.gesture.busy());

  set(change: Partial<RescheduleDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const draft = this.draft();
    const session = sessionOf(draft);
    if (!this.canSubmit() || session === null) {
      return;
    }
    const { event, session: from } = this.data();
    const venueId = this.venueEditable() ? draft.venueId : (event.venue?.id ?? null);
    const done = await this.gesture.run('La séance n’a pas pu être reportée.', () =>
      this.api.reschedule(event.id, from.id, { version: event.version, session, venueId }),
    );
    if (done) {
      this.notify.success(
        'Séance reportée. L’événement reste suspendu : remettez-le en ligne pour reprendre la vente.',
      );
      this.ref.close(true);
    }
  }
}

function draftOf({ event, session }: RescheduleSessionPanelData): RescheduleDraft {
  return {
    day: '',
    ...hoursFrom(session.startTime, session.durationMinutes, session.day),
    doors: session.doorsMinutesBefore,
    capacity: session.capacity,
    venueId: event.venue?.id ?? null,
  };
}

/** `null` : la saisie n'est pas complète. */
function sessionOf(draft: RescheduleDraft): RescheduleFolieEventSessionPayload['session'] | null {
  const { day, doors, capacity, ...hours } = draft;
  const durationMinutes = minutesOf(hours, day);
  if (day === '' || durationMinutes === null || capacity === null) {
    return null;
  }
  return {
    day,
    startTime: hours.startTime,
    durationMinutes,
    doorsMinutesBefore: doors ?? 0,
    capacity,
  };
}
