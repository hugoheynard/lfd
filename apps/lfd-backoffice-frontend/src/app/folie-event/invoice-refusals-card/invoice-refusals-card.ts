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
import type { FolieEventInvoiceRefusalView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { RefundsService } from '../data/refunds.service';

const COLUMNS: readonly FoldTableColumn<FolieEventInvoiceRefusalView>[] = [
  { key: 'buyer', label: 'Acheteur', value: (row) => row.buyerName },
  { key: 'amount', label: 'Montant', numeric: true, value: (row) => formatCents(row.totalCents) },
  { key: 'reasons', label: 'Ce qui manque' },
  { key: 'attempts', label: 'Essais', numeric: true, value: (row) => row.attempts },
  { key: 'refused', label: 'Dernier refus', value: (row) => startLabel(row.refusedAt) },
];
const RETRY_COLUMN: FoldTableColumn<FolieEventInvoiceRefusalView> = {
  key: 'retry',
  label: 'Reprendre',
};

/**
 * **Factures à reprendre** : les commandes payées dont la facture a été refusée.
 * Sans aucune, la carte n'existe pas ; seul un échec de lecture se montre alors.
 *
 * La réponse du serveur ne suffit pas à dire « émise » : la liste est relue
 * après chaque reprise, et seule une commande qui en est sortie est facturée.
 */
@Component({
  selector: 'app-fe-invoice-refusals-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './invoice-refusals-card.html',
  styleUrl: './invoice-refusals-card.scss',
})
export class InvoiceRefusalsCard {
  private readonly api = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  private readonly gesture = new Gesture();

  readonly eventId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly refusals = signal<readonly FolieEventInvoiceRefusalView[]>([]);
  protected readonly unreadable = signal(false);
  /** La commande qu'on reprend, relecture comprise. */
  protected readonly retrying = signal<string | null>(null);
  /** Ce que la dernière reprise a donné, si ce n'est pas une facture. */
  protected readonly outcome = signal<string | null>(null);

  protected readonly columns = computed(() =>
    this.canWrite() ? [...COLUMNS, RETRY_COLUMN] : COLUMNS,
  );
  protected readonly rowKey = (row: FolieEventInvoiceRefusalView): string => row.purchaseId;

  constructor() {
    effect(() => {
      const id = this.eventId();
      untracked(() => {
        this.refusals.set([]);
        this.outcome.set(null);
        void this.load(id);
      });
    });
  }

  /** `true` si la liste montrée est celle du serveur. */
  async load(id = this.eventId()): Promise<boolean> {
    try {
      const refusals = await this.api.invoiceRefusals(id);
      if (id !== this.eventId()) {
        return false;
      }
      this.refusals.set(refusals);
      this.unreadable.set(false);
      return true;
    } catch {
      if (id === this.eventId()) {
        this.unreadable.set(true);
      }
      return false;
    }
  }

  async retry({ purchaseId, buyerName }: FolieEventInvoiceRefusalView): Promise<void> {
    if (!this.canWrite() || this.retrying() !== null) {
      return;
    }
    const eventId = this.eventId();
    this.retrying.set(purchaseId);
    this.outcome.set(null);
    try {
      const accepted = await this.gesture.run(
        'La facture n’a pas pu être reprise : réessayez.',
        () => this.api.retryInvoice(purchaseId),
      );
      const read = await this.load(eventId);
      if (eventId !== this.eventId()) {
        return;
      }
      if (!accepted) {
        this.outcome.set(`${buyerName} : ${this.gesture.refusal() ?? ''}`);
        return;
      }
      if (!read) {
        // `unreadable` le dit : on ne sait pas encore si la facture est partie.
        return;
      }
      const held = this.refusals().find((row) => row.purchaseId === purchaseId);
      if (held === undefined) {
        this.notify.success(`Facture émise pour ${buyerName}.`);
      } else {
        this.outcome.set(`${buyerName} : la facture est encore refusée. ${held.reasons.join(' ')}`);
      }
    } finally {
      this.retrying.set(null);
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui l'est.
  protected of(row: FolieEventInvoiceRefusalView): FolieEventInvoiceRefusalView {
    return row;
  }
}
