import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  articleLabeller,
  VariantClassificationReader,
  type Labeller,
} from "../../../catalogue/channels/index.js";
import { CostVariancesReader } from "../domain/ports/cost-variances.reader.js";
import { LedgerSumsReader } from "../domain/ports/ledger-sums.reader.js";
import type { RoundedLine } from "../domain/services/rounded-section.js";
import { stockValuation } from "../domain/services/stock-flow.js";
import { ValuationPeriod } from "../domain/valuation-period.js";
import { monthSections, type MonthSection } from "./month-sections.js";

export class ExportStockMonthQuery {
  /** @param month `AAAA-MM`, un mois fini. */
  constructor(readonly month: string) {}
}

export interface StockMonthFile {
  readonly fileName: string;
  readonly csv: string;
}

const COLUMNS = [
  "Mois",
  "Rubrique",
  "Ligne",
  "Nature",
  "SKU",
  "Produit",
  "Taille",
  "Couleur",
  "Pièces",
  "Montant (EUR)",
] as const;

const LINE_KINDS: Readonly<Record<RoundedLine["kind"], string>> = {
  detail: "Détail",
  rounding: "Arrondi",
  total: "Total",
};

/**
 * **L'export comptable d'un mois** (`plan-stock.md`, § 9.3) : entrées,
 * sorties, pertes, revalorisations, écarts de coût et variation du stock, en
 * euros. Une colonne « Ligne » sépare les détails des totaux, pour qu'un
 * tableur ne les additionne pas ensemble. Ce n'est pas une écriture comptable,
 * et le format reste à confirmer avec la comptabilité (§ 13, Q6).
 */
@QueryHandler(ExportStockMonthQuery)
export class ExportStockMonthHandler implements IQueryHandler<
  ExportStockMonthQuery,
  StockMonthFile
> {
  constructor(
    private readonly ledger: LedgerSumsReader,
    private readonly variances: CostVariancesReader,
    private readonly catalogue: VariantClassificationReader,
    private readonly clock: Clock,
  ) {}

  async execute({ month }: ExportStockMonthQuery): Promise<StockMonthFile> {
    const period = ValuationPeriod.ofMonth(month, instantToLocal(this.clock.now()).day);
    const [sums, variances] = await Promise.all([
      this.ledger.sumsOver(period),
      this.variances.sumsOver(period),
    ]);
    const { totals } = stockValuation(sums, variances);
    const sections = monthSections(totals, sums.movements, variances);
    const lines = sections.flatMap((section) => section.lines);
    const label = await articleLabeller(
      this.catalogue,
      lines.flatMap(({ sku }) => (sku === null ? [] : [{ sku }])),
    );
    return {
      fileName: `folie-shop-stock-${month}.csv`,
      csv: csvOf(month, sections, label),
    };
  }
}

function csvOf(month: string, sections: readonly MonthSection[], label: Labeller): string {
  const rows = sections.flatMap(({ title, lines }) =>
    lines.map((line) => rowOf(month, title, line, label)),
  );
  const header = COLUMNS.map(csvQuoted).join(CSV_SEPARATOR);
  return `${CSV_BOM}${[header, ...rows].join("\r\n")}\r\n`;
}

function rowOf(month: string, title: string, line: RoundedLine, label: Labeller): string {
  const article = line.sku === null ? null : label({ sku: line.sku }).article;
  const texts = [
    month,
    title,
    LINE_KINDS[line.kind],
    line.nature,
    line.sku ?? "",
    article?.productName.fr ?? "",
    article?.sizeCode ?? "",
    article?.colourName?.fr ?? "",
  ];
  const pieces = line.pieces === null ? "" : String(line.pieces);
  return [...texts.map(csvQuoted), pieces, csvEuros(line.cents)].join(CSV_SEPARATOR);
}
