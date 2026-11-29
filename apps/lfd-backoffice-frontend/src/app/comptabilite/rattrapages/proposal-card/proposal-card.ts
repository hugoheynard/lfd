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
  PROPOSAL_STATUS_BADGES,
  proposedSentence,
  seenAfter,
  seenBefore,
} from '../../adjustment-proposal-wording';

/**
 * **Une proposition de rattrapage** (plan `plan-pointage-avant-facture.md`,
 * § 29, « L'écran, après V2 ») : la cause, l'auteur et l'instant, le sort, la
 * commande et sa jumelle d'un doublon, le motif saisi, le silence ou non
 * envers le client, et l'avant et l'après de ce que l'auteur a vu (`seen`).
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

  protected readonly title = computed(
    () => OBSERVED_CANCELLATION_CAUSE_LABELS[this.proposal().act.cause],
  );
  protected readonly subtitle = computed(() => proposedSentence(this.proposal()));
  protected readonly badge = computed(() => PROPOSAL_STATUS_BADGES[this.proposal().status]);
  protected readonly before = computed(() => seenBefore(this.proposal().act.seen));
  protected readonly after = computed(() => seenAfter(this.proposal().act.seen));
  protected readonly notify = computed(() =>
    this.proposal().act.notifyCustomer ? 'Oui, par e-mail' : 'Non',
  );
}
