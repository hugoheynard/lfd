import { splitByLargestRemainder } from "../../../receipt/domain/services/largest-remainder.js";
import type { HeldPieces, StockHolding } from "../ports/stock-holdings.reader.js";

/** Des pièces à un emplacement, et la part de la valeur qui leur revient. */
export interface ValuedPieces extends HeldPieces {
  readonly valueMillicents: bigint;
}

/**
 * La valeur d'un article répartie entre ses emplacements (`plan-stock.md`,
 * § 9.3), au prorata des pièces et au plus fort reste : la somme des parts
 * redonne la valeur tenue, au millicentime. Le coût est le même partout
 * (§ 9.2) : cette répartition est une lecture, rien ne la garde.
 */
export function valueByLocation(
  holding: Pick<StockHolding, "valueMillicents" | "held">,
): readonly ValuedPieces[] {
  const shares = splitByLargestRemainder(
    holding.valueMillicents,
    holding.held.map(({ pieces }) => BigInt(pieces)),
  );
  return holding.held.map((held, index) => ({ ...held, valueMillicents: shares[index] ?? 0n }));
}

/** Les parts de tous les articles additionnées par emplacement, par nom. */
export function locationTotals(valued: readonly ValuedPieces[]): readonly ValuedPieces[] {
  const totals = new Map<string, ValuedPieces>();
  for (const part of valued) {
    const known = totals.get(part.locationId);
    totals.set(part.locationId, {
      ...part,
      pieces: part.pieces + (known?.pieces ?? 0),
      valueMillicents: part.valueMillicents + (known?.valueMillicents ?? 0n),
    });
  }
  return [...totals.values()].sort((a, b) => a.locationName.localeCompare(b.locationName));
}
