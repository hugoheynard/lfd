import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventTicketingKeyPurpose } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PURPOSE_WORDS } from '../data/ticketing-key-labels';

export interface WithdrawKeyPanelData {
  readonly purpose: FolieEventTicketingKeyPurpose;
  /** Le début de son numéro. */
  readonly number: string;
}

/** Le mot à recopier : le retrait ne se reprend pas. */
export const WITHDRAW_WORD = 'RETIRER';

/**
 * **Retirer une clé : lire, puis recopier un mot.** Ferme sur `true` ; c'est la
 * carte qui envoie, pour qu'un retrait « pas encore appliqué » se recommence
 * même quand la clé est déjà marquée retirée.
 */
@Component({
  selector: 'app-fe-withdraw-key-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './withdraw-key-panel.html',
  styleUrl: './withdraw-key-panel.scss',
})
export class WithdrawKeyPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);

  readonly data = input.required<WithdrawKeyPanelData>();
  readonly typed = signal('');
  readonly canSubmit = computed(() => this.typed().trim() === WITHDRAW_WORD);

  protected readonly word = WITHDRAW_WORD;
  protected readonly words = computed(() => PURPOSE_WORDS[this.data().purpose]);

  protected close(): void {
    this.ref.close();
  }

  submit(): void {
    if (this.canSubmit()) {
      this.ref.close(true);
    }
  }
}
