import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockBinNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { shelfBalance, type ShelfBook } from "../../../shelf/domain/shelf-book.js";
import { EmptyCountScopeError } from "../errors/count-errors.js";
import type { CountLine, CountScope } from "./count-state.js";

/** Vrai si l'inventaire compte cet article à cette adresse. */
export function inScope(scope: CountScope, binId: string, sku: string): boolean {
  switch (scope.kind) {
    case "all":
      return true;
    case "items":
      return scope.skus.includes(sku);
    case "bins":
      return scope.binIds.includes(binId);
  }
}

/**
 * Un périmètre sans doublon, qui désigne au moins quelque chose et seulement
 * des adresses en service de l'emplacement.
 */
export function checkedScope(scope: CountScope, location: StockLocation): CountScope {
  if (scope.kind === "all") {
    return scope;
  }
  const refs = [...new Set(scope.kind === "items" ? scope.skus : scope.binIds)];
  if (refs.length === 0) {
    throw new EmptyCountScopeError(scope.kind);
  }
  if (scope.kind === "items") {
    return { kind: "items", skus: refs };
  }
  for (const binId of refs) {
    location.assertHolds(binId, null);
  }
  return { kind: "bins", binIds: refs };
}

/**
 * Les lignes à compter : chaque étagère du périmètre où le système croit
 * quelque chose. Un article demandé par son nom et introuvable a sa ligne
 * aussi, à l'adresse de naissance : il faut dire qu'il n'y est pas.
 */
export function openingLines(
  scope: CountScope,
  location: StockLocation,
  book: ShelfBook,
): readonly CountLine[] {
  const lines = book.shelves
    .filter((shelf) => inScope(scope, shelf.binId, shelf.sku) && shelfBalance(shelf) !== 0)
    .map((shelf) => uncountedLine(shelf, shelfBalance(shelf)));
  if (scope.kind !== "items") {
    return lines;
  }
  const founding = location.bins.find((bin) => bin.founding);
  if (founding === undefined) {
    throw new StockBinNotFoundError(location.name, "");
  }
  const absent = scope.skus.filter((sku) => !lines.some((line) => line.sku === sku));
  const asked = absent.map((sku) =>
    uncountedLine({ binId: founding.id, binCode: founding.code, sku }, 0),
  );
  return [...lines, ...asked].sort(
    (a, b) => compareCodes(a.binCode, b.binCode) || compareCodes(a.sku, b.sku),
  );
}

export function uncountedLine(
  { binId, binCode, sku }: Pick<CountLine, "binId" | "binCode" | "sku">,
  expected: number,
): CountLine {
  return {
    ...{ binId, binCode, sku, expected },
    counted: null,
    firstBalance: null,
    lastBalance: null,
    moved: false,
    recountReason: null,
    corrections: null,
    countedAt: null,
  };
}

/** Une pièce de plus : le solde se relit, et s'il a bougé depuis la première, la ligne le garde. */
export function withOneMore(line: CountLine, book: ShelfBook, at: Date): CountLine {
  if (line.counted === null) {
    return countedOutright(line, 1, book, at);
  }
  const balance = book.balanceAt(line.binId, line.sku);
  const corrections = book.correctionsAt(line.binId, line.sku);
  return {
    ...line,
    counted: line.counted + 1,
    lastBalance: balance,
    moved: line.moved || balance !== line.lastBalance || corrections !== line.corrections,
    corrections,
    countedAt: at,
  };
}

/** Un compté posé d'un coup : un comptage neuf, qui oublie le précédent. */
export function countedOutright(
  line: CountLine,
  counted: number,
  book: ShelfBook,
  at: Date,
): CountLine {
  const balance = book.balanceAt(line.binId, line.sku);
  return {
    ...line,
    counted,
    firstBalance: balance,
    lastBalance: balance,
    moved: false,
    recountReason: null,
    corrections: book.correctionsAt(line.binId, line.sku),
    countedAt: at,
  };
}
