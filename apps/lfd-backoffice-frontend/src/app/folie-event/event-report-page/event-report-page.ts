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
import type { FolieEventReportView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { RefundsService } from '../data/refunds.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { InvoiceRefusalsCard } from '../invoice-refusals-card/invoice-refusals-card';
import { ReportMoneyCard } from '../report-money-card/report-money-card';
import { ReportTicketsCard } from '../report-tickets-card/report-tickets-card';

type LoadState = 'loading' | 'error' | 'ready';

/** **Le bilan d'un événement** : ses billets, sa porte, son argent, puis ses factures à reprendre. */
@Component({
  selector: 'app-fe-event-report-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    InvoiceRefusalsCard,
    ReportMoneyCard,
    ReportTicketsCard,
  ],
  templateUrl: './event-report-page.html',
  styleUrl: './event-report-page.scss',
})
export class EventReportPage {
  private readonly events = inject(TicketedEventsService);
  private readonly refunds = inject(RefundsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly eventTitle = signal<string | null>(null);
  protected readonly report = signal<FolieEventReportView | null>(null);

  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly title = computed(() => {
    const event = this.eventTitle();
    return event === null ? 'Bilan' : `Bilan — ${event}`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    try {
      const [event, report] = await Promise.all([this.events.one(id), this.refunds.report(id)]);
      if (id !== this.id()) {
        return;
      }
      this.eventTitle.set(event.title.fr);
      this.report.set(report);
      this.state.set('ready');
    } catch (error) {
      if (id !== this.id()) {
        return;
      }
      this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
      this.state.set('error');
    }
  }

  /** Une commande payée sans place ou une entrée sans billet comptent : le bilan ne les tait pas. */
  protected isEmpty({ tickets, presence, revenue }: FolieEventReportView): boolean {
    return (
      tickets.sold.issued + tickets.offered.issued + tickets.free.issued === 0 &&
      revenue.paidPurchases === 0 &&
      presence.attended === 0 &&
      presence.exits === 0
    );
  }
}
