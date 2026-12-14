import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type {
  CatalogItemView,
  DeliveredCorrectionLineView,
  SubstitutionPricing,
} from '@lfd/contracts';
import { FoldButtonComponent, FoldLoadingStateComponent, FoldNumberInputComponent } from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  closeReplacement,
  correctedOf,
  isAltered,
  isCorrected,
  openReplacement,
  setOriginalKept,
  setReplacedQuantity,
  type OwnReasonInput,
  type ReplacementInput,
  type ReviewRowInput,
} from '../delivered-review-input';
import { quantityFieldLabel } from '../delivered-adjustment-wording';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { DeliveredReviewReplacement } from '../delivered-review-replacement/delivered-review-replacement';
import { ReviewReason } from '../review-reason/review-reason';

/**
 * **Une ligne du bon remis** dans « Revoir le bon remis » : une rangée du
 * tableau — l'article, le commandé, le livré en − / + (jamais au-delà du
 * commandé), « Remplacer » —, en retrait quand elle est inchangée. Altérée,
 * elle dit son effet en une phrase et porte son motif ; « Remplacer » déplie
 * la sous-ligne dessous, « Annuler » la replie et rend la ligne.
 *
 * Le montant de la phrase vient de l'aperçu serveur (`effect`) ; pendant
 * qu'il se recalcule, la phrase attend — jamais un chiffre périmé.
 */
@Component({
  selector: 'app-delivered-review-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    DeliveredReviewReplacement,
    ReviewReason,
  ],
  templateUrl: './delivered-review-line.html',
  styleUrl: './delivered-review-line.scss',
})
export class DeliveredReviewLine {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  /** Verrou du prix d'origine, ou envoi en cours : la ligne se lit sans se changer. */
  readonly disabled = input(false);
  /** La ligne du bon dans l'aperçu serveur ; `null` : pas d'aperçu lisible pour elle. */
  readonly effect = input<DeliveredCorrectionLineView | null>(null);
  /** L'aperçu se recalcule : la phrase attend. */
  readonly pending = input(false);
  /** Une commande offerte ou interne : la phrase ne parle pas d'argent. */
  readonly moneyless = input(false);
  /** Le prix choisi pour les remplaçants repris, que la sous-ligne explique. */
  readonly pricing = input<SubstitutionPricing | null>(null);
  readonly rowChange = output<ReviewRowInput>();

  protected readonly orderedLabel = computed(() =>
    saleQuantityLabel(this.article().ordered, this.article().saleUnit),
  );
  protected readonly deliveredLabel = computed(() =>
    quantityFieldLabel(`Livré — ${this.article().productName}`, this.article().saleUnit),
  );
  /** Le livré ne dépasse jamais le commandé, remplacé repris compris ; un laissé reste livré. */
  protected readonly deliveredMax = computed(() => {
    const replacement = this.row().replacement;
    const taken =
      replacement === null || replacement.originalKept ? 0 : (replacement.replacedQuantity ?? 0);
    return this.article().ordered - taken;
  });
  /** « −4 » ; « — » quand le livré dit le commandé. */
  protected readonly gap = computed(() => {
    const gap = (this.row().delivered ?? 0) - this.article().ordered;
    return gap === 0 ? '—' : gap > 0 ? `+${String(gap)}` : `−${String(-gap)}`;
  });
  protected readonly corrected = computed(() => isCorrected(this.row(), this.article()));
  protected readonly changed = computed(() => isAltered(this.row(), this.article()));
  /**
   * « 4 non partis : le client paiera 5,80 € de moins. » Le montant est
   * l'écart des deux totaux de ligne que l'aperçu serveur donne ; sans
   * aperçu, la phrase se dit sans montant.
   */
  protected readonly effectSentence = computed(() => {
    const missing = this.article().handedOver - (correctedOf(this.row()) ?? 0);
    const unit = this.article().saleUnit;
    const head =
      missing > 0
        ? `${saleQuantityLabel(missing, unit)} non parti${missing > 1 || unit === 'weight' ? 's' : ''}`
        : 'Livré corrigé';
    const line = this.effect();
    if (line === null || this.moneyless()) {
      return `${head}.`;
    }
    const delta = line.lineTotalAfterCents - line.lineTotalBeforeCents;
    if (delta === 0) {
      return `${head} : le montant ne change pas.`;
    }
    return `${head} : le client paiera ${euros(Math.abs(delta))} de ${delta < 0 ? 'moins' : 'plus'}.`;
  });
  protected readonly replacedMax = computed(() => correctedOf(this.row()) ?? 0);

  protected setDelivered(delivered: number | null): void {
    this.rowChange.emit({ ...this.row(), delivered });
  }

  protected setReason(reason: OwnReasonInput | null): void {
    this.rowChange.emit({ ...this.row(), reason });
  }

  protected replace(): void {
    this.rowChange.emit(openReplacement(this.row()));
  }

  protected cancelReplacement(): void {
    this.rowChange.emit(closeReplacement(this.row()));
  }

  protected setReplacement(replacement: ReplacementInput): void {
    this.rowChange.emit({ ...this.row(), replacement });
  }

  protected setOriginalKept(originalKept: boolean): void {
    this.rowChange.emit(setOriginalKept(this.row(), originalKept));
  }

  protected setReplaced(quantity: number | null): void {
    this.rowChange.emit(setReplacedQuantity(this.row(), quantity));
  }
}
