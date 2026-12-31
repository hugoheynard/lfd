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
import { RouterLink } from '@angular/router';
import type { FolieEventEventView, FolieEventSeatsView } from '@lfd/backoffice-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  type FoldBadgeVariant,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldMeterComponent,
} from 'fold-ng';

import type { CardSession } from '../data/card-session';
import { DoorScan } from '../data/door-scan';
import { dayOf, leadingSession } from '../data/event-list';
import { originLinkOf } from '../data/event-origin';
import { countdownLabel, whenLabel } from '../data/headliner';
import { STATUS_LABELS, STATUS_VARIANTS } from '../data/labels';
import { RecurringEventsService } from '../data/recurring-events.service';
import { isFull, isOver } from '../data/session-sale';
import { TicketingService } from '../data/ticketing.service';

/**
 * **La tête de la fiche** : le titre de la page, l'affiche, quand et où, le remplissage et
 * l'état. On y projette le retour (`bandBack`) et les gestes.
 */
@Component({
  selector: 'app-fe-event-band',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldMeterComponent,
    RouterLink,
    MediaWidthPipe,
  ],
  providers: [DoorScan],
  templateUrl: './event-band.html',
  styleUrl: './event-band.scss',
})
export class EventBand {
  private readonly ticketing = inject(TicketingService);
  private readonly recurring = inject(RecurringEventsService);
  protected readonly scan = inject(DoorScan);

  readonly event = input.required<FolieEventEventView>();
  /** Le nom de la société qui vend. */
  readonly company = input.required<string>();
  /** Change quand les billets ont bougé ailleurs sur la fiche. */
  readonly revision = input(0);
  /** En millisecondes. */
  readonly now = input.required<number>();

  /** `null` : pas encore lues, ou illisibles — l'onglet « Billetterie » dit l'échec. */
  private readonly seats = signal<FolieEventSeatsView | null>(null);
  /** `null` : pas encore lu, ou illisible ; le repère se passe de son nom. */
  protected readonly recurringTitle = signal<string | null>(null);
  private readonly recurringId = computed(() => this.event().origin?.recurringEventId ?? null);
  protected readonly origin = computed(() => originLinkOf(this.event(), this.now()));
  private readonly today = computed(() => dayOf(new Date(this.now()).toISOString()));
  private readonly leading = computed(() => leadingSession(this.event(), this.now()));

  protected readonly when = computed(() => {
    const session = this.leading();
    return session === null ? 'Sans séance' : whenLabel(session, this.today());
  });
  protected readonly more = computed(() => {
    const others = this.event().sessions.length - 1;
    return others > 0
      ? `et ${others} autre${others > 1 ? 's' : ''} séance${others > 1 ? 's' : ''}`
      : '';
  });
  private readonly alive = computed(() => {
    const { status } = this.event();
    return status === 'published' || status === 'paused';
  });
  protected readonly countdown = computed(() => {
    const session = this.leading();
    return session === null || !this.alive() ? null : countdownLabel(session, this.now());
  });

  /** Toutes les séances ensemble. */
  protected readonly filling = computed(() => {
    const seats = this.seats();
    if (seats === null || !this.alive()) {
      return null;
    }
    const taken = seats.sessions.reduce((sum, session) => sum + session.taken, 0);
    const capacity = seats.sessions.reduce((sum, session) => sum + session.capacity, 0);
    return capacity === 0 ? null : { taken, capacity, label: `${taken} / ${capacity} places` };
  });
  protected readonly full = computed(() => {
    const filling = this.filling();
    return (
      this.alive() &&
      (this.event().soldOut || (filling !== null && isFull({ ...filling, soldOut: false })))
    );
  });
  protected readonly badges = computed<
    readonly { readonly label: string; readonly variant: FoldBadgeVariant }[]
  >(() => {
    const { status, sessions, featured } = this.event();
    const over = sessions.length > 0 && sessions.every((session) => isOver(session, this.now()));
    return [
      { label: STATUS_LABELS[status], variant: STATUS_VARIANTS[status] },
      ...(over ? [{ label: 'Terminé', variant: 'neutral' as const }] : []),
      ...(this.full() ? [{ label: 'Complet', variant: 'warning' as const }] : []),
      ...(featured ? [{ label: 'Mis en avant', variant: 'info' as const }] : []),
    ];
  });

  /** La soirée du jour, telle que « Scanner » la demande. */
  protected readonly scannable = computed<CardSession | null>(() => {
    const session = this.leading();
    if (session === null) {
      return null;
    }
    const { id: eventId, title, posterUrl, status, venue, soldOut, sellsAfterStart } = this.event();
    const { id: sessionId, startsAt, endsAt, capacity } = session;
    const card: CardSession = {
      sessionId,
      eventId,
      title: title.fr,
      posterUrl,
      status,
      day: dayOf(startsAt),
      startsAt,
      endsAt,
      venueName: venue?.name ?? null,
      spaces: [],
      soldOut,
      sellsAfterStart,
      capacity,
      taken: this.seats()?.sessions.find(({ id }) => id === sessionId)?.taken ?? 0,
    };
    return this.scan.possible(card, this.today(), this.now()) ? card : null;
  });

  constructor() {
    effect(() => {
      const { id } = this.event();
      this.revision();
      untracked(() => void this.read(id));
    });
    effect(() => {
      const id = this.recurringId();
      untracked(() => void this.name(id));
    });
  }

  private async name(recurringId: string | null): Promise<void> {
    this.recurringTitle.set(null);
    if (recurringId === null) {
      return;
    }
    try {
      const { title } = await this.recurring.one(recurringId);
      if (recurringId === this.recurringId()) {
        this.recurringTitle.set(title.fr);
      }
    } catch {
      // Le repère dit déjà l'essentiel, et son lien mène à l'événement récurrent.
    }
  }

  private async read(id: string): Promise<void> {
    try {
      const seats = await this.ticketing.seats(id);
      if (id === this.event().id) {
        this.seats.set(seats);
      }
    } catch {
      this.seats.set(null);
    }
  }
}
