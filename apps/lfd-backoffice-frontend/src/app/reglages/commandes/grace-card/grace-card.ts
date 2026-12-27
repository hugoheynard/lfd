import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { OrderCutoffView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { graceEndSentence, graceLabel } from '../cutoffs-section/cutoff-format';
import { SettingRow } from '../setting-row/setting-row';
import { GraceDialog, type GraceDialogData } from './grace-dialog/grace-dialog';

/**
 * **La durée du rattrapage** — en tête de l'onglet « Rattrapage », avec les
 * dérogations qu'elle permet et la surtaxe qu'elles coûtent (décidé par Hugo le
 * 2026-12-26).
 *
 * Elle est une colonne de la règle générale : la page la lui donne, et la relit
 * quand elle change. Même droit d'écriture que l'heure, `lfc_order_settings`.
 */
@Component({
  selector: 'app-grace-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, SettingRow],
  templateUrl: './grace-card.html',
  styles: ':host { display: block; }',
})
export class GraceCard {
  private readonly panelHost = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** La règle générale, `null` tant que personne ne l'a posée. */
  readonly rule = input.required<OrderCutoffView | null>();
  readonly changed = output<void>();

  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_settings:write'));

  protected value(rule: OrderCutoffView): string {
    return graceLabel(rule.graceMinutes);
  }

  protected hint(rule: OrderCutoffView): string | null {
    return rule.graceMinutes === 0
      ? null
      : `Jusqu'à ${graceEndSentence(rule).toLowerCase()}, le client est invité à appeler ; seule une dérogation laisse passer sa commande.`;
  }

  protected edit(rule: OrderCutoffView): void {
    const data: GraceDialogData = { rule };
    void this.panelHost.open(GraceDialog, { data }).closed.then((saved) => {
      if (saved === true) {
        this.changed.emit();
      }
    });
  }
}
