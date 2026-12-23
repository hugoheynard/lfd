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
import type {
  InvoicePaymentDeclarationState,
  InvoiceRecapRowView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDisclosureComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { day, euros } from '../invoice-dossier-format';
import { kindLabel, periodLabel } from '../issued-invoice-format';
import { IssuedInvoicesService } from '../issued-invoices.service';
import {
  byLine,
  cycleKey,
  cyclePeriodLine,
  declarationLabel,
  meansLabel,
  NO_CYCLE,
  settlementBadge,
  shiftMonth,
} from './recap-wording';
import {
  archiveFileName,
  filtersFromParams,
  matchesFilters,
  MEANS_FILTER_OPTIONS,
  newestFirst,
  paramsOfFilters,
  type RecapFilters,
  recapTotalsOf,
  STATE_FILTER_OPTIONS,
} from './recap-filters';
import { LedgerExportBar } from './ledger-export-bar/ledger-export-bar';
import { RetailSalesPanel } from './retail-sales-panel/retail-sales-panel';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'select', label: 'Sélection' },
  { key: 'issued', label: 'Émise le' },
  // La référence et son PDF ensemble (Hugo, 2026-12-07) : c'est ce que le
  // comptable cherche et rapproche, il la lit en tête de ligne.
  { key: 'invoice', label: 'Facture' },
  { key: 'client', label: 'Client' },
  { key: 'amount', label: 'Montant TTC', numeric: true },
  { key: 'period', label: 'Période facturée' },
  { key: 'means', label: 'Moyen de paiement' },
  { key: 'unpaid', label: 'État' },
  { key: 'cycle', label: 'Lot de prélèvement' },
];

/** Au-delà de tant de mois d'affilée sans pièce, la liste s'arrête : rien n'a été émis avant. */
export const RECAP_EMPTY_MONTHS_LIMIT = 24;

/** Un mois chargé, tel que le serveur l'a rendu. */
interface LoadedMonth {
  readonly month: string;
  readonly rows: readonly InvoiceRecapRowView[];
}

/** Le sujet du geste « télécharger » : une pièce, ou une sélection. */
const downloadSubject = (ids: readonly string[]): string => `download:${[...ids].sort().join(',')}`;

/**
 * **Comptabilité › Récap des factures** : une seule liste des pièces émises,
 * toutes sociétés, la plus récente en haut. Le mois reste l'unité de lecture
 * (le serveur, l'archive et les noms de PDF en dépendent) : l'écran lit le
 * mois en cours, puis le précédent à chaque « Charger plus » ou quand le bas
 * de la liste paraît, et filtre les mois chargés — période, moyen, état,
 * client, gardés dans l'adresse — le client (enseigne, puis raison sociale), la période,
 * le TTC, le moyen de paiement, l'impayé, le lot de prélèvement et le PDF.
 *
 * Le règlement est OPTIMISTE : payée sauf signal contraire. Le staff déclare
 * une pièce impayée, puis de nouveau payée ; chaque geste s'inscrit au
 * registre, rien n'est réécrit, et le dernier fait foi. Chaque téléchargement
 * (un PDF, ou un zip `factures-AAMM.zip` par mois de la sélection) s'inscrit au
 * journal, pour dire « par X le … ».
 */
@Component({
  selector: 'app-recap-des-factures-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyCell,
    LedgerExportBar,
    RetailSalesPanel,
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldDateComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDisclosureComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './recap-des-factures-page.html',
  styleUrl: './recap-des-factures-page.scss',
})
export class RecapDesFacturesPage {
  private readonly api = inject(IssuedInvoicesService);
  private readonly notify = inject(NotifyService);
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
  /** Chacun relit l'autre : une vente reprise grossit l'export, le premier fichier ouvre la date. */
  protected readonly ledgerExportBar = viewChild(LedgerExportBar);
  protected readonly retailSalesPanel = viewChild(RetailSalesPanel);

  /** Les mois chargés, du plus récent au plus ancien. */
  protected readonly months = signal<readonly LoadedMonth[]>([]);
  /** Le prochain mois à lire, en remontant. */
  private readonly nextMonth = signal(new Date().toISOString().slice(0, 7));
  /** Les mois d'affilée sans pièce, au bout de la liste. */
  private readonly emptyStreak = signal(0);
  protected readonly loading = signal(false);
  /** L'échec du dernier mois demandé ; les mois déjà là restent. */
  protected readonly loadError = signal<{
    readonly month: string;
    readonly message: string;
  } | null>(null);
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
  protected readonly noCycle = NO_CYCLE;
  protected readonly meansOptions = MEANS_FILTER_OPTIONS;
  protected readonly stateOptions = STATE_FILTER_OPTIONS;
  protected readonly euros = euros;
  protected readonly day = day;
  protected readonly kindLabel = kindLabel;
  protected readonly meansLabel = meansLabel;
  protected readonly cyclePeriodLine = cyclePeriodLine;
  protected readonly settlementBadge = settlementBadge;
  protected readonly byLine = byLine;
  protected readonly declarationLabel = declarationLabel;
  protected readonly periodLabel = periodLabel;

  /** Le mois chargé d'où vient chaque pièce : l'archive se demande par mois. */
  private readonly monthOf = computed(
    () =>
      new Map(
        this.months().flatMap(({ month, rows }) =>
          rows.map((row) => [row.invoiceId, month] as const),
        ),
      ),
  );
  protected readonly rows = computed(() => {
    const filters = this.filters();
    return this.months()
      .flatMap(({ rows }) => rows)
      .filter((row) => matchesFilters(row, filters))
      .sort(newestFirst);
  });
  /** Le mois du filtre « Du » : on ne remonte pas plus loin. */
  private readonly floorMonth = computed(() => this.filters().from.slice(0, 7));
  /** Pourquoi la liste ne remonte plus ; `null` tant qu'elle peut. */
  protected readonly endReason = computed((): string | null => {
    const floor = this.floorMonth();
    if (floor !== '' && this.nextMonth() < floor) {
      return `Toutes les pièces depuis le ${day(this.filters().from)} sont chargées.`;
    }
    if (this.emptyStreak() >= RECAP_EMPTY_MONTHS_LIMIT) {
      const oldest = [...this.months()].reverse().find((loaded) => loaded.rows.length > 0);
      return oldest === undefined
        ? `Aucune pièce sur les ${String(RECAP_EMPTY_MONTHS_LIMIT)} derniers mois.`
        : `Plus de pièce avant ${periodLabel(oldest.month)}.`;
    }
    return null;
  });
  protected readonly canLoadMore = computed(() => this.endReason() === null);
  protected readonly oldestLoaded = computed(() => this.months().at(-1)?.month ?? null);
  /** Les lots de prélèvement des pièces affichées, dans l'ordre d'apparition — la sélection par lot. */
  protected readonly cycleOptions = computed(() => [
    { value: 'all', label: 'Toutes les factures au PDF produit' },
    ...[...new Set(this.rows().map((row) => cycleKey(row)))].map((cycle) => ({
      value: cycle,
      label: cycle === NO_CYCLE ? 'Sans lot de prélèvement' : `Lot ${cycle}`,
    })),
    { value: 'none', label: 'Aucune' },
  ]);
  /** Seules les pièces au PDF rangé se cochent : le zip refuserait les autres. */
  protected readonly selectable = computed(() =>
    this.rows().filter((row) => row.documentAvailable),
  );
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly caption = computed(() => {
    const totals = recapTotalsOf(this.rows());
    const count = `${String(totals.count)} pièce${totals.count > 1 ? 's' : ''}`;
    return `${count} · Net TTC : ${euros(totals.netTtcCents)} · Impayé : ${euros(totals.unpaidTtcCents)}`;
  });
  /** Rien encore à montrer : le premier mois n'est pas arrivé. */
  protected readonly firstLoad = computed(
    () => this.months().length === 0 && this.loadError() === null,
  );
  protected readonly empty = computed(() => !this.loading() && this.rows().length === 0);
  protected readonly rowKey = (row: InvoiceRecapRowView): string => row.invoiceId;

  constructor() {
    // Le bas de la liste paraît, ou un « Du » remonte plus loin que les mois
    // chargés : on lit le mois suivant, un à la fois.
    effect(() => {
      const floor = this.floorMonth();
      const wantsMore = this.sentinelVisible() || (floor !== '' && this.nextMonth() >= floor);
      if (wantsMore && this.canLoadMore() && !this.loading() && this.loadError() === null) {
        void this.loadMore();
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
    void this.loadMore();
  }

  /** Lit le mois suivant (en remontant) et le met au bout de la liste. */
  protected async loadMore(): Promise<void> {
    if (this.loading() || !this.canLoadMore()) return;
    const month = this.nextMonth();
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.recap(month);
      this.months.update((loaded) => [...loaded, { month, rows: view.rows }]);
      this.emptyStreak.update((streak) => (view.rows.length === 0 ? streak + 1 : 0));
      this.nextMonth.set(shiftMonth(month, -1));
    } catch (caught) {
      this.loadError.set({
        month,
        message: httpErrorMessage(caught, `Les pièces de ${periodLabel(month)} sont illisibles.`),
      });
    } finally {
      this.loading.set(false);
    }
  }

  protected setFilter<K extends keyof RecapFilters>(key: K, value: RecapFilters[K]): void {
    this.filters.update((filters) => ({ ...filters, [key]: value }));
    this.selected.set(new Set());
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: paramsOfFilters(this.filters()),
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

  /** Coche les pièces affichées d'un lot de prélèvement (ou toutes, ou aucune) parmi celles qui se cochent. */
  protected selectCycle(choice: string): void {
    const pool = this.selectable();
    if (choice === 'none') {
      this.selected.set(new Set());
      return;
    }
    const picked = choice === 'all' ? pool : pool.filter((row) => cycleKey(row) === choice);
    this.selected.set(new Set(picked.map((row) => row.invoiceId)));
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
      const month = this.monthOf().get(id);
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
        if (saved.length > 0) await this.record(saved);
      } catch (error) {
        this.notify.error(error, 'Le téléchargement n’a pas pu être inscrit à l’historique.');
      }
      this.busy.set(null);
    }
  }

  protected async declare(
    row: InvoiceRecapRowView,
    state: InvoicePaymentDeclarationState,
  ): Promise<void> {
    const subject = `declare:${row.invoiceId}:${state}`;
    this.busy.set(row.invoiceId);
    try {
      await this.api.declarePayment(row.invoiceId, state, this.intents.keyFor(subject));
      this.intents.done(subject);
      await this.reloadMonthsOf([row.invoiceId]);
    } catch (error) {
      this.notify.error(error, `Le règlement de ${row.number} n’a pas pu être déclaré.`);
    } finally {
      this.busy.set(null);
    }
  }

  /** Le téléchargement a eu lieu : on l'inscrit, puis on relit ses mois pour montrer « par X le … ». */
  private async record(ids: readonly string[]): Promise<void> {
    const subject = downloadSubject(ids);
    await this.api.recordDownloads(ids, this.intents.keyFor(subject));
    this.intents.done(subject);
    await this.reloadMonthsOf(ids);
  }

  /** Relit les seuls mois qui portent ces pièces ; les autres restent tels quels. */
  private async reloadMonthsOf(ids: readonly string[]): Promise<void> {
    const months = new Set(ids.map((id) => this.monthOf().get(id)).filter((m) => m !== undefined));
    for (const month of months) {
      const view = await this.api.recap(month);
      this.months.update((loaded) =>
        loaded.map((entry) => (entry.month === month ? { month, rows: view.rows } : entry)),
      );
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: InvoiceRecapRowView): InvoiceRecapRowView {
    return row;
  }
}
