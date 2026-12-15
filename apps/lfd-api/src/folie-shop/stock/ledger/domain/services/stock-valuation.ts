import type { StockValue } from "../entities/stock-value.js";
import type { StockMovementReason } from "../movement-reasons.js";
import type {
  AverageEntryLine,
  ExitLine,
  MoveLine,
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

type LineKind = StockPostingLine["kind"];
type LineOf<K extends LineKind> = Extract<StockPostingLine, { kind: K }>;
type Valuers = {
  readonly [K in LineKind]: (line: LineOf<K>, value: StockValue) => readonly ValuedLeg[];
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
    return [leg(line.place, line.quantity, line.valueMillicents, line.reason)];
  },
  entryAtAverage: (line: AverageEntryLine, value) => {
    const entered = value.receiveAtAverage(line.quantity).value;
    return [leg(line.place, line.quantity, entered, line.reason)];
  },
  exit: (line: ExitLine, value) => {
    const left = value.issue(line.quantity);
    return [leg(line.place, -line.quantity, -left, line.reason)];
  },
  move: (line: MoveLine, value) => {
    const carried = value.valueOf(line.quantity);
    return [
      leg(line.from, -line.quantity, -carried, line.reason),
      leg(line.to, line.quantity, carried, line.reason),
    ];
  },
};

/** Valorise une ligne et fait bouger la valeur de son article ; rend ses jambes, dans l'ordre. */
export function valueLine<K extends LineKind>(
  line: LineOf<K>,
  value: StockValue,
): readonly ValuedLeg[] {
  const valuer: Valuers[K] = VALUERS[line.kind];
  return valuer(line, value);
}

function leg(
  place: StockPlace,
  delta: number,
  valueMillicents: bigint,
  reason: StockMovementReason,
): ValuedLeg {
  return { place, delta, valueMillicents, reason };
}
