import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { OrderCutoffSettingsView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { SettingRow } from '../setting-row/setting-row';
import { SameDayDialog, type SameDayDialogData } from './same-day-dialog/same-day-dialog';
import { publicSameDayLabel, withoutCreditLabel } from './same-day-words';

/**
 * **⑥ ⑦ — commander pour aujourd'hui sur le stock de la vitrine**
 * (`documentation/limites-de-commande/jour-meme-sur-stock.md`, § 3) : qui le
 * peut, le sort d'un pro sans crédit au comptoir, la tenue du stock par un
 * paiement en cours.
 *
 * La page tient le réglage et le donne ; la carte le dit, son dialogue le
 * change. Écriture sous `lfc_order_settings:write`. Posée sur « Qui commande »,
 * son seul endroit (`documentation/commandes/passation/qui-commande.md`, § 3).
 */
@Component({
  selector: 'app-same-day-circuit-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, SettingRow],
  templateUrl: './same-day-circuit-card.html',
  styles: ':host { display: block; }',
})
export class SameDayCircuitCard {
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  readonly settings = input.required<OrderCutoffSettingsView>();
  /** Le réglage relu après un envoi accepté : la page recalcule sa grille dessus. */
  readonly saved = output<OrderCutoffSettingsView>();

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));
  protected readonly publicLabel = computed(() => publicSameDayLabel(this.settings()));
  protected readonly withoutCredit = computed(() =>
    withoutCreditLabel(this.settings().sameDayProWithoutCredit),
  );

  protected edit(): void {
    const data: SameDayDialogData = { settings: this.settings() };
    void this.panelHost
      .open<SameDayDialogData, OrderCutoffSettingsView>(SameDayDialog, { data })
      .closed.then((view) => {
        if (view !== undefined) {
          this.saved.emit(view);
        }
      });
  }
}
