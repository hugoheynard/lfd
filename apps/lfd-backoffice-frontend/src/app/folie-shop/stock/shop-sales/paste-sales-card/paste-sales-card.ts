import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  FoldTextareaComponent,
} from 'fold-ng';

import { StockArticlesService } from '../../data/stock-articles.service';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { type KnownCodes, readPastedSales, type UnreadableRow } from '../data/pasted-sales';
import type { SoldLine } from '../data/sales-draft';

/**
 * **Coller les ventes depuis un tableur** (`plan-stock.md`, § 8) : une ligne
 * par article, « référence ; quantité », code-barres admis. L'aperçu montre ce qui ne se lit pas.
 * Ajouter garde les lignes illisibles dans le champ : elles restent à corriger.
 */
@Component({
  selector: 'app-paste-sales-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './paste-sales-card.html',
  styleUrl: './paste-sales-card.scss',
})
export class PasteSalesCard {
  private readonly articles = inject(StockArticlesService);

  readonly busy = input(false);
  readonly added = output<readonly SoldLine[]>();

  /** Le texte collé — public pour que la spec joue le geste sans le DOM de fold. */
  readonly text = signal('');
  private readonly codes = signal<KnownCodes>(new Map());
  protected readonly read = computed(() => readPastedSales(this.text(), this.codes()));
  /** Des codes-barres se cherchent : l'aperçu n'est pas complet. */
  protected readonly searching = signal(false);
  protected readonly searchFailed = signal(false);
  protected readonly canAdd = computed(
    () => this.read().lines.length > 0 && this.read().toSearch.length === 0 && !this.busy(),
  );
  protected readonly summary = computed(() => {
    const { lines } = this.read();
    const pieces = piecesLabel(lines.reduce((sum, { quantity }) => sum + quantity, 0));
    return `${String(lines.length)} ${lines.length > 1 ? 'articles lus' : 'article lu'}, ${pieces}.`;
  });
  protected readonly columns: readonly FoldTableColumn<UnreadableRow>[] = [
    { key: 'row', label: 'Ligne', numeric: true, value: ({ row }) => row },
    { key: 'text', label: 'Ce qui est collé', value: ({ text }) => text },
    { key: 'why', label: 'Pourquoi', value: ({ why }) => why },
  ];
  protected readonly rowKey = ({ row }: UnreadableRow): string => String(row);
  /** Une saisie collée et pas ajoutée ne partirait pas : la page le rappelle. */
  readonly pending = computed(() => this.text().trim() !== '');

  constructor() {
    effect(() => {
      if (this.read().toSearch.length > 0) {
        untracked(() => void this.search());
      }
    });
  }

  /** Une recherche à la fois ; ce qui s'est collé pendant elle se cherche ensuite. */
  async search(): Promise<void> {
    if (this.searching()) {
      return;
    }
    this.searching.set(true);
    this.searchFailed.set(false);
    try {
      let asked = this.read().toSearch;
      while (asked.length > 0) {
        const found = await this.articles.byCode(asked);
        const answered = new Map(found.map(({ code, sku }) => [code, sku]));
        // Un code resté sans réponse vaut inconnu : sinon il se chercherait sans fin.
        this.codes.update(
          (known) =>
            new Map([
              ...known,
              ...asked.map((code) => [code, answered.get(code) ?? null] as const),
            ]),
        );
        asked = this.read().toSearch;
      }
    } catch {
      this.searchFailed.set(true);
    } finally {
      this.searching.set(false);
    }
  }

  add(): void {
    const { lines, unreadable } = this.read();
    if (!this.canAdd()) {
      return;
    }
    this.added.emit(lines);
    this.text.set(unreadable.map(({ text }) => text).join('\n'));
  }
}
