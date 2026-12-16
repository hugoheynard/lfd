import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';

import { PanelGesture } from '../data/gestures';

/** Le plus long motif que les achats gardent (`REASON_MAX_LENGTH`, vérifié le 2026-12-16). */
const REASON_MAX = 300;

export interface ReasonPanelData {
  readonly title: string;
  readonly subtitle: string;
  /** Ce que le geste fait, et s'il se défait. */
  readonly explanation: string;
  readonly label: string;
  readonly hint?: string;
  readonly action: string;
  /** Dit seulement si l'API ne nomme pas son refus. */
  readonly fallback: string;
  readonly send: (reason: string) => Promise<void>;
}

/**
 * **Un geste qui s'explique** : accepter un écart, annuler une facture validée
 * ou un frais tardif, constater un refus. Dire ce qu'il fait, écrire pourquoi,
 * confirmer. Un refus du serveur garde le motif. Ferme sur `true`.
 */
@Component({
  selector: 'app-reason-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './reason-panel.html',
  styleUrl: './reason-panel.scss',
})
export class ReasonPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ReasonPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reason = signal('');

  protected readonly errors = computed(() =>
    this.reason().trim().length > REASON_MAX
      ? [{ kind: 'reason', message: `${String(REASON_MAX)} caractères au plus.` }]
      : [],
  );
  readonly canSubmit = computed(() => {
    const { length } = this.reason().trim();
    return length > 0 && length <= REASON_MAX && !this.gesture.busy();
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { fallback, send } = this.data();
    await this.gesture.run(fallback, async () => {
      await send(this.reason().trim());
      this.ref.close(true);
    });
  }
}
