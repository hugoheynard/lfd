import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { UnconfirmedDeliveriesTab } from '../unconfirmed-deliveries-tab/unconfirmed-deliveries-tab';

/**
 * Les onglets de la page. « Arrêts ouverts » (les arrêts sans sort des
 * tournées parties, P4) y prendra sa clé et son panneau.
 */
export type AdjustmentsTab = 'to-confirm';

const TABS: readonly FoldTabItem<AdjustmentsTab>[] = [{ key: 'to-confirm', label: 'À constater' }];

/**
 * **Comptabilité › Rattrapages** (plan `plan-pointage-avant-facture.md`,
 * § 19 à 21) : enregistrer après coup ce que l'équipe a oublié. Chaque geste
 * est écrit par le propriétaire du fait (le retrait, la livraison), avec son
 * motif ; le superviseur en est prévenu à la cloche. Sous
 * `b2b_accounting_adjustments:read` ; chaque onglet masque ses gestes sans
 * `:write`.
 */
@Component({
  selector: 'app-rattrapages-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    UnconfirmedDeliveriesTab,
  ],
  templateUrl: './rattrapages-page.html',
})
export class RattrapagesPage {
  protected readonly tabs = TABS;
  protected readonly tab = signal<AdjustmentsTab>('to-confirm');
}
