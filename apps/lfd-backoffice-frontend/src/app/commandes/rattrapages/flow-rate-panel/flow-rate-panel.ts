import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FoldPanelBodyComponent, FoldPanelHeaderComponent, FoldPanelHostService } from 'fold-ng';

import { FlowRateCard } from '../../../comptabilite/rattrapages/flow-rate-card/flow-rate-card';

/**
 * **Passées par le flux, dans un panneau** : le taux de commandes dont le
 * retrait ou la livraison a été enregistré à temps, sans rattrapage. Ouvert
 * depuis les statistiques de la liste des commandes et depuis la tuile du
 * tableau de bord de la Comptabilité (décidé par Hugo le 2026-12-06,
 * `plan-rattrapages-dans-commandes.md`, lot R4).
 */
@Component({
  selector: 'app-flow-rate-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FlowRateCard, FoldPanelBodyComponent, FoldPanelHeaderComponent],
  template: `
    <fold-panel-header title="Passées par le flux" closeLabel="Fermer" />
    <fold-panel-body>
      <app-flow-rate-card />
    </fold-panel-body>
  `,
})
export class FlowRatePanel {}

/** Ouvre le taux dans un panneau à droite, par-dessus ce qui est ouvert. */
export function openFlowRate(panels: FoldPanelHostService): void {
  panels.open(FlowRatePanel, { side: 'right', width: 'lg', stack: true });
}
