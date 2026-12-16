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
import type { FolieShopWriteOffLineView, FolieShopWriteOffView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { articleName } from '../../data/article-name';
import { WRITE_OFF_REASON_LABELS } from '../data/write-off-words';
import { WriteOffsService } from '../data/write-offs.service';

/**
 * **Une perte** (`documentation/folie-shop/plan-stock.md`, § 5.8) : ses pièces,
 * son motif, et où elle en est. Aucune valeur. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-write-off-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './write-off-page.html',
  styleUrl: './write-off-page.scss',
})
export class WriteOffPage {
  private readonly api = inject(WriteOffsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly writeOff = signal<FolieShopWriteOffView | null>(null);
  protected readonly title = computed(() => `Perte ${this.writeOff()?.reference ?? ''}`.trimEnd());
  protected readonly canApprove = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly dates = computed(() => {
    const writeOff = this.writeOff();
    const when = (at: string | null | undefined): string =>
      at === null || at === undefined ? '' : factWhen(at);
    return {
      declared: when(writeOff?.declaredAt),
      posted: when(writeOff?.postedAt),
      rejected: when(writeOff?.rejectedAt),
    };
  });
  protected readonly reason = computed(() => {
    const writeOff = this.writeOff();
    return writeOff === null ? '' : WRITE_OFF_REASON_LABELS[writeOff.reason];
  });
  protected readonly columns: readonly FoldTableColumn<FolieShopWriteOffLineView>[] = [
    { key: 'bin', label: 'Adresse', value: (line) => line.binCode },
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
  ];
  protected readonly rowKey = ({ binId, sku }: FolieShopWriteOffLineView): string =>
    `${binId}/${sku}`;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.writeOff.set(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
