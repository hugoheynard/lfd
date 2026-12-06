import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldElementTitleComponent } from 'fold-ng';

import { MyProposalsTab } from '../../../comptabilite/rattrapages/my-proposals-tab/my-proposals-tab';
import { ProposalsToApproveTab } from '../../../comptabilite/rattrapages/proposals-to-approve-tab/proposals-to-approve-tab';

/**
 * **Commandes › Rattrapages à valider** (`plan-rattrapages-dans-commandes.md`,
 * lots R3 et R4) : les propositions qui attendent une validation, puis celles
 * de l'appelant. L'auteur d'une proposition n'a souvent pas le droit de
 * valider ; il lit ici le sort de toutes les siennes, décidées comprises, et
 * le compte de l'onglet ne compte que ce qui attend.
 */
@Component({
  selector: 'app-to-approve-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldElementTitleComponent, MyProposalsTab, ProposalsToApproveTab],
  templateUrl: './to-approve-view.html',
  styleUrl: './to-approve-view.scss',
})
export class ToApproveView {
  /** Le client cherché dans le bandeau de la liste. */
  readonly search = input('');
  /** Ce qui attend une validation : le compte de l'onglet. */
  readonly countChange = output<number>();
}
