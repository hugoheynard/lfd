import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventGuestsPageView,
  FolieEventGuestTicketView,
  FolieEventGuestView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
  FoldPanelHostService,
  FoldSearchComponent,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';
import {
  CancelTicketPanel,
  type CancelTicketPanelData,
} from '../cancel-ticket-panel/cancel-ticket-panel';
import {
  OfferTicketsPanel,
  type OfferTicketsPanelData,
} from '../offer-tickets-panel/offer-tickets-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** Une page d'inscrits à l'écran : de quoi lire sans faire défiler une salle entière. */
export const GUESTS_PAGE_SIZE = 20;

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Inscrits par page',
  perPage: 'par page',
  nav: 'Pagination des inscrits',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucun inscrit',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/** Une personne attendue, prête à lire. */
export interface GuestRow {
  readonly guest: FolieEventGuestView;
  readonly subtitle: string;
  readonly tickets: readonly TicketRow[];
}

export interface TicketRow {
  readonly ticket: FolieEventGuestTicketView;
  readonly label: string;
  readonly cancellable: boolean;
}

/**
 * **Les inscrits** : les inscriptions et les billets offerts, les plus récents
 * d'abord, avec leurs billets et leur état. Recherche par nom ou e-mail. Avec
 * le droit d'écrire : offrir des billets, annuler un billet ; chacun prévient
 * la fiche (`changed`), pour que les places suivent.
 */
@Component({
  selector: 'app-fe-event-guests-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
    FoldSearchComponent,
  ],
  templateUrl: './event-guests-card.html',
  styleUrl: './event-guests-card.scss',
})
export class EventGuestsCard {
  private readonly api = inject(TicketingService);
  private readonly panels = inject(FoldPanelHostService);

  readonly event = input.required<FolieEventEventView>();
  /** Change quand les billets ont bougé ailleurs sur la fiche. */
  readonly revision = input(0);
  /** Offrir et annuler : le droit d'écrire des inscrits. */
  readonly canWrite = input(false);
  readonly changed = output();

  protected readonly pageSize = GUESTS_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly state = signal<LoadState>('loading');
  readonly search = signal('');
  readonly page = signal(1);
  private readonly result = signal<FolieEventGuestsPageView | null>(null);

  protected readonly total = computed(() => this.result()?.total ?? 0);
  readonly rows = computed((): readonly GuestRow[] =>
    (this.result()?.items ?? []).map((guest) => rowOf(guest, this.canWrite())),
  );
  /** Offrir demande une séance et un tarif. */
  protected readonly canOffer = computed(() => {
    const { sessions, ticketTypes } = this.event();
    return this.canWrite() && sessions.length > 0 && ticketTypes.length > 0;
  });

  constructor() {
    effect(() => {
      const id = this.event().id;
      const query = { q: this.search(), offset: (this.page() - 1) * GUESTS_PAGE_SIZE };
      this.revision();
      untracked(() => void this.load(id, query.q, query.offset));
    });
  }

  async load(
    id = this.event().id,
    q = this.search(),
    offset = (this.page() - 1) * GUESTS_PAGE_SIZE,
  ): Promise<void> {
    if (this.result() === null) {
      this.state.set('loading');
    }
    try {
      this.result.set(await this.api.guests(id, { q, offset, limit: GUESTS_PAGE_SIZE }));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  find(text: string): void {
    this.search.set(text);
    this.page.set(1);
  }

  async offer(): Promise<void> {
    const { closed } = this.panels.open<OfferTicketsPanelData, number>(OfferTicketsPanel, {
      data: { event: this.event() },
    });
    if ((await closed) !== undefined) {
      this.changed.emit();
    }
  }

  async cancel(holder: string, ticket: FolieEventGuestTicketView): Promise<void> {
    const { closed } = this.panels.open<CancelTicketPanelData, true>(CancelTicketPanel, {
      data: { holder, ticket },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }
}

const AT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  dateStyle: 'medium',
});

function rowOf(guest: FolieEventGuestView, canWrite: boolean): GuestRow {
  const when = AT.format(new Date(guest.at));
  const how = guest.kind === 'offer' ? `Offert le ${when}` : `Inscrit le ${when}`;
  return {
    guest,
    subtitle: `${guest.email} · ${how}`,
    tickets: guest.tickets.map((ticket) => ({
      ticket,
      label: `${ticket.code} · ${ticket.ticketTypeName.fr} · ${startLabel(ticket.startsAt)}`,
      cancellable: canWrite && ticket.state === 'valid',
    })),
  };
}
