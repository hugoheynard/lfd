import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInputComponent,
} from 'fold-ng';

import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { PageGestures } from '../../data/gestures';
import { codeLabel, currencyName } from '../../data/iso-names';
import { invoiceAmount, INVOICE_STATUS_LABELS } from '../data/invoice-words';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';

/**
 * **La facture elle-même** (`plan-stock.md`, § 4.7) : de qui, quel numéro,
 * quelle date, combien. Le numéro et la date se corrigent tant qu'elle n'est
 * pas validée ; le fournisseur et la devise, jamais.
 */
@Component({
  selector: 'app-invoice-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInputComponent,
    RouterLink,
  ],
  templateUrl: './invoice-details-card.html',
  styleUrl: './invoice-details-card.scss',
})
export class InvoiceDetailsCard {
  private readonly api = inject(SupplierInvoicesService);
  protected readonly gestures = new PageGestures();

  readonly invoice = input.required<FolieShopSupplierInvoiceView>();
  readonly editable = input(false);
  /** La fiche du fournisseur est sous le droit des achats. */
  readonly withLinks = input(false);
  /** La facture est à relire. */
  readonly changed = output();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly number = linkedSignal(() => this.invoice().number);
  readonly issuedOn = linkedSignal(() => this.invoice().issuedOn);

  protected readonly status = computed(() => INVOICE_STATUS_LABELS[this.invoice().status]);
  protected readonly day = computed(() => expectedDayLabel(this.invoice().issuedOn));
  protected readonly total = computed(() => {
    const invoice = this.invoice();
    return invoiceAmount(invoice.totalMinor, invoice);
  });
  protected readonly currency = computed(() => {
    const { currencyCode } = this.invoice();
    return codeLabel(currencyCode, currencyName(currencyCode));
  });
  readonly canSave = computed(() => {
    const number = this.number().trim();
    const { number: savedNumber, issuedOn } = this.invoice();
    return (
      number !== '' &&
      this.issuedOn() !== '' &&
      (number !== savedNumber || this.issuedOn() !== issuedOn) &&
      !this.gestures.busy()
    );
  });

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const payload = { number: this.number().trim(), issuedOn: this.issuedOn() };
    const done = await this.gestures.run(
      'Facture enregistrée.',
      'La facture n’a pas pu être enregistrée.',
      () => this.api.changeDetails(this.invoice().id, payload),
    );
    if (done) {
      this.changed.emit();
    }
  }
}
