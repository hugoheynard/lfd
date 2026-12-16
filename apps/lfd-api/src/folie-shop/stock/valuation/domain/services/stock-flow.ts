import type {
  StockAmount,
  StockFlow,
  StockItemFlow,
  StockValuation,
} from "../../../channels/stock-valuation.reader.js";
import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { CostVarianceSum } from "../ports/cost-variances.reader.js";
import type { LedgerPeriodSums } from "../ports/ledger-sums.reader.js";
import { natureOf, type MovementNature } from "./movement-nature.js";

const NOTHING: StockAmount = { pieces: 0, valueMillicents: 0n };

/**
 * **Ce qui a fait bouger la valeur, par article puis en tout** (§ 9.3).
 *
 * La clôture additionne TOUT ce que le registre porte, déplacements compris :
 * elle est la somme du registre, pas la somme des rubriques. Si une raison
 * manquait aux rubriques, les deux ne diraient plus la même chose.
 */
export function stockValuation(
  sums: LedgerPeriodSums,
  variances: readonly Pick<CostVarianceSum, "sku" | "amountMillicents">[],
): StockValuation {
  const skus = new Set<string>();
  for (const { sku } of [...sums.opening, ...sums.movements, ...variances]) {
    if (sku !== null) {
      skus.add(sku);
    }
  }
  const opening = groupBySku(sums.opening);
  const movements = groupBySku(sums.movements);
  const gaps = groupBySku(variances);
  const items = [...skus].sort(compareCodes).map((sku): StockItemFlow => {
    const flow = flowOf(
      { opening: opening.get(sku) ?? [], movements: movements.get(sku) ?? [] },
      gaps.get(sku) ?? [],
    );
    return { sku, ...flow };
  });
  return { totals: flowOf(sums, variances), items };
}

function flowOf(
  { opening, movements }: LedgerPeriodSums,
  variances: readonly { readonly amountMillicents: bigint }[],
): StockFlow {
  const ofNature = (nature: MovementNature): StockAmount =>
    total(movements.filter((sum) => natureOf(sum) === nature));
  const opened = total(opening);
  const closing = total([opened, ...movements]);
  return {
    opening: opened,
    entries: ofNature("entry"),
    exits: ofNature("exit"),
    losses: ofNature("loss"),
    revaluationsMillicents: ofNature("revaluation").valueMillicents,
    closing,
    variationMillicents: closing.valueMillicents - opened.valueMillicents,
    costVariancesMillicents: variances.reduce((sum, gap) => sum + gap.amountMillicents, 0n),
  };
}

export function total(amounts: readonly StockAmount[]): StockAmount {
  return amounts.reduce(
    (sum, { pieces, valueMillicents }) => ({
      pieces: sum.pieces + pieces,
      valueMillicents: sum.valueMillicents + valueMillicents,
    }),
    NOTHING,
  );
}

export function groupBySku<T extends { readonly sku: string | null }>(
  rows: readonly T[],
): ReadonlyMap<T["sku"], readonly T[]> {
  const bySku = new Map<T["sku"], T[]>();
  for (const row of rows) {
    const known = bySku.get(row.sku);
    if (known === undefined) {
      bySku.set(row.sku, [row]);
    } else {
      known.push(row);
    }
  }
  return bySku;
}
