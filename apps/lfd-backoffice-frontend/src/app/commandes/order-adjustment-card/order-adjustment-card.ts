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
import { articleKeyOf, correctedArticleGestures, formatCents } from '@lfd/b2b-ui/order';
import type {
  AdminAdjustmentApproval,
  AdminAdjustmentArticle,
  AdminAdjustmentGesture,
  AdminAdjustmentPair,
  AdminAdjustmentTrailEntry,
  AdminAdjustmentTrailKind,
  AdminAdjustmentTrailState,
  AdminCorrectedArticle,
  AdminOrderAdjustments,
  SubstitutionReadPricing,
} from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  type FoldBadgeVariant,
} from 'fold-ng';

/** Le format des dates de la fiche (cf. `order-departure-head`). */
const SHEET_DATE_FORMAT = "dd/MM/yyyy 'à' HH:mm";

const GESTURE_LABELS: Readonly<Record<AdminAdjustmentGesture, string>> = {
  supplement: 'Des articles en plus',
  substitution: 'Un article remplacé',
  gesture: 'Un geste commercial',
};

/** Le geste d'une entrée du fil, en mots de l'équipe. */
const TRAIL_KIND_LABELS: Readonly<Record<AdminAdjustmentTrailKind, string>> = {
  handover_recorded: 'Retrait enregistré après coup',
  stop_handed_over: 'Arrêt constaté : remis',
  stop_already_handed_over: 'Arrêt constaté : déjà remis',
  stop_brought_back: 'Arrêt constaté : rapporté',
  stop_order_cancelled: 'Arrêt constaté : commande annulée',
  observed_cancellation: 'Annulation constatée',
  delivered_correction: 'Livré corrigé',
  supplement: 'Des articles en plus',
  substitution: 'Un article remplacé',
  delivered_review: 'Revue du bon remis',
};

/** Où en est une entrée du fil : le mot du badge et sa teinte. */
const TRAIL_STATES: Readonly<
  Record<AdminAdjustmentTrailState, { readonly label: string; readonly variant: FoldBadgeVariant }>
> = {
  done: { label: 'Fait', variant: 'success' },
  pending: { label: 'En attente de validation', variant: 'warning' },
  rejected: { label: 'Refusé', variant: 'alert' },
  withdrawn: { label: 'Retiré', variant: 'neutral' },
  failed: { label: 'Échoué', variant: 'alert' },
  draft: { label: 'Brouillon', variant: 'info' },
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
 * nés d'elle, les corrections de son livré (et ce qu'elles ont changé), et le
 * fil de tous ses rattrapages, faits, proposés ou en brouillon. Le motif est un mot de l'équipe :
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

  /**
   * **Le fil des rattrapages** (`AdminOrderView.adjustmentTrail`), du plus
   * ancien au plus récent, tel que le serveur l'ordonne : gestes faits,
   * propositions quelle que soit leur issue, brouillon ouvert. Vide par défaut.
   */
  readonly trail = input<readonly AdminAdjustmentTrailEntry[]>([]);

  private readonly locale = inject(LOCALE_ID);

  protected readonly supplement = computed(() => {
    const adjustments = this.adjustments();
    return adjustments?.role === 'supplement' ? adjustments : null;
  });

  protected readonly origin = computed(() => {
    const adjustments = this.adjustments();
    return adjustments?.role === 'origin' ? adjustments : null;
  });

  /**
   * La carte « Rattrapages sur cette commande » paraît dès qu'il y a de quoi
   * la remplir : des rattrapages faits, ou un fil (un geste en attente, un
   * brouillon). Un complément garde sa propre carte.
   */
  protected readonly showOriginCard = computed(
    () => this.supplement() === null && (this.origin() !== null || this.trail().length > 0),
  );

  protected trailKindLabel(kind: AdminAdjustmentTrailKind): string {
    return TRAIL_KIND_LABELS[kind];
  }

  protected trailState(state: AdminAdjustmentTrailState): {
    readonly label: string;
    readonly variant: FoldBadgeVariant;
  } {
    return TRAIL_STATES[state];
  }

  /** « Léa, le 30/11/2026 à 12:00 » — un nom absent se tait. */
  protected whoWhen(name: string | null, iso: string): string {
    return name === null ? `Le ${this.at(iso)}` : `${name}, le ${this.at(iso)}`;
  }

  /** « Décidé par Hugo le … » ; `null` tant que rien n'est décidé. */
  protected decisionLine(entry: AdminAdjustmentTrailEntry): string | null {
    if (entry.decidedAt === null) return null;
    const by = entry.decidedByName === null ? '' : ` par ${entry.decidedByName}`;
    return `Décidé${by} le ${this.at(entry.decidedAt)}`;
  }

  /**
   * « Pain burger : 80 → 50 », « Comté : 1,25 kg → 750 g ». Des articles à geste
   * commercial ne manquent pas : « Pain sandwich : 50 livrés, dont 10 offerts
   * (Article abîmé) » quand le bon les porte, « 50 en geste commercial, voir
   * ORD-788 » quand un complément les porte, après la flèche s'il en manque. Un
   * article payé ET offert a deux entrées : la seconde dit « (offert) ».
   */
  protected correctedArticleLabel(article: AdminCorrectedArticle): string {
    const { delivered, mention } = correctedArticleGestures(article, { reasons: true });
    const quantity = saleQuantityLabel(delivered, article.saleUnit);
    const change =
      delivered !== article.ordered
        ? `${saleQuantityLabel(article.ordered, article.saleUnit)} → ${quantity}`
        : article.noteGestures?.length
          ? `${quantity} livrés`
          : null;
    const said = [change, mention].filter((part) => part !== null);
    const name = article.gift === true ? `${article.productName} (offert)` : article.productName;
    return `${name} : ${said.join(', dont ')}`;
  }

  protected readonly articleKeyOf = articleKeyOf;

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
