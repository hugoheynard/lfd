import type { BinStock } from "../../../availability/domain/ports/bin-stock.reader.js";
import { takeFromBins } from "../../../availability/domain/services/take-from-bins.js";
import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import { pickedOf, type TransferPick, type TransferSnapshot } from "../entities/transfer-state.js";

/** Une étape de la préparation : un SKU à une adresse. */
export interface PickingStop {
  readonly binId: string;
  /** `null` : l'adresse ne tient plus ce SKU, et des pièces y sont notées prises. */
  readonly binCode: string | null;
  readonly sku: string;
  readonly picked: number;
  /** Ce qu'il reste à prendre ici, proposé. */
  readonly toPick: number;
}

/**
 * **La liste de préparation** (`plan-stock.md`, § 5.7), triée par adresse :
 * ce qui est pris, et d'où prendre le reste. La proposition vide les adresses
 * dans l'ordre de leur code, sans les pièces déjà prises pour ce transfert ni
 * pour un autre.
 *
 * @param stock les pièces de l'origine, par adresse.
 * @param pending ce que les autres transferts préparés ont pris à l'origine.
 */
export function pickingStops(
  state: Pick<TransferSnapshot, "lines" | "picks">,
  stock: readonly BinStock[],
  pending: readonly TransferPick[],
): readonly PickingStop[] {
  const taken = new Map<string, number>();
  for (const pick of [...state.picks, ...pending]) {
    const key = keyOf(pick.binId, pick.sku);
    taken.set(key, (taken.get(key) ?? 0) + pick.quantity);
  }
  const codes = new Map(stock.map((level) => [level.binId, level.binCode]));
  const stops = new Map<string, PickingStop>(
    state.picks.map(({ binId, sku, quantity }) => [
      keyOf(binId, sku),
      { binId, binCode: codes.get(binId) ?? null, sku, picked: quantity, toPick: 0 },
    ]),
  );
  for (const { sku, quantity } of state.lines) {
    const left = stock
      .filter((level) => level.sku === sku)
      .map((level) => ({
        ...level,
        quantity: level.quantity - (taken.get(keyOf(level.binId, sku)) ?? 0),
      }))
      .sort((a, b) => compareCodes(a.binCode, b.binCode));
    for (const bin of takeFromBins(left, quantity - pickedOf(state, sku))) {
      const key = keyOf(bin.binId, sku);
      const picked = stops.get(key)?.picked ?? 0;
      stops.set(key, {
        binId: bin.binId,
        binCode: bin.binCode,
        sku,
        picked,
        toPick: bin.quantity,
      });
    }
  }
  return [...stops.values()].sort(
    (a, b) => compareCodes(a.binCode ?? "", b.binCode ?? "") || compareCodes(a.sku, b.sku),
  );
}

function keyOf(binId: string, sku: string): string {
  return `${binId}\u0000${sku}`;
}
