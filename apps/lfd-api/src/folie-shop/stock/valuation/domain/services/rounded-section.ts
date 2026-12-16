import type { StockAmount } from "../../../channels/stock-valuation.reader.js";

const MILLICENTS_PER_CENT = 1_000n;

/** Une ligne d'un tableau en centimes. `pieces` à `null` : la ligne n'en compte pas. */
export interface RoundedLine {
  readonly kind: "detail" | "rounding" | "total";
  readonly nature: string;
  readonly sku: string | null;
  readonly pieces: number | null;
  readonly cents: number;
}

/** Un détail avant arrondi. */
export interface ExactLine extends Omit<RoundedLine, "kind" | "cents"> {
  readonly valueMillicents: bigint;
}

/** Au centime le plus proche, la moitié en s'éloignant de zéro : −5 et +5 s'arrondissent pareil. */
export function toCents(millicents: bigint): number {
  const magnitude = millicents < 0n ? -millicents : millicents;
  const cents = Number((magnitude + MILLICENTS_PER_CENT / 2n) / MILLICENTS_PER_CENT);
  return millicents < 0n && cents !== 0 ? -cents : cents;
}

/**
 * **Un tableau dont la colonne tombe juste** : chaque détail s'arrondit au
 * centime, le total est l'arrondi de la somme EXACTE, et une ligne d'arrondi,
 * toujours écrite, porte la différence. Détails plus arrondi redonnent le
 * total, sans qu'aucun montant ne soit retouché en silence.
 */
export function roundedSection(
  details: readonly ExactLine[],
  total: { readonly label: string; readonly cents: number; readonly pieces: number | null },
): readonly RoundedLine[] {
  const lines = details.map(({ valueMillicents, ...line }): RoundedLine => ({
    ...line,
    kind: "detail",
    cents: toCents(valueMillicents),
  }));
  const written = lines.reduce((sum, { cents }) => sum + cents, 0);
  return [
    ...lines,
    {
      kind: "rounding",
      nature: "Arrondi",
      sku: null,
      pieces: total.pieces === null ? null : 0,
      cents: total.cents - written,
    },
    { kind: "total", nature: total.label, sku: null, pieces: total.pieces, cents: total.cents },
  ];
}

/** Le total d'une rubrique, depuis sa somme exacte. */
export function exactTotal(label: string, { pieces, valueMillicents }: StockAmount) {
  return { label, pieces, cents: toCents(valueMillicents) };
}
