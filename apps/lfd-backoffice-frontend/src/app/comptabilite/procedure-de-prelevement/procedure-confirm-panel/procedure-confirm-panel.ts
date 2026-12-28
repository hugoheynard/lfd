import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

/** Ce qu'on confirme : des phrases, un avertissement, et l'attestation à cocher s'il en faut une. */
export interface ProcedureConfirmData {
  readonly title: string;
  readonly subtitle: string;
  readonly lines: readonly string[];
  readonly warning: string | null;
  /** « J'ai vérifié sur CENET… » ; `null` : rien à attester. */
  readonly attestation: string | null;
  readonly confirmLabel: string;
  readonly danger: boolean;
}

/**
 * **La confirmation d'un geste de la procédure simplifiée** : ce qui va partir,
 * dit avant. Ne fait aucun appel — il rend `true`, et la page agit.
 */
@Component({
  selector: 'app-procedure-confirm-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './procedure-confirm-panel.html',
  styleUrl: './procedure-confirm-panel.scss',
})
export class ProcedureConfirmPanel {
  private readonly ref = inject(FoldPanelRef<boolean>);

  readonly data = input<ProcedureConfirmData | undefined>(undefined);

  protected readonly attested = signal(false);
  protected readonly canConfirm = computed(
    () => this.data()?.attestation === null || this.attested(),
  );

  protected confirm(): void {
    if (this.canConfirm()) this.ref.close(true);
  }

  protected close(): void {
    this.ref.close();
  }
}
