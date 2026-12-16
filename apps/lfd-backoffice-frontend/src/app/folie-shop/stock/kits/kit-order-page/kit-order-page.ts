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
import type {
  FolieShopKitComponentView,
  FolieShopKitOperation,
  FolieShopKitOrderView,
} from '@lfd/backoffice-contracts';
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
import { KIT_OPERATION_LABELS, kitName, kitsLabel } from '../data/kit-words';
import { KitsService } from '../data/kits.service';
import { KitOrderValueCard } from '../kit-order-value-card/kit-order-value-card';

const INVERSE: Readonly<Record<FolieShopKitOperation, FolieShopKitOperation>> = {
  assemble: 'disassemble',
  disassemble: 'assemble',
};

/**
 * **Un assemblage, ou un désassemblage** (`documentation/folie-shop/plan-stock.md`,
 * § 7.5) : ce qui est sorti et ce qui est entré. Il ne se modifie pas : une
 * erreur se corrige par le geste inverse. **1 appel** à l'ouverture ; sa valeur a
 * sa carte, montée (1 appel de plus) sous `folie_shop_stock_value` seulement.
 */
@Component({
  selector: 'app-kit-order-page',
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
    KitOrderValueCard,
    RouterLink,
  ],
  templateUrl: './kit-order-page.html',
  styleUrl: './kit-order-page.scss',
})
export class KitOrderPage {
  private readonly api = inject(KitsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly order = signal<FolieShopKitOrderView | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly title = computed(() => {
    const order = this.order();
    return order === null
      ? 'Assemblage'
      : `${KIT_OPERATION_LABELS[order.operation]} ${order.reference}`;
  });
  protected readonly words = computed(() => {
    const order = this.order();
    if (order === null) {
      return null;
    }
    const assembled = order.operation === 'assemble';
    return {
      kit: `${kitName(order)} (${order.kitSku})`,
      kits: `${kitsLabel(order.quantity)}, ${assembled ? 'entrés au stock' : 'sortis du stock'}`,
      place: `${order.location.name}, ${order.binCode}`,
      performed: factWhen(order.performedAt),
      components: assembled ? 'Composants sortis du stock' : 'Composants rentrés au stock',
      inverse: INVERSE[order.operation],
      inverseLabel: assembled ? 'Désassembler ces kits' : 'Assembler ces kits',
    };
  });
  protected readonly columns: readonly FoldTableColumn<FolieShopKitComponentView>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
  ];
  protected readonly rowKey = (line: FolieShopKitComponentView): string => line.sku;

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
      this.order.set(await this.api.order(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
