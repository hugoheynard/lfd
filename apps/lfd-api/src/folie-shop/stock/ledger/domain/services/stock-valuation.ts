import type { StockValue } from "../entities/stock-value.js";
import type { StockMovementReason } from "../movement-reasons.js";
import type {
  AverageEntryLine,
  ExitLine,
  MoveLine,
  RevaluationLine,
  StockPlace,
  StockPostingLine,
  ValuedEntryLine,
} from "../stock-posting-line.js";

/** Une jambe valorisée d'une ligne : ce qui deviendra un mouvement du registre. */
export interface ValuedLeg {
  readonly place: StockPlace;
  readonly delta: number;
  readonly valueMillicents: bigint;
  readonly reason: StockMovementReason;
}

/** Ce qu'une ligne a fait : ses jambes, et ce qui est allé en écart de coût (zéro le plus souvent). */
export interface LineValuation {
  readonly legs: readonly ValuedLeg[];
  readonly varianceMillicents: bigint;
}

type LineKind = StockPostingLine["kind"];
type LineOf<K extends LineKind> = Extract<StockPostingLine, { kind: K }>;
type Valuers = {
  readonly [K in LineKind]: (line: LineOf<K>, value: StockValue) => LineValuation;
};

/**
 * **Comment chaque forme de ligne se valorise** (`plan-stock.md`, § 9.2) :
 * une table, une forme par entrée — une forme neuve s'ajoute ici, sans
 * branche ailleurs. Chaque valoriseur fait bouger la valeur de l'article
 * exactement comme ses mouvements la font bouger au registre.
 */
const VALUERS: Valuers = {
  entry: (line: ValuedEntryLine, value) => {
    value.receive(line.quantity, line.valueMillicents);
    return legs(leg(line.place, line.quantity, line.valueMillicents, line.reason));
  },
  entryAtAverage: (line: AverageEntryLine, value) => {
    const entered = value.receiveAtAverage(line.quantity).value;
    return legs(leg(line.place, line.quantity, entered, line.reason));
  },
  exit: (line: ExitLine, value) => {
    const left = value.issue(line.quantity);
    return legs(leg(line.place, -line.quantity, -left, line.reason));
  },
  move: (line: MoveLine, value) => {
    const carried = value.valueOf(line.quantity);
    return legs(
      leg(line.from, -line.quantity, -carried, line.reason),
      leg(line.to, line.quantity, carried, line.reason),
    );
  },
  revaluation: (line: RevaluationLine, value) => {
    const { applied, overflow } = value.revalueEntered(
      line.amountMillicents,
      line.quantity,
      line.stockLimitMillicents,
    );
    return {
      // Le registre refuse un mouvement sans pièce ni valeur.
      legs: applied === 0n ? [] : [leg(line.place, 0, applied, line.reason)],
      varianceMillicents: overflow,
    };
  },
};

/** Valorise une ligne et fait bouger la valeur de son article ; rend ses jambes, dans l'ordre, et son écart. */
export function valueLine<K extends LineKind>(line: LineOf<K>, value: StockValue): LineValuation {
  const valuer: Valuers[K] = VALUERS[line.kind];
  return valuer(line, value);
}

/** Des jambes qui portent toute la valeur de la ligne : aucun écart. */
function legs(...moved: readonly ValuedLeg[]): LineValuation {
  return { legs: moved, varianceMillicents: 0n };
}

function leg(
  place: StockPlace,
  delta: number,
  valueMillicents: bigint,
  reason: StockMovementReason,
): ValuedLeg {
  return { place, delta, valueMillicents, reason };
}
