import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import type { ManualCreditNoteView, ManualInvoiceDetailView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import { downloadIssuedInvoicePdf } from '../../../comptabilite/issued-invoice-pdf';
import { IssuedInvoicesService } from '../../../comptabilite/issued-invoices.service';
import { NotifyService } from '../../../notify.service';
import { CreditNotePanel, type CreditNotePanelData } from '../credit-note-panel/credit-note-panel';
import { ManualInvoiceCalculation } from '../manual-invoice-calculation/manual-invoice-calculation';
import { BUYER_KIND_LABELS } from '../manual-invoice-format';
import { ManualInvoicesService } from '../manual-invoices.service';

type PageState = 'loading' | 'not-found' | 'error' | 'ready';

const CREDIT_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Avoir' },
  { key: 'issuedOn', label: 'Émis le' },
  { key: 'total', label: 'TTC', numeric: true },
];

/**
 * **Une facture libre** (`plan-facture-libre.md`, § 2.12 septies) : ses
 * parties, son calcul figé, ses avoirs, son PDF, et le geste « Émettre un
 * avoir ».
 *
 * Le PDF est servi par la route des pièces émises, sous `b2b_accounting:read` :
 * sans ce droit, le bouton n'est pas offert. L'avoir demande
 * `manual_invoices:write`, et qu'il reste quelque chose à reprendre.
 */
@Component({
  selector: 'app-manual-invoice-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ManualInvoiceCalculation,
  ],
  templateUrl: './manual-invoice-page.html',
  styleUrl: './manual-invoice-page.scss',
})
export class ManualInvoicePage {
  private readonly api = inject(ManualInvoicesService);
  private readonly pieces = inject(IssuedInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<PageState>('loading');
  protected readonly invoice = signal<ManualInvoiceDetailView | null>(null);
  protected readonly downloading = signal(false);

  protected readonly title = computed(() => {
    const invoice = this.invoice();
    return invoice === null ? 'Facture libre' : `Facture ${invoice.number}`;
  });

  protected readonly canDownload = computed(() => this.permissions.can('b2b_accounting:read'));
  protected readonly canCredit = computed(
    () =>
      this.permissions.can('manual_invoices:write') &&
      (this.invoice()?.remainingCreditableCents ?? 0) > 0,
  );

  protected readonly creditColumns = CREDIT_COLUMNS;
  protected readonly creditKey = (row: ManualCreditNoteView): string => row.id;
  protected readonly buyerKinds = BUYER_KIND_LABELS;
  protected readonly euros = euros;
  protected readonly day = day;

  constructor() {
    effect(() => {
      void this.load(this.id());
    });
  }

  protected async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.invoice.set(await this.api.one(id));
      this.state.set('ready');
    } catch (caught) {
      this.invoice.set(null);
      this.state.set(
        caught instanceof HttpErrorResponse && caught.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  protected deliveryLabel(invoice: ManualInvoiceDetailView): string {
    const period = invoice.deliveryPeriod;
    if (period === null) {
      return '';
    }
    return period.start === period.end
      ? `Le ${day(period.start)}`
      : `Du ${day(period.start)} au ${day(period.end)}`;
  }

  protected async download(): Promise<void> {
    const invoice = this.invoice();
    if (invoice === null) {
      return;
    }
    this.downloading.set(true);
    await downloadIssuedInvoicePdf(this.pieces, this.notify, {
      invoiceId: invoice.id,
      number: invoice.number,
    });
    this.downloading.set(false);
  }

  protected async credit(): Promise<void> {
    const invoice = this.invoice();
    if (invoice === null) {
      return;
    }
    const data: CreditNotePanelData = {
      invoiceId: invoice.id,
      number: invoice.number,
      remainingCreditableCents: invoice.remainingCreditableCents,
    };
    const done = await this.panels.open<CreditNotePanelData, boolean>(CreditNotePanel, {
      data,
      width: 'md',
    }).closed;
    if (done === true) {
      await this.load(invoice.id);
    }
  }
}
