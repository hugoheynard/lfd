import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  EventContactView,
  EventKind,
  EventOrderTermsView,
  EventQuoteView,
  ManualQuoteState,
  ManualQuoteSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { QUOTE_STATE_LABELS } from '../../finance/manual-invoicing/manual-quote-format';
import { ManualQuotesService } from '../../finance/manual-invoicing/manual-quotes.service';
import { NotifyService } from '../../notify.service';
import { depositLabel, takesDeposit } from '../event-deposit';
import { EVENT_SETTLEMENT_LABELS } from '../event-order-terms';
import { billedOutside } from '../event-steps';
import { EventsService } from '../events.service';

/** Ce qu'il reste à faire, selon ce que la comptabilité dit du devis. */
const NEXT_GESTURE: Readonly<Record<ManualQuoteState, string>> = {
  draft: 'Le devis est un brouillon : complétez-le, puis envoyez-le depuis sa page.',
  sent: 'Le devis est envoyé. Quand le client l’accepte, facturez-le depuis sa page.',
  invoiced: 'Le devis est facturé : une seule facture couvre l’événement.',
  declined: 'Le client a refusé ce devis : dupliquez-le depuis sa page, puis rattachez le nouveau.',
  expired: 'Ce devis a expiré : dupliquez-le depuis sa page, puis rattachez le nouveau.',
};

/** Un devis refusé ou expiré ne sert plus à rien ici. */
const ATTACHABLE: ReadonlySet<ManualQuoteState> = new Set(['draft', 'sent', 'invoiced']);

/**
 * **Le devis et la facture d'un événement** (`les-evenements.md`, § 9) : un
 * devis libre de la comptabilité, qui couvre toutes les commandes et devient une
 * seule facture. L'écran le crée, le rattache et dit où il en est ; il se
 * modifie, s'envoie et se facture depuis sa propre page, sous le droit
 * « Factures libres ».
 */
@Component({
  selector: 'app-event-quote-card',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    RouterLink,
  ],
  templateUrl: './event-quote-card.html',
  styleUrl: './event-quote-card.scss',
})
export class EventQuoteCard {
  private readonly api = inject(EventsService);
  private readonly quotesApi = inject(ManualQuotesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  readonly eventId = input.required<string>();
  readonly kind = input.required<EventKind | null>();
  readonly terms = input.required<EventOrderTermsView | null>();
  /** Le client sans compte ; seul, il est facturé hors de l'application. */
  readonly contact = input<EventContactView | null>(null);
  readonly quote = input.required<EventQuoteView | null>();
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Le devis a été rattaché ou détaché : la page relit l'événement. */
  readonly changed = output<void>();

  protected readonly internal = computed(
    () => this.kind() === 'internal' || this.terms()?.settlement === 'in_house',
  );
  protected readonly outside = computed(() =>
    billedOutside({ orderTerms: this.terms(), contact: this.contact() }),
  );
  protected readonly canRead = computed(() => this.permissions.can('manual_invoices:read'));
  protected readonly canCreate = computed(
    () =>
      this.canWrite() &&
      this.permissions.can('manual_invoices:write') &&
      this.permissions.can('company_finance:read'),
  );
  protected readonly settlement = computed(() => {
    const terms = this.terms();
    return terms === null ? '' : EVENT_SETTLEMENT_LABELS[terms.settlement];
  });
  protected readonly deposit = computed(() => {
    const terms = this.terms();
    return terms !== null && takesDeposit(terms.settlement) ? depositLabel(terms.deposit) : null;
  });
  protected readonly stateLabels = QUOTE_STATE_LABELS;
  protected readonly nextGesture = NEXT_GESTURE;

  private readonly candidates = signal<readonly ManualQuoteSummaryView[]>([]);
  protected readonly options = computed(() =>
    this.candidates().map((quote) => ({
      value: quote.id,
      label: `${quote.number} · ${QUOTE_STATE_LABELS[quote.state]}`,
    })),
  );
  protected readonly chosen = signal<string | null>(null);
  protected readonly saving = signal(false);

  constructor() {
    effect(() => {
      const companyId = this.terms()?.companyId ?? null;
      const wanted = this.quote() === null && !this.internal() && this.canWrite() && this.canRead();
      untracked(() => {
        this.candidates.set([]);
        this.chosen.set(null);
        if (companyId !== null && wanted) void this.loadCandidates(companyId);
      });
    });
  }

  protected async attach(): Promise<void> {
    const quoteId = this.chosen();
    if (quoteId !== null) {
      await this.set(quoteId, 'Devis rattaché.');
    }
  }

  protected detach(): Promise<void> {
    return this.set(null, 'Devis détaché.');
  }

  private async set(quoteId: string | null, done: string): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      await this.api.setQuote(this.eventId(), quoteId);
      this.notify.success(done);
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'Le devis de l’événement n’a pas pu être changé.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Les devis déjà faits pour ce client. Une panne ne coûte que cette liste : créer reste possible. */
  private async loadCandidates(companyId: string): Promise<void> {
    try {
      const { quotes } = await this.quotesApi.list({});
      if (this.terms()?.companyId === companyId) {
        this.candidates.set(
          quotes.filter((quote) => quote.buyerId === companyId && ATTACHABLE.has(quote.state)),
        );
      }
    } catch (error) {
      this.notify.error(error, 'Les devis de ce client n’ont pas pu être lus.');
    }
  }
}
