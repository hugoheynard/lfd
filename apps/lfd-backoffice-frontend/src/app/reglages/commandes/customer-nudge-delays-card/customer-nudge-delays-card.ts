import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
import { DelayDialog, type DelayDialogData } from './delay-dialog/delay-dialog';

type LoadState = 'loading' | 'ready' | 'error';

/** Une ligne de la carte : ce que son dialogue reçoit, et sa valeur en clair. */
interface DelayRow extends DelayDialogData {
  readonly value: string;
}

const AFTER_SLOT = 'Minutes après la fin du créneau';
const AFTER_TOLERANCE = 'Minutes après la fin de la tolérance';

/** Dans l'ordre où le temps passe : le retard se dit, puis les deux relances se proposent. */
const DELAYS: readonly Omit<DelayDialogData, 'minutes'>[] = [
  {
    key: 'lateToleranceMinutes',
    title: 'Tolérance de retard',
    field: AFTER_SLOT,
    hint: 'En deçà, ni la Supervision ni le comptoir ne disent la commande en retard.',
  },
  {
    key: 'pickupReminderDelayMinutes',
    title: 'Rappel au client',
    field: AFTER_TOLERANCE,
    hint: 'La commande est prête, le client n’est pas venu. Une seule fois par commande.',
  },
  {
    key: 'delayWarningDelayMinutes',
    title: 'Avertir le client',
    field: AFTER_TOLERANCE,
    hint: 'La commande n’est pas prête : il reçoit « Votre commande prend du retard ». Une seule fois par commande.',
  },
];

function delayValue(minutes: number, field: string): string {
  const origin = field === AFTER_SLOT ? 'la fin du créneau' : 'la fin de la tolérance';
  return minutes === 0 ? `Dès ${origin}` : `${minutes} min après ${origin}`;
}

/**
 * **Les relances d'un retrait en retard** — la tolérance, comptée depuis la fin
 * du créneau, puis les deux relances, comptées depuis la fin de la tolérance.
 *
 * L'écran ne décide rien : la Supervision n'affiche le bouton qu'après le
 * délai, et le serveur refuse le geste avant (409), comme un délai négatif ou
 * non entier (400). Même droit que la page, `lfc_order_settings`.
 */
@Component({
  selector: 'app-customer-nudge-delays-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    SettingRow,
  ],
  templateUrl: './customer-nudge-delays-card.html',
  styleUrl: './customer-nudge-delays-card.scss',
})
export class CustomerNudgeDelaysCard {
  private readonly service = inject(OrderCutoffSettingsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));
  protected readonly state = signal<LoadState>('loading');
  private readonly settings = signal<OrderCutoffSettingsView | null>(null);

  protected readonly rows = computed<readonly DelayRow[]>(() => {
    const served = this.settings();
    return served === null
      ? []
      : DELAYS.map((delay) => {
          const minutes = served[delay.key];
          return { ...delay, minutes, value: delayValue(minutes, delay.field) };
        });
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.settings.set(await this.service.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected edit(row: DelayRow): void {
    const data: DelayDialogData = row;
    void this.panelHost.open(DelayDialog, { data }).closed.then((saved) => {
      if (saved === true) {
        void this.load();
      }
    });
  }
}
