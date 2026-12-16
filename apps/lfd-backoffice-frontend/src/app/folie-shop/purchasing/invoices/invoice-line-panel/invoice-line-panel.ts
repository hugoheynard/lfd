import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../data/gestures';
import { minorUnitsErrors, minorUnitsField, minorUnitsOf } from '../../data/minor-units';
import { invoiceAmount } from '../data/invoice-words';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';

export interface InvoiceLinePanelData {
  readonly invoice: FolieShopSupplierInvoiceView;
  readonly orderItemId: string;
  /** L'article et sa commande, en mots. */
  readonly title: string;
  readonly pieces: number;
  /** `null` : le prix facturé reste à recopier. */
  readonly unitPriceMinor: number | null;
  readonly orderedUnitPriceMinor: number | null;
  /** La ligne a un écart accepté : la changer l'oublie. */
  readonly hasAccepted: boolean;
}

/**
 * **Une ligne de facture** (`plan-stock.md`, § 4.7) : combien de pièces la
 * facture demande pour un article de commande, et à quel prix. Ferme sur `true`.
 */
@Component({
  selector: 'app-invoice-line-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './invoice-line-panel.html',
  styleUrl: './invoice-line-panel.scss',
})
export class InvoiceLinePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(SupplierInvoicesService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<InvoiceLinePanelData>();
  private readonly exponent = computed(() => this.data().invoice.currencyExponent);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly pieces = linkedSignal<number | null>(() => this.data().pieces);
  readonly price = linkedSignal(() => {
    const { unitPriceMinor } = this.data();
    return unitPriceMinor === null ? '' : minorUnitsField(unitPriceMinor, this.exponent());
  });

  private readonly priceMinor = computed(() => minorUnitsOf(this.price(), this.exponent()));
  protected readonly priceErrors = computed(() => minorUnitsErrors(this.price(), this.exponent()));
  protected readonly priceHint = computed(() => {
    const { invoice, orderedUnitPriceMinor } = this.data();
    return orderedUnitPriceMinor === null
      ? 'Celui que la facture écrit.'
      : `Prix de la commande : ${invoiceAmount(orderedUnitPriceMinor, invoice)}.`;
  });
  readonly canSubmit = computed(
    () => (this.pieces() ?? 0) > 0 && this.priceMinor() !== null && !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [pieces, unitPriceMinor] = [this.pieces(), this.priceMinor()];
    if (pieces === null || unitPriceMinor === null || !this.canSubmit()) {
      return;
    }
    const { invoice, orderItemId } = this.data();
    await this.gesture.run('La ligne n’a pas pu être enregistrée.', async () => {
      await this.api.setLine(invoice.id, orderItemId, { pieces, unitPriceMinor });
      this.ref.close(true);
    });
  }
}
