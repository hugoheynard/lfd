import { matchesSearchText } from '@lfd/contracts/text-search';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import type { CatalogItemView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCheckboxComponent,
  FoldComboboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { matchParts, normalized } from '../delivered-review-wording';

/** Un article du bon, tel que la recherche le décrit. */
export interface SearchableLine {
  readonly sku: string;
  readonly productName: string;
  readonly ordered: number;
  readonly delivered: number;
  readonly replaced: boolean;
}

/** Une proposition : aller à une ligne du bon, ou ajouter un article du catalogue en plus. */
export interface SearchPick {
  readonly kind: 'line' | 'add';
  readonly sku: string;
  readonly name: string;
  readonly info: string;
}

/**
 * **La barre collante** de « Revoir le bon remis » (SPEC § 4, « Recherche »
 * et « Lignes modifiées seulement ») : chercher un article du bon — y aller —
 * ou du catalogue — l'ajouter en plus —, ne montrer que les lignes
 * modifiées, ajouter un article. La recherche est un `fold-combobox` : le
 * motif ARIA combobox, ↓/↑, Entrée et Échap viennent de fold.
 */
@Component({
  selector: 'app-delivered-review-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCheckboxComponent, FoldComboboxComponent],
  templateUrl: './delivered-review-search.html',
  styleUrl: './delivered-review-search.scss',
})
export class DeliveredReviewSearch {
  readonly lines = input.required<readonly SearchableLine[]>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  readonly onlyChanged = model(false);
  readonly goToLine = output<string>();
  readonly addExtra = output<string | null>();

  protected readonly query = signal('');

  protected readonly options = computed<readonly FoldSelectOption<SearchPick>[]>(() => {
    const onNote = new Set(this.lines().map((line) => normalized(line.productName)));
    const catalog = this.catalog();
    const lines = this.lines().map((line) =>
      pick({
        kind: 'line',
        sku: line.sku,
        name: line.productName,
        info: `Commandé ${String(line.ordered)} · parti ${String(line.delivered)}${line.replaced ? ' · remplacé' : ''}`,
      }),
    );
    const others = (Array.isArray(catalog) ? catalog : [])
      .filter((item) => !onNote.has(normalized(item.name)))
      .map((item) =>
        pick({ kind: 'add', sku: item.sku, name: item.name, info: '+ Ajouter en plus' }),
      );
    return [...lines, ...others];
  });

  /** Par le moteur commun ; rien tant que rien n'est tapé. */
  protected readonly filter = (option: FoldSelectOption<SearchPick>, term: string): boolean =>
    term.trim() !== '' && matchesSearchText(term, [option.value.name]);

  protected parts(name: string): ReturnType<typeof matchParts> {
    return matchParts(name, this.query());
  }

  protected choose(chosen: SearchPick): void {
    if (chosen.kind === 'line') {
      this.onlyChanged.set(false);
      this.goToLine.emit(chosen.sku);
    } else {
      this.addExtra.emit(chosen.sku);
    }
  }
}

function pick(value: SearchPick): FoldSelectOption<SearchPick> {
  return { value, label: value.name };
}
