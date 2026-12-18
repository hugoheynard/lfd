import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventSessionInput } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { hoursOf, minutesFromHours } from '../data/amounts';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';

interface SessionDraft {
  /** `null` : une séance neuve. */
  readonly id: string | null;
  readonly day: string;
  readonly startTime: string;
  readonly hours: number | null;
  readonly doors: number | null;
  readonly capacity: number | null;
}

/** Les valeurs d'une première séance : une soirée, les portes une demi-heure avant. */
const NEW_SESSION: SessionDraft = {
  id: null,
  day: '',
  startTime: '22:00',
  hours: 5,
  doors: 30,
  capacity: null,
};

/**
 * **Les séances** : le jour, l'heure de Paris, la durée et les places. La liste
 * s'enregistre d'un bloc ; une séance retirée est archivée, pas effacée.
 */
@Component({
  selector: 'app-fe-event-sessions-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
  ],
  templateUrl: './event-sessions-card.html',
  styleUrl: './event-sessions-card.scss',
})
export class EventSessionsCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  private readonly saved = computed(() => JSON.stringify(draftsOf(this.event())));
  readonly drafts = linkedSignal({
    source: () => this.saved(),
    // Hors suivi : seul le contenu sérialisé doit relancer le calcul, pas un objet neuf.
    computation: () => untracked(() => draftsOf(this.event())),
  });
  protected readonly exceedsVenue = computed(() =>
    this.event().sessions.some((session) => session.exceedsVenue),
  );
  readonly canSave = computed(
    () =>
      this.editable() &&
      !this.gesture.busy() &&
      JSON.stringify(this.drafts()) !== this.saved() &&
      inputsOf(this.drafts()) !== null,
  );

  /** La suivante reprend les horaires de la dernière : il ne reste que le jour. */
  add(): void {
    this.drafts.update((drafts) => [
      ...drafts,
      { ...(drafts.at(-1) ?? NEW_SESSION), id: null, day: '' },
    ]);
  }

  remove(index: number): void {
    this.drafts.update((drafts) => drafts.filter((_, i) => i !== index));
  }

  set(index: number, change: Partial<SessionDraft>): void {
    this.drafts.update((drafts) =>
      drafts.map((draft, i) => (i === index ? { ...draft, ...change } : draft)),
    );
  }

  async save(): Promise<void> {
    const sessions = inputsOf(this.drafts());
    if (!this.canSave() || sessions === null) {
      return;
    }
    const { id, version } = this.event();
    const done = await this.gesture.run('Les séances n’ont pas pu être enregistrées.', () =>
      this.api.setSessions(id, { version, sessions }),
    );
    if (done) {
      this.notify.success('Séances enregistrées.');
      this.changed.emit();
    }
  }
}

function draftsOf({ sessions }: FolieEventEventView): readonly SessionDraft[] {
  return sessions.map(({ id, day, startTime, durationMinutes, doorsMinutesBefore, capacity }) => ({
    id,
    day,
    startTime,
    hours: hoursOf(durationMinutes),
    doors: doorsMinutesBefore,
    capacity,
  }));
}

/** `null` : une ligne n'est pas complète. */
function inputsOf(drafts: readonly SessionDraft[]): readonly FolieEventSessionInput[] | null {
  const inputs = drafts.flatMap(({ id, day, startTime, hours, doors, capacity }) => {
    const durationMinutes = minutesFromHours(hours);
    if (day === '' || startTime === '' || durationMinutes === null || capacity === null) {
      return [];
    }
    const session = { day, startTime, durationMinutes, doorsMinutesBefore: doors ?? 0, capacity };
    return [id === null ? session : { id, ...session }];
  });
  return inputs.length === drafts.length ? inputs : null;
}
