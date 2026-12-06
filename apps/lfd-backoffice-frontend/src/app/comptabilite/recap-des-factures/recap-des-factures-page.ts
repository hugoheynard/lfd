import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  InvoicePaymentDeclarationState,
  InvoiceRecapRowView,
  InvoiceRecapView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDisclosureComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldSelectComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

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

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'select', label: 'Sélection' },
  { key: 'client', label: 'Client' },
  { key: 'invoice', label: 'Pièce' },
  { key: 'period', label: 'Période facturée' },
  { key: 'amount', label: 'Montant TTC', numeric: true },
  { key: 'means', label: 'Moyen de paiement' },
  { key: 'unpaid', label: 'Impayé' },
  { key: 'cycle', label: 'Cycle de prélèvement' },
  { key: 'pdf', label: 'Facture' },
];

/** Le sujet du geste « télécharger » : une pièce, ou une sélection. */
const downloadSubject = (ids: readonly string[]): string => `download:${[...ids].sort().join(',')}`;

/**
 * **Comptabilité › Récap des factures** : les pièces émises sur un mois,
 * toutes sociétés — le client (enseigne, puis raison sociale), la période,
 * le TTC, le moyen de paiement, l'impayé, le cycle de prélèvement et le PDF.
 *
 * Le règlement est OPTIMISTE : payée sauf signal contraire. Le staff déclare
 * une pièce impayée, puis de nouveau payée ; chaque geste s'inscrit au
 * registre, rien n'est réécrit, et le dernier fait foi. Chaque téléchargement
 * (un PDF, ou le zip `factures-AAMM.zip` d'une sélection) s'inscrit au
 * journal, pour dire « par X le … ».
 */
@Component({
  selector: 'app-recap-des-factures-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDisclosureComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    FoldSelectComponent,
  ],
  templateUrl: './recap-des-factures-page.html',
  styleUrl: './recap-des-factures-page.scss',
})
export class RecapDesFacturesPage {
  private readonly api = inject(IssuedInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  protected readonly month = signal(new Date().toISOString().slice(0, 7));
  protected readonly view = signal<InvoiceRecapView | null>(null);
  protected readonly unpaidOnly = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Le geste en vol : un id de pièce, `zip`, ou `null`. */
  protected readonly busy = signal<string | null>(null);

  protected readonly columns = COLUMNS;
  protected readonly noCycle = NO_CYCLE;
  protected readonly euros = euros;
  protected readonly day = day;
  protected readonly kindLabel = kindLabel;
  protected readonly meansLabel = meansLabel;
  protected readonly cyclePeriodLine = cyclePeriodLine;
  protected readonly settlementBadge = settlementBadge;
  protected readonly byLine = byLine;
  protected readonly declarationLabel = declarationLabel;
  protected readonly monthLabel = computed(() => periodLabel(this.month()));

  protected readonly rows = computed(() => {
    const rows = this.view()?.rows ?? [];
    return this.unpaidOnly() ? rows.filter((row) => row.settlement === 'unpaid') : rows;
  });
  /** Les cycles du mois, dans l'ordre d'apparition — la sélection par cycle. */
  protected readonly cycles = computed(() => [
    ...new Set((this.view()?.rows ?? []).map((row) => cycleKey(row))),
  ]);
  /** Seules les pièces au PDF rangé se cochent : le zip refuserait les autres. */
  protected readonly selectable = computed(() =>
    this.rows().filter((row) => row.documentAvailable),
  );
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly caption = computed(() => {
    const view = this.view();
    return view === null
      ? ''
      : `Net TTC : ${euros(view.netTtcCents)} · Impayé : ${euros(view.unpaidTtcCents)}`;
  });
  protected readonly empty = computed(() => !this.loading() && this.rows().length === 0);
  protected readonly rowKey = (row: InvoiceRecapRowView): string => row.invoiceId;

  constructor() {
    void this.load();
  }

  protected shift(step: number): void {
    this.month.set(shiftMonth(this.month(), step));
    this.selected.set(new Set());
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.view.set(await this.api.recap(this.month()));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le récapitulatif des factures est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleUnpaidOnly(): void {
    this.unpaidOnly.update((only) => !only);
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

  /** Coche les pièces d'un cycle (ou toutes, ou aucune) parmi celles qui se cochent. */
  protected selectCycle(choice: string): void {
    const pool = this.selectable();
    if (choice === 'none') {
      this.selected.set(new Set());
      return;
    }
    const picked = choice === 'all' ? pool : pool.filter((row) => cycleKey(row) === choice);
    this.selected.set(new Set(picked.map((row) => row.invoiceId)));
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

  protected async downloadSelection(): Promise<void> {
    const ids = [...this.selected()];
    const month = this.month();
    this.busy.set('zip');
    try {
      const yymm = `${month.slice(2, 4)}${month.slice(5, 7)}`;
      saveBlob(await this.api.recapArchive(month, ids), `factures-${yymm}.zip`);
      await this.record(ids);
      this.selected.set(new Set());
    } catch (error) {
      this.notify.error(error, 'Le zip des factures cochées n’a pas pu être préparé.');
    } finally {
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
      await this.load();
    } catch (error) {
      this.notify.error(error, `Le règlement de ${row.number} n’a pas pu être déclaré.`);
    } finally {
      this.busy.set(null);
    }
  }

  /** Le téléchargement a eu lieu : on l'inscrit, puis on relit pour montrer « par X le … ». */
  private async record(ids: readonly string[]): Promise<void> {
    const subject = downloadSubject(ids);
    await this.api.recordDownloads(ids, this.intents.keyFor(subject));
    this.intents.done(subject);
    await this.load();
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: InvoiceRecapRowView): InvoiceRecapRowView {
    return row;
  }
}
