import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { InvoiceDossierInvoiceView, InvoiceDossierLineView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import {
  deliveryModeLabel,
  euros,
  linePeriod,
  partLabel,
  ratePercent,
  unitPrice,
} from '../../invoice-dossier-format';
import { quantityLabel } from '../../issued-invoice-format';

let nextId = 0;

/**
 * **La facture, calculée en une fois** (plan, § 3.1) : une ligne par produit
 * et par prix, les remises par nature, la livraison par mode, la surtaxe ;
 * puis la ventilation par taux écrite comme un calcul qu'on refait à la main —
 * TVA = base imposable × taux, sur la base arrondie.
 *
 * Elle ne lit que la facture : le dossier simulé d'un mois et l'arrêté figé
 * d'une ligne de prélèvement la rendent tous deux (plan
 * `le-prelevement-suit-la-facture.md`).
 */
@Component({
  selector: 'app-dossier-invoice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './dossier-invoice.html',
  styleUrl: './dossier-invoice.scss',
})
export class DossierInvoice {
  readonly invoice = input.required<InvoiceDossierInvoiceView>();
  /** Le nom de la facture, quand l'écran en montre plusieurs. */
  readonly title = input('La facture');

  /** Propre à chaque instance : un dossier peut montrer plusieurs factures. */
  protected readonly ids = `dossier-invoice-${String(nextId++)}`;

  protected readonly columns: readonly FoldTableColumn[] = [
    { key: 'label', label: 'Produit' },
    { key: 'period', label: 'Livré' },
    { key: 'rate', label: 'TVA', numeric: true },
    { key: 'quantity', label: 'Quantité', numeric: true },
    { key: 'unit', label: 'Prix unitaire HT', numeric: true },
    { key: 'amount', label: 'Montant HT', numeric: true },
  ];

  protected readonly rowKey = (line: InvoiceDossierLineView): string =>
    `${line.sku}|${line.unitCode}|${String(line.unitPriceMillicents)}|${String(line.vatRate)}|${line.gift ? giftKey(line) : (line.priceDiscount?.labels.join(',') ?? '')}`;

  /** « , prix brut HT 6,67 € » quand la commande a figé la valeur du cadeau. */
  protected readonly giftValue = (line: InvoiceDossierLineView): string =>
    line.priceDiscount === undefined
      ? ''
      : `, prix brut HT ${unitPrice(line.priceDiscount.grossUnitPriceMillicents)}`;

  protected readonly euros = euros;
  protected readonly unitPrice = unitPrice;
  /** « 3 », « 1,250 kg » — la règle de la facture émise (plan vente au poids, § 3 bis). */
  protected readonly quantity = quantityLabel;
  protected readonly rate = ratePercent;
  protected readonly period = linePeriod;
  protected readonly part = partLabel;
  protected readonly deliveryMode = deliveryModeLabel;
}

/** Deux cadeaux du même article, figés à deux valeurs, font deux lignes. */
function giftKey(line: InvoiceDossierLineView): string {
  return `gift:${String(line.priceDiscount?.grossUnitPriceMillicents ?? '')}`;
}
