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
import type {
  ManualCreditNoteDetailView,
  ManualInvoiceDetailView,
} from '@lfd/backoffice-contracts';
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
import { NotifyService } from '../../../notify.service';
import { CreditNotePanel, type CreditNotePanelData } from '../credit-note-panel/credit-note-panel';
import { ManualInvoiceCalculation } from '../manual-invoice-calculation/manual-invoice-calculation';
import { ManualInvoiceLedger } from '../manual-invoice-ledger/manual-invoice-ledger';
import { ManualInvoiceNotice } from '../manual-invoice-notice/manual-invoice-notice';
import { collectionLabel } from '../manual-invoice-collection-label';
import { BUYER_KIND_LABELS, parisDay } from '../manual-invoice-format';
import { ManualInvoicesService } from '../manual-invoices.service';

type PageState = 'loading' | 'not-found' | 'error' | 'ready';

const CREDIT_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Avoir' },
  { key: 'issuedOn', label: 'Émis le' },
  { key: 'total', label: 'TTC', numeric: true },
  { key: 'pdf', label: 'PDF' },
];

/**
 * **Une facture libre** (`plan-facture-libre.md`, § 2.12 septies et nonies) :
 * ses parties, l'état de son e-mail et de celui de chaque avoir, son calcul
 * figé, ses avoirs, son PDF et celui de chaque avoir, et les gestes
 * « Envoyer la facture », « Envoyer l'avoir » et « Émettre un avoir ».
 *
 * Les PDF sont servis sous le droit des factures libres
 * (`manual_invoices:read`, celui de l'écran), limités aux pièces libres.
 * Envoyer et émettre un avoir demandent `manual_invoices:write` ; l'avoir,
 * qu'il reste quelque chose à reprendre.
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
    ManualInvoiceLedger,
    ManualInvoiceNotice,
  ],
  templateUrl: './manual-invoice-page.html',
  styleUrl: './manual-invoice-page.scss',
})
export class ManualInvoicePage {
  private readonly api = inject(ManualInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<PageState>('loading');
  protected readonly invoice = signal<ManualInvoiceDetailView | null>(null);
  /** La pièce dont le PDF se télécharge (la facture ou un avoir) ; `null` : aucune. */
  protected readonly downloading = signal<string | null>(null);

  protected readonly title = computed(() => {
    const invoice = this.invoice();
    return invoice === null ? 'Facture libre' : `Facture ${invoice.number}`;
  });

  protected readonly canDownload = computed(() => this.permissions.can('manual_invoices:read'));
  protected readonly canSend = computed(() => this.permissions.can('manual_invoices:write'));
  /** Les activités se lisent sous `company_finance:read`. */
  protected readonly canClassify = computed(
    () =>
      this.permissions.can('manual_invoices:write') && this.permissions.can('company_finance:read'),
  );
  protected readonly canCredit = computed(
    () =>
      this.permissions.can('manual_invoices:write') &&
      (this.invoice()?.remainingCreditableCents ?? 0) > 0,
  );

  protected readonly creditColumns = CREDIT_COLUMNS;
  protected readonly creditKey = (row: ManualCreditNoteDetailView): string => row.id;
  protected readonly buyerKinds = BUYER_KIND_LABELS;
  protected readonly collectionLabel = collectionLabel;
  protected readonly today = parisDay(new Date());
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

  /** Le PDF d'une pièce libre : la facture, ou un de ses avoirs. */
  protected async download(piece: { readonly id: string; readonly number: string }): Promise<void> {
    this.downloading.set(piece.id);
    await downloadIssuedInvoicePdf(this.api, this.notify, {
      invoiceId: piece.id,
      number: piece.number,
    });
    this.downloading.set(null);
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
