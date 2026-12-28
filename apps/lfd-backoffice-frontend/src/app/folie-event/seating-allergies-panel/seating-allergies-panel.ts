import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  RecordSeatingAllergiesPayload,
  SeatingAllergiesView,
  SeatingAllergyOptionsView,
  SeatingSubjectRef,
} from '@lfd/backoffice-contracts';
import { AllergiesForm } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { Gesture } from '../data/gesture';
import { SeatingApi } from '../data/seating-api';

export interface SeatingAllergiesPanelData {
  readonly subject: SeatingSubjectRef;
  readonly guestRef: string;
  readonly guestName: string;
  /** Le billet ne dit pas qui vient : nommer quelqu'un ensuite effacera la réponse. */
  readonly unnamed: boolean;
  readonly held: SeatingAllergiesView;
}

/**
 * **Les allergies d'un convive**, saisies ou effacées par l'équipe. Aucun message
 * ne redit ce qui a été saisi : c'est une donnée de santé. Ferme sur ce qui a été
 * fait, à annoncer par la page.
 */
@Component({
  selector: 'app-fe-seating-allergies-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AllergiesForm,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './seating-allergies-panel.html',
  styleUrl: './seating-allergies-panel.scss',
})
export class SeatingAllergiesPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeatingApi);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<SeatingAllergiesPanelData>();

  protected readonly options = signal<SeatingAllergyOptionsView | null>(null);
  protected readonly failed = signal(false);
  protected readonly ready = signal(false);
  readonly canSubmit = computed(() => this.ready() && !this.gesture.busy());

  constructor() {
    effect(() => {
      this.data();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.options.set(await this.api.allergyOptions(this.data().subject));
    } catch {
      this.failed.set(true);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  async record(payload: RecordSeatingAllergiesPayload): Promise<void> {
    const { subject, guestRef } = this.data();
    await this.play('Réponse enregistrée.', () =>
      this.api.recordAllergies(subject, guestRef, payload),
    );
  }

  async erase(): Promise<void> {
    const { subject, guestRef } = this.data();
    await this.play('Réponse effacée.', () => this.api.eraseAllergies(subject, guestRef));
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run('Le geste n’a pas abouti : réessayez.', send)) {
      this.ref.close(success);
    }
  }
}
