import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DeliveredReviewPreviewView } from '@lfd/contracts';
import { FoldFieldComponent, FoldFieldListComponent } from 'fold-ng';

import { billableChange, SUBSTITUTION_PRICING_LABELS } from '../delivered-adjustment-wording';
import { CorrectionPreview } from '../correction-preview/correction-preview';
import { SupplementPreview } from '../supplement-preview/supplement-preview';
import { WithoutMoneyRecap } from '../without-money-recap/without-money-recap';
import { signedEuros } from '../../../comptabilite/invoice-dossier-format';

type Possible = Extract<DeliveredReviewPreviewView, { kind: 'possible' }>;

/**
 * **L'aperçu unique de « Revoir le bon remis »** : ce que le client paie
 * avant → après (le bon et ses compléments, TTC, calculés par le code de la
 * facture), le résumé des écarts, puis le détail — le bon corrigé ligne à
 * ligne et le complément. Rien n'est calculé ici, tout vient du serveur.
 */
@Component({
  selector: 'app-delivered-review-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CorrectionPreview,
    FoldFieldComponent,
    FoldFieldListComponent,
    SupplementPreview,
    WithoutMoneyRecap,
  ],
  templateUrl: './delivered-review-preview.html',
  styleUrl: './delivered-review-preview.scss',
})
export class DeliveredReviewPreview {
  readonly view = input.required<Possible>();
  /** « 1 livré corrigé · 1 remplacement · 1 en plus ». */
  readonly summary = input.required<string>();

  protected readonly moneyless = computed(() => this.view().withoutMoney !== undefined);
  protected readonly billable = computed(() => {
    const view = this.view();
    const gap = view.totalAfterCents - view.totalBeforeCents;
    return `${billableChange(view.totalBeforeCents, view.totalAfterCents)} TTC (écart ${signedEuros(gap)})`;
  });
  protected readonly pricingLabel = computed(() => {
    const pricing = this.view().seen.replacementPricing;
    return pricing === null ? null : SUBSTITUTION_PRICING_LABELS[pricing];
  });
  /** Le complément, et le second quand les articles en plus vont à part. */
  protected readonly supplement = computed(() => {
    const { supplement, extrasSupplement } = this.view().seen;
    if (supplement === null) {
      return null;
    }
    return {
      totalHtCents: supplement.totalHtCents + (extrasSupplement?.totalHtCents ?? 0),
      totalCents: supplement.totalCents + (extrasSupplement?.totalCents ?? 0),
    };
  });
}
