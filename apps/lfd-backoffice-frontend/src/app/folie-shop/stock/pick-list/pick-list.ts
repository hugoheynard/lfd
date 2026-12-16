import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { skuFrom } from '../data/article-name';

/**
 * **Faire une liste** d'articles ou d'adresses : les chercher parmi ceux que
 * l'écran connaît et, pour des articles, en écrire la référence, car un article
 * introuvable au stock se compte aussi (`plan-stock.md`, § 5.8). Aucun appel.
 */
@Component({
  selector: 'app-pick-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldComboboxComponent, FoldInputComponent],
  templateUrl: './pick-list.html',
  styleUrl: './pick-list.scss',
})
export class PickList {
  readonly label = input.required<string>();
  readonly emptyText = input('Rien de ce nom');
  readonly options = input.required<readonly FoldSelectOption<string>[]>();
  /** Accepter une référence écrite ou scannée, même absente des choix. */
  readonly withReference = input(false);
  readonly picked = model<readonly string[]>([]);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reference = signal('');
  protected readonly referenceErrors = signal<
    readonly { readonly kind: string; readonly message: string }[]
  >([]);

  protected readonly left = computed(() =>
    this.options().filter(({ value }) => !this.picked().includes(value)),
  );
  protected readonly chosen = computed(() => {
    const labels = new Map(this.options().map(({ value, label }) => [value, label]));
    return this.picked().map((value) => ({ value, label: labels.get(value) ?? value }));
  });

  add(value: string): void {
    if (!this.picked().includes(value)) {
      this.picked.update((picked) => [...picked, value]);
    }
  }

  addReference(): void {
    if (this.reference().trim() === '') {
      return;
    }
    const sku = skuFrom(this.reference());
    if (sku === null) {
      this.referenceErrors.set([
        {
          kind: 'reference',
          message: 'Écrivez la référence de la fiche produit : elle commence par FS-.',
        },
      ]);
      return;
    }
    this.referenceErrors.set([]);
    this.add(sku);
    this.reference.set('');
  }

  remove(value: string): void {
    this.picked.update((picked) => picked.filter((other) => other !== value));
  }
}
