import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopStockBinView, FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { StockLocationsService } from '../data/stock-locations.service';
import { LOCATION_KIND_LABELS } from '../data/stock-places';

type LoadState = 'loading' | 'error' | 'ready';

const BIN_COLUMNS: readonly FoldTableColumn<FolieShopStockBinView>[] = [
  { key: 'code', label: 'Adresse', value: (row) => row.code },
  { key: 'state', label: 'État', value: binState },
  { key: 'actions', label: 'Actions' },
];

function binState({ founding, status }: FolieShopStockBinView): string {
  if (status === 'archived') {
    return 'Archivée';
  }
  return founding ? 'En service, d’origine' : 'En service';
}

/**
 * **Un emplacement du stock** (`documentation/folie-shop/plan-stock.md`,
 * § 5.1–5.2) : son nom, son entrepôt hôte, ses adresses (ajouter, archiver,
 * rouvrir, voir le contenu) et son archivage, qui se défait aussi.
 *
 * À l'ouverture : **1 appel**, 2 quand un entrepôt l'héberge. Chaque geste
 * relit l'emplacement.
 */
@Component({
  selector: 'app-stock-location-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './stock-location-page.html',
  styleUrl: './stock-location-page.scss',
})
export class StockLocationPage {
  private readonly api = inject(StockLocationsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly binColumns = BIN_COLUMNS;
  protected readonly binRowKey = (row: FolieShopStockBinView): string => row.id;

  protected readonly state = signal<LoadState>('loading');
  protected readonly location = signal<FolieShopStockLocationView | null>(null);
  protected readonly host = signal<FolieShopStockLocationView | null>(null);
  protected readonly busy = signal(false);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly newCode = signal('');
  readonly newName = linkedSignal(() => this.location()?.name ?? '');

  protected readonly title = computed(() => this.location()?.name ?? 'Emplacement');
  protected readonly kindLabel = computed(() => {
    const location = this.location();
    return location === null ? '' : LOCATION_KIND_LABELS[location.kind];
  });
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly editable = computed(
    () => this.canWrite() && this.location()?.status === 'active',
  );
  readonly canRename = computed(() => {
    const name = this.newName().trim();
    return this.editable() && name !== '' && name !== this.location()?.name && !this.busy();
  });
  /** Le transit n'a que sa seule adresse et ne s'archive pas. */
  protected readonly canAddBin = computed(
    () => this.editable() && this.location()?.kind !== 'transit',
  );
  protected readonly canArchive = this.canAddBin;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected binOf(row: FolieShopStockBinView): FolieShopStockBinView {
    return row;
  }

  async rename(): Promise<void> {
    if (this.canRename()) {
      await this.run('Emplacement renommé.', 'L’emplacement n’a pas pu être renommé.', () =>
        this.api.rename(this.id(), this.newName().trim()),
      );
    }
  }

  async reopen(): Promise<void> {
    await this.run('Emplacement rouvert.', 'L’emplacement n’a pas pu être rouvert.', () =>
      this.api.reopen(this.id()),
    );
  }

  async reopenBin(bin: FolieShopStockBinView): Promise<void> {
    await this.run(`Adresse ${bin.code} rouverte.`, 'L’adresse n’a pas pu être rouverte.', () =>
      this.api.reopenBin(this.id(), bin.id),
    );
  }

  async addBin(): Promise<void> {
    const code = this.newCode().trim();
    if (code === '') {
      return;
    }
    const done = await this.run('Adresse ajoutée.', 'L’adresse n’a pas pu être ajoutée.', () =>
      this.api.addBin(this.id(), code),
    );
    if (done) {
      this.newCode.set('');
    }
  }

  async archiveBin(bin: FolieShopStockBinView): Promise<void> {
    await this.run(`Adresse ${bin.code} archivée.`, 'L’adresse n’a pas pu être archivée.', () =>
      this.api.archiveBin(this.id(), bin.id),
    );
  }

  async archive(): Promise<void> {
    await this.run('Emplacement archivé.', 'L’emplacement n’a pas pu être archivé.', () =>
      this.api.archive(this.id()),
    );
  }

  /** Un geste, puis l'emplacement relu. Le refus de l'API est montré tel quel. */
  private async run(
    success: string,
    fallback: string,
    gesture: () => Promise<unknown>,
  ): Promise<boolean> {
    if (this.busy()) {
      return false;
    }
    this.busy.set(true);
    try {
      await gesture();
      this.notify.success(success);
      await this.refresh();
      return true;
    } catch (error) {
      this.notify.refused(error, fallback);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.location.set(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'L’emplacement n’a pas pu être relu : rechargez la page.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const location = await this.api.one(id);
      this.host.set(location.hostedInId === null ? null : await this.api.one(location.hostedInId));
      this.location.set(location);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
