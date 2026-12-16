import type { PackOffer } from "../ports/sourcing.reader.js";

export interface RoundedPack {
  readonly pack: PackOffer;
  readonly packCount: number;
}

/** Des besoins ramenés à ce que le fournisseur vend. */
export interface RoundedNeeds {
  readonly packs: readonly RoundedPack[];
  /** Les articles qu'aucun carton ne contient : à la pièce. */
  readonly loose: readonly { readonly sku: string; readonly pieces: number }[];
  /** Les pièces commandées de chaque article, jamais moins que son besoin ; ceux d'un assortiment compris. */
  readonly ordered: ReadonlyMap<string, number>;
}

/**
 * **Ramène des besoins aux cartons d'un fournisseur** (`plan-stock.md`,
 * § 4.2, § 10.3). Le besoin est toujours couvert ; l'écart d'arrondi est ce qui
 * dépasse.
 *
 * 1. Un assortiment d'abord, tant que chaque taille en a besoin : rien ne
 *    dépasse.
 * 2. Puis un article qu'aucun carton uni ne contient : l'assortiment qui
 *    couvre ce qui lui manque en dépassant le moins.
 * 3. Puis le carton uni qui dépasse le moins.
 * 4. Enfin, à la pièce, ce qu'aucun carton ne contient.
 *
 * À égalité, la référence du carton départage : la même demande donne toujours
 * la même commande. Ce n'est pas l'optimum d'un calcul de découpe : l'équipe
 * relit le brouillon.
 *
 * @param needs les pièces à commander, par SKU, toutes positives.
 * @param offers les cartons commandables de CE fournisseur.
 */
export function roundToPacks(
  needs: ReadonlyMap<string, number>,
  offers: readonly PackOffer[],
): RoundedNeeds {
  const basket = new Basket(needs);
  const sorted = [...offers].sort(
    (a, b) => byText(a.reference, b.reference) || byText(a.packId, b.packId),
  );
  const assortments = sorted.filter(({ lines }) => lines.length > 1);
  const plain = sorted.filter(({ lines }) => lines.length === 1);
  for (const pack of [...assortments].sort((a, b) => sizeOf(b) - sizeOf(a))) {
    basket.add(pack, Math.min(...pack.lines.map((line) => perPack(basket, line, Math.floor))));
  }
  const skus = [...needs.keys()].sort(byText);
  const inPlain = new Set(plain.flatMap(({ lines }) => lines.map(({ sku }) => sku)));
  for (const sku of skus.filter((one) => !inPlain.has(one))) {
    basket.cover(sku, assortments);
  }
  for (const sku of skus) {
    basket.cover(sku, plain);
  }
  return basket.result(skus);
}

/** Les cartons déjà pris, et ce qui manque encore. */
class Basket {
  private readonly counts = new Map<PackOffer, number>();
  private readonly taken = new Map<string, number>();

  constructor(private readonly needs: ReadonlyMap<string, number>) {}

  missing(sku: string): number {
    return Math.max(0, (this.needs.get(sku) ?? 0) - (this.taken.get(sku) ?? 0));
  }

  add(pack: PackOffer, count: number): void {
    if (count <= 0) {
      return;
    }
    this.counts.set(pack, (this.counts.get(pack) ?? 0) + count);
    for (const { sku, pieces } of pack.lines) {
      this.taken.set(sku, (this.taken.get(sku) ?? 0) + pieces * count);
    }
  }

  /** Couvre ce qui manque d'un article avec celui de ces cartons qui dépasse le moins. */
  cover(sku: string, offers: readonly PackOffer[]): void {
    if (this.missing(sku) === 0) {
      return;
    }
    const [best] = offers
      .flatMap((pack) => {
        const line = pack.lines.find((one) => one.sku === sku);
        return line === undefined ? [] : [{ pack, count: perPack(this, line, Math.ceil) }];
      })
      .map((choice) => ({ ...choice, excess: this.excessOf(choice.pack, choice.count) }))
      .sort((a, b) => a.excess - b.excess || a.count - b.count);
    if (best !== undefined) {
      this.add(best.pack, best.count);
    }
  }

  result(skus: readonly string[]): RoundedNeeds {
    const loose = skus
      .map((sku) => ({ sku, pieces: this.missing(sku) }))
      .filter(({ pieces }) => pieces > 0);
    const ordered = new Map(this.taken);
    for (const { sku, pieces } of loose) {
      ordered.set(sku, (ordered.get(sku) ?? 0) + pieces);
    }
    return {
      packs: [...this.counts]
        .map(([pack, packCount]) => ({ pack, packCount }))
        .sort((a, b) => byText(a.pack.reference, b.pack.reference)),
      ...{ loose, ordered },
    };
  }

  private excessOf(pack: PackOffer, count: number): number {
    return pack.lines.reduce(
      (sum, { sku, pieces }) => sum + Math.max(0, pieces * count - this.missing(sku)),
      0,
    );
  }
}

function perPack(
  basket: Basket,
  { sku, pieces }: PackOffer["lines"][number],
  round: (value: number) => number,
): number {
  return round(basket.missing(sku) / pieces);
}

function sizeOf({ lines }: PackOffer): number {
  return lines.reduce((sum, { pieces }) => sum + pieces, 0);
}

function byText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
