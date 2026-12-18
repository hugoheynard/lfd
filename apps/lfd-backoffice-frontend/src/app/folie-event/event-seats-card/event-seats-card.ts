import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventSeatsView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldMeterComponent,
  type FoldMeterTone,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Une ligne de jauge : ce qui est donné, sur combien, ce qui reste. */
export interface SeatsRow {
  readonly id: string;
  readonly label: string;
  readonly taken: number;
  /** `null` : sans limite propre (un tarif sans quota). */
  readonly limit: number | null;
  readonly remaining: number | null;
  readonly tone: FoldMeterTone;
  readonly summary: string;
}

/** À partir de quelle part donnée la jauge passe à l'orange. */
const NEARLY_FULL = 0.9;

/**
 * **Les places** : par séance et par tarif, données (inscriptions et offerts)
 * et restantes. Relues à chaque `revision` : un billet offert ou annulé ailleurs
 * sur la fiche les change.
 */
@Component({
  selector: 'app-fe-event-seats-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldMeterComponent,
  ],
  templateUrl: './event-seats-card.html',
  styleUrl: './event-seats-card.scss',
})
export class EventSeatsCard {
  private readonly api = inject(TicketingService);

  readonly eventId = input.required<string>();
  /** Change quand les billets ont bougé ailleurs sur la fiche. */
  readonly revision = input(0);

  protected readonly state = signal<LoadState>('loading');
  private readonly seats = signal<FolieEventSeatsView | null>(null);

  readonly sessions = computed(() =>
    (this.seats()?.sessions ?? []).map((session) =>
      rowOf(
        session.id,
        startLabel(session.startsAt),
        session.taken,
        session.capacity,
        session.remaining,
      ),
    ),
  );
  readonly ticketTypes = computed(() =>
    (this.seats()?.ticketTypes ?? []).map((type) =>
      rowOf(type.id, type.name.fr, type.taken, type.quota, type.remaining),
    ),
  );

  constructor() {
    effect(() => {
      const id = this.eventId();
      this.revision();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.eventId()): Promise<void> {
    // Une relecture garde la jauge affichée : seul le premier chargement attend.
    if (this.seats() === null) {
      this.state.set('loading');
    }
    try {
      this.seats.set(await this.api.seats(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

export function rowOf(
  id: string,
  label: string,
  taken: number,
  limit: number | null,
  remaining: number | null,
): SeatsRow {
  const summary =
    limit === null
      ? `${taken} données · sans quota propre`
      : `${taken} données sur ${limit} · ${remaining ?? 0} restantes`;
  return { id, label, taken, limit, remaining, tone: toneOf(taken, limit, remaining), summary };
}

function toneOf(taken: number, limit: number | null, remaining: number | null): FoldMeterTone {
  if (limit === null) {
    return 'accent';
  }
  if (remaining === 0) {
    return 'alert';
  }
  return taken >= limit * NEARLY_FULL ? 'warning' : 'accent';
}
