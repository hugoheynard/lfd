import { StockItem } from "../entities/stock-item.js";
import type { StockValue } from "../entities/stock-value.js";
import {
  InvalidStockQuantityError,
  InvalidStockValueError,
  UnknownStockItemError,
} from "../errors/ledger-errors.js";
import { itemRef, NO_LOT, STOCK_QUANTITY_MAX } from "../stock-item-ref.js";
import type { CostVariance, StockMovement, StockPostingLine } from "../stock-posting-line.js";
import { placesOf } from "./stock-placement.js";
import { valueLine, type LineValuation } from "./stock-valuation.js";

/** Ce qu'une écriture valorisée donne à écrire. */
export interface StockSettlement {
  readonly movements: readonly StockMovement[];
  /** Les coûts tardifs que le stock n'a pas pris. */
  readonly variances: readonly CostVariance[];
}

/**
 * **Une écriture au stock** : des lignes, validées et rangées dans l'ordre
 * qui sert de verrou — article, lot, emplacement, adresse (`plan-stock.md`,
 * § 5.3). Deux écritures croisées prennent leurs lignes dans le même ordre,
 * et ne s'interbloquent pas.
 */
export class StockPosting {
  private constructor(readonly lines: readonly StockPostingLine[]) {}

  /**
   * @throws {InvalidItemRefError} une référence d'article vide ou à espace.
   * @throws {InvalidStockQuantityError} une quantité qui n'est pas un entier de 1 à 2 147 483 647.
   * @throws {InvalidStockValueError} une entrée de valeur négative.
   */
  static of(lines: readonly StockPostingLine[]): StockPosting {
    for (const line of lines) {
      itemRef(line.itemRef);
      if (
        !Number.isInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > STOCK_QUANTITY_MAX
      ) {
        throw new InvalidStockQuantityError(line.itemRef, line.quantity);
      }
      if (line.kind === "entry" && line.valueMillicents < 0n) {
        throw new InvalidStockValueError(line.itemRef);
      }
    }
    return new StockPosting([...lines].sort(byLockOrder));
  }

  /** Les articles touchés, dans l'ordre des verrous. */
  get itemRefs(): readonly string[] {
    return [...new Set(this.lines.map((line) => line.itemRef))].sort(compareCodes);
  }

  /** Les emplacements touchés. */
  get locationIds(): readonly string[] {
    return [
      ...new Set(this.lines.flatMap((line) => placesOf(line).map((place) => place.locationId))),
    ];
  }

  /**
   * Les articles à créer : l'unité d'un article est posée à sa première
   * entrée et vérifiée aux suivantes ; rien ne sort ni ne bouge d'un article
   * jamais entré.
   *
   * @throws {StockUnitMismatchError} une entrée dans une autre unité que celle de l'article.
   * @throws {UnknownStockItemError} une sortie ou un déplacement d'un article jamais entré.
   */
  newItems(known: ReadonlyMap<string, StockItem>, at: Date): readonly StockItem[] {
    const items = new Map(known);
    const created: StockItem[] = [];
    for (const line of entriesFirst(this.lines)) {
      const item = items.get(line.itemRef);
      if (line.kind === "entry" || line.kind === "entryAtAverage") {
        if (item === undefined) {
          const registered = StockItem.register(line.itemRef, line.unit, at);
          items.set(line.itemRef, registered);
          created.push(registered);
        } else {
          item.assertUnit(line.unit);
        }
      } else if (item === undefined) {
        throw new UnknownStockItemError(line.itemRef);
      }
    }
    return created;
  }

  /**
   * Valorise les lignes — les entrées d'abord, puis le reste : une écriture
   * « sortie de l'adresse A, entrée à l'adresse B » du même article ne dépend
   * pas de l'ordre de ses lignes, et ne bute pas sur une valeur qui n'est pas
   * encore entrée. Les mouvements rendus restent dans l'ordre des verrous.
   */
  settle(values: ReadonlyMap<string, StockValue>, nextId: () => string): StockSettlement {
    const valued = this.valued(values);
    return {
      movements: valued.flatMap(({ line, legs }) =>
        legs.map((leg) => ({
          id: nextId(),
          locationId: leg.place.locationId,
          binId: leg.place.binId,
          itemRef: line.itemRef,
          lotRef: line.lotRef ?? NO_LOT,
          delta: leg.delta,
          valueMillicents: leg.valueMillicents,
          reason: leg.reason,
        })),
      ),
      variances: valued
        .filter(({ varianceMillicents }) => varianceMillicents !== 0n)
        .map(({ line, varianceMillicents }) => ({
          id: nextId(),
          itemRef: line.itemRef,
          amountMillicents: varianceMillicents,
        })),
    };
  }

  /** Chaque ligne valorisée, dans l'ordre des verrous. */
  private valued(
    values: ReadonlyMap<string, StockValue>,
  ): readonly (LineValuation & { readonly line: StockPostingLine })[] {
    const byIndex = new Map<number, LineValuation>();
    for (const index of entriesFirstIndexes(this.lines)) {
      const line = this.lines[index];
      const value = line === undefined ? undefined : values.get(line.itemRef);
      if (line === undefined || value === undefined) {
        throw new UnknownStockItemError(line?.itemRef ?? "");
      }
      byIndex.set(index, valueLine(line, value));
    }
    return this.lines.map((line, index) => ({
      legs: [],
      varianceMillicents: 0n,
      ...byIndex.get(index),
      line,
    }));
  }
}

function isEntry(line: StockPostingLine): boolean {
  return line.kind === "entry" || line.kind === "entryAtAverage";
}

/** Les entrées avant le reste, chaque groupe dans l'ordre des verrous. */
function entriesFirst(lines: readonly StockPostingLine[]): readonly StockPostingLine[] {
  return [...lines.filter(isEntry), ...lines.filter((line) => !isEntry(line))];
}

/** Les mêmes, par leur rang dans l'écriture. */
function entriesFirstIndexes(lines: readonly StockPostingLine[]): readonly number[] {
  const ranked = lines.map((line, index) => ({ entry: isEntry(line), index }));
  return [
    ...ranked.filter((rank) => rank.entry).map((rank) => rank.index),
    ...ranked.filter((rank) => !rank.entry).map((rank) => rank.index),
  ];
}

function lockKey(line: StockPostingLine): readonly string[] {
  const [first] = placesOf(line);
  return [line.itemRef, line.lotRef ?? NO_LOT, first?.locationId ?? "", first?.binId ?? ""];
}

function byLockOrder(a: StockPostingLine, b: StockPostingLine): number {
  const left = lockKey(a);
  const right = lockKey(b);
  for (let index = 0; index < left.length; index += 1) {
    const order = compareCodes(left[index] ?? "", right[index] ?? "");
    if (order !== 0) {
      return order;
    }
  }
  return 0;
}

/** Par code, jamais par la langue : l'ordre des verrous doit être le même partout. */
export function compareCodes(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
