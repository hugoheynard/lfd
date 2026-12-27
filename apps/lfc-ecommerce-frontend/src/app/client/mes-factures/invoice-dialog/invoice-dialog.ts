import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { IssuedInvoiceView } from '@lfd/contracts';
import type { MyInvoiceSettlementStatus, MyInvoiceSettlementView } from '@lfd/shop-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { ClientInvoices } from '../../client-invoices.service';
import { ClientLocale } from '../../client-locale.service';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { formatCents, formatRate } from '../../format-money';
import { downloadBlob } from '../../mes-commandes/download-blob';
import { dialogSide } from '../../panel-side';
import {
  basisPoints,
  invoiceDay,
  invoiceKind,
  invoiceMeta,
  invoiceQuantity,
  unitPriceLabel,
} from '../invoice-format';

/** Charge d'ouverture : la société, et la pièce à lire. */
export interface InvoiceDialogData {
  readonly companyId: string;
  readonly invoiceId: string;
  /**
   * Son règlement, tel que la liste le lit : la pièce figée ne dit pas
   * qu'elle se règle par virement, la liste si. `null` : un avoir, ou ouvert
   * d'ailleurs.
   */
  readonly settlement?: MyInvoiceSettlementView | null;
  /** L'adresse du lien de paiement tant qu'elle se paie par carte et n'est pas réglée ; `null` sinon. */
  readonly payByCardUrl?: string | null;
  /**
   * La commande que la facture porte à part, telle que la liste la lit : la
   * pièce figée ne le dit pas. Absente pour toute autre pièce.
   */
  readonly separateOrderNumber?: string | undefined;
}

/** Les statuts d'une facture au virement pas encore réglée. */
const TRANSFER_PENDING: ReadonlySet<MyInvoiceSettlementStatus> = new Set([
  'transfer_expected',
  'transfer_overdue',
]);

/** Les statuts d'une facture à payer par carte, sur son lien, pas encore réglée. */
const CARD_PENDING: ReadonlySet<MyInvoiceSettlementStatus> = new Set([
  'card_expected',
  'card_overdue',
]);

/**
 * **Une facture**, en lecture seule (plan `facture-emise.md`) : parties, lignes, ventilation par taux, totaux, mentions, règlement,
 * commandes facturées — tels que la pièce les a figés. Rien n'est recalculé.
 *
 * Un clic sur une facture ouvre ce dialogue directement (règle « Saisir » de
 * l'app : pas de panneau intermédiaire). Le PDF/A-3 Factur-X se télécharge
 * d'ici une fois rendu (E3b) ; tant qu'il ne l'est pas, le dialogue le dit.
 */
@Component({
  selector: 'app-invoice-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './invoice-dialog.html',
  styleUrl: './invoice-dialog.scss',
})
export class InvoiceDialog {
  /** `lg` : une ligne de facture tient ses cinq colonnes sur une rangée. */
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  /** `stack` quand il s'ouvre depuis le panneau de la liste : le panneau reste dessous. */
  static open(
    panels: FoldPanelHostService,
    companyId: string,
    invoiceId: string,
    stack = false,
    settlement: MyInvoiceSettlementView | null = null,
    payByCardUrl: string | null = null,
    separateOrderNumber?: string,
  ): void {
    panels.open<InvoiceDialogData, void>(InvoiceDialog, {
      side: dialogSide(),
      stack,
      data: { companyId, invoiceId, settlement, payByCardUrl, separateOrderNumber },
    });
  }

  readonly data = input.required<InvoiceDialogData>();

  protected readonly t = inject(ClientCopyService).t;
  private readonly locale = inject(ClientLocale).current;
  private readonly invoices = inject(ClientInvoices);

  protected readonly invoice = signal<IssuedInvoiceView | null>(null);
  protected readonly failed = signal(false);
  protected readonly downloading = signal(false);
  protected readonly downloadFailed = signal(false);

  protected readonly copy = computed(() => this.t().account.invoices);
  protected readonly title = computed(() => {
    const invoice = this.invoice();
    return invoice === null
      ? this.copy().title
      : `${invoiceKind(invoice, this.copy())} ${invoice.number}`;
  });
  protected readonly meta = computed(() => {
    const invoice = this.invoice();
    return invoice === null ? '' : invoiceMeta(invoice, this.copy(), this.locale());
  });

  /** « Commande CMD-12, facturée à part » ; `null` pour toute autre pièce. */
  protected readonly separateOrder = computed(() => {
    const number = this.data().separateOrderNumber;
    return number === undefined ? null : fill(this.copy().separateOrder, { number });
  });

  protected readonly payByCardUrl = computed(() => this.data().payByCardUrl ?? null);

  protected readonly euros = formatCents;
  protected readonly rate = formatRate;
  protected readonly quantity = invoiceQuantity;
  protected readonly unitPrice = unitPriceLabel;
  protected readonly percent = basisPoints;

  constructor() {
    effect(() => {
      const { companyId, invoiceId } = this.data();
      untracked(() => void this.load(companyId, invoiceId));
    });
  }

  protected vatRate(rate: number): string {
    return fill(this.copy().vatRate, { rate: formatRate(rate) });
  }

  protected received(day: string | null): string {
    return day === null
      ? this.copy().notReceived
      : fill(this.copy().received, { date: invoiceDay(day, this.locale()) });
  }

  /**
   * Le règlement : le virement reçu qui l'a réglée (servi sur la pièce, d'où
   * qu'on l'ouvre), le virement attendu et la référence à reporter, la carte
   * attendue sur le lien de paiement, le
   * prélèvement et sa RUM, ou la carte qui l'a acquittée (E5a).
   */
  protected means(bill: IssuedInvoiceView): string {
    if (bill.settledByTransferOn !== null) {
      return fill(this.copy().settledByTransfer, {
        date: invoiceDay(bill.settledByTransferOn, this.locale()),
      });
    }
    const status = this.data().settlement?.status;
    if (status !== undefined && TRANSFER_PENDING.has(status)) {
      return fill(this.copy().byTransfer, { reference: bill.number });
    }
    if (status !== undefined && CARD_PENDING.has(status)) {
      return this.copy().byCardLink;
    }
    if (bill.mandateReference !== null) {
      return fill(this.copy().directDebit, { rum: bill.mandateReference });
    }
    return bill.paidOn === null
      ? '—'
      : fill(this.copy().paidByCard, { date: invoiceDay(bill.paidOn, this.locale()) });
  }

  /** Télécharge le PDF rangé, nommé d'après le numéro de la pièce. */
  protected async download(invoice: IssuedInvoiceView): Promise<void> {
    this.downloading.set(true);
    this.downloadFailed.set(false);
    try {
      const blob = await this.invoices.document(this.data().companyId, invoice.invoiceId);
      downloadBlob(`${invoice.number}.pdf`, blob);
    } catch {
      this.downloadFailed.set(true);
    } finally {
      this.downloading.set(false);
    }
  }

  private async load(companyId: string, invoiceId: string): Promise<void> {
    this.failed.set(false);
    try {
      this.invoice.set(await this.invoices.one(companyId, invoiceId));
    } catch {
      this.failed.set(true);
    }
  }
}
