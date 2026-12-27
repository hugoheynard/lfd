import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OrderCutoffView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CutoffWaiversCard } from '../cutoff-waivers-card/cutoff-waivers-card';
import { planStopSentence } from '../cutoffs-section/cutoff-format';
import { CutoffsSection } from '../cutoffs-section/cutoffs-section';
import { CustomerNudgeDelaysCard } from '../customer-nudge-delays-card/customer-nudge-delays-card';
import { ResupplyCutoffCard } from '../resupply-cutoff-card/resupply-cutoff-card';
import { SettingRow } from '../setting-row/setting-row';
import { GraceCard } from '../grace-card/grace-card';
import { LateFeeSummaryCard } from '../late-fee-summary-card/late-fee-summary-card';

type CutoffsTab = 'limits' | 'catch-up';

const TABS: readonly FoldTabItem<CutoffsTab>[] = [
  { key: 'limits', label: 'Heures limites' },
  { key: 'catch-up', label: 'Rattrapage' },
];

/** L'adresse de l'onglet, `?onglet=rattrapage` : l'ancienne page de la surtaxe y mène. */
const CATCH_UP_PARAM = 'rattrapage';

/**
 * **Heure limite et rattrapage** — Réglages › Commandes, en deux onglets
 * (décidé par Hugo le 2026-12-26) :
 *
 * - **Heures limites** : la règle générale, l'heure du réassort, le renvoi vers
 *   la limite par article, les relances d'un retrait en retard ;
 * - **Rattrapage** : combien de temps on rattrape, qui passe, à quel prix.
 *
 * Chaque bloc garde son droit : les heures et la durée sous
 * `lfc_order_settings`, les dérogations sous `b2b_order_waivers`, la surtaxe
 * sous `b2b_late_fee`. Qui ne tient que ce dernier ouvre la page sur le seul
 * rattrapage, sans onglets.
 */
@Component({
  selector: 'app-order-cutoffs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CutoffsSection,
    CustomerNudgeDelaysCard,
    CutoffWaiversCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    GraceCard,
    LateFeeSummaryCard,
    NgTemplateOutlet,
    ResupplyCutoffCard,
    RouterLink,
    SettingRow,
  ],
  templateUrl: './order-cutoffs-page.html',
  styleUrl: './order-cutoffs-page.scss',
})
export class OrderCutoffsPage {
  private readonly permissions = inject(PermissionsStore);

  /** Le paramètre `onglet` de l'adresse. */
  readonly onglet = input<string>();

  private readonly hours = viewChild(CutoffsSection);

  protected readonly seesLimits = computed(() => this.permissions.can('lfc_order_settings:read'));
  protected readonly seesWaivers = computed(() => this.permissions.can('b2b_order_waivers:read'));
  protected readonly seesCatalogue = computed(() => this.permissions.can('pim_catalog:read'));

  protected readonly tabs = TABS;
  protected readonly tab = linkedSignal<CutoffsTab>(() =>
    this.seesLimits() && this.onglet() !== CATCH_UP_PARAM ? 'limits' : 'catch-up',
  );

  /** La règle générale telle que sa carte l'a lue ; `undefined` avant. */
  protected readonly general = signal<OrderCutoffView | null | undefined>(undefined);
  protected readonly resupplyTime = signal<string | null>(null);

  /**
   * Quand le plan se fige, au-dessus des deux heures dont il dépend. `null`
   * tant qu'une des deux manque, plutôt qu'une heure fausse.
   */
  protected readonly planStop = computed(() => {
    const rule = this.general() ?? null;
    const resupply = this.resupplyTime();
    return rule === null || resupply === null ? null : planStopSentence(rule, resupply);
  });

  /** Pourquoi aucune dérogation ne peut servir : elle n'ouvre que le rattrapage. */
  protected readonly waiversBlocked = computed(() => {
    const rule = this.general();
    if (rule === undefined || (rule !== null && rule.graceMinutes > 0)) {
      return null;
    }
    return rule === null
      ? "L'heure limite générale n'est pas posée : il n'y a rien à rattraper, une dérogation ne sert à rien."
      : 'Le rattrapage est à « Aucun » : aucune dérogation ne peut servir. Choisissez une durée ci-dessous.';
  });

  protected reloadRule(): void {
    void this.hours()?.load();
  }
}
