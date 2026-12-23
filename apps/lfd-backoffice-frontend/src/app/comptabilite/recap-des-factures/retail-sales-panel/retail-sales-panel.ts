import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  RetailSaleRetryView,
  RetailSalesStateView,
  UnrecordedRetailSaleView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { RetailSalesService } from '../../retail-sales.service';
import { RetailSalesStart } from './retail-sales-start/retail-sales-start';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'order', label: 'Commande' },
  { key: 'message', label: 'Pourquoi, et que faire' },
];
const RETRY_COLUMN: FoldTableColumn = { key: 'retry', label: 'Geste' };

/**
 * **Les ventes aux particuliers** : depuis quand chaque société les enregistre,
 * et celles qui n'ont pas pu l'être. La page ne le monte qu'avec
 * `b2b_accounting:read`, le droit de sa lecture.
 */
@Component({
  selector: 'app-retail-sales-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    RetailSalesStart,
  ],
  templateUrl: './retail-sales-panel.html',
  styleUrl: './retail-sales-panel.scss',
})
export class RetailSalesPanel {
  /** Ce qui reste à exporter a pu changer : la barre d'export se relit. */
  readonly changed = output();

  private readonly api = inject(RetailSalesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly state = signal<RetailSalesStateView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  /** La commande dont on réessaie la vente. */
  protected readonly retrying = signal<string | null>(null);

  protected readonly canSetStart = computed(() => this.permissions.can('company_finance:write'));
  protected readonly canRetry = computed(() => this.permissions.can('b2b_accounting:write'));
  protected readonly entities = computed(() => this.state()?.entities ?? []);
  protected readonly unrecorded = computed(() => this.state()?.unrecorded ?? []);
  protected readonly shown = computed(
    () => this.entities().length > 0 || this.unrecorded().length > 0 || this.loadError() !== null,
  );
  protected readonly columns = computed(() =>
    this.canRetry() ? [...COLUMNS, RETRY_COLUMN] : COLUMNS,
  );
  protected readonly rowKey = (row: UnrecordedRetailSaleView): string => row.orderId;

  constructor() {
    void this.load();
  }

  /** Relit l'état ; un échec garde ce qui est à l'écran et le dit. */
  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.state.set(await this.api.state());
    } catch (error) {
      this.loadError.set(
        httpErrorMessage(error, 'Les ventes aux particuliers n’ont pas pu être lues.'),
      );
    }
  }

  protected async startChanged(): Promise<void> {
    this.changed.emit();
    await this.load();
  }

  protected async retry(row: UnrecordedRetailSaleView): Promise<void> {
    this.retrying.set(row.orderId);
    try {
      const result = await sentOnce(this.intents, `retry:${row.orderId}`, (key) =>
        this.api.retry(row.orderId, key),
      );
      this.announce(row.orderNumber, result);
      await this.load();
    } catch (error) {
      this.notify.error(error, `La vente ${row.orderNumber} n’a pas pu être réessayée.`);
    } finally {
      this.retrying.set(null);
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : cette méthode rend la ligne typée.
  protected of(row: UnrecordedRetailSaleView): UnrecordedRetailSaleView {
    return row;
  }

  private announce(orderNumber: string, { outcome, message }: RetailSaleRetryView): void {
    const detail = message === null ? '' : ` ${message}`;
    switch (outcome) {
      case 'recorded':
        this.notify.success(`${orderNumber} : vente enregistrée.`);
        this.changed.emit();
        return;
      case 'up_to_date':
        this.notify.success(`${orderNumber} : vente à jour.`);
        this.changed.emit();
        return;
      case 'waiting':
        this.notify.info(`${orderNumber} : pas encore de vente.${detail}`);
        return;
      case 'not_a_sale':
        this.notify.info(`${orderNumber} : rien à enregistrer.${detail}`);
        return;
      case 'unrecorded':
        this.notify.info(`${orderNumber} : toujours à reprendre.${detail}`);
    }
  }
}
