import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  EstablishedRetailInvoiceView,
  RetailInvoiceDeskView,
} from '@lfd/backoffice-contracts';
import type { AdminOrderView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { day, euros } from '../../comptabilite/invoice-dossier-format';
import { IssuedInvoicesService } from '../../comptabilite/issued-invoices.service';
import { parisDateTime } from '../../finance/manual-invoicing/manual-invoice-format';
import { NotifyService } from '../../notify.service';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { PdfPrinter } from '../../shared/print-pdf/pdf-printer';
import { DocumentRow } from '../document-row/document-row';
import { OrderInvoicesCard } from '../order-invoices-card/order-invoices-card';
import { OrderMailsStore } from '../order-mails.store';
import {
  RetailInvoiceDialog,
  type RetailInvoiceDialogData,
} from '../retail-invoice-dialog/retail-invoice-dialog';
import { RetailInvoiceService } from '../retail-invoice.service';

/**
 * **La facture d'un particulier**, sur sa commande
 * (`facture-carte-et-remboursements.md`, « La facture d'un particulier ») :
 * l'établir à sa demande, dire pourquoi on ne le peut pas, ou montrer celle qui
 * est émise, ses avoirs et son e-mail, qui ne part que d'un clic.
 *
 * Elle tient la place de `OrderInvoicesCard` dans les pièces d'une telle
 * commande : une seule facture à l'écran. Rien ne se lit pour la commande d'un
 * pro (`receiptAvailable` absent), ni sans `b2b_accounting:read`.
 */
@Component({
  selector: 'app-order-retail-invoice-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DocumentRow,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    OrderInvoicesCard,
  ],
  templateUrl: './order-retail-invoice-card.html',
  styleUrl: './order-retail-invoice-card.scss',
})
export class OrderRetailInvoiceCard {
  readonly order = input.required<Pick<AdminOrderView, 'id' | 'receiptAvailable'>>();
  /** La facture est établie, ou son e-mail parti : la fiche se relit. */
  readonly changed = output();

  private readonly api = inject(RetailInvoiceService);
  private readonly invoices = inject(IssuedInvoicesService);
  private readonly mails = inject(OrderMailsStore);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly printer = inject(PdfPrinter);
  private readonly intents = new GestureIntents();

  /** La commande à lire ; `null` : pas celle d'un particulier, ou pas le droit. */
  private readonly orderId = computed(() => {
    const { id, receiptAvailable } = this.order();
    return receiptAvailable !== undefined && this.permissions.can('b2b_accounting:read')
      ? id
      : null;
  });
  protected readonly shown = computed(() => this.orderId() !== null);
  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));
  /** Sans vente enregistrée, le refus est une attente ou un état normal, pas une alerte. */
  protected readonly refusalTone = computed(() =>
    this.order().receiptAvailable === true ? 'warning' : 'info',
  );

  protected readonly desk = signal<RetailInvoiceDeskView | null>(null);
  /** Le nombre de lectures abouties : les avoirs se relisent avec la facture. */
  protected readonly reads = signal(0);
  protected readonly loadError = signal<string | null>(null);
  protected readonly refreshing = signal(false);
  protected readonly confirming = signal(false);
  protected readonly sending = signal(false);
  protected readonly sendError = signal<string | null>(null);
  /** Le jour qu'aura l'écriture d'une vente passée ; `null` : le geste n'est pas offert. */
  protected readonly pastEntryDay = computed(() => this.desk()?.pastSale?.entryDay ?? null);
  protected readonly confirmingPast = signal(false);
  protected readonly recording = signal(false);
  protected readonly pastSaleError = signal<string | null>(null);
  /** Écarte la réponse d'une lecture dépassée par une autre. */
  private generation = 0;

  constructor() {
    effect(() => {
      const id = this.orderId();
      untracked(() => {
        this.generation += 1;
        this.desk.set(null);
        this.pastSaleError.set(null);
        if (id !== null) {
          void this.read(id);
        }
      });
    });
  }

  /** « Facture du 22 déc. 2026 · Jeanne Martin · 21,00 € · avoirs : 4,00 € ». */
  protected meta(invoice: EstablishedRetailInvoiceView): string {
    const credited =
      invoice.creditedTtcCents === 0 ? '' : ` · avoirs : ${euros(invoice.creditedTtcCents)}`;
    return `Facture du ${day(invoice.issuedOn)} · ${invoice.buyerName} · ${euros(invoice.totalTtcCents)}${credited}`;
  }

  /** Où en est son e-mail, en une phrase. */
  protected noticeLine({ notice }: EstablishedRetailInvoiceView): string {
    switch (notice.state) {
      case 'sent':
        return notice.sentAt === null
          ? 'Envoyée par e-mail.'
          : `Envoyée par e-mail le ${parisDateTime(notice.sentAt)}.`;
      case 'held':
        return `Pas encore envoyée. Adresse : ${notice.recipients.join(', ')}.`;
      case 'pending':
        return 'L’e-mail est en cours d’envoi.';
      case 'no_recipient':
        return 'Pas d’adresse e-mail : télécharger le PDF et le remettre au client.';
    }
  }

  protected sendMessage({ notice }: EstablishedRetailInvoiceView): string {
    return `La facture partira à ${notice.recipients.join(', ')}. Un e-mail parti ne se rattrape pas.`;
  }

  /** Relit en gardant ce qui est à l'écran : le focus reste où il est. */
  protected async refresh(): Promise<void> {
    const id = this.orderId();
    if (id === null || this.refreshing()) {
      return;
    }
    this.refreshing.set(true);
    try {
      await this.read(id);
    } finally {
      this.refreshing.set(false);
    }
  }

  protected establish(desk: RetailInvoiceDeskView): void {
    if (desk.prefill === null) {
      return;
    }
    const data: RetailInvoiceDialogData = {
      orderId: desk.orderId,
      orderNumber: desk.orderNumber,
      prefill: desk.prefill,
    };
    const ref = this.panels.open<RetailInvoiceDialogData, boolean>(RetailInvoiceDialog, { data });
    void ref.closed.then((established) => {
      if (established === true) {
        this.changed.emit();
        return;
      }
      // Fermé après un refus ou une coupure : la facture existe peut-être déjà.
      void this.refresh();
    });
  }

  protected download(invoice: EstablishedRetailInvoiceView): void {
    void this.withPdf(invoice, (blob) => {
      this.printer.download(blob, `${invoice.number}.pdf`);
    });
  }

  protected print(invoice: EstablishedRetailInvoiceView): void {
    void this.withPdf(invoice, (blob) => {
      this.printer.print(blob);
    });
  }

  protected pastSaleMessage(entryDay: string): string {
    return (
      `La vente partira dans le prochain export comptable, au ${day(entryDay)}. ` +
      'Vérifier avec le cabinet qu’il ne l’a pas déjà comptée. Une vente enregistrée ne s’annule pas.'
    );
  }

  protected async recordPastSale(): Promise<void> {
    const id = this.orderId();
    if (id === null || this.recording()) {
      return;
    }
    this.recording.set(true);
    this.pastSaleError.set(null);
    try {
      await sentOnce(this.intents, `past-sale:${id}`, (key) => this.api.recordPastSale(id, key));
      this.notify.success('Vente enregistrée : son reçu est disponible.');
      await this.refresh();
      this.changed.emit();
    } catch (caught) {
      this.pastSaleError.set(httpErrorMessage(caught, 'La vente n’a pas pu être enregistrée.'));
    } finally {
      this.recording.set(false);
      this.confirmingPast.set(false);
    }
  }

  protected async send(invoice: EstablishedRetailInvoiceView): Promise<void> {
    const id = this.orderId();
    if (id === null || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.sendError.set(null);
    try {
      await sentOnce(this.intents, invoice.invoiceId, (key) => this.api.sendNotice(id, key));
      this.notify.success(`${invoice.number} part par e-mail.`);
      void this.mails.reload(id);
      this.changed.emit();
    } catch (caught) {
      this.sendError.set(httpErrorMessage(caught, `${invoice.number} n’est pas partie.`));
    } finally {
      this.sending.set(false);
      this.confirming.set(false);
    }
  }

  private async read(id: string): Promise<void> {
    const generation = ++this.generation;
    this.loadError.set(null);
    try {
      const desk = await this.api.desk(id);
      if (generation === this.generation) {
        this.desk.set(desk);
        this.reads.update((count) => count + 1);
      }
    } catch (caught) {
      if (generation === this.generation) {
        this.loadError.set(
          httpErrorMessage(caught, 'La facture de cette commande n’a pas pu être lue.'),
        );
      }
    }
  }

  private async withPdf(
    invoice: EstablishedRetailInvoiceView,
    use: (blob: Blob) => void,
  ): Promise<void> {
    try {
      use(await this.invoices.document(invoice.invoiceId));
    } catch (caught) {
      this.notify.error(caught, await blobRefusalMessage(caught));
    }
  }
}
