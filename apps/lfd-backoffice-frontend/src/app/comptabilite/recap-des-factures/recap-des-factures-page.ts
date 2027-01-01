import { CompanyCell } from '../../shared/company-cell/company-cell';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableFootCellDirective,
  FoldDisclosureComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { day, euros } from '../invoice-dossier-format';
import { kindLabel, periodLabel } from '../issued-invoice-format';
import { byLine, cycleTitle, meansLabel, settlementBadge } from './recap-wording';
import {
  ANY_LOT,
  filtersFromParams,
  filteredRows,
  newestFirst,
  paramsOfFilters,
  type RecapFilters,
  recapTotalsOf,
} from './recap-filters';
import { LedgerExportBar } from './ledger-export-bar/ledger-export-bar';
import { RecapActions } from './recap-actions';
import { RecapDayList } from './recap-day-list/recap-day-list';
import { RecapFilterBar } from './recap-filter-bar/recap-filter-bar';
import { RecapMobileFilters } from './recap-mobile-filters/recap-mobile-filters';
import { RecapMobileSelection } from './recap-mobile-selection/recap-mobile-selection';
import { RecapMonths } from './recap-months';
import { RecapPeriodBar } from './recap-period-bar/recap-period-bar';
import {
  ENTITY_PARAM,
  monthDays,
  type RecapScope,
  SCOPE_PARAM,
  scopeFromParams,
} from './recap-scope';
import {
  lotsOf,
  pickedIds,
  type QuickPick,
  quickPicksOf,
  selectableRows,
  selectionTotals,
} from './recap-selection';
import { RecapSelectionBar } from './recap-selection-bar/recap-selection-bar';
import { RecapRowMenu } from './recap-row-menu/recap-row-menu';
import { RecapSummary } from './recap-summary/recap-summary';
import { RetailSalesPanel } from './retail-sales-panel/retail-sales-panel';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'select', label: 'Sélection' },
  // La référence et son PDF ensemble (Hugo, 2026-12-07) : c'est ce que le
  // comptable cherche et rapproche, il la lit en tête de ligne.
  { key: 'invoice', label: 'Facture' },
  { key: 'client', label: 'Client' },
  { key: 'issued', label: 'Émise le' },
  { key: 'period', label: 'Période' },
  { key: 'payment', label: 'Paiement' },
  { key: 'amount', label: 'Montant TTC', numeric: true },
  { key: 'state', label: 'État' },
  { key: 'actions', label: 'Actions' },
];

/**
 * **Comptabilité › Récap des factures** : ce qui a été facturé sur un mois,
 * comment c'est payé, et chaque pièce, la plus récente en haut. « Tous les
 * mois » enchaîne les mois en une liste, pour chercher un client ou les
 * impayés au-delà d'un seul (Hugo, 2027-01-01) ; les chiffres du mois
 * disparaissent alors, ils ne valent que pour un mois. Les lectures sont à
 * `RecapMonths`, les gestes à `RecapActions` ; les filtres portent sur les mois lus et vivent dans
 * l'adresse, comme la période et l'entité.
 *
 * Le règlement est OPTIMISTE : payée sauf signal contraire. Le staff déclare
 * une pièce impayée avec un motif, retire sa déclaration, ou la dit payée
 * malgré un rejet ; chaque geste s'inscrit au registre, rien n'est réécrit. Chaque téléchargement
 * (un PDF, ou un zip `factures-AAMM.zip` par mois de la sélection) s'inscrit au
 * journal, pour dire « par X le … ».
 */
@Component({
  selector: 'app-recap-des-factures-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    CompanyCell,
    LedgerExportBar,
    RecapDayList,
    RecapFilterBar,
    RecapMobileFilters,
    RecapMobileSelection,
    RecapPeriodBar,
    RecapRowMenu,
    RecapSelectionBar,
    RecapSummary,
    RetailSalesPanel,
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableFootCellDirective,
    FoldDisclosureComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  providers: [RecapMonths, RecapActions],
  templateUrl: './recap-des-factures-page.html',
  styleUrl: './recap-des-factures-page.scss',
})
export class RecapDesFacturesPage {
  protected readonly months = inject(RecapMonths);
  protected readonly actions = inject(RecapActions);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);

  /**
   * L'export comptable part sur une route Finance seule : sans `company_finance:read`,
   * ni la barre ni son appel. Le récap, lui, reste sous `b2b_accounting`.
   */
  protected readonly canExportLedger = computed(() => this.permissions.can('company_finance:read'));
  /** Les ventes aux particuliers se lisent sous `b2b_accounting` : sans lui, ni panneau ni appel. */
  protected readonly canReadRetailSales = computed(() =>
    this.permissions.can('b2b_accounting:read'),
  );
  /** Chacun relit l'autre : une vente reprise grossit l'export, le premier fichier ouvre la date. */
  protected readonly ledgerExportBar = viewChild(LedgerExportBar);
  protected readonly retailSalesPanel = viewChild(RetailSalesPanel);

  protected readonly filters = signal<RecapFilters>(
    filtersFromParams((name) => this.route.snapshot.queryParamMap.get(name)),
  );
  /** Sous 900 px, la même page en cartes : mêmes lectures, mêmes filtres, même sélection. */
  protected readonly narrow = this.actions.narrow;
  /** Au téléphone : l'export et les ventes aux particuliers sont dépliés. */
  protected readonly accountingOpen = signal(false);
  /** Le mode sélection du téléphone : toucher une carte la coche au lieu de l'ouvrir. */
  protected readonly selecting = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  /** La sentinelle de bas de liste est à l'écran. */
  private readonly sentinelVisible = signal(false);
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');

  protected readonly columns = COLUMNS;
  protected readonly euros = euros;
  protected readonly day = day;
  protected readonly kindLabel = kindLabel;
  protected readonly meansLabel = meansLabel;
  protected readonly cycleTitle = cycleTitle;
  protected readonly settlementBadge = settlementBadge;

  protected readonly rows = computed(() =>
    [...filteredRows(this.months.rows(), this.filters())].sort(newestFirst),
  );
  /** Les lots des pièces lues, filtrées ou non : en choisir un n'ôte pas les autres de la liste. */
  protected readonly lots = computed(() => lotsOf(this.months.rows()));
  protected readonly monthBounds = computed(() =>
    this.months.allMonths() ? null : monthDays(this.months.scope()),
  );
  protected readonly quickPicks = computed(() => quickPicksOf(this.rows()));
  protected readonly selectableCount = computed(() => selectableRows(this.rows()).length);
  protected readonly selection = computed(() => selectionTotals(this.rows(), this.selected()));
  /** Le nombre et le net des lignes affichées : la ligne de total. */
  protected readonly total = computed(() => {
    const { count, netTtcCents } = recapTotalsOf(this.rows());
    return { pieces: `${String(count)} pièce${count > 1 ? 's' : ''}`, net: euros(netTtcCents) };
  });
  protected readonly caption = computed(
    () => `Factures et avoirs : ${this.total().pieces}, ${this.total().net}`,
  );
  /** Rien encore à montrer : le premier mois n'est pas arrivé. */
  protected readonly firstLoad = computed(
    () => !this.months.started() && this.months.error() === null,
  );
  protected readonly empty = computed(() => !this.months.loading() && this.rows().length === 0);
  /** « Aucune facture avec ces filtres » ne se dit que s'il y avait des pièces à filtrer. */
  protected readonly emptyTitle = computed(() => {
    if (this.months.rows().length > 0) return 'Aucune facture avec ces filtres.';
    return this.months.allMonths()
      ? 'Aucune pièce émise sur les mois lus.'
      : `Aucune pièce émise en ${periodLabel(this.months.scope())}.`;
  });
  protected readonly rowKey = (row: InvoiceRecapRowView): string => row.invoiceId;

  constructor() {
    // On lit le mois suivant, un à la fois, quand le bas de la liste paraît,
    // quand un « Du » remonte plus loin que les mois lus, ou tant qu'aucune
    // pièce n'est venue : le 1er du mois, la liste s'arrêterait sur un vide.
    effect(() => {
      const wantsMore =
        this.sentinelVisible() ||
        this.months.behindFloor() ||
        (this.months.allMonths() && this.months.rows().length === 0);
      if (
        wantsMore &&
        this.months.canLoadMore() &&
        !this.months.loading() &&
        this.months.error() === null
      ) {
        void this.months.loadMore();
      }
    });
    effect((onCleanup) => {
      const target = this.sentinel()?.nativeElement;
      if (target === undefined || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver((entries) => {
        this.sentinelVisible.set(entries.some((entry) => entry.isIntersecting));
      });
      observer.observe(target);
      onCleanup(() => {
        observer.disconnect();
        this.sentinelVisible.set(false);
      });
    });
    const param = (name: string): string | null => this.route.snapshot.queryParamMap.get(name);
    this.months.setFloor(this.filters().from);
    void this.months.open(scopeFromParams(param), param(ENTITY_PARAM));
  }

  /** Un autre mois repart sans sélection, dates ni lot : ils porteraient sur le mois quitté. */
  protected chooseScope(scope: RecapScope): void {
    this.filters.update((filters) => ({ ...filters, from: '', to: '', lot: ANY_LOT }));
    this.reopen(scope, this.months.entity());
  }

  protected chooseEntity(entity: string | null): void {
    this.reopen(this.months.scope(), entity);
  }

  private reopen(scope: RecapScope, entity: string | null): void {
    this.selected.set(new Set());
    this.months.setFloor(this.filters().from);
    void this.months.open(scope, entity);
    this.writeAddress();
  }

  protected setFilters(filters: RecapFilters): void {
    this.filters.set(filters);
    this.months.setFloor(filters.from);
    this.selected.set(new Set());
    this.writeAddress();
  }

  /** La période, l'entité et les filtres dans l'adresse : une vue se partage par un lien. */
  private writeAddress(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        ...paramsOfFilters(this.filters()),
        [SCOPE_PARAM]: this.months.scope(),
        [ENTITY_PARAM]: this.months.entity(),
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected isSelected(row: InvoiceRecapRowView): boolean {
    return this.selected().has(row.invoiceId);
  }

  protected toggle(row: InvoiceRecapRowView, checked: boolean): void {
    this.selected.update((ids) => {
      const next = new Set(ids);
      if (checked) next.add(row.invoiceId);
      else next.delete(row.invoiceId);
      return next;
    });
  }

  /** Quitter le mode sélection vide la sélection : sa barre disparaît avec lui. */
  protected setSelecting(selecting: boolean): void {
    this.selecting.set(selecting);
    if (!selecting) this.selected.set(new Set());
  }

  /** La sélection rapide remplace la sélection : tout, un lot, sans lot, ou rien. */
  protected quickPick(pick: QuickPick): void {
    this.selected.set(pickedIds(this.rows(), pick));
  }

  /** « Télécharger FA-… », puis « — déjà téléchargée par X le … » : ce que l'icône seule ne montre pas. */
  protected downloadLabel(row: InvoiceRecapRowView): string {
    const last = row.downloads[0];
    return last === undefined
      ? `Télécharger ${row.number}`
      : `Télécharger ${row.number} — déjà téléchargée ${byLine(last)}`;
  }

  protected async downloadSelection(): Promise<void> {
    if (await this.actions.downloadSelection(this.selected())) this.setSelecting(false);
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: InvoiceRecapRowView): InvoiceRecapRowView {
    return row;
  }
}
