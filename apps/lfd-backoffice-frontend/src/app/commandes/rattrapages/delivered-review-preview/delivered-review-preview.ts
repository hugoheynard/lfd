import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type { DeliveredReviewPreviewView } from '@lfd/contracts';
import { FoldFieldComponent, FoldFieldListComponent } from 'fold-ng';

import {
  billableChange,
  ceilingSentence,
  pricedAsOfSentence,
  replayedDiscountSentence,
  SUBSTITUTION_PRICING_LABELS,
} from '../delivered-adjustment-wording';
import { WithoutMoneyRecap } from '../without-money-recap/without-money-recap';
import { euros, signedEuros } from '../../../comptabilite/invoice-dossier-format';

type Possible = Extract<DeliveredReviewPreviewView, { kind: 'possible' }>;

/** Une ligne du récapitulatif : ce qui change, et son montant signé. */
interface RecapRow {
  readonly key: string;
  readonly label: string;
  readonly cents: number;
  readonly amount: string;
}

/**
 * **« Ce qui va se passer »**, le récapitulatif de « Revoir le bon remis » :
 * une ligne par correction avec son montant signé — les lignes du bon qui
 * changent, puis celles du complément —, puis ce que le client paie avant →
 * après (le bon et ses compléments, TTC) et l'écart dit en clair.
 *
 * Rien n'est chiffré ici : chaque montant est un total que l'aperçu serveur
 * donne, ou l'écart entre deux d'entre eux.
 */
@Component({
  selector: 'app-delivered-review-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldFieldComponent, FoldFieldListComponent, WithoutMoneyRecap],
  templateUrl: './delivered-review-preview.html',
  styleUrl: './delivered-review-preview.scss',
})
export class DeliveredReviewPreview {
  readonly view = input.required<Possible>();
  /** « 1 livré corrigé · 1 remplacement · 1 en plus ». */
  readonly summary = input.required<string>();

  protected readonly moneyless = computed(() => this.view().withoutMoney !== undefined);

  protected readonly rows = computed<readonly RecapRow[]>(() => {
    const view = this.view();
    const corrected = view.correctionLines
      .filter((line) => line.quantityAfter !== line.quantityBefore)
      .map((line) => {
        const cents = line.lineTotalAfterCents - line.lineTotalBeforeCents;
        const before = saleQuantityLabel(line.quantityBefore, line.saleUnit);
        const after = saleQuantityLabel(line.quantityAfter, line.saleUnit);
        return {
          key: `note:${line.sku}`,
          label: `${line.productName} : ${before} → ${after} sur le bon`,
          cents,
          amount: signedEuros(cents),
        };
      });
    const added = view.supplementLines.map((line, at) => ({
      key: `supplement:${line.sku}:${String(at)}`,
      label: `${line.productName} : ${saleQuantityLabel(line.quantity, line.saleUnit)} ajouté${line.quantity > 1 ? 's' : ''}`,
      cents: line.lineTotalCents,
      amount: signedEuros(line.lineTotalCents),
    }));
    return [...corrected, ...added];
  });

  /** Ce que le complément sous-entend : le jour de son prix, ses remises. */
  protected readonly notes = computed<readonly string[]>(() => {
    const view = this.view();
    const notes: (string | null)[] = [
      view.pricedAsOf === null ? null : pricedAsOfSentence(view.pricedAsOf, view.pricedToday),
      replayedDiscountSentence(view.discountCents),
      ceilingSentence(view.seen.ceilingCents),
    ];
    return notes.filter((note): note is string => note !== null);
  });

  protected readonly billable = computed(() =>
    billableChange(this.view().totalBeforeCents, this.view().totalAfterCents),
  );

  /** « Le client paiera 5,80 € de moins. », ou « Le montant ne change pas. » */
  protected readonly pays = computed(() => {
    const gap = this.view().totalAfterCents - this.view().totalBeforeCents;
    if (gap === 0) {
      return 'Le montant ne change pas.';
    }
    return `Le client paiera ${euros(Math.abs(gap))} de ${gap < 0 ? 'moins' : 'plus'}.`;
  });

  protected readonly pricingLabel = computed(() => {
    const pricing = this.view().seen.replacementPricing;
    return pricing === null ? null : SUBSTITUTION_PRICING_LABELS[pricing].toLowerCase();
  });
}
