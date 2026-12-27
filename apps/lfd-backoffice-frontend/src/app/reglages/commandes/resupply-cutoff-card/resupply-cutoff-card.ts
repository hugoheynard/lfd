import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import type { OrderCutoffSettingsView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { SettingRow } from '../setting-row/setting-row';
import {
  ResupplyTimeDialog,
  type ResupplyTimeDialogData,
} from './resupply-time-dialog/resupply-time-dialog';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **L'heure limite du réassort boutique** — sur la page de l'heure limite
 * (lot R3a, `reassort-boutiques/README.md`, Hugo
 * 2026-10-21) : « la veille, HH:MM », 20:00 par défaut.
 *
 * Elle remplace l'interrupteur « soumis / sans limite » : passé cette heure,
 * le réassort « Pour demain » est refusé, et le plan du fournil s'arrête à la
 * plus tardive de cette heure et de l'heure limite générale (rattrapage
 * compris). « Au plus tôt » n'y est jamais soumis. Même droit que la page,
 * `lfc_order_settings`.
 */
@Component({
  selector: 'app-resupply-cutoff-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    SettingRow,
  ],
  templateUrl: './resupply-cutoff-card.html',
  styleUrl: './resupply-cutoff-card.scss',
})
export class ResupplyCutoffCard {
  private readonly service = inject(OrderCutoffSettingsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly settings = signal<OrderCutoffSettingsView | null>(null);
  protected readonly current = computed(() => this.settings()?.resupplyCutoffTime ?? '');

  /** L'heure en vigueur, à chaque lecture : la page en déduit l'arrêt du plan. */
  readonly timeLoaded = output<string>();

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const settings = await this.service.read();
      this.settings.set(settings);
      this.timeLoaded.emit(settings.resupplyCutoffTime);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected edit(): void {
    const data: ResupplyTimeDialogData = { time: this.current() };
    void this.panelHost.open(ResupplyTimeDialog, { data }).closed.then((saved) => {
      if (saved === true) {
        void this.load();
      }
    });
  }
}
