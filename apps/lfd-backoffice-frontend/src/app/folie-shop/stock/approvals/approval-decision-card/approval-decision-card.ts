import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import type { ApprovalRole, ApprovalSheet } from '../data/approval-sheet';

/** Le plus long motif que l'agrégat garde (`REASON_MAX_LENGTH`, vérifié le 2026-12-15). */
const REASON_MAX = 500;

/**
 * **Approuver, ou renvoyer avec un motif** (`plan-stock.md`, § 5.8). Qui a
 * touché à l'inventaire ou déclaré la perte ne l'approuve pas : la carte le
 * dit, sans bouton. Renvoyer reste ouvert à tous. Aucun appel : la page envoie.
 */
@Component({
  selector: 'app-approval-decision-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './approval-decision-card.html',
  styleUrl: './approval-decision-card.scss',
})
export class ApprovalDecisionCard {
  readonly sheet = input.required<ApprovalSheet>();
  readonly role = input.required<ApprovalRole>();
  readonly busy = input(false);
  readonly approved = output();
  readonly refused = output<string>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reason = signal('');
  protected readonly words = computed(() =>
    this.sheet().kind === 'inventaires'
      ? {
          own: 'Vous avez ouvert, compté ou terminé cet inventaire : une autre personne doit l’approuver.',
          unknown:
            'Si vous avez ouvert, compté ou terminé cet inventaire, l’approbation vous sera refusée : une autre personne doit la donner.',
          refuse: 'Renvoyer au comptage',
          why: 'Pourquoi il repart au comptage',
          hint: 'L’équipe le lit sur l’inventaire : dites quoi recompter.',
          refuseMessage: 'L’inventaire repart au comptage, avec votre motif. Les comptés restent.',
        }
      : {
          own: 'Vous avez déclaré cette perte : une autre personne doit l’approuver.',
          unknown: '',
          refuse: 'Refuser la perte',
          why: 'Pourquoi elle est refusée',
          hint: 'L’équipe le lit sur la perte.',
          refuseMessage: 'La perte est refusée, et le stock ne change pas. C’est définitif.',
        },
  );
  protected readonly approveMessage = computed(() => {
    const { rows, total, locationName, reference } = this.sheet();
    const lines = `${String(rows.length)} ${rows.length > 1 ? 'lignes' : 'ligne'}`;
    return `${reference}, ${locationName} : ${lines}, ${total}. Le stock est corrigé aussitôt. C’est définitif.`;
  });
  protected readonly reasonErrors = computed(() =>
    this.reason().trim().length > REASON_MAX
      ? [{ kind: 'reason', message: `${String(REASON_MAX)} caractères au plus.` }]
      : [],
  );
  readonly canRefuse = computed(() => {
    const { length } = this.reason().trim();
    return length > 0 && length <= REASON_MAX && !this.busy();
  });

  refuse(): void {
    if (this.canRefuse()) {
      this.refused.emit(this.reason().trim());
    }
  }
}
