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
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { FunnelCard } from '../funnel-card/funnel-card';
import { PriceHistoryCard } from '../price-history-card/price-history-card';
import { PromoCodesCard } from '../promo-codes-card/promo-codes-card';
import { PublicationGapsCard } from '../publication-gaps-card/publication-gaps-card';
import { RevenueSimulationCard } from '../revenue-simulation-card/revenue-simulation-card';
import { SalePaymentCard } from '../sale-payment-card/sale-payment-card';
import { SalePricesCard } from '../sale-prices-card/sale-prices-card';
import { SalesCurveCard } from '../sales-curve-card/sales-curve-card';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **La vente d'un événement** : ce qui manque pour publier, l'encaissement, les
 * prix, les codes promo, le parcours des acheteurs et la recette si tout se vend. L'encaissement et les prix portent la
 * même version d'événement : après un enregistrement, l'autre attend la
 * relecture, et garde sa saisie.
 */
@Component({
  selector: 'app-fe-event-sale-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FunnelCard,
    PriceHistoryCard,
    PromoCodesCard,
    PublicationGapsCard,
    RevenueSimulationCard,
    RouterLink,
    SalePaymentCard,
    SalePricesCard,
    SalesCurveCard,
  ],
  templateUrl: './event-sale-page.html',
  styleUrl: './event-sale-page.scss',
})
export class EventSalePage {
  private readonly api = inject(TicketedEventsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly event = signal<FolieEventEventView | null>(null);
  /** L'événement affiché est dépassé par un enregistrement, et pas encore relu. */
  protected readonly stale = signal(false);
  protected readonly rereadError = signal<string | null>(null);
  /** Monte après chaque enregistrement : ce qui se calcule au serveur se relit. */
  protected readonly revision = signal(0);

  readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  readonly canReadGuests = computed(() => this.permissions.can('folie_event_guests:read'));
  protected readonly title = computed(() => {
    const event = this.event();
    return event === null ? 'Vente' : `Vente — ${event.title.fr}`;
  });
  protected readonly editable = computed(() => {
    const status = this.event()?.status;
    return this.canWrite() && (status === 'draft' || status === 'published' || status === 'paused');
  });
  /** Une date en brouillon qui suit encore son rendez-vous : le premier enregistrement l'en détache. */
  protected readonly leavesRecurring = computed(
    () =>
      this.editable() &&
      this.event()?.status === 'draft' &&
      this.event()?.origin?.handEdited === false,
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    this.event.set(null);
    this.stale.set(false);
    this.rereadError.set(null);
    try {
      const event = await this.api.one(id);
      if (id === this.id()) {
        this.event.set(event);
        this.state.set('ready');
      }
    } catch (error) {
      if (id === this.id()) {
        this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
        this.state.set('error');
      }
    }
  }

  /** Un réglage est enregistré : rien d'autre ne part avant la relecture. */
  async refresh(): Promise<void> {
    const id = this.id();
    this.stale.set(true);
    this.rereadError.set(null);
    this.revision.update((count) => count + 1);
    try {
      const event = await this.api.one(id);
      if (id === this.id()) {
        this.event.set(event);
        this.stale.set(false);
      }
    } catch (error) {
      if (id === this.id()) {
        this.rereadError.set(httpErrorMessage(error, 'le serveur n’a pas répondu.'));
      }
    }
  }
}
