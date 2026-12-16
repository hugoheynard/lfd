import { computed, inject, signal } from '@angular/core';
import type { FolieShopArticleLabelView } from '@lfd/backoffice-contracts';

import { StockArticlesService } from './stock-articles.service';

export type FoundCode =
  | {
      readonly kind: 'found';
      readonly sku: string;
      readonly article: FolieShopArticleLabelView | null;
    }
  /** Pas d'article, ou pas de réponse : la phrase dit quoi faire. */
  | { readonly kind: 'missed'; readonly message: string };

/**
 * **Chercher l'article d'un code-barres** scanné hors d'un comptage
 * (`plan-stock.md`, § 6). Tant qu'une recherche court, l'écran retient son
 * geste final : la pièce n'est pas encore dans la liste. À créer dans un
 * contexte d'injection.
 */
export class CodeSearch {
  private readonly api = inject(StockArticlesService);
  private readonly running = signal(0);
  readonly busy = computed(() => this.running() > 0);

  async find(code: string): Promise<FoundCode> {
    this.running.update((count) => count + 1);
    try {
      const answer = (await this.api.byCode([code]))[0];
      const sku = answer?.sku ?? null;
      return sku === null
        ? {
            kind: 'missed',
            message: `Aucun article ne porte le code ${code}. La pièce n’est pas dans la liste : scannez son étiquette de référence, ou choisissez l’article.`,
          }
        : { kind: 'found', sku, article: answer?.article ?? null };
    } catch {
      return {
        kind: 'missed',
        message: `Le serveur ne répond pas : ${code} n’est pas dans la liste. Scannez à nouveau.`,
      };
    } finally {
      this.running.update((count) => count - 1);
    }
  }
}
