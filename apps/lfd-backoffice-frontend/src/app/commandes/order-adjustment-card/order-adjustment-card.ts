import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import { formatCents } from '@lfd/b2b-ui/order';
import type {
  AdminAdjustmentApproval,
  AdminAdjustmentArticle,
  AdminAdjustmentGesture,
  AdminAdjustmentPair,
  AdminOrderAdjustments,
  SubstitutionReadPricing,
} from '@lfd/contracts';
import { FoldBadgeComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

/** Le format des dates de la fiche (cf. `order-departure-head`). */
const SHEET_DATE_FORMAT = "dd/MM/yyyy 'à' HH:mm";

const GESTURE_LABELS: Readonly<Record<AdminAdjustmentGesture, string>> = {
  supplement: 'Des articles en plus',
  substitution: 'Un article remplacé',
};

const PRICING_LABELS: Readonly<Record<SubstitutionReadPricing, string>> = {
  as_ordered: 'Au prix de l’article d’origine',
  replacement: 'Au prix de l’article de remplacement',
  legacy_ceiling: 'Plafonné (avant le choix du prix)',
};

/** « 10 × Croissant », ou « 500 g × Comté » au poids. */
function articleLabel(article: AdminAdjustmentArticle): string {
  return `${saleQuantityLabel(article.quantity, article.saleUnit)} × ${article.productName}`;
}

/**
 * **Le rattrapage d'une commande**, en tête de sa fiche
 * (`AdminOrderView.adjustments`) : sur un complément, d'où il vient, par quel
 * geste, à quel prix et pourquoi ; sur une commande d'origine, les compléments
 * nés d'elle et les corrections de son livré. Le motif est un mot de l'équipe :
 * cette carte n'existe qu'au back-office. Rien sans rattrapage.
 */
@Component({
  selector: 'app-order-adjustment-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldCardComponent, FoldElementTitleComponent, RouterLink],
  templateUrl: './order-adjustment-card.html',
  styleUrl: './order-adjustment-card.scss',
})
export class OrderAdjustmentCard {
  readonly adjustments = input.required<AdminOrderAdjustments | null>();

  private readonly locale = inject(LOCALE_ID);

  protected readonly supplement = computed(() => {
    const adjustments = this.adjustments();
    return adjustments?.role === 'supplement' ? adjustments : null;
  });

  protected readonly origin = computed(() => {
    const adjustments = this.adjustments();
    return adjustments?.role === 'origin' ? adjustments : null;
  });

  protected gestureLabel(gesture: AdminAdjustmentGesture): string {
    return GESTURE_LABELS[gesture];
  }

  protected pricingLabel(pricing: SubstitutionReadPricing): string {
    return PRICING_LABELS[pricing];
  }

  /** « 10 × Croissant → 10 × Pain au chocolat ». */
  protected pairLabel(pair: AdminAdjustmentPair): string {
    return `${articleLabel(pair.replaced)} → ${articleLabel(pair.replacement)}`;
  }

  /** « 12,40 € HT » — la remise de plafond, `null` quand elle est nulle ou absente. */
  protected ceilingLabel(cents: number | undefined): string | null {
    return cents === undefined || cents <= 0 ? null : `${formatCents(cents)} HT`;
  }

  protected at(iso: string): string {
    return formatDate(iso, SHEET_DATE_FORMAT, this.locale);
  }

  /**
   * « Proposé par Léa le 30/11/2026 à 09:12, validé par Hugo le … ». Un nom
   * absent se tait, sans nom inventé ; sans proposition retrouvée, rien.
   */
  protected approvalLine(approval: AdminAdjustmentApproval | null): string | null {
    if (approval === null) return null;
    const by = (name: string | null): string => (name === null ? '' : ` par ${name}`);
    return (
      `Proposé${by(approval.proposedByName)} le ${this.at(approval.proposedAt)}, ` +
      `validé${by(approval.approvedByName)} le ${this.at(approval.approvedAt)}`
    );
  }
}
