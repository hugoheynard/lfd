import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventBusinessLedgerAccountView } from '@lfd/backoffice-contracts';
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

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { LedgerService } from '../data/ledger.service';

export interface OpenAccountPanelData {
  /** La société émettrice, dont c'est le journal. */
  readonly legalEntityId: string;
  /** La société cliente. */
  readonly account: FolieEventBusinessLedgerAccountView;
}

/** **Ouvrir le compte d'une société cliente**, une fois pour toutes. Ferme sur `true`. */
@Component({
  selector: 'app-fe-open-account-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './open-account-panel.html',
  styleUrl: './open-account-panel.scss',
})
export class OpenAccountPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(LedgerService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<OpenAccountPanelData>();
  readonly code = signal('');
  readonly canSubmit = computed(() => this.code().trim() !== '' && !this.gesture.busy());
  protected readonly subtitle = computed(() => {
    const { name, siren } = this.data().account;
    return `${name} · SIREN ${siren}`;
  });

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { legalEntityId, account } = this.data();
    const code = this.code().trim();
    const done = await this.gesture.run('Le compte n’a pas pu être ouvert : réessayez.', () =>
      this.api.openBusinessAccount(legalEntityId, account.siren, { code }),
    );
    if (done) {
      this.notify.success(`Compte ${code} ouvert à ${account.name}.`);
      this.ref.close(true);
    }
  }
}
