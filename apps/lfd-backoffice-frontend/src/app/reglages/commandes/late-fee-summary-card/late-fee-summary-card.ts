import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OrderLateFeeView } from '@lfd/contracts';
import { formatAdjustmentValue } from '@lfd/b2b-ui/pricing';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LateFeeDialog } from '../../../comptabilite/order-late-fee/late-fee-dialog';
import { OrderLateFeeService } from '../../../comptabilite/order-late-fee/order-late-fee.service';
import { SettingRow } from '../setting-row/setting-row';

type LoadState = 'forbidden' | 'loading' | 'ready' | 'error';

/** « 5,5 % » — le séparateur français, comme l'écran de Comptabilité. */
function percentLabel(percent: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(percent)} %`;
}

/**
 * **La surtaxe de retard** — ce qu'une dérogation coûte, à côté du rattrapage
 * qu'elle ouvre. Elle se règle dans son dialogue, sous `b2b_late_fee`.
 *
 * La carte garde ce droit : sans `b2b_late_fee:read`, elle le dit et ne lit
 * rien (le serveur refuserait).
 */
@Component({
  selector: 'app-late-fee-summary-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    SettingRow,
  ],
  templateUrl: './late-fee-summary-card.html',
  styleUrl: './late-fee-summary-card.scss',
})
export class LateFeeSummaryCard {
  private readonly api = inject(OrderLateFeeService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  protected readonly canEdit = computed(() => this.permissions.can('b2b_late_fee:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly setting = signal<OrderLateFeeView>(null);

  /** Le montant en clair : « 15,00 € HT » ou « 10 % du sous-total ». */
  protected readonly amount = computed(() => {
    const fee = this.setting()?.fee ?? null;
    if (fee === null) {
      return null;
    }
    return fee.mode === 'amount'
      ? `${formatAdjustmentValue(fee)} HT`
      : `${formatAdjustmentValue(fee)} du sous-total`;
  });

  protected readonly vatRate = computed(() => {
    const percent = this.setting()?.vatRatePercent ?? null;
    return percent === null ? null : percentLabel(percent);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.permissions.can('b2b_late_fee:read')) {
      this.state.set('forbidden');
      return;
    }
    this.state.set('loading');
    try {
      this.setting.set(await this.api.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected edit(): void {
    void this.panelHost.open(LateFeeDialog).closed.then((saved) => {
      if (saved === true) {
        void this.load();
      }
    });
  }
}
