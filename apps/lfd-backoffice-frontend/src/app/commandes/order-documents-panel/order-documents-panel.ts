import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
  ORDER_DOC_INVOICE,
  SectionTitle,
  orderDocuments,
  type OrderDocument,
} from '@lfd/b2b-ui/order';
import { orderDocumentFileName, type AdminOrderView } from '@lfd/contracts';
import { FoldButtonComponent } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { PdfPrinter } from '../../shared/print-pdf/pdf-printer';
import { isOrderSheet } from '../commande-page/order-sheet-key';
import { orderDocumentCustomer } from '../order-document-customer';
import { DocumentRow } from '../document-row/document-row';
import { HandoverProofCard } from '../handover-proof-card/handover-proof-card';
import { OrderDeliveryNotesCard } from '../order-delivery-notes-card/order-delivery-notes-card';
import { OrderInvoicesCard } from '../order-invoices-card/order-invoices-card';
import { OrderMailsCard } from '../order-mails-card/order-mails-card';
import { OrderRetailInvoiceCard } from '../order-retail-invoice-card/order-retail-invoice-card';
import { OrderSalesTermsCard } from '../order-sales-terms-card/order-sales-terms-card';
import { AdminOrdersService } from '../orders.service';

/**
 * Le reçu d'une vente à un particulier, bâti par le serveur sur la vente
 * enregistrée. Jamais « ticket de caisse » ni « facture ».
 */
const RECEIPT: OrderDocument = {
  key: 'receipt',
  label: 'Reçu',
  icon: 'receipt',
  hint: 'Établi sur la vente enregistrée.',
};

/**
 * **L'onglet « Documents » d'une commande** — une seule liste, rangée par
 * groupes, chaque ligne sur le même modèle (`app-document-row`) :
 *
 * - **Pièces** : la confirmation de commande, les bons de livraison, la
 *   facture et les avoirs, le reçu d'un particulier — chacune « Télécharger » et « Imprimer » ; une
 *   pièce qui n'existe pas encore dit pourquoi, sans bouton ;
 * - **Envois** : chaque e-mail, son objet, sa date, son étape ;
 * - **Conditions** : les CGV de la commande, avec leur PDF ;
 * - **Preuve** : la preuve de livraison, s'il y en a une.
 *
 * Un groupe sans ligne ne s'affiche pas. Au bureau, les pièces à gauche, le
 * reste à droite ; plus étroit, une seule colonne.
 */
@Component({
  selector: 'app-order-documents-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DocumentRow,
    FoldButtonComponent,
    HandoverProofCard,
    NgTemplateOutlet,
    OrderDeliveryNotesCard,
    OrderInvoicesCard,
    OrderMailsCard,
    OrderRetailInvoiceCard,
    OrderSalesTermsCard,
    SectionTitle,
  ],
  templateUrl: './order-documents-panel.html',
  styleUrl: './order-documents-panel.scss',
})
export class OrderDocumentsPanel {
  readonly order = input.required<AdminOrderView>();
  /** Avancé après une décision de départ : les bons de livraison se relisent. */
  readonly notesRefresh = input(0);
  /** Une pièce est née ou partie : la fiche se relit. */
  readonly changed = output();

  private readonly api = inject(AdminOrdersService);
  private readonly printer = inject(PdfPrinter);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** La commande d'un particulier : l'API ne sert ce champ que pour elle. */
  protected readonly retail = computed(() => this.order().receiptAvailable !== undefined);

  private readonly documents = computed<readonly OrderDocument[]>(() =>
    orderDocuments(this.order()),
  );
  /** La confirmation de commande, en tête des pièces. */
  protected readonly sheet = computed(() => this.documents().filter((d) => isOrderSheet(d.key)));
  /**
   * Les autres pièces de la commande elle-même, après les bons et factures : le
   * reçu quand il existe, puis la facture du mois — tue quand la ligne « Facture »
   * d'un particulier dit déjà où elle en est.
   */
  protected readonly others = computed<readonly OrderDocument[]>(() => [
    ...(this.order().receiptAvailable === true ? [RECEIPT] : []),
    ...this.documents().filter(
      (d) =>
        !isOrderSheet(d.key) &&
        !(
          d.key === ORDER_DOC_INVOICE &&
          this.retail() &&
          this.permissions.can('b2b_accounting:read')
        ),
    ),
  ]);
  /** Le client que les documents impriment — il entre dans le nom des fichiers. */
  protected readonly customerName = computed(() => orderDocumentCustomer(this.order()));

  protected download(key: string): void {
    void this.withPdf(key, (blob, order) => {
      this.printer.download(
        blob,
        orderDocumentFileName(
          order.orderNumber,
          orderDocumentCustomer(order),
          key === RECEIPT.key ? 'recu' : 'confirmation',
        ),
      );
    });
  }

  protected print(key: string): void {
    void this.withPdf(key, (blob) => {
      this.printer.print(blob);
    });
  }

  /**
   * Deux pièces de la commande elle-même existent en PDF : la confirmation — le
   * MÊME document que celui du client, sous la même clé d'archive — et le reçu
   * d'un particulier. La facture du mois n'a pas de bouton : elle est
   * indisponible.
   */
  private async withPdf(
    key: string,
    use: (blob: Blob, order: AdminOrderView) => void,
  ): Promise<void> {
    const order = this.order();
    if (key === RECEIPT.key) {
      await this.withReceipt(order, use);
      return;
    }
    if (!isOrderSheet(key)) {
      return;
    }
    try {
      use(await this.api.sheetPdf(order.id), order);
    } catch {
      this.notify.error("La confirmation de commande n'a pas pu être lue.");
    }
  }

  /** Un refus du reçu dit pourquoi la vente manque : la phrase du serveur, telle quelle. */
  private async withReceipt(
    order: AdminOrderView,
    use: (blob: Blob, order: AdminOrderView) => void,
  ): Promise<void> {
    try {
      use(await this.api.receiptPdf(order.id), order);
    } catch (error) {
      this.notify.error(error, await blobRefusalMessage(error));
    }
  }
}
