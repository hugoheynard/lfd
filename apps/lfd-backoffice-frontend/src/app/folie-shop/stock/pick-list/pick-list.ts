import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { namedSku, skuFrom } from '../data/article-name';
import { CodeSearch } from '../data/code-search';

/**
 * **Faire une liste** d'articles ou d'adresses : les chercher parmi ceux que
 * l'écran connaît et, pour des articles, en écrire la référence, car un article
 * introuvable au stock se compte aussi (`plan-stock.md`, § 5.8).
 *
 * **1 appel** par code-barres saisi, pour trouver son article ; tant qu'il
 * court, `search.busy()` dit à l'écran d'attendre.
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
  /** Accepter une référence ou un code-barres, même absents des choix. */
  readonly withReference = input(false);
  readonly picked = model<readonly string[]>([]);

  readonly search = new CodeSearch();
  /** Les noms des articles trouvés par leur code-barres. */
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reference = signal('');
  protected readonly referenceErrors = signal<
    readonly { readonly kind: string; readonly message: string }[]
  >([]);

  protected readonly left = computed(() =>
    this.options().filter(({ value }) => !this.picked().includes(value)),
  );
  protected readonly chosen = computed(() => {
    const labels = new Map([
      ...this.names(),
      ...this.options().map(({ value, label }) => [value, label] as const),
    ]);
    return this.picked().map((value) => ({ value, label: labels.get(value) ?? value }));
  });

  add(value: string): void {
    if (!this.picked().includes(value)) {
      this.picked.update((picked) => [...picked, value]);
    }
  }

  async addReference(): Promise<void> {
    const code = this.reference().trim();
    if (code === '') {
      return;
    }
    // Vidé aussitôt : une douchette enchaîne sans attendre la réponse.
    this.reference.set('');
    this.referenceErrors.set([]);
    const sku = skuFrom(code);
    if (sku !== null) {
      this.add(sku);
      return;
    }
    const found = await this.search.find(code);
    if (found.kind === 'missed') {
      this.referenceErrors.set([{ kind: 'reference', message: found.message }]);
      return;
    }
    this.names.update((names) => new Map(names).set(found.sku, namedSku(found.sku, found.article)));
    this.add(found.sku);
  }

  remove(value: string): void {
    this.picked.update((picked) => picked.filter((other) => other !== value));
  }
}
