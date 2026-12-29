import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { BillableArticleSource, BillableArticleView } from '@lfd/backoffice-contracts';
import { FoldCalloutComponent, FoldComboboxComponent } from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { BillableArticlesService, type BillableBuyer } from '../billable-articles.service';

/** Le catalogue d'où vient l'article, dit dans chaque proposition. */
const SOURCE_LABELS: Readonly<Record<BillableArticleSource, string>> = {
  folie_coffee: 'La Folie Coffee',
};

/** « Pain au chocolat — VIE-002-1 (La Folie Coffee) » */
function optionLabel(label: string, reference: string, source: BillableArticleSource): string {
  return `${label} — ${reference} (${SOURCE_LABELS[source]})`;
}

/**
 * **Prendre un article d'un catalogue**, parmi ceux proposés à l'acheteur
 * (`plan-articles-de-la-facture-libre.md`, § 2.7). Il ne rend que
 * l'article : son prix dépend aussi de la quantité, et la page le demande.
 */
@Component({
  selector: 'app-catalogue-article-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldComboboxComponent],
  templateUrl: './catalogue-article-picker.html',
})
export class CatalogueArticlePicker {
  private readonly api = inject(BillableArticlesService);

  readonly buyer = input.required<BillableBuyer>();
  /** L'article de la ligne ; `null` : une ligne libre. */
  readonly reference = input<string | null>(null);
  /** L'intitulé de la ligne, qui nomme l'article d'un brouillon rouvert. */
  readonly label = input('');

  readonly picked = output<BillableArticleView>();
  readonly cleared = output();

  protected readonly searching = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly found = signal<readonly BillableArticleView[]>([]);
  private sequence = 0;

  protected readonly options = computed(() => {
    const options = this.found().map((article) => ({
      value: article.reference,
      label: optionLabel(article.label, article.reference, article.source),
    }));
    const reference = this.reference();
    return reference === null || options.some(({ value }) => value === reference)
      ? options
      : [
          { value: reference, label: optionLabel(this.label(), reference, 'folie_coffee') },
          ...options,
        ];
  });

  protected async search(term: string): Promise<void> {
    const text = term.trim();
    const sequence = ++this.sequence;
    if (text === '') {
      this.searching.set(false);
      return;
    }
    this.searching.set(true);
    this.error.set(null);
    try {
      const { articles } = await this.api.search(this.buyer(), text);
      if (sequence === this.sequence) {
        this.found.set(articles);
      }
    } catch (caught) {
      if (sequence === this.sequence) {
        this.error.set(httpErrorMessage(caught, 'Le catalogue est illisible.'));
      }
    } finally {
      if (sequence === this.sequence) {
        this.searching.set(false);
      }
    }
  }

  protected pick(reference: string | null): void {
    if (reference === null) {
      if (this.reference() !== null) {
        this.cleared.emit();
      }
      return;
    }
    const article = this.found().find((one) => one.reference === reference);
    if (article !== undefined && reference !== this.reference()) {
      this.picked.emit(article);
    }
  }
}
