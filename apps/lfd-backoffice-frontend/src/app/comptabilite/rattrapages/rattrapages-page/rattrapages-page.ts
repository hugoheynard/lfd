import { ChangeDetectionStrategy, Component, inject, input, linkedSignal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldSearchComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { ClosuresTab, type PointageMode } from '../closures-tab/closures-tab';
import { InHouseTab } from '../in-house-tab/in-house-tab';

/**
 * Les onglets de la page : le pointage (par date ou par clôture), puis celui
 * des restaurants maison (voir `commandes-a-zero-et-offertes.md`, § 8).
 * « À constater », les arrêts ouverts, les propositions et le taux par le
 * flux vivent dans Commandes (décidé par Hugo le 2026-12-06,
 * `plan-rattrapages-dans-commandes.md`) ; les anciennes adresses de la page
 * y mènent (`legacyAdjustmentsRedirect`).
 */
export type AdjustmentsTab = 'closures' | 'restaurants';

/**
 * Le chemin de chaque onglet (décidé par Hugo le 2026-12-06 : des adresses
 * qui disent où l'on est). Exhaustif : un onglet ajouté ne compile pas tant
 * qu'il n'a pas son chemin. La route en donne l'onglet (`pointageTab`).
 */
const TAB_PATHS: Readonly<Record<AdjustmentsTab, string>> = {
  closures: '/comptabilite/pointage',
  restaurants: '/comptabilite/pointage/restaurants',
};

/** La donnée de la route → l'onglet ; absente ou inconnue : le pointage. */
export function tabOfRoute(value: string | undefined): AdjustmentsTab {
  return value === 'restaurants' ? 'restaurants' : 'closures';
}

/** Un jour `AAAA-MM-JJ` de l'adresse ; absent ou mal écrit : aujourd'hui à Paris. */
export function dayOfParam(param: string | undefined): string {
  return param !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : parisToday();
}

/**
 * **Comptabilité › Pointage** (`le-pointage-et-les-rattrapages.md`) : pointer
 * les bons avant que la facture parte, par date sous son mini calendrier ou
 * par clôture, et pointer les restaurants maison. Sous
 * `b2b_accounting_adjustments:read` ; chaque onglet masque ses gestes sans
 * leur droit. Seul l'onglet ouvert lit sa liste.
 *
 * Les gestes de rattrapage d'un bon restent sur sa ligne : la clôture sait ce
 * que la fiche ne sait pas (les autres bons du client pour un doublon, une
 * offerte qui n'accepte que les gestes du livré). Le numéro ouvre la fiche
 * dans un panneau, pour le reste.
 */
@Component({
  selector: 'app-rattrapages-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClosuresTab,
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldSearchComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    InHouseTab,
  ],
  templateUrl: './rattrapages-page.html',
})
export class RattrapagesPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** L'onglet, donné par la route : `/comptabilite/pointage/restaurants`… */
  readonly pointageTab = input<string | undefined>(undefined);

  protected readonly tab = linkedSignal<AdjustmentsTab>(() => tabOfRoute(this.pointageTab()));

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

  /**
   * Un onglet choisi : son chemin, sans entrée d'historique de plus. Le client
   * cherché le suit ; le jour et la vue sont ceux du pointage seul.
   */
  protected select(tab: AdjustmentsTab): void {
    this.tab.set(tab);
    const client = this.search().trim();
    void this.router.navigate([TAB_PATHS[tab]], {
      queryParams: client === '' ? {} : { client },
      replaceUrl: true,
    });
  }
  protected readonly tabs: readonly FoldTabItem<AdjustmentsTab>[] = [
    { key: 'closures', label: 'Pointage' },
    { key: 'restaurants', label: 'Restaurants' },
  ];
}
