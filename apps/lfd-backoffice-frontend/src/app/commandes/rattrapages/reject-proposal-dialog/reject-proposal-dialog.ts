import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ADJUSTMENT_PROPOSAL_NOTE_MAX, type AdjustmentProposalView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { GestureIntents } from '../../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';

/** Ce que le dialogue reçoit : la proposition à refuser. */
export interface RejectProposalDialogData {
  readonly proposal: AdjustmentProposalView;
}

/**
 * **« Refuser »** une proposition de rattrapage (plan
 * `le-pointage-et-les-rattrapages.md`) : la note est obligatoire, et
 * l'auteur la lira dans « Mes propositions ». Rien ne change sur la commande.
 * Le refus du serveur s'affiche tel quel, le dialogue reste ouvert ; la clé
 * d'intention suit la note : un double clic ne refuse pas deux fois.
 */
@Component({
  selector: 'app-reject-proposal-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './reject-proposal-dialog.html',
  styleUrl: './reject-proposal-dialog.scss',
})
export class RejectProposalDialog implements FoldPanelContent<RejectProposalDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<RejectProposalDialogData>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly noteMax = ADJUSTMENT_PROPOSAL_NOTE_MAX;
  protected readonly note = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(() => this.data().proposal.orderReference);
  protected readonly noteTooLong = computed(() => this.note().length > this.noteMax);
  protected readonly noteHint = computed(
    () =>
      `Obligatoire : l’auteur la lira avec le refus. ${String(this.note().length)} / ${String(this.noteMax)} caractères.`,
  );
  protected readonly canSubmit = computed(
    () => this.note().trim() !== '' && !this.noteTooLong() && !this.saving(),
  );

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const proposalId = this.data().proposal.id;
    const note = this.note().trim();
    const subject = `reject:${proposalId}:${note}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.rejectProposal(proposalId, { note }, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'La proposition n’a pas pu être refusée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.ref.close();
  }
}
