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
  FoldPanelHostService,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { endHint, hoursFrom, minutesOf, type Hours } from '../data/end-time';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import type { ProgrammeChoices } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import {
  RescheduleSessionPanel,
  type RescheduleSessionPanelData,
} from '../reschedule-session-panel/reschedule-session-panel';

interface SessionDraft extends Hours {
  /** `null` : une séance neuve. */
  readonly id: string | null;
  readonly day: string;
  readonly doors: number | null;
  readonly capacity: number | null;
}

/** Les valeurs d'une première séance : une soirée, les portes une demi-heure avant. */
const NEW_SESSION: SessionDraft = {
  id: null,
  day: '',
  startTime: '22:00',
  endTime: '03:00',
  extraDays: 0,
  doors: 30,
  capacity: null,
};

/**
 * **Les séances** : le jour, l'heure de Paris, du début à la fin, et les places. La liste
 * s'enregistre d'un bloc ; une séance retirée est archivée, pas effacée. Vente
 * suspendue, une séance se reporte seule, par son panneau.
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
  protected readonly endHint = endHint;
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  /** L'événement est suspendu, et la personne écrit au programme. */
  readonly reschedulable = input(false);
  /** Les lieux que le report peut proposer. */
  readonly venues = input<ProgrammeChoices['venues']>([]);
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
  /** En ligne, le serveur refuse le report : la vente doit d'abord être suspendue. */
  protected readonly pauseFirst = computed(
    () => this.event().status === 'published' && this.event().sessions.length > 0,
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

  protected rescheduleLabel(id: string): string {
    const held = this.event().sessions.find((session) => session.id === id);
    return `Reporter la séance du ${startLabel(held?.startsAt ?? null)}`;
  }

  async reschedule(id: string): Promise<void> {
    const event = this.event();
    const session = event.sessions.find((held) => held.id === id);
    if (!this.reschedulable() || session === undefined) {
      return;
    }
    const { closed } = this.panels.open<RescheduleSessionPanelData, true>(RescheduleSessionPanel, {
      data: { event, session, venues: this.venues() },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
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
    ...hoursFrom(startTime, durationMinutes, day),
    doors: doorsMinutesBefore,
    capacity,
  }));
}

/** `null` : une ligne n'est pas complète. */
function inputsOf(drafts: readonly SessionDraft[]): readonly FolieEventSessionInput[] | null {
  const inputs = drafts.flatMap(({ id, day, doors, capacity, ...hours }) => {
    const durationMinutes = minutesOf(hours, day);
    if (day === '' || durationMinutes === null || capacity === null) {
      return [];
    }
    const session = {
      day,
      startTime: hours.startTime,
      durationMinutes,
      doorsMinutesBefore: doors ?? 0,
      capacity,
    };
    return [id === null ? session : { id, ...session }];
  });
  return inputs.length === drafts.length ? inputs : null;
}
