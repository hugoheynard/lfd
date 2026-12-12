import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type {
  ManualInvoiceCalculationView,
  ManualInvoiceLineView,
} from '@lfd/backoffice-contracts';
import { FoldDataTableCellDirective, FoldDataTableComponent, type FoldTableColumn } from 'fold-ng';

import { quantityLabel } from '../../../comptabilite/issued-invoice-format';
import { euros, ratePercent, unitPrice } from '../../../comptabilite/invoice-dossier-format';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'label', label: 'Intitulé' },
  { key: 'quantity', label: 'Quantité', numeric: true },
  { key: 'unit', label: 'PU HT', numeric: true },
  { key: 'rate', label: 'TVA', numeric: true },
  { key: 'amount', label: 'Montant HT', numeric: true },
];

/**
 * **Le calcul d'une facture libre**, tel que le serveur l'a rendu : ses
 * lignes, ses remises et frais de document, sa ventilation et ses totaux.
 * Il ne calcule rien — l'aperçu de la saisie et la facture émise montrent la
 * même arithmétique, celle qui facture (porte `front-money-reads`).
 */
@Component({
  selector: 'app-manual-invoice-calculation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDataTableCellDirective, FoldDataTableComponent],
  templateUrl: './manual-invoice-calculation.html',
  styleUrl: './manual-invoice-calculation.scss',
})
export class ManualInvoiceCalculation {
  readonly calculation = input.required<ManualInvoiceCalculationView>();

  protected readonly columns = COLUMNS;
  protected readonly euros = euros;
  protected readonly rate = ratePercent;
  protected readonly unitPrice = unitPrice;

  /** Les lignes, numérotées : deux lignes peuvent porter le même intitulé. */
  protected readonly rows = computed(() =>
    this.calculation().lines.map((line, index) => ({ ...line, rank: index })),
  );

  protected readonly rowKey = (row: { readonly rank: number }): string => String(row.rank);

  protected quantity(line: ManualInvoiceLineView): string {
    return quantityLabel(line);
  }
}
