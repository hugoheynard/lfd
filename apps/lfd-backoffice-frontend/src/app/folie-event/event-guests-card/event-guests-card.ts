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
  FolieEventTicketState,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldCalloutComponent,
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

import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { startLabel } from '../data/labels';
import { PURCHASE_STATE_LABELS, PURCHASE_STATE_VARIANTS } from '../data/refund-labels';
import { TicketingService } from '../data/ticketing.service';
import {
  AttributeTicketPanel,
  type AttributeTicketPanelData,
} from '../attribute-ticket-panel/attribute-ticket-panel';
import {
  CancelTicketPanel,
  type CancelTicketPanelData,
} from '../cancel-ticket-panel/cancel-ticket-panel';
import {
  OfferTicketsPanel,
  type OfferTicketsPanelData,
} from '../offer-tickets-panel/offer-tickets-panel';
import {
  RefundPurchasePanel,
  type RefundPurchasePanelData,
} from '../refund-purchase-panel/refund-purchase-panel';
import { ResendTickets } from '../resend-tickets/resend-tickets';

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

interface Badge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

const TICKET_BADGES: Readonly<Record<FolieEventTicketState, Badge>> = {
  valid: { label: 'Valide', variant: 'success' },
  used: { label: 'Entré', variant: 'info' },
  cancelled: { label: 'Annulé', variant: 'neutral' },
};

/** Annulé parce que donné : le billet de son nouveau porteur est sur la même ligne. */
const GIVEN_BADGE: Badge = { label: 'Donné', variant: 'neutral' };

/** Annulé parce que revendu : la place est à un autre client, sur sa propre ligne. */
const RESOLD_BADGE: Badge = { label: 'Revendu', variant: 'neutral' };

/** Une personne attendue, prête à lire. */
export interface GuestRow {
  readonly guest: FolieEventGuestView;
  readonly subtitle: string;
  /** `null` : rien n'a été payé. */
  readonly purchase: PurchaseRow | null;
  readonly tickets: readonly TicketRow[];
}

export interface PurchaseRow {
  /** `null` : payée, le cas ordinaire, qui ne se signale pas. */
  readonly badge: Badge | null;
  readonly refundable: boolean;
}

export interface TicketRow {
  readonly ticket: FolieEventGuestTicketView;
  readonly label: string;
  readonly badge: Badge;
  /** « Donné à Paul Roy (paul@exemple.fr) » ; `null` : il est à la personne de la ligne. */
  readonly holder: string | null;
  /** « Pour Marie Curie » ; `null` : non attribué. */
  readonly attendee: string | null;
  /** Un billet valide, avec le droit d'écrire : il s'annule et s'attribue. */
  readonly editable: boolean;
}

/**
 * **Les inscrits** : les inscriptions, les achats et les billets offerts, les
 * plus récents d'abord, avec leurs billets et leur état. Recherche par nom ou
 * e-mail. Avec le droit d'écrire : offrir des billets, les renvoyer, dire qui
 * vient avec un billet, l'annuler ; avec celui des remboursements : rembourser
 * une commande. Chacun prévient la fiche
 * (`changed`), pour que les places suivent.
 */
@Component({
  selector: 'app-fe-event-guests-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
    FoldSearchComponent,
    ResendTickets,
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
  /** Rembourser une commande : le droit d'écrire des remboursements. */
  readonly canRefund = input(false);
  readonly changed = output();

  protected readonly pageSize = GUESTS_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly state = signal<LoadState>('loading');
  readonly search = signal('');
  readonly page = signal(1);
  protected readonly downloading = signal(false);
  protected readonly downloadError = signal<string | null>(null);
  private readonly result = signal<FolieEventGuestsPageView | null>(null);

  protected readonly total = computed(() => this.result()?.total ?? 0);
  readonly rows = computed((): readonly GuestRow[] =>
    (this.result()?.items ?? []).map((guest) => rowOf(guest, this.canWrite(), this.canRefund())),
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

  /** Toute la liste, quelle que soit la recherche à l'écran. */
  async download(): Promise<void> {
    if (this.downloading()) {
      return;
    }
    const { id, number } = this.event();
    this.downloading.set(true);
    this.downloadError.set(null);
    try {
      saveBlob(await this.api.guestsFile(id), `inscrits-${number}.csv`);
    } catch (error) {
      this.downloadError.set(
        `La liste n’a pas pu être téléchargée : ${await blobRefusalMessage(error)}`,
      );
    } finally {
      this.downloading.set(false);
    }
  }

  async offer(): Promise<void> {
    const { closed } = this.panels.open<OfferTicketsPanelData, number>(OfferTicketsPanel, {
      data: { event: this.event() },
    });
    if ((await closed) !== undefined) {
      this.changed.emit();
    }
  }

  async refund({ id, name }: FolieEventGuestView): Promise<void> {
    const { closed } = this.panels.open<RefundPurchasePanelData, true>(RefundPurchasePanel, {
      data: { purchaseId: id, buyerName: name },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }

  async attribute(guest: FolieEventGuestView, ticket: FolieEventGuestTicketView): Promise<void> {
    const { closed } = this.panels.open<AttributeTicketPanelData, true>(AttributeTicketPanel, {
      data: { holder: guest.name, ticket },
    });
    // Aucune place ne bouge : seule la liste se relit.
    if ((await closed) === true) {
      await this.load();
    }
  }

  async cancel(guest: FolieEventGuestView, ticket: FolieEventGuestTicketView): Promise<void> {
    const { closed } = this.panels.open<CancelTicketPanelData, true>(CancelTicketPanel, {
      data: { holder: guest.name, ticket, paid: guest.purchase?.state === 'paid' },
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

function rowOf(guest: FolieEventGuestView, canWrite: boolean, canRefund: boolean): GuestRow {
  return {
    guest,
    subtitle: `${guest.email} · ${originOf(guest)} le ${AT.format(new Date(guest.at))}`,
    purchase: purchaseRowOf(guest, canRefund),
    tickets: guest.tickets.map((ticket) => ({
      ticket,
      label: `${ticket.code} · ${ticket.ticketTypeName.fr} · ${startLabel(ticket.startsAt)}`,
      badge: badgeOf(ticket),
      holder:
        ticket.holder === null ? null : `Donné à ${ticket.holder.name} (${ticket.holder.email})`,
      attendee: ticket.attendee === null ? null : `Pour ${ticket.attendee.name}`,
      editable: canWrite && ticket.state === 'valid',
    })),
  };
}

function badgeOf({ given, resold, state }: FolieEventGuestTicketView): Badge {
  if (given) {
    return GIVEN_BADGE;
  }
  return resold ? RESOLD_BADGE : TICKET_BADGES[state];
}

function originOf({ kind, purchase }: FolieEventGuestView): string {
  if (purchase !== null) {
    return `Payé ${formatCents(purchase.totalCents)}`;
  }
  return kind === 'offer' ? 'Offert' : 'Inscrit';
}

function purchaseRowOf({ purchase }: FolieEventGuestView, canRefund: boolean): PurchaseRow | null {
  if (purchase === null) {
    return null;
  }
  const { state } = purchase;
  return {
    badge:
      state === 'paid'
        ? null
        : { label: PURCHASE_STATE_LABELS[state], variant: PURCHASE_STATE_VARIANTS[state] },
    refundable: canRefund && (state === 'paid' || state === 'paid_unfulfilled'),
  };
}
