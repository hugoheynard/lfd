import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";

/** Ce que le CSV de contrôle lit d'une ligne de lot. Jamais l'IBAN entier. */
export interface BatchCsvLine {
  readonly rank: number;
  readonly endToEndId: string;
  readonly debtorName: string;
  readonly debtorIbanLast4: string;
  readonly mandateReference: string;
  readonly sequence: string;
  /** Ce que la banque prélève : le total TTC de la facture de la ligne. */
  readonly amountCents: number;
  /** Σ des bons ; `null` pour une ligne d'un lot d'avant F2 (2026-10-08). */
  readonly ordersTotalCents: number | null;
  readonly orderCount: number;
  readonly priorOrderCount: number;
  /** Le total de ses factures libres, que l'écart ne compte pas. */
  readonly manualInvoicesCents: number;
  /** Les numéros des commandes prélevées par cette ligne. */
  readonly orderNumbers: readonly string[];
}

const HEADERS = [
  "Rang",
  "Référence de bout en bout",
  "Débiteur",
  "Compte du débiteur",
  "Référence du mandat",
  "Séquence",
  "Montant (€)",
  "Σ bons (€)",
  "Écart (€)",
  "Commandes",
  "Dont reprises",
  "Numéros de commande",
  "Factures libres (€)",
] as const;

/**
 * **Le contrôle d'un lot figé**, rendu depuis `collection_batch_line` (plan
 * §2) — et non relu du XML comme le contrôle de l'aperçu (`pain008-audit.ts`).
 *
 * ⚠️ Ce choix est celui du plan, et il change la nature du contrôle : il ne
 * TROUVE plus un défaut de rendu, il ATTESTE ce que le lot a figé — notamment
 * quelles commandes chaque ligne prélève, ce que le XML ne dit pas. La
 * cohérence du fichier stocké, elle, est tenue par son empreinte, vérifiée à
 * chaque téléchargement.
 *
 * Le montant est le total facturé ; « Σ bons » et « Écart » (facture − bons,
 * factures libres mises à part : elles n'ont pas de bon)
 * le confrontent à la somme des bons (plan
 * `le-prelevement-suit-la-facture.md`). Le TOTAL reste Σ montants =
 * `CtrlSum`. Une ligne d'avant F2 n'a pas de Σ bons : cellules vides, et le
 * total de ces deux colonnes aussi — un total partiel se lirait comme exact.
 */
export function batchAuditCsv(lines: readonly BatchCsvLine[]): string {
  const total = lines.reduce((sum, line) => sum + line.amountCents, 0);
  const ordersTotal = knownOrdersTotal(lines);
  const manualTotal = lines.reduce((sum, line) => sum + line.manualInvoicesCents, 0);
  const rows = [
    HEADERS.map(csvQuoted).join(CSV_SEPARATOR),
    ...lines.map((line) =>
      [
        String(line.rank),
        csvQuoted(line.endToEndId),
        csvQuoted(line.debtorName),
        csvQuoted(`••••${line.debtorIbanLast4}`),
        csvQuoted(line.mandateReference),
        line.sequence,
        csvEuros(line.amountCents),
        ...comparisonCells(line.amountCents - line.manualInvoicesCents, line.ordersTotalCents),
        String(line.orderCount),
        String(line.priorOrderCount),
        csvQuoted(line.orderNumbers.join(" ")),
        csvEuros(line.manualInvoicesCents),
      ].join(CSV_SEPARATOR),
    ),
    [
      "",
      "",
      csvQuoted("TOTAL"),
      "",
      "",
      "",
      csvEuros(total),
      ...comparisonCells(total - manualTotal, ordersTotal),
      String(lines.reduce((sum, line) => sum + line.orderCount, 0)),
      "",
      "",
      csvEuros(manualTotal),
    ].join(CSV_SEPARATOR),
  ];
  return `${CSV_BOM}${rows.join("\r\n")}\r\n`;
}

/** « Σ bons » et « Écart » ; deux cellules vides quand la somme n'est pas connue. */
function comparisonCells(amountCents: number, ordersTotalCents: number | null): readonly string[] {
  return ordersTotalCents === null
    ? ["", ""]
    : [csvEuros(ordersTotalCents), csvEuros(amountCents - ordersTotalCents)];
}

function knownOrdersTotal(lines: readonly BatchCsvLine[]): number | null {
  let total = 0;
  for (const line of lines) {
    if (line.ordersTotalCents === null) {
      return null;
    }
    total += line.ordersTotalCents;
  }
  return total;
}
