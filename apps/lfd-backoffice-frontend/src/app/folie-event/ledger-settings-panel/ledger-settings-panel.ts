import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieEventLedgerSettings } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import {
  EMPTY_RATE,
  type LedgerDraft,
  ledgerDraftOf,
  ledgerPayloadOf,
  type RateDraft,
  ratePercentOf,
} from '../data/ledger-draft';
import { LedgerService } from '../data/ledger.service';

export interface LedgerSettingsPanelData {
  readonly legalEntityId: string;
  readonly companyName: string;
  /** `null` : le journal n'est pas encore réglé. */
  readonly settings: FolieEventLedgerSettings | null;
  readonly canWrite: boolean;
}

/**
 * **Les réglages du journal d'une société** : son code, les comptes communs,
 * les comptes de vente et de TVA par taux. Le code se verrouille au premier
 * fichier. Sans le droit d'écrire, tout se lit. Ferme sur `true`.
 */
@Component({
  selector: 'app-fe-ledger-settings-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldsetComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './ledger-settings-panel.html',
  styleUrl: './ledger-settings-panel.scss',
})
export class LedgerSettingsPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(LedgerService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<LedgerSettingsPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = linkedSignal(() => ledgerDraftOf(this.data().settings));

  protected readonly canWrite = computed(() => this.data().canWrite);
  protected readonly journalLocked = computed(() => this.data().settings?.journalLocked === true);
  protected readonly journalHint = computed(() =>
    this.journalLocked()
      ? 'Verrouillé : un fichier existe déjà sous ce code, et deux suites se mêleraient chez le cabinet.'
      : 'À choisir avec le cabinet, propre à cette société. Il se verrouille au premier fichier.',
  );
  readonly canSubmit = computed(() => {
    const changed =
      JSON.stringify(this.draft()) !== JSON.stringify(ledgerDraftOf(this.data().settings));
    return (
      this.canWrite() && changed && !this.gesture.busy() && ledgerPayloadOf(this.draft()) !== null
    );
  });

  set(change: Partial<LedgerDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  setRate(index: number, change: Partial<RateDraft>): void {
    this.set({
      rates: this.draft().rates.map((row, at) => (at === index ? { ...row, ...change } : row)),
    });
  }

  addRate(): void {
    this.set({ rates: [...this.draft().rates, EMPTY_RATE] });
  }

  removeRate(index: number): void {
    this.set({ rates: this.draft().rates.filter((_, at) => at !== index) });
  }

  protected rateErrors(rate: string) {
    return ratePercentOf(rate) === null
      ? [{ kind: 'rate', message: 'Un pourcentage, comme sur la facture : 20 ou 5,5.' }]
      : [];
  }

  /** Le nom d'une ligne de taux, tant qu'elle n'en a pas de lisible : son rang. */
  protected rateName(row: RateDraft, index: number): string {
    return ratePercentOf(row.rate) === null
      ? `Taux n° ${String(index + 1)}`
      : `Taux ${row.rate.trim()} %`;
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const payload = ledgerPayloadOf(this.draft());
    if (!this.canSubmit() || payload === null) {
      return;
    }
    const done = await this.gesture.run('Les réglages n’ont pas pu être enregistrés.', () =>
      this.api.setSettings(this.data().legalEntityId, payload),
    );
    if (done) {
      this.notify.success('Réglages du journal enregistrés.');
      this.ref.close(true);
    }
  }
}
