import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import { articleKeyOf } from '@lfd/b2b-ui/order';
import type { DeliveredSupplementLineView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  type FoldTableColumn,
} from 'fold-ng';

import {
  ceilingSentence,
  NO_DELIVERY_FEE_SENTENCE,
  pricedAsOfSentence,
  receivedOnSentence,
  replayedDiscountSentence,
  unitPriceLabel,
  vatLabel,
} from '../delivered-adjustment-wording';
import { euros } from '../../../comptabilite/invoice-dossier-format';

const COLUMNS: readonly FoldTableColumn<DeliveredSupplementLineView>[] = [
  // Rendu par le gabarit : le nom, et « offert » sur une ligne offerte.
  { key: 'article', label: 'Article' },
  {
    key: 'quantity',
    label: 'Quantité',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantity, line.saleUnit),
  },
  {
    key: 'unit',
    label: 'Prix unitaire',
    numeric: true,
    value: (line) => unitPriceLabel(line.unitPriceMillicents, line.saleUnit),
  },
  { key: 'vat', label: 'TVA', numeric: true, value: (line) => vatLabel(line.vatRate) },
  { key: 'total', label: 'Total HT', numeric: true, value: (line) => euros(line.lineTotalCents) },
];

/**
 * **Le complément, tel que l'aperçu le rend** (plan
 * `le-pointage-et-les-rattrapages.md`) — partagé par « Des articles en plus »
 * et « Un article remplacé » : le prix de la passation de l'origine, le jour
 * de l'origine, sans frais de port, ses lignes, les remises rejouées, la
 * remise de plafond d'un remplacement, et ses deux totaux. Un article payé ET offert
 * a deux lignes, l'offerte marquée.
 */
@Component({
  selector: 'app-supplement-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './supplement-preview.html',
  styleUrl: './supplement-preview.scss',
})
export class SupplementPreview {
  /** ISO — la passation de l'origine : l'instant du prix. */
  readonly pricedAsOf = input.required<string>();
  /** Le prix d'aujourd'hui : aucun tarif au jour de la commande d'origine. */
  readonly pricedToday = input(false);
  /** `AAAA-MM-JJ` — la réception de l'origine : le jour du complément. */
  readonly receivedOn = input.required<string>();
  readonly lines = input.required<readonly DeliveredSupplementLineView[]>();
  /** Les remises du complément, en centimes HT — plafond compris pour un remplacement. */
  readonly discountCents = input.required<number>();
  /** La remise de plafond, en centimes HT ; `0` hors d'un remplacement. */
  readonly ceilingCents = input(0);
  readonly totalHtCents = input.required<number>();
  readonly totalCents = input.required<number>();
  /**
   * Un complément offert ou interne : ses totaux disent zéro, et le
   * récapitulatif sans argent dit ce qu'il vaut à la place.
   */
  readonly moneyless = input(false);

  protected readonly columns = COLUMNS;
  protected readonly lineKey = (line: DeliveredSupplementLineView): string => articleKeyOf(line);

  protected readonly price = computed(() =>
    pricedAsOfSentence(this.pricedAsOf(), this.pricedToday()),
  );
  protected readonly day = computed(() => receivedOnSentence(this.receivedOn()));
  protected readonly noFee = NO_DELIVERY_FEE_SENTENCE;
  /** Les remises rejouées : ce qui n'est pas le plafond. */
  protected readonly replayed = computed(() =>
    replayedDiscountSentence(this.discountCents() - this.ceilingCents()),
  );
  protected readonly ceiling = computed(() => ceilingSentence(this.ceilingCents()));
  protected readonly totalHt = computed(() => `${euros(this.totalHtCents())} HT`);
  protected readonly total = computed(() => `${euros(this.totalCents())} TTC`);
}
