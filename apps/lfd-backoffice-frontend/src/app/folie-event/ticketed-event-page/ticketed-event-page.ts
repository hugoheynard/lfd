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
import { Router, RouterLink } from '@angular/router';
import type { FolieEventCompanyView, FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { companyName, companyOptions } from '../data/labels';
import { type ProgrammeChoices, ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventCopyPanel, type EventCopyPanelData } from '../event-copy-panel/event-copy-panel';
import { EventAfterSaleCard } from '../event-after-sale-card/event-after-sale-card';
import { EventDetailsCard } from '../event-details-card/event-details-card';
import { EventDoorCard } from '../event-door-card/event-door-card';
import { EventGuestsCard } from '../event-guests-card/event-guests-card';
import { EventOfferLinksCard } from '../event-offer-links-card/event-offer-links-card';
import { EventOffersCard } from '../event-offers-card/event-offers-card';
import { EventResaleCard } from '../event-resale-card/event-resale-card';
import { EventSeatsCard } from '../event-seats-card/event-seats-card';
import { EventSeatingCard } from '../event-seating-card/event-seating-card';
import { EventMessagesCard } from '../event-messages-card/event-messages-card';
import { EventPartnersCard } from '../event-partners-card/event-partners-card';
import { EventSessionsCard } from '../event-sessions-card/event-sessions-card';
import { EventSpacesCard } from '../event-spaces-card/event-spaces-card';
import { EventStateCard } from '../event-state-card/event-state-card';
import { EventTicketsCard } from '../event-tickets-card/event-tickets-card';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Un événement** : son état, sa fiche, ses séances, ses tarifs, puis la
 * billetterie — les places, les offerts, les inscrits. Chaque carte
 * s'enregistre seule ; l'événement est relu ensuite, et les saisies en cours des
 * autres cartes restent.
 */
@Component({
  selector: 'app-fe-ticketed-event-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EventAfterSaleCard,
    EventResaleCard,
    EventDetailsCard,
    EventDoorCard,
    EventGuestsCard,
    EventOfferLinksCard,
    EventOffersCard,
    EventSeatingCard,
    EventSeatsCard,
    EventMessagesCard,
    EventPartnersCard,
    EventSessionsCard,
    EventSpacesCard,
    EventStateCard,
    EventTicketsCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './ticketed-event-page.html',
  styleUrl: './ticketed-event-page.scss',
})
export class TicketedEventPage {
  private readonly api = inject(TicketedEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();
  /** `?semaine=` : la semaine d'où l'on vient, que ses autres pages gardent aussi. */
  readonly semaine = input<string>();
  /** `?vue=` : ce qu'on y regardait, au téléphone. */
  readonly vue = input<string>();
  /** `?onglet=`, `?cherche=`, `?recurrent=` et `?societe=` : ce que la liste montrait. */
  readonly onglet = input<string>();
  readonly cherche = input<string>();
  readonly recurrent = input<string>();
  readonly societe = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly event = signal<FolieEventEventView | null>(null);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly choices = signal<ProgrammeChoices>({ venues: [], themes: [] });

  protected readonly back = computed(() => {
    const semaine = this.semaine();
    return semaine === undefined
      ? {
          label: 'Événements',
          link: '/folie-event/evenements',
          queryParams: {
            onglet: this.onglet(),
            cherche: this.cherche(),
            recurrent: this.recurrent(),
            societe: this.societe(),
          },
        }
      : { label: 'La semaine', link: '/folie-event', queryParams: { semaine, vue: this.vue() } };
  });

  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canReadGuests = computed(() =>
    this.permissions.can('folie_event_guests:read'),
  );
  protected readonly canWriteGuests = computed(() =>
    this.permissions.can('folie_event_guests:write'),
  );
  protected readonly canReadRefunds = computed(() =>
    this.permissions.can('folie_event_refunds:read'),
  );
  protected readonly canRefund = computed(() => this.permissions.can('folie_event_refunds:write'));
  protected readonly canReadMessages = computed(() =>
    this.permissions.can('folie_event_messages:read'),
  );
  protected readonly canWriteMessages = computed(() =>
    this.permissions.can('folie_event_messages:write'),
  );
  protected readonly canReadDoor = computed(() => this.permissions.can('folie_event_door:read'));
  protected readonly canWriteDoor = computed(() => this.permissions.can('folie_event_door:write'));
  protected readonly canReadSeating = computed(() => this.permissions.can('seating_plans:read'));
  /** Monte quand un billet est offert ou annulé : les cartes de la billetterie se relisent. */
  protected readonly ticketing = signal(0);
  protected readonly canCopy = computed(
    () => this.canWrite() && companyOptions(this.companies()).length > 0,
  );
  /** Les textes et les tarifs changent encore une fois en ligne. */
  protected readonly editable = computed(() => {
    const status = this.event()?.status;
    return this.canWrite() && (status === 'draft' || status === 'published' || status === 'paused');
  });
  /** Le lieu et les séances, en brouillon seulement. */
  protected readonly draftEditable = computed(
    () => this.canWrite() && this.event()?.status === 'draft',
  );
  /** L'objet ne change qu'avec l'événement : la carte des espaces ne se relit pas pour rien. */
  protected readonly spaceHolder = computed(() => ({ type: 'events' as const, id: this.id() }));
  /** Une séance se reporte la vente fermée : l'événement suspendu. */
  protected readonly reschedulable = computed(
    () => this.canWrite() && this.event()?.status === 'paused',
  );
  protected readonly company = computed(() =>
    companyName(this.companies(), this.event()?.legalEntityId ?? ''),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    try {
      const [event, companies] = await Promise.all([this.api.one(id), this.programme.companies()]);
      this.choices.set(await this.programme.choicesOf(event.legalEntityId));
      this.companies.set(companies);
      this.event.set(event);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Une carte a enregistré, ou a été refusée : la version affichée doit suivre. */
  async refresh(): Promise<void> {
    try {
      this.event.set(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'L’événement n’a pas pu être relu : rechargez la page.');
    }
  }

  /** Un billet offert, annulé ou remboursé : les places et le bilan changent. */
  ticketsMoved(): void {
    this.ticketing.update((count) => count + 1);
  }

  async copy(event: FolieEventEventView): Promise<void> {
    const { closed } = this.panels.open<EventCopyPanelData, string>(EventCopyPanel, {
      data: { event, companies: this.companies() },
    });
    const id = await closed;
    if (id !== undefined) {
      await this.router.navigate(['/folie-event/evenements', id]);
    }
  }
}
