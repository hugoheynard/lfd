import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { ratePercent } from '../../../comptabilite/invoice-dossier-format';
import {
  NO_DISCOUNT,
  type DraftDiscount,
  type DraftDiscountKind,
  type DraftFee,
} from '../manual-invoice-draft';
import { DOCUMENT_DISCOUNT_OPTIONS } from '../manual-invoice-format';

/**
 * **Remise, livraison et frais d'une saisie libre** (`plan-facture-libre.md`,
 * § 2.6) : la remise sur le document, la livraison et les frais, appliqués
 * dans cet ordre après les remises des lignes et des groupes. Un frais porte
 * un taux de l'activité, ou le prorata des taux. Aucun montant n'est calculé
 * ici : l'aperçu serveur le fait.
 */
@Component({
  selector: 'app-manual-invoice-adjustments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
  ],
  templateUrl: './manual-invoice-adjustments.html',
  styleUrl: './manual-invoice-adjustments.scss',
})
export class ManualInvoiceAdjustments {
  readonly documentDiscount = model<DraftDiscount>(NO_DISCOUNT);
  readonly delivery = model('');
  readonly fees = model<readonly DraftFee[]>([]);
  /** Les taux de l'activité choisie. */
  readonly rates = input<readonly number[]>([]);

  protected readonly discountKinds = DOCUMENT_DISCOUNT_OPTIONS;
  private feeSequence = 0;

  protected readonly feeRateOptions = computed<readonly FoldSelectOption<number | 'prorata'>[]>(
    () => [
      { value: 'prorata', label: 'Au prorata des taux' },
      ...this.rates().map((rate) => ({ value: rate, label: ratePercent(rate) })),
    ],
  );

  protected setDocumentDiscountKind(kind: DraftDiscountKind): void {
    this.documentDiscount.update((discount) => ({
      kind,
      value: kind === 'none' ? '' : discount.value,
    }));
  }

  protected setDocumentDiscountValue(value: string): void {
    this.documentDiscount.update((discount) => ({ ...discount, value }));
  }

  protected addFee(): void {
    this.feeSequence += 1;
    this.fees.update((fees) => [
      ...fees,
      { key: `fee-${String(this.feeSequence)}`, label: '', amount: '', vatRate: null },
    ]);
  }

  protected setFee<K extends keyof DraftFee>(key: string, field: K, value: DraftFee[K]): void {
    this.fees.update((fees) =>
      fees.map((fee) => (fee.key === key ? { ...fee, [field]: value } : fee)),
    );
  }

  protected removeFee(key: string): void {
    this.fees.update((fees) => fees.filter((fee) => fee.key !== key));
  }
}
