import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { InvoiceRecapRowView, InvoiceRecapView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../notify.service';
import { day, euros } from '../invoice-dossier-format';
import { kindLabel, periodLabel } from '../issued-invoice-format';
import { downloadIssuedInvoicePdf } from '../issued-invoice-pdf';
import { IssuedInvoicesService } from '../issued-invoices.service';
import { cyclePeriodLine, meansLabel, settlementBadge, shiftMonth } from './recap-wording';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'client', label: 'Client' },
  { key: 'invoice', label: 'Pièce' },
  { key: 'period', label: 'Période facturée' },
  { key: 'amount', label: 'Montant TTC', numeric: true },
  { key: 'means', label: 'Moyen de paiement' },
  { key: 'settlement', label: 'Règlement' },
  { key: 'cycle', label: 'Cycle de prélèvement' },
  { key: 'pdf', label: 'Facture' },
];

/**
 * **Comptabilité › Récap des factures** : les pièces émises sur un mois,
 * toutes sociétés — le client (enseigne, puis raison sociale), la période
 * facturée, le TTC, le moyen de paiement figé, le règlement, le cycle de
 * prélèvement qui l'encaisse (une clôture mutualisée dit une période par
 * rythme) et le PDF quand il est rangé. Le règlement est OPTIMISTE : réglée
 * sauf rejet bancaire non résolu ou virement échu non reçu, jugé au serveur.
 */
@Component({
  selector: 'app-recap-des-factures-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './recap-des-factures-page.html',
  styleUrl: './recap-des-factures-page.scss',
})
export class RecapDesFacturesPage {
  private readonly api = inject(IssuedInvoicesService);
  private readonly notify = inject(NotifyService);

  protected readonly month = signal(new Date().toISOString().slice(0, 7));
  protected readonly view = signal<InvoiceRecapView | null>(null);
  protected readonly unpaidOnly = signal(false);
  protected readonly rows = computed(() => {
    const rows = this.view()?.rows ?? [];
    return this.unpaidOnly() ? rows.filter((row) => row.settlement === 'unpaid') : rows;
  });
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly downloading = signal<string | null>(null);

  protected readonly columns = COLUMNS;
  protected readonly euros = euros;
  protected readonly day = day;
  protected readonly kindLabel = kindLabel;
  protected readonly meansLabel = meansLabel;
  protected readonly cyclePeriodLine = cyclePeriodLine;
  protected readonly monthLabel = computed(() => periodLabel(this.month()));
  protected readonly settlementBadge = settlementBadge;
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

  protected async download(row: InvoiceRecapRowView): Promise<void> {
    this.downloading.set(row.invoiceId);
    await downloadIssuedInvoicePdf(this.api, this.notify, row);
    this.downloading.set(null);
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: InvoiceRecapRowView): InvoiceRecapRowView {
    return row;
  }
}
