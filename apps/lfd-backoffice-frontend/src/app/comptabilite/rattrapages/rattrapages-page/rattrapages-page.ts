import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { ClosuresTab } from '../closures-tab/closures-tab';
import { FlowRateCard } from '../flow-rate-card/flow-rate-card';
import { OpenStopsTab } from '../open-stops-tab/open-stops-tab';
import { UnconfirmedDeliveriesTab } from '../unconfirmed-deliveries-tab/unconfirmed-deliveries-tab';

/**
 * Les onglets de la page : les clôtures et ce qui reste à y pointer, les bons
 * servis à constater, et les arrêts sans sort des tournées parties.
 */
export type AdjustmentsTab = 'closures' | 'to-confirm' | 'open-stops';

const TABS: readonly FoldTabItem<AdjustmentsTab>[] = [
  { key: 'closures', label: 'Clôtures' },
  { key: 'to-confirm', label: 'À constater' },
  { key: 'open-stops', label: 'Arrêts ouverts' },
];

/**
 * **Comptabilité › Rattrapages** (plan `plan-pointage-avant-facture.md`,
 * § 17 à 21, § 27 et § 28) : les clôtures et ce qui reste à y pointer —
 * l'onglet par défaut —, puis enregistrer après coup ce que l'équipe a
 * oublié. Chaque rattrapage est écrit par le propriétaire du fait (le
 * retrait, la livraison), avec son motif ; le superviseur en est prévenu à la
 * cloche. Sous
 * `b2b_accounting_adjustments:read` ; chaque onglet masque ses gestes sans
 * `:write`. Seul l'onglet ouvert lit sa liste, et la relit quand on y revient :
 * un geste fait dans l'un change ce que l'autre montre. Au-dessus des
 * onglets, le taux de commandes passées par le flux (§ 23).
 */
@Component({
  selector: 'app-rattrapages-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClosuresTab,
    FlowRateCard,
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    OpenStopsTab,
    UnconfirmedDeliveriesTab,
  ],
  templateUrl: './rattrapages-page.html',
})
export class RattrapagesPage {
  protected readonly tabs = TABS;
  protected readonly tab = signal<AdjustmentsTab>('closures');
}
