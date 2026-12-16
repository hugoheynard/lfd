import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopPendingApprovalsView,
  FolieShopPendingApprovalView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { eurosLabel } from '../../data/stock-euros';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { ApprovalThresholdCard } from '../approval-threshold-card/approval-threshold-card';
import type { ApprovalKind } from '../data/approval-sheet';
import { StockApprovalsService } from '../data/stock-approvals.service';

interface Row extends FolieShopPendingApprovalView {
  readonly kind: ApprovalKind;
}

const KIND_LABELS: Readonly<Record<ApprovalKind, string>> = {
  inventaires: 'Inventaire',
  pertes: 'Perte',
};

/**
 * **Les approbations** (`documentation/folie-shop/plan-stock.md`, § 5.8) : ce
 * qui attend une deuxième personne, avec sa valeur, et le seuil. La route
 * demande `folie_shop_stock_value` : aucun montant n'est appelé sans lui.
 *
 * **2 appels** à l'ouverture : la liste d'attente, le seuil.
 */
@Component({
  selector: 'app-approvals-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ApprovalThresholdCard,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    StockTabs,
  ],
  templateUrl: './approvals-page.html',
  styleUrl: './approvals-page.scss',
})
export class ApprovalsPage {
  private readonly api = inject(StockApprovalsService);
  private readonly router = inject(Router);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly pending = signal<FolieShopPendingApprovalsView>({ counts: [], writeOffs: [] });
  protected readonly rows = computed<readonly Row[]>(() => [
    ...this.pending().counts.map((row) => ({ ...row, kind: 'inventaires' as const })),
    ...this.pending().writeOffs.map((row) => ({ ...row, kind: 'pertes' as const })),
  ]);
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'reference', label: 'Numéro', value: (row) => row.reference },
    { key: 'kind', label: 'Quoi', value: (row) => KIND_LABELS[row.kind] },
    { key: 'location', label: 'Emplacement', value: (row) => row.locationName },
    { key: 'lines', label: 'Lignes', numeric: true, value: (row) => row.lines },
    { key: 'value', label: 'Valeur', numeric: true, value: (row) => valueLabel(row) },
  ];
  protected readonly rowKey = ({ kind, id }: Row): string => `${kind}/${id}`;

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.pending.set(await this.api.pending());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  open({ kind, id }: Row): void {
    void this.router.navigate(['/folie-shop/stock/approbations', kind, id]);
  }
}

/** Un total nul en attente porte sur des pièces sans coût connu, pas sur des pièces gratuites. */
function valueLabel({ valueMillicents }: Row): string {
  return Number(valueMillicents) === 0 ? 'Coût inconnu' : eurosLabel(valueMillicents);
}
