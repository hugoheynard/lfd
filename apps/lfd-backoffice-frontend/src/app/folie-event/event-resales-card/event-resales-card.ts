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
import type {
  FolieEventResalesPageView,
  FolieEventResaleState,
  FolieEventResaleView,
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
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';

type LoadState = 'loading' | 'error' | 'ready';

export const RESALES_PAGE_SIZE = 20;

const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Reventes par page',
  perPage: 'par page',
  nav: 'Pagination des reventes',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucune revente',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

interface Badge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

const STATES: Readonly<Record<FolieEventResaleState, Badge>> = {
  listed: { label: 'En vente', variant: 'info' },
  sold: { label: 'Vendu', variant: 'success' },
  withdrawn: { label: 'Repris par le vendeur', variant: 'neutral' },
  closed: { label: 'Fini sans vente', variant: 'neutral' },
};
/** Un acheteur le tient : ni le vendeur ni l'équipe ne le reprennent d'ici là. */
const HELD: Badge = { label: 'En cours d’achat', variant: 'warning' };

/** Une revente, prête à lire. */
export interface ResaleRow {
  readonly id: string;
  readonly seller: string;
  readonly subtitle: string;
  readonly badge: Badge;
  readonly terms: string;
  /** Ce que la vente a donné, ou jusqu'à quand un acheteur le tient ; `null` : rien à ajouter. */
  readonly outcome: string | null;
}

/**
 * **Les reventes** d'un événement : qui vend, à quel prix, qui a acheté, et si le
 * vendeur est remboursé. Une lecture : un vendeur en attente se relance dans « À
 * rembourser ». Elle montre des noms et des e-mails : elle demande le droit des
 * inscrits, et le dit quand il manque.
 */
@Component({
  selector: 'app-fe-event-resales-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
  ],
  templateUrl: './event-resales-card.html',
  styleUrl: './event-resales-card.scss',
})
export class EventResalesCard {
  private readonly api = inject(TicketingService);

  readonly eventId = input.required<string>();
  /** Change quand de l'argent a bougé ailleurs sur la page. */
  readonly revision = input(0);
  /** Lire la liste : `folie_event_guests:read`. */
  readonly canRead = input(false);

  protected readonly pageSize = RESALES_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly state = signal<LoadState>('loading');
  readonly page = signal(1);
  private readonly result = signal<FolieEventResalesPageView | null>(null);
  protected readonly total = computed(() => this.result()?.total ?? 0);
  readonly rows = computed((): readonly ResaleRow[] => (this.result()?.items ?? []).map(rowOf));

  constructor() {
    effect(() => {
      const id = this.eventId();
      const page = this.page();
      this.revision();
      if (this.canRead()) {
        untracked(() => void this.load(id, page));
      }
    });
  }

  async load(id = this.eventId(), page = this.page()): Promise<void> {
    if (this.result() === null) {
      this.state.set('loading');
    }
    try {
      const offset = (page - 1) * RESALES_PAGE_SIZE;
      this.result.set(await this.api.resales(id, { offset, limit: RESALES_PAGE_SIZE }));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

function rowOf(resale: FolieEventResaleView): ResaleRow {
  const { id, state, sellerName, sellerEmail, ticketCode, ticketTypeName, heldUntil } = resale;
  return {
    id,
    seller: sellerName,
    subtitle: `${sellerEmail} · Billet ${ticketCode} · ${ticketTypeName.fr} · ${startLabel(resale.startsAt)}`,
    badge: state === 'listed' && heldUntil !== null ? HELD : STATES[state],
    terms: termsOf(resale),
    outcome: outcomeOf(resale),
  };
}

function termsOf({
  price,
  askedCents,
  paidCents,
  feeCents,
  listedAt,
}: FolieEventResaleView): string {
  const at = {
    current: 'au prix du moment',
    paid: 'au prix payé',
    seller: `à ${formatCents(askedCents ?? 0)}`,
  }[price];
  const fee = feeCents === 0 ? '' : `, ${formatCents(feeCents)} de frais`;
  return `Mis en vente le ${startLabel(listedAt)} ${at}${fee}. Payé ${formatCents(paidCents)} par le vendeur.`;
}

function outcomeOf({ sale, heldUntil }: FolieEventResaleView): string | null {
  if (sale !== null) {
    const refund = sale.refunded
      ? `${formatCents(sale.dueCents)} rendus au vendeur, sur sa carte.`
      : `${formatCents(sale.dueCents)} encore dus au vendeur : voyez « À rembourser ».`;
    return `Acheté ${formatCents(sale.soldCents)} par ${sale.buyerName}. ${refund}`;
  }
  return heldUntil === null
    ? null
    : `Un client est en train de l’acheter, au plus tard jusqu’au ${startLabel(heldUntil)}.`;
}
