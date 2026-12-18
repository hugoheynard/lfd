import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type Signal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';
import type { PackingShortfallBody } from '@lfd/backoffice-contracts';

import {
  MissingOptionsAnswers,
  needsAnswer,
  type ShortLine,
} from '../missing-options/missing-options';
import { MissingOptionsFields } from '../missing-options-fields/missing-options-fields';

/** Les lignes courtes qui portent des options, et le geste à appeler. */
export interface PackingMissingOptionsDialogData {
  readonly lines: readonly ShortLine[];
  readonly busy: Signal<boolean>;
  readonly refusal: Signal<string | null>;
  readonly submit: (body: PackingShortfallBody) => Promise<boolean>;
}

/**
 * **Avant de demander la décision : les options de ce qui manque.** S'ouvre
 * sur « Manque des produits » quand une ligne courte porte une option dont on
 * ne peut pas deviner si elle manque. Le bon et le reliquat suivent la réponse.
 */
@Component({
  selector: 'app-packing-missing-options-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    MissingOptionsFields,
  ],
  templateUrl: './packing-missing-options-dialog.html',
  styleUrl: './packing-missing-options-dialog.scss',
})
export class PackingMissingOptionsDialog implements FoldPanelContent<PackingMissingOptionsDialogData> {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<PackingMissingOptionsDialogData>();

  private readonly panel = inject(FoldPanelRef);
  protected readonly answers = new MissingOptionsAnswers();
  private readonly tried = signal(false);

  /** Les seules lignes où la réponse n'est pas déjà certaine. */
  protected readonly asked = computed(() => this.data().lines.filter(needsAnswer));
  protected readonly refusal = computed(() => (this.tried() ? this.data().refusal() : null));
  protected readonly confirmable = computed(() =>
    this.data().lines.every((line) => this.answers.problemOf(line) === null),
  );

  protected async confirm(): Promise<void> {
    const data = this.data();
    if (data.busy() || !this.confirmable()) {
      return;
    }
    this.tried.set(true);
    const missingOptions = data.lines.map((line) => ({
      sku: line.sku,
      options: this.answers.bodyOf(line),
    }));
    if (await data.submit({ missingOptions })) {
      this.panel.close();
    }
  }

  protected cancel(): void {
    this.panel.close();
  }
}
