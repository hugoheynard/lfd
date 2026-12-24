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
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { type EventSection, openingSection, sectionsOf } from '../data/event-sections';
import { companyName, companyOptions } from '../data/labels';
import { MinuteClock } from '../data/minute-clock';
import { type ProgrammeChoices, ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventBand } from '../event-band/event-band';
import { EventCopyPanel, type EventCopyPanelData } from '../event-copy-panel/event-copy-panel';
import { EventAfterSaleCard } from '../event-after-sale-card/event-after-sale-card';
import { EventDetailsCard } from '../event-details-card/event-details-card';
import { EventDoorCard } from '../event-door-card/event-door-card';
import { EventGuestsCard } from '../event-guests-card/event-guests-card';
import { EventOfferLinksCard } from '../event-offer-links-card/event-offer-links-card';
import { EventOffersCard } from '../event-offers-card/event-offers-card';
import { EventResaleCard } from '../event-resale-card/event-resale-card';
import { EventSeatingNeedCard } from '../event-seating-need-card/event-seating-need-card';
import { EventSeatsCard } from '../event-seats-card/event-seats-card';
import { EventSeatingCard } from '../event-seating-card/event-seating-card';
import { EventLateSalesCard } from '../event-late-sales-card/event-late-sales-card';
import { EventMessagesCard } from '../event-messages-card/event-messages-card';
import { EventPartnersCard } from '../event-partners-card/event-partners-card';
import { EventSessionsCard } from '../event-sessions-card/event-sessions-card';
import { EventSpacesCard } from '../event-spaces-card/event-spaces-card';
import { EventStateCard } from '../event-state-card/event-state-card';
import { EventVenueField } from '../event-venue-field/event-venue-field';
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
    EventLateSalesCard,
    EventMessagesCard,
    EventPartnersCard,
    EventSessionsCard,
    EventSpacesCard,
    EventBand,
    EventStateCard,
    EventSeatingNeedCard,
    EventTicketsCard,
    EventVenueField,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    RouterLink,
  ],
  providers: [MinuteClock],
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
  /** `?volet=` : l'onglet ouvert ; absent, celui du moment. */
  readonly volet = input<string>();

  protected readonly now = inject(MinuteClock).now;
  protected readonly narrow = narrowViewport();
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

  protected readonly sections = computed(() => {
    const event = this.event();
    return event === null
      ? []
      : sectionsOf(event, {
          // Le quota d'offerts, les messages et les remboursements y sont aussi.
          guests:
            this.canReadGuests() ||
            this.canWrite() ||
            this.canReadMessages() ||
            this.canReadRefunds(),
          seating: this.canReadSeating(),
          door: this.canReadDoor(),
        });
  });
  /** Choisi à l'ouverture : publier, ou voir minuit passer, ne change pas d'onglet sous les yeux. */
  private readonly opening = signal<EventSection>('organisation');
  protected readonly section = computed<EventSection>(() => {
    const has = (key: string | undefined) =>
      this.sections().find((section) => section.key === key)?.key;
    return has(this.volet()) ?? has(this.opening()) ?? 'organisation';
  });
  protected readonly opened = signal<ReadonlySet<EventSection>>(new Set());

  constructor() {
    effect(() => {
      if (this.event() !== null) {
        const section = this.section();
        this.opened.update((held) => (held.has(section) ? held : new Set([...held, section])));
      }
    });
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async show(volet: EventSection): Promise<void> {
    await this.router.navigate(['/folie-event/evenements', this.id()], {
      queryParams: { volet },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    this.opened.set(new Set());
    try {
      const [event, companies] = await Promise.all([this.api.one(id), this.programme.companies()]);
      this.choices.set(await this.programme.choicesOf(event.legalEntityId));
      this.companies.set(companies);
      this.event.set(event);
      this.opening.set(openingSection(event, this.sections(), untracked(this.now)));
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
