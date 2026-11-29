import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { ClosuresTab } from '../closures-tab/closures-tab';
import { FlowRateCard } from '../flow-rate-card/flow-rate-card';
import { MyProposalsTab } from '../my-proposals-tab/my-proposals-tab';
import { OpenStopsTab } from '../open-stops-tab/open-stops-tab';
import { ProposalsToApproveTab } from '../proposals-to-approve-tab/proposals-to-approve-tab';
import { UnconfirmedDeliveriesTab } from '../unconfirmed-deliveries-tab/unconfirmed-deliveries-tab';

/**
 * Les onglets de la page : les clôtures et ce qui reste à y pointer, les
 * propositions à valider et celles de l'appelant, les bons servis à
 * constater, et les arrêts sans sort des tournées parties.
 */
export type AdjustmentsTab = 'closures' | 'to-approve' | 'mine' | 'to-confirm' | 'open-stops';

/**
 * **Comptabilité › Rattrapages** (plan `plan-pointage-avant-facture.md`,
 * § 17 à 21, § 27 à 29) : les clôtures et ce qui reste à y pointer — l'onglet
 * par défaut —, les propositions qui attendent une validation et celles de
 * l'appelant, puis enregistrer après coup ce que l'équipe a oublié. Chaque
 * rattrapage est écrit par le propriétaire du fait (le retrait, la livraison,
 * le commerce), avec son motif ; le superviseur en est prévenu à la cloche.
 * Sous `b2b_accounting_adjustments:read` ; chaque onglet masque ses gestes
 * sans leur droit. Seul l'onglet ouvert lit sa liste, et la relit quand on y
 * revient : un geste fait dans l'un change ce que l'autre montre. Au-dessus
 * des onglets, le taux de commandes passées par le flux (§ 23).
 *
 * « Mes propositions » est un onglet, pas une bascule dans « À valider » :
 * l'auteur n'a souvent pas le droit de valider, il y lit le sort de TOUTES ses
 * propositions (décidées comprises), et le compteur de « À valider » ne
 * compte ainsi que ce qui attend une validation.
 *
 * Le compteur n'est lu que pour qui peut valider : deux lectures d'une ligne
 * à l'ouverture de la page, puis l'onglet le tient à jour à chaque lecture.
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
    MyProposalsTab,
    OpenStopsTab,
    ProposalsToApproveTab,
    UnconfirmedDeliveriesTab,
  ],
  templateUrl: './rattrapages-page.html',
})
export class RattrapagesPage {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly tab = signal<AdjustmentsTab>('closures');
  /** Les propositions qui attendent une validation ; `null` tant qu'on ne le sait pas. */
  protected readonly awaiting = signal<number | null>(null);

  protected readonly tabs = computed<readonly FoldTabItem<AdjustmentsTab>[]>(() => {
    const awaiting = this.awaiting();
    return [
      { key: 'closures', label: 'Clôtures' },
      { key: 'to-approve', label: 'À valider', badge: awaiting === 0 ? null : awaiting },
      { key: 'mine', label: 'Mes propositions' },
      { key: 'to-confirm', label: 'À constater' },
      { key: 'open-stops', label: 'Arrêts ouverts' },
    ];
  });

  constructor() {
    if (this.permissions.can('b2b_accounting_adjustments_approval:write')) {
      void this.countAwaiting();
    }
  }

  /** Le compteur de « À valider » : un échec le laisse muet, l'onglet dira le refus. */
  private async countAwaiting(): Promise<void> {
    try {
      const [executing, pending] = await Promise.all([
        this.api.proposals({ status: 'executing', mine: false, page: 1, pageSize: 1 }),
        this.api.proposals({ status: 'pending', mine: false, page: 1, pageSize: 1 }),
      ]);
      this.awaiting.set(executing.total + pending.total);
    } catch {
      this.awaiting.set(null);
    }
  }
}
