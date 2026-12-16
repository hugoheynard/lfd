import type { ValuedEntryReason } from "../../../ledger/domain/movement-reasons.js";
import type { ValuedEntryLine } from "../../../ledger/domain/stock-posting-line.js";
import type { CustomerReturnLine, ReturnVerdict } from "../entities/customer-return.js";

/** Ce qu'un article a emporté avec la ligne vendue, et ce qui en était déjà rentré. */
export interface SoldValue {
  readonly quantity: number;
  readonly returned: number;
  /** Positive, en millicentimes, lue au registre. */
  readonly valueMillicents: bigint;
}

const REASON_OF = {
  restocked: "customer_return",
  damaged: "return_damaged",
} as const satisfies Readonly<Record<Exclude<ReturnVerdict, "lost">, ValuedEntryReason>>;

/**
 * **La valeur que `pieces` ramènent** (`plan-stock.md`, § 7.3) : celle avec
 * laquelle elles étaient sorties, au prorata, la dernière reprenant le reste
 * exact.
 *
 * La part se prend entre deux cumuls arrondis, pas pièce par pièce : la somme
 * des retours, quel que soit leur découpage, ne dépasse donc jamais la valeur
 * sortie, et la dernière tombe juste sans cas particulier.
 */
export function returnedValue(sold: SoldValue, pieces: number): bigint {
  const upTo = (count: number): bigint => {
    const total = BigInt(sold.quantity);
    return (sold.valueMillicents * BigInt(count) * 2n + total) / (total * 2n);
  };
  return upTo(sold.returned + pieces) - upTo(sold.returned);
}

/** Les entrées d'un retour. Une pièce perdue n'écrit aucun mouvement. */
export function returnPosting(
  lines: readonly CustomerReturnLine[],
  soldOf: (sku: string) => SoldValue,
): readonly ValuedEntryLine[] {
  const taken = new Map<string, number>();
  return lines.flatMap(({ sku, verdict, quantity, place }) => {
    if (verdict === "lost" || place === null) {
      return [];
    }
    const sold = soldOf(sku);
    const before = taken.get(sku) ?? 0;
    taken.set(sku, before + quantity);
    return [
      {
        ...{ kind: "entry" as const, reason: REASON_OF[verdict], itemRef: sku, quantity },
        ...{ unit: "piece" as const, place },
        valueMillicents: returnedValue({ ...sold, returned: sold.returned + before }, quantity),
      },
    ];
  });
}
