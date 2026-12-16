import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { CountCadence, ItemClass } from "../entities/count-cadence.js";
import { shiftMonths } from "./calendar-months.js";

/** Un doute ouvert sur un article. */
export interface OpenDoubt {
  readonly binId: string;
  readonly raisedAt: Date;
}

/** Ce qu'on sait d'un entrepôt pour dire quoi compter. */
export interface CycleSituation {
  /** Les pièces que le système y croit, par SKU ; un article à zéro n'y est pas. */
  readonly pieces: ReadonlyMap<string, number>;
  /** Le jour de Paris où un inventaire validé l'a cherché partout, par SKU. */
  readonly lastCountedOn: ReadonlyMap<string, string>;
  readonly classes: ReadonlyMap<string, ItemClass>;
  readonly doubts: ReadonlyMap<string, OpenDoubt>;
  /** Vrai si un inventaire ouvert compte déjà cet article. */
  readonly beingCounted: (sku: string) => boolean;
  readonly cadence: CountCadence;
  /** Le jour de Paris. */
  readonly today: string;
}

/** Un article à compter. */
export interface DueItem {
  readonly sku: string;
  readonly itemClass: ItemClass;
  readonly pieces: number;
  /** `null` : jamais compté. */
  readonly lastCountedOn: string | null;
  /** Le jour où il fallait le recompter ; `null` : jamais compté. */
  readonly dueOn: string | null;
  /** Une étagère trouvée vide ; `null` : aucun doute. */
  readonly doubt: OpenDoubt | null;
}

/**
 * **Ce qu'il faut compter dans un entrepôt** (`plan-stock.md`, § 10.4), le
 * plus pressé d'abord : les articles signalés douteux, du plus ancien signal
 * au plus récent ; ceux qu'on n'a jamais comptés ; puis ceux dont la
 * fréquence est échue, du plus en retard au moins. À égalité, A avant B avant
 * C, puis par SKU.
 *
 * Un article qu'un inventaire ouvert compte déjà n'y est pas : le proposer
 * encore ferait compter la même étagère à deux personnes.
 */
export function dueItems(situation: CycleSituation): readonly DueItem[] {
  const { pieces, doubts, beingCounted, today } = situation;
  return [...new Set([...doubts.keys(), ...pieces.keys()])]
    .filter((sku) => !beingCounted(sku))
    .map((sku) => situated(sku, situation))
    .filter((item) => item.doubt !== null || item.dueOn === null || item.dueOn <= today)
    .sort(
      (a, b) =>
        urgency(a) - urgency(b) ||
        (a.doubt?.raisedAt.getTime() ?? 0) - (b.doubt?.raisedAt.getTime() ?? 0) ||
        compareCodes(a.dueOn ?? "", b.dueOn ?? "") ||
        compareCodes(a.itemClass, b.itemClass) ||
        compareCodes(a.sku, b.sku),
    );
}

function situated(sku: string, situation: CycleSituation): DueItem {
  const itemClass = situation.classes.get(sku) ?? "C";
  const lastCountedOn = situation.lastCountedOn.get(sku) ?? null;
  return {
    ...{ sku, itemClass, lastCountedOn },
    pieces: situation.pieces.get(sku) ?? 0,
    dueOn:
      lastCountedOn === null
        ? null
        : shiftMonths(lastCountedOn, situation.cadence.monthsFor(itemClass)),
    doubt: situation.doubts.get(sku) ?? null,
  };
}

function urgency({ doubt, lastCountedOn }: DueItem): number {
  if (doubt !== null) {
    return 0;
  }
  return lastCountedOn === null ? 1 : 2;
}
