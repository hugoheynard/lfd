import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventSupplierView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { SUPPLIER_KIND_LABELS } from '../event-format';
import {
  EventSupplierPanel,
  type EventSupplierPanelData,
} from '../event-supplier-panel/event-supplier-panel';
import { EventSuppliersService } from '../event-suppliers.service';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<EventSupplierView>[] = [
  { key: 'name', label: 'Nom', value: (row) => row.name },
  { key: 'kind', label: 'Nature', value: (row) => SUPPLIER_KIND_LABELS[row.kind] },
  { key: 'account', label: 'Compte maison', value: accountLabel },
  {
    key: 'state',
    label: 'État',
    value: (row) => (row.archivedAt === null ? 'En activité' : 'Archivé'),
  },
];
const ACTIONS: FoldTableColumn<EventSupplierView> = { key: 'actions', label: 'Actions' };

function accountLabel({ kind, account }: EventSupplierView): string {
  if (kind === 'external') {
    return 'Sans objet';
  }
  return account === null
    ? 'À choisir avant la première commande'
    : `${account.companyName}, ${account.buyerName}`;
}

/**
 * **Les fournisseurs des événements**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 3.2) : l'atelier et
 * les autres entités. Rien ne s'efface : un fournisseur s'archive et se rétablit.
 */
@Component({
  selector: 'app-event-suppliers-page',
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './event-suppliers-page.html',
  styleUrl: './event-suppliers-page.scss',
})
export class EventSuppliersPage {
  private readonly api = inject(EventSuppliersService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly state = signal<LoadState>('loading');
  protected readonly suppliers = signal<readonly EventSupplierView[]>([]);
  /** Le fournisseur en cours d'archivage ou de rétablissement. */
  protected readonly pending = signal<string | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('events:write'));
  protected readonly columns = computed(() => (this.canWrite() ? [...COLUMNS, ACTIONS] : COLUMNS));
  protected readonly rowKey = (row: EventSupplierView): string => row.id;

  private readonly workshop = computed(() =>
    this.suppliers().find(({ kind, archivedAt }) => kind === 'workshop' && archivedAt === null),
  );
  protected readonly accountMissing = computed(() => this.workshop()?.account === null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.suppliers.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async edit(supplier: EventSupplierView | null): Promise<void> {
    const data = { supplier, hasWorkshop: this.workshop() !== undefined };
    const saved = await this.panels.open<EventSupplierPanelData, boolean>(EventSupplierPanel, {
      data,
    }).closed;
    if (saved === true) {
      this.notify.success('Fournisseur enregistré.');
      await this.refresh();
    }
  }

  protected archive(supplier: EventSupplierView): Promise<void> {
    return this.apply(supplier, () => this.api.archive(supplier.id), 'Fournisseur archivé.');
  }

  protected restore(supplier: EventSupplierView): Promise<void> {
    return this.apply(supplier, () => this.api.restore(supplier.id), 'Fournisseur rétabli.');
  }

  private async apply(
    supplier: EventSupplierView,
    send: () => Promise<void>,
    done: string,
  ): Promise<void> {
    if (this.pending() !== null) {
      return;
    }
    this.pending.set(supplier.id);
    try {
      await send();
      this.notify.success(done);
      await this.refresh();
    } catch (error) {
      this.notify.refused(error, 'Le fournisseur n’a pas pu être modifié.');
    } finally {
      this.pending.set(null);
    }
  }

  /** Relit sans repasser par le chargement : la table reste à l'écran. */
  private async refresh(): Promise<void> {
    try {
      this.suppliers.set(await this.api.list());
    } catch (error) {
      this.notify.error(error, 'Les fournisseurs n’ont pas pu être relus.');
    }
  }
}
