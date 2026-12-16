import type { SourceMovement } from "../../ledger/domain/ports/source-movements.reader.js";
import type { StockValue } from "../../ledger/domain/entities/stock-value.js";
import {
  gapOf,
  gapsOf,
  type CountParticipant,
  type CountSetAside,
  type CountScope,
  type CountStatus,
  type RecountReason,
} from "../domain/entities/count-state.js";
import type { CountDetail, CountedLocation } from "../domain/ports/stock-count.reader.js";
import { absoluteValue, valuedGaps } from "../domain/services/gap-valuation.js";

export interface CountLineView {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  /** Les pièces que le système y croyait à l'ouverture. */
  readonly expected: number;
  readonly counted: number | null;
  /** `null` tant que la ligne n'est pas comptée. */
  readonly gap: number | null;
  /** Du stock a bougé pendant le comptage : la ligne est à recompter. */
  readonly toRecount: boolean;
  /** Pourquoi ; `null` quand rien n'est à recompter. */
  readonly recountReason: "moved_between_readings" | RecountReason | null;
}

/** L'inventaire tel que l'équipe le lit : des pièces, aucune valeur. */
export interface CountView {
  readonly id: string;
  readonly reference: string;
  readonly location: CountedLocation;
  readonly scope: CountScope;
  readonly status: CountStatus;
  readonly openedAt: Date;
  readonly finishedAt: Date | null;
  readonly validatedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly sendBackReason: string | null;
  readonly lines: readonly CountLineView[];
  readonly setAside: readonly CountSetAside[];
  /** Qui y a touché, et ne peut donc pas l'approuver. */
  readonly participants: readonly CountParticipant[];
  readonly approvedBy: string | null;
  /** Les promesses que sa validation a relâchées. */
  readonly releasedHolders: readonly string[];
}

export function countView({ state, location }: CountDetail): CountView {
  return {
    id: state.id,
    reference: state.reference,
    location,
    scope: state.scope,
    status: state.status,
    openedAt: state.openedAt,
    finishedAt: state.finishedAt,
    validatedAt: state.validatedAt,
    cancelledAt: state.cancelledAt,
    sendBackReason: state.sendBackReason,
    lines: state.lines.map((line) => ({
      binId: line.binId,
      binCode: line.binCode,
      sku: line.sku,
      expected: line.expected,
      counted: line.counted,
      gap: line.counted === null ? null : gapOf(line),
      toRecount: line.moved,
      recountReason: line.moved ? (line.recountReason ?? "moved_between_readings") : null,
    })),
    setAside: state.setAside,
    participants: state.participants,
    approvedBy: state.approvedBy,
    releasedHolders: state.releasedHolders,
  };
}

/** Un écart valorisé, signé. `unvalued` : l'article n'a jamais eu de coût. */
export interface CountGapValueView {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  readonly delta: number;
  readonly valueMillicents: bigint;
  readonly unvalued: boolean;
}

/** Ce qu'un inventaire vaut, pour qui l'approuve. */
export interface CountValueView {
  readonly id: string;
  readonly reference: string;
  readonly location: CountedLocation;
  readonly status: CountStatus;
  readonly finishedAt: Date | null;
  readonly gaps: readonly CountGapValueView[];
  /** La somme des valeurs absolues : ce que le seuil compare. */
  readonly absoluteMillicents: bigint;
}

/**
 * Tant qu'il n'est pas validé, ses écarts se pèsent au coût moyen du moment ;
 * une fois écrit, c'est le registre qui dit ce qu'ils ont valu.
 */
export function countValueView(
  { state, location }: CountDetail,
  values: ReadonlyMap<string, StockValue>,
  posted: readonly SourceMovement[],
): CountValueView {
  const codes = new Map(state.lines.map((line) => [line.binId, line.binCode]));
  const weighed = valuedGaps(gapsOf(state.lines), values).map((gap) => {
    const written = posted.filter((leg) => leg.binId === gap.binId && leg.itemRef === gap.sku);
    const value =
      state.status === "validated"
        ? written.reduce((sum, leg) => sum + leg.valueMillicents, 0n)
        : gap.valueMillicents;
    return { ...gap, valueMillicents: value, binCode: codes.get(gap.binId) ?? gap.binId };
  });
  return {
    id: state.id,
    reference: state.reference,
    location,
    status: state.status,
    finishedAt: state.finishedAt,
    gaps: weighed,
    absoluteMillicents: absoluteValue(weighed),
  };
}
