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
import { Router } from '@angular/router';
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
import { EventDetailsCard } from '../event-details-card/event-details-card';
import { EventSessionsCard } from '../event-sessions-card/event-sessions-card';
import { EventStateCard } from '../event-state-card/event-state-card';
import { EventTicketsCard } from '../event-tickets-card/event-tickets-card';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Un événement** : son état, sa fiche, ses séances, ses tarifs. Chaque carte
 * s'enregistre seule ; l'événement est relu ensuite, et les saisies en cours des
 * autres cartes restent.
 */
@Component({
  selector: 'app-fe-ticketed-event-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EventDetailsCard,
    EventSessionsCard,
    EventStateCard,
    EventTicketsCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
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

  protected readonly state = signal<LoadState>('loading');
  protected readonly event = signal<FolieEventEventView | null>(null);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly choices = signal<ProgrammeChoices>({ venues: [], themes: [] });

  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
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
