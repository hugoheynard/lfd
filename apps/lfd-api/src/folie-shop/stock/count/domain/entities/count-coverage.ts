import { shelfBalance, type ShelfBook } from "../../../shelf/domain/shelf-book.js";
import type { CountLine, CountSnapshot } from "./count-state.js";

/**
 * **Ce qu'un inventaire a cherché partout** dans l'emplacement. C'est ce qui
 * permet de fermer un écart de vente (§ 8), de lever un doute et de dire un
 * article compté (§ 10.4) : un comptage d'une seule étagère ne dit rien des
 * autres.
 */
export class CountCoverage {
  private readonly lines: ReadonlyMap<string, readonly CountLine[]>;
  /** Les articles posés sur une étagère que l'inventaire n'a pas de ligne pour. */
  private readonly elsewhere: ReadonlySet<string>;
  private readonly everyBin: boolean;

  /** @param activeBinIds les adresses en service de l'emplacement. */
  constructor(
    private readonly state: CountSnapshot,
    activeBinIds: readonly string[],
    book: ShelfBook,
  ) {
    const { scope } = state;
    this.everyBin =
      scope.kind === "bins" && activeBinIds.every((binId) => scope.binIds.includes(binId));
    const lines = new Map<string, CountLine[]>();
    for (const line of state.lines) {
      lines.set(line.sku, [...(lines.get(line.sku) ?? []), line]);
    }
    this.lines = lines;
    this.elsewhere = new Set(
      book.shelves
        .filter((shelf) => shelfBalance(shelf) !== 0)
        .filter(({ sku, binId }) => !(lines.get(sku) ?? []).some((line) => line.binId === binId))
        .map(({ sku }) => sku),
    );
  }

  /** L'a-t-il cherché partout **depuis `since`** ? Un comptage d'avant ne dit rien d'un fait d'après. */
  covers(sku: string, since: Date): boolean {
    const lines = this.lines.get(sku) ?? [];
    const recent = lines.every((line) => line.countedAt !== null && line.countedAt >= since);
    const looked = lines.length > 0 ? recent : this.state.openedAt >= since;
    return this.reachesAll(sku) && looked && !this.elsewhere.has(sku);
  }

  /** Chaque article cherché partout, et sa plus ancienne lecture. */
  counted(): readonly { readonly sku: string; readonly countedAt: Date }[] {
    return [...this.lines].flatMap(([sku, lines]) => {
      const dates = lines.flatMap(({ countedAt }) => (countedAt === null ? [] : [countedAt]));
      const [first, ...others] = dates;
      const complete = dates.length === lines.length && this.reachesAll(sku);
      return first === undefined || !complete || this.elsewhere.has(sku)
        ? []
        : [{ sku, countedAt: others.reduce((oldest, at) => (at < oldest ? at : oldest), first) }];
    });
  }

  private reachesAll(sku: string): boolean {
    const { scope } = this.state;
    switch (scope.kind) {
      case "all":
        return true;
      case "items":
        return scope.skus.includes(sku);
      case "bins":
        return this.everyBin;
    }
  }
}

/** La même question, posée une seule fois. */
export function countCovers(
  ...[state, sku, activeBinIds, book, since]: readonly [
    CountSnapshot,
    string,
    readonly string[],
    ShelfBook,
    Date,
  ]
): boolean {
  return new CountCoverage(state, activeBinIds, book).covers(sku, since);
}
