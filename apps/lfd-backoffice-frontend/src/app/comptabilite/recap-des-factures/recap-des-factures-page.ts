import { CompanyCell } from '../../shared/company-cell/company-cell';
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
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { day, euros } from '../invoice-dossier-format';
import { kindLabel, periodLabel } from '../issued-invoice-format';
import { IssuedInvoicesService } from '../issued-invoices.service';
import { byLine, cycleTitle, meansLabel, settlementBadge } from './recap-wording';
import {
  ANY_LOT,
  archiveFileName,
  filtersFromParams,
  filteredRows,
  newestFirst,
  paramsOfFilters,
  type RecapFilters,
  recapTotalsOf,
} from './recap-filters';
import { DeclareUnpaidDialog } from './declare-unpaid-dialog/declare-unpaid-dialog';
import { LedgerExportBar } from './ledger-export-bar/ledger-export-bar';
import { RecapFilterBar } from './recap-filter-bar/recap-filter-bar';
import { gestureOutcome, type SettlementGesture } from './recap-gestures';
import { RecapHistoryPanel } from './recap-history-panel/recap-history-panel';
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

/** Le sujet du geste « télécharger » : une pièce, ou une sélection. */
const downloadSubject = (ids: readonly string[]): string => `download:${[...ids].sort().join(',')}`;

/**
 * **Comptabilité › Récap des factures** : ce qui a été facturé sur un mois,
 * comment c'est payé, et chaque pièce, la plus récente en haut. « Tous les
 * mois » enchaîne les mois en une liste, pour chercher un client ou les
 * impayés au-delà d'un seul (Hugo, 2027-01-01) ; les chiffres du mois
 * disparaissent alors, ils ne valent que pour un mois. Les lectures sont à
 * `RecapMonths` ; les filtres portent sur les mois lus et vivent dans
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
    CompanyCell,
    LedgerExportBar,
    RecapFilterBar,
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
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  providers: [RecapMonths],
  templateUrl: './recap-des-factures-page.html',
  styleUrl: './recap-des-factures-page.scss',
})
export class RecapDesFacturesPage {
  protected readonly months = inject(RecapMonths);
  private readonly api = inject(IssuedInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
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
  /** Déclarer un règlement écrit au registre. */
  protected readonly canDeclare = computed(() => this.permissions.can('b2b_accounting:write'));
  /** Chacun relit l'autre : une vente reprise grossit l'export, le premier fichier ouvre la date. */
  protected readonly ledgerExportBar = viewChild(LedgerExportBar);
  protected readonly retailSalesPanel = viewChild(RetailSalesPanel);

  protected readonly filters = signal<RecapFilters>(
    filtersFromParams((name) => this.route.snapshot.queryParamMap.get(name)),
  );
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  /** Le geste en vol : un id de pièce, `zip`, ou `null`. */
  protected readonly busy = signal<string | null>(null);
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

  protected async download(row: InvoiceRecapRowView): Promise<void> {
    this.busy.set(row.invoiceId);
    try {
      saveBlob(await this.api.document(row.invoiceId), row.fileName);
      await this.record([row.invoiceId]);
      this.notify.success(`${row.fileName} téléchargé`);
    } catch (error) {
      this.notify.error(error, `Le PDF de ${row.number} n’a pas pu être téléchargé.`);
    } finally {
      this.busy.set(null);
    }
  }

  /** Un zip `factures-AAMM.zip` par mois de la sélection : les noms de PDF sont numérotés dans leur mois. */
  protected async downloadSelection(): Promise<void> {
    const byMonth = new Map<string, string[]>();
    for (const id of this.selected()) {
      const month = this.months.monthOf().get(id);
      if (month === undefined) continue;
      byMonth.set(month, [...(byMonth.get(month) ?? []), id]);
    }
    const saved: string[] = [];
    this.busy.set('zip');
    try {
      for (const [month, ids] of byMonth) {
        saveBlob(await this.api.recapArchive(month, ids), archiveFileName(month));
        saved.push(...ids);
      }
      this.selected.set(new Set());
    } catch (error) {
      this.notify.error(error, 'Le zip des factures cochées n’a pas pu être préparé.');
    } finally {
      try {
        if (saved.length > 0) {
          await this.record(saved);
          this.notify.success(
            saved.length === 1
              ? '1 PDF téléchargé, inscrit à l’historique'
              : `${String(saved.length)} PDF téléchargés, inscrit à l’historique`,
          );
        }
      } catch (error) {
        this.notify.error(error, 'Le téléchargement n’a pas pu être inscrit à l’historique.');
      }
      this.busy.set(null);
    }
  }

  protected showHistory(row: InvoiceRecapRowView): void {
    this.panels.open(RecapHistoryPanel, { data: { row } });
  }

  /** « Impayée » passe par une confirmation et son motif ; les deux autres gestes partent aussitôt. */
  protected async settle(row: InvoiceRecapRowView, gesture: SettlementGesture): Promise<void> {
    if (gesture === 'unpaid') {
      await this.declareUnpaid(row);
      return;
    }
    const subject = `declare:${row.invoiceId}:${gesture}`;
    this.busy.set(row.invoiceId);
    try {
      await this.api.declarePayment(
        row.invoiceId,
        { state: gesture },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      await this.months.reloadMonthsOf([row.invoiceId]);
      this.notify.success(gestureOutcome(gesture, row.number, this.months.rowOf(row.invoiceId)));
    } catch (error) {
      this.notify.error(error, `Le règlement de ${row.number} n’a pas pu être déclaré.`);
    } finally {
      this.busy.set(null);
    }
  }

  private async declareUnpaid(row: InvoiceRecapRowView): Promise<void> {
    const declared = await this.panels.open(DeclareUnpaidDialog, { data: { row } }).closed;
    if (declared !== true) return;
    this.notify.success(`${row.number} déclarée impayée, inscrit à l’historique`);
    try {
      await this.months.reloadMonthsOf([row.invoiceId]);
    } catch (error) {
      this.notify.error(error, 'La liste n’a pas pu être relue. Rechargez la page.');
    }
  }

  /** Le téléchargement a eu lieu : on l'inscrit, puis on relit ses mois pour montrer « par X le … ». */
  private async record(ids: readonly string[]): Promise<void> {
    const subject = downloadSubject(ids);
    await this.api.recordDownloads(ids, this.intents.keyFor(subject));
    this.intents.done(subject);
    await this.months.reloadMonthsOf(ids);
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: InvoiceRecapRowView): InvoiceRecapRowView {
    return row;
  }
}
