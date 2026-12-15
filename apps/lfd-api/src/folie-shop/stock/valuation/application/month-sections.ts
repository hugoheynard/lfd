import type { StockAmount, StockFlow } from "../../channels/stock-valuation.reader.js";
import type { StockMovementReason } from "../../ledger/domain/movement-reasons.js";
import { RECEIPT_SOURCE_TYPE } from "../../receipt/domain/services/receipt-posting.js";
import {
  LATE_COST_REVERSAL_SOURCE_TYPE,
  LATE_COST_SOURCE_TYPE,
  SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE,
  SUPPLIER_INVOICE_SOURCE_TYPE,
} from "../../revaluation/application/stock-revaluation-desk.js";
import { SUPPLIER_RETURN_SOURCE_TYPE } from "../../supplier-return/application/posting-supplier-return-desk.js";
import type { CostVarianceSum } from "../domain/ports/cost-variances.reader.js";
import type { LedgerSum } from "../domain/ports/ledger-sums.reader.js";
import { natureOf, type MovementNature } from "../domain/services/movement-nature.js";
import {
  exactTotal,
  roundedSection,
  toCents,
  type ExactLine,
  type RoundedLine,
} from "../domain/services/rounded-section.js";

export interface MonthSection {
  readonly title: string;
  readonly lines: readonly RoundedLine[];
}

/** Ce que la comptabilité lit pour chaque raison du registre. */
const REASON_LABELS: Readonly<Record<StockMovementReason, string>> = {
  receipt: "Achat reçu",
  receipt_damaged: "Achat reçu, abîmé",
  customer_return: "Retour client",
  return_damaged: "Retour client, abîmé",
  count_adjust: "Écart d'inventaire",
  kit_assembly: "Assemblage de kit",
  sale: "Vente en ligne",
  shop_sales: "Vente en boutique",
  supplier_return: "Retour au fournisseur",
  write_off: "Perte déclarée ou en transit",
  revaluation: "Coût connu après la réception",
  bin_move: "Rangement",
  allocate: "Allocation",
  transfer_out: "Départ d'un transfert",
  transfer_in: "Arrivée d'un transfert",
};

const VARIANCE_LABELS: ReadonlyMap<string, string> = new Map([
  [LATE_COST_SOURCE_TYPE, "Frais d'approche tardif"],
  [LATE_COST_REVERSAL_SOURCE_TYPE, "Frais d'approche tardif contre-passé"],
  [SUPPLIER_INVOICE_SOURCE_TYPE, "Écart de prix d'une facture fournisseur"],
  [SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE, "Écart de prix contre-passé"],
  [SUPPLIER_RETURN_SOURCE_TYPE, "Retour au fournisseur : avoir ou refus"],
  [RECEIPT_SOURCE_TYPE, "Frais d'approche sans article reçu"],
]);

/**
 * Les rubriques de l'export d'un mois (`plan-stock.md`, § 9.3). Elles
 * s'enchaînent au centime : le total d'une rubrique est la ligne qui la
 * reprend dans la variation, et le stock au début plus la variation redonne
 * le stock à la fin.
 */
export function monthSections(
  totals: StockFlow,
  movements: readonly LedgerSum[],
  variances: readonly CostVarianceSum[],
): readonly MonthSection[] {
  const byNature = (title: string, nature: MovementNature, sum: StockAmount): MonthSection => ({
    title,
    lines: roundedSection(
      movements.filter((movement) => natureOf(movement) === nature).map(movementLine),
      exactTotal(`Total ${title.toLowerCase()}`, sum),
    ),
  });
  return [
    ...stockSections(totals),
    byNature("Entrées", "entry", totals.entries),
    byNature("Sorties", "exit", totals.exits),
    byNature("Pertes", "loss", totals.losses),
    byNature("Revalorisations", "revaluation", revalued(totals)),
    {
      title: "Écarts de coût (hors stock ; positif : une charge)",
      lines: roundedSection(variances.map(varianceLine), {
        label: "Total écarts de coût",
        pieces: null,
        cents: toCents(totals.costVariancesMillicents),
      }),
    },
  ];
}

/** Le stock et sa variation, dont le total se déduit des deux soldes arrondis. */
function stockSections(totals: StockFlow): readonly MonthSection[] {
  const { opening, closing, entries, exits, losses } = totals;
  const [opened, closed] = [toCents(opening.valueMillicents), toCents(closing.valueMillicents)];
  const pieces = closing.pieces - opening.pieces;
  return [
    {
      title: "Stock",
      lines: [
        detail("Stock au début du mois", opening.pieces, opened),
        detail("Variation du mois", pieces, closed - opened),
        { ...detail("Stock à la fin du mois", closing.pieces, closed), kind: "total" },
      ],
    },
    {
      title: "Variation du stock",
      lines: roundedSection(
        [
          summary("Entrées", entries),
          summary("Sorties", exits),
          summary("Pertes", losses),
          summary("Revalorisations", revalued(totals)),
        ],
        { label: "Variation du mois", pieces, cents: closed - opened },
      ),
    },
  ];
}

function revalued({ revaluationsMillicents }: StockFlow): StockAmount {
  return { pieces: 0, valueMillicents: revaluationsMillicents };
}

function detail(nature: string, pieces: number, cents: number): RoundedLine {
  return { kind: "detail", nature, sku: null, pieces, cents };
}

function summary(nature: string, amount: StockAmount): ExactLine {
  return { nature, sku: null, ...amount };
}

function movementLine({ sku, reason, pieces, valueMillicents }: LedgerSum): ExactLine {
  return { nature: REASON_LABELS[reason], sku, pieces, valueMillicents };
}

function varianceLine({ sku, sourceType, amountMillicents }: CostVarianceSum): ExactLine {
  return {
    nature: VARIANCE_LABELS.get(sourceType) ?? sourceType,
    sku,
    pieces: null,
    valueMillicents: amountMillicents,
  };
}
