/** Une ligne à servir. `pieces` : l'article, ou les composants d'un kit virtuel. */
export interface LineToServe {
  readonly ref: string;
  readonly pieces: readonly { readonly sku: string; readonly quantity: number }[];
}

export interface ServedLine {
  readonly ref: string;
  readonly sourceId: string;
}

/** Le plan de service d'une commande. */
export interface FulfillmentPlan {
  readonly served: readonly ServedLine[];
  /** Les lignes qu'aucune source ne peut servir en entier. */
  readonly unserved: readonly string[];
}

/**
 * **D'où part chaque ligne d'une commande** (`plan-stock.md`, § 7.4). Pur : ni
 * réservation, ni lecture.
 *
 * Une source qui sert toute la commande passe avant tout : un seul colis. Sinon,
 * celle qui en sert le plus de lignes d'abord, puis la suivante pour ce qui
 * reste ; à égalité, l'ordre d'essai décide. Une ligne ne se coupe jamais.
 */
export class FulfillmentRouting {
  /**
   * @param sourceIds dans l'ordre d'essai.
   * @param offered ce qu'une source offre d'un article.
   */
  constructor(
    private readonly sourceIds: readonly string[],
    private readonly offered: (sourceId: string, sku: string) => number,
  ) {}

  plan(lines: readonly LineToServe[]): FulfillmentPlan {
    const served: ServedLine[] = [];
    let waiting = lines;
    let sources = this.sourceIds;
    while (waiting.length > 0) {
      const best = this.best(sources, waiting);
      if (best === null) {
        break;
      }
      served.push(...best.refs.map((ref) => ({ ref, sourceId: best.sourceId })));
      const done = new Set(best.refs);
      waiting = waiting.filter(({ ref }) => !done.has(ref));
      sources = sources.filter((id) => id !== best.sourceId);
    }
    return { served, unserved: waiting.map(({ ref }) => ref) };
  }

  private best(
    sources: readonly string[],
    lines: readonly LineToServe[],
  ): { readonly sourceId: string; readonly refs: readonly string[] } | null {
    let best: { readonly sourceId: string; readonly refs: readonly string[] } | null = null;
    for (const sourceId of sources) {
      const refs = this.servable(sourceId, lines);
      if (refs.length > (best?.refs.length ?? 0)) {
        best = { sourceId, refs };
      }
    }
    return best;
  }

  /** Les lignes que cette source sert ensemble, dans leur ordre : deux lignes du même article s'en partagent les pièces. */
  private servable(sourceId: string, lines: readonly LineToServe[]): readonly string[] {
    const left = new Map<string, number>();
    const leftOf = (sku: string): number => left.get(sku) ?? this.offered(sourceId, sku);
    const refs: string[] = [];
    for (const { ref, pieces } of lines) {
      if (pieces.every(({ sku, quantity }) => leftOf(sku) >= quantity)) {
        pieces.forEach(({ sku, quantity }) => left.set(sku, leftOf(sku) - quantity));
        refs.push(ref);
      }
    }
    return refs;
  }
}
