import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OBSERVED_CANCELLATION_CAUSE_LABELS, type AdjustmentProposalView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import {
  DELIVERED_CORRECTION_TITLE,
  deliveredSeenAfter,
  deliveredSeenBefore,
  GOODS_SENTENCES,
  PROPOSAL_STATUS_BADGES,
  proposedSentence,
  seenAfter,
  seenBefore,
  SUBSTITUTION_TITLE,
  DELIVERED_REVIEW_TITLE,
  deliveredReviewSeenAfter,
  deliveredReviewSeenBefore,
  SUPPLEMENT_TITLE,
  substitutionSeenAfter,
  substitutionSeenBefore,
  supplementOrderOf,
  supplementSeenAfter,
  supplementSeenBefore,
  workshopStageAtProposal,
} from '../adjustment-proposal-wording';
import { deliveredActDetails, type ActDetail } from '../delivered-adjustment-wording';
import { proposalWithoutMoneyLine } from '../without-money-wording';

/**
 * **Une proposition de rattrapage** (plan `le-pointage-et-les-rattrapages.md`, « L'écran, après V2 », §§ 33 et 35) : le geste, l'auteur et
 * l'instant, le sort, la commande et le client qui la paie, le motif et sa
 * précision, et l'avant et l'après de ce que l'auteur a vu (`seen`).
 *
 * - Une annulation constatée se titre par sa cause — son motif — et dit sa
 *   jumelle d'un doublon, le silence ou non envers le client, et ce que
 *   l'aperçu disait à la proposition : l'étape de l'atelier, sans date (la
 *   mise en colis n'est pas figée), et la marchandise.
 * - Un livré corrigé (§ 33) dit ce qui est vraiment parti, article par
 *   article, et le bon remis puis corrigé ; un complément (§ 35), les
 *   articles en plus et ses deux totaux ; un remplacement (§ 35, partie 7),
 *   l'article remplacé et son remplaçant, la remise de plafond, ce que le
 *   client payait et ce qu'il paiera. Validés, les deux derniers renvoient à
 *   la commande de complément créée.
 *
 * Ce que l'on peut en faire — valider, refuser, retirer — et la phrase de son
 * sort se projettent sous la carte : chaque onglet dit les siens.
 */
@Component({
  selector: 'app-proposal-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './proposal-card.html',
  styleUrl: './proposal-card.scss',
})
export class ProposalCard {
  readonly proposal = input.required<AdjustmentProposalView>();

  /** L'annulation constatée, ou `null` pour un autre geste. */
  protected readonly observed = computed(() => {
    const act = this.proposal().act;
    return act.gesture === 'observed_cancellation' ? act : null;
  });
  protected readonly title = computed(() => {
    const act = this.proposal().act;
    switch (act.gesture) {
      case 'observed_cancellation':
        return OBSERVED_CANCELLATION_CAUSE_LABELS[act.cause];
      case 'delivered_correction':
        return DELIVERED_CORRECTION_TITLE;
      case 'supplement':
        return SUPPLEMENT_TITLE;
      case 'substitution':
        return SUBSTITUTION_TITLE;
      case 'delivered_review':
        return DELIVERED_REVIEW_TITLE;
    }
  });
  protected readonly subtitle = computed(() => proposedSentence(this.proposal()));
  protected readonly badge = computed(() => PROPOSAL_STATUS_BADGES[this.proposal().status]);
  protected readonly before = computed(() => {
    const act = this.proposal().act;
    switch (act.gesture) {
      case 'observed_cancellation':
        return seenBefore(act.seen);
      case 'delivered_correction':
        return deliveredSeenBefore(act.seen);
      case 'supplement':
        return supplementSeenBefore(act.seen);
      case 'substitution':
        return substitutionSeenBefore(act.seen);
      case 'delivered_review':
        return deliveredReviewSeenBefore(act.seen);
    }
  });
  protected readonly after = computed(() => {
    const act = this.proposal().act;
    switch (act.gesture) {
      case 'observed_cancellation':
        return seenAfter(act.seen);
      case 'delivered_correction':
        return deliveredSeenAfter(act.seen);
      case 'supplement':
        return supplementSeenAfter(act.seen);
      case 'substitution':
        return substitutionSeenAfter(act.seen);
      case 'delivered_review':
        return deliveredReviewSeenAfter(act.seen);
    }
  });
  /** Une offerte ou une interne : l'avant et l'après diraient 0 € → 0 €, la carte dit « sans argent ». */
  protected readonly withoutMoney = computed(() => proposalWithoutMoneyLine(this.proposal()));
  protected readonly notify = computed(() =>
    this.observed()?.notifyCustomer === true ? 'Oui, par e-mail' : 'Non',
  );
  /** L'étape de l'atelier qu'une annulation a figée ; `null` hors d'elle, ou faute de l'avoir figée. */
  protected readonly stage = computed(() => {
    const stage = this.observed()?.workshopStage ?? null;
    return stage === null ? null : workshopStageAtProposal(stage);
  });
  protected readonly goods = computed(() => {
    const goods = this.observed()?.goods ?? null;
    return goods === null ? null : GOODS_SENTENCES[goods];
  });
  /** Ce que propose un geste du livré, article par article ; rien pour une annulation. */
  protected readonly details = computed<readonly ActDetail[]>(() => {
    const act = this.proposal().act;
    return act.gesture === 'observed_cancellation' ? [] : deliveredActDetails(act);
  });
  /** La commande de complément qu'une validation a créée. */
  protected readonly supplementOrder = computed(() => supplementOrderOf(this.proposal().result));
}
