import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldSearchComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { ClosuresTab, type PointageMode } from '../closures-tab/closures-tab';
import { FlowRateCard } from '../flow-rate-card/flow-rate-card';
import { InHouseTab } from '../in-house-tab/in-house-tab';
import { MyProposalsTab } from '../my-proposals-tab/my-proposals-tab';
import { OpenStopsTab } from '../open-stops-tab/open-stops-tab';
import { ProposalsToApproveTab } from '../proposals-to-approve-tab/proposals-to-approve-tab';
import { UnconfirmedDeliveriesTab } from '../../../commandes/rattrapages/unconfirmed-deliveries-tab/unconfirmed-deliveries-tab';

/**
 * Les onglets de la page, dans l'ordre décidé par Hugo le 2026-11-30 : les
 * bons servis à constater d'abord (l'onglet par défaut), le pointage et ce
 * qui reste à y pointer, le pointage des restaurants à part (voir
 * `commandes-a-zero-et-offertes.md`, § 8), les propositions à valider et celles de l'appelant,
 * les arrêts sans sort des tournées parties, puis les statistiques.
 */
export type AdjustmentsTab =
  'to-confirm' | 'closures' | 'restaurants' | 'to-approve' | 'mine' | 'open-stops' | 'statistics';

/**
 * L'onglet tel que l'adresse le nomme (`?onglet=clotures`) : un rechargement
 * ou un lien revient sur le même onglet. Exhaustif : un onglet ajouté ne
 * compile pas tant qu'il n'a pas son mot.
 */
const TAB_PARAMS: Readonly<Record<AdjustmentsTab, string>> = {
  'to-confirm': 'a-constater',
  closures: 'clotures',
  restaurants: 'restaurants',
  'to-approve': 'a-valider',
  mine: 'mes-propositions',
  'open-stops': 'arrets-ouverts',
  statistics: 'statistiques',
};

/** Le mot de l'adresse → l'onglet ; inconnu ou absent : « À constater ». */
export function tabOfParam(param: string | undefined): AdjustmentsTab {
  const found = (Object.keys(TAB_PARAMS) as AdjustmentsTab[]).find(
    (tab) => TAB_PARAMS[tab] === param,
  );
  return found ?? 'to-confirm';
}

/** Un jour `AAAA-MM-JJ` de l'adresse ; absent ou mal écrit : aujourd'hui à Paris. */
export function dayOfParam(param: string | undefined): string {
  return param !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : parisToday();
}

/**
 * **Comptabilité › Rattrapages** (`le-pointage-et-les-rattrapages.md`) :
 * enregistrer après coup ce que l'équipe a oublié — « À constater », l'onglet
 * par défaut —, le pointage, par date sous son mini calendrier ou par
 * clôture et ce qui reste à y pointer, les propositions
 * qui attendent une validation et celles de l'appelant. Chaque
 * rattrapage est écrit par le propriétaire du fait (le retrait, la livraison,
 * le commerce), avec son motif ; le superviseur en est prévenu à la cloche.
 * Sous `b2b_accounting_adjustments:read` ; chaque onglet masque ses gestes
 * sans leur droit. Seul l'onglet ouvert lit sa liste, et la relit quand on y
 * revient : un geste fait dans l'un change ce que l'autre montre. Le taux de
 * commandes passées par le flux a son onglet, « Statistiques », plutôt que
 * d'occuper le haut de la page (décidé par Hugo le 2026-11-30).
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
    FoldSearchComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    InHouseTab,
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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** `?onglet=…` : l'onglet ouvert ; la tuile du taux mène à `statistiques`. */
  readonly onglet = input<string | undefined>(undefined);

  protected readonly tab = linkedSignal<AdjustmentsTab>(() => tabOfParam(this.onglet()));

  /** `?client=…` : la recherche de client, commune aux onglets qui listent des clients. */
  readonly client = input<string | undefined>(undefined);
  protected readonly search = linkedSignal(() => this.client() ?? '');

  /** `?vue=cloture` : le pointage par clôture ; absent, par date. */
  readonly vue = input<string | undefined>(undefined);
  protected readonly mode = linkedSignal<PointageMode>(() =>
    this.vue() === 'cloture' ? 'closure' : 'date',
  );
  /** `?jour=AAAA-MM-JJ` : le jour ouvert de la vue par date ; absent, aujourd'hui. */
  readonly jour = input<string | undefined>(undefined);
  protected readonly day = linkedSignal(() => dayOfParam(this.jour()));

  /** La vue choisie s'écrit dans l'adresse, comme l'onglet. */
  protected selectMode(mode: PointageMode): void {
    this.mode.set(mode);
    this.writeParams({ vue: mode === 'closure' ? 'cloture' : null });
  }

  /** Un jour choisi s'écrit dans l'adresse. */
  protected selectDay(day: string): void {
    this.day.set(day);
    this.writeParams({ jour: day });
  }

  private writeParams(queryParams: Readonly<Record<string, string | null>>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** La recherche s'écrit dans l'adresse ; vide, elle en sort. */
  protected onSearch(value: string): void {
    this.search.set(value);
    const client = value.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { client: client === '' ? null : client },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Un onglet choisi s'écrit dans l'adresse, sans entrée d'historique de plus. */
  protected select(tab: AdjustmentsTab): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { onglet: TAB_PARAMS[tab] },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  /** Les propositions qui attendent une validation ; `null` tant qu'on ne le sait pas. */
  protected readonly awaiting = signal<number | null>(null);

  protected readonly tabs = computed<readonly FoldTabItem<AdjustmentsTab>[]>(() => {
    const awaiting = this.awaiting();
    return [
      { key: 'to-confirm', label: 'À constater' },
      { key: 'closures', label: 'Pointage' },
      { key: 'restaurants', label: 'Restaurants' },
      { key: 'to-approve', label: 'À valider', badge: awaiting === 0 ? null : awaiting },
      { key: 'mine', label: 'Mes propositions' },
      { key: 'open-stops', label: 'Arrêts ouverts' },
      { key: 'statistics', label: 'Statistiques' },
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
