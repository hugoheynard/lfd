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
  PROPOSAL_STATUS_BADGES,
  proposedSentence,
  seenAfter,
  seenBefore,
  SUBSTITUTION_TITLE,
  SUPPLEMENT_TITLE,
  substitutionSeenAfter,
  substitutionSeenBefore,
  supplementSeenAfter,
  supplementSeenBefore,
} from '../../adjustment-proposal-wording';

/**
 * **Une proposition de rattrapage** (plan `plan-pointage-avant-facture.md`,
 * § 29, « L'écran, après V2 ») : la cause, l'auteur et l'instant, le sort, la
 * commande et sa jumelle d'un doublon, le motif saisi, le silence ou non
 * envers le client, et l'avant et l'après de ce que l'auteur a vu (`seen`).
 * Un livré corrigé (§ 33) n'y montre que ses deux totaux, avant et après ;
 * un complément (§ 35), ses deux totaux hors taxe et toutes taxes ; un
 * remplacement (§ 35, partie 7), ce que le client payait et ce qu'il paiera.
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
    }
  });
  protected readonly notify = computed(() =>
    this.observed()?.notifyCustomer === true ? 'Oui, par e-mail' : 'Non',
  );
}
