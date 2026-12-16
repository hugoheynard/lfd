import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { invoiceAmount, validationBlockers } from '../data/invoice-words';

/**
 * **Valider la facture** (`plan-stock.md`, § 4.7) : ce que le geste fait au
 * stock, ce qui le retient, puis le geste. Aucun appel : la page envoie.
 */
@Component({
  selector: 'app-invoice-validation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './invoice-validation-card.html',
  styleUrl: './invoice-validation-card.scss',
})
export class InvoiceValidationCard {
  readonly invoice = input.required<FolieShopSupplierInvoiceView>();
  readonly busy = input(false);
  readonly confirmed = output();

  readonly blockers = computed(() => validationBlockers(this.invoice()));
  /** Un prix facturé différent : la validation touche à la valeur du stock. */
  protected readonly changesStock = computed(() =>
    this.invoice().lines.some((line) => line.gaps.some(({ kind }) => kind === 'price')),
  );
  protected readonly recap = computed(() => {
    const invoice = this.invoice();
    return `${invoice.supplierName}, facture ${invoice.number}, ${invoiceAmount(invoice.totalMinor, invoice)}. Elle ne changera plus.`;
  });
}
