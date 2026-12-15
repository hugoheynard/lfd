import { parseCsv } from "../../../../../platform/csv/csv-table.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import type { LedgerSum } from "../../domain/ports/ledger-sums.reader.js";
import { UnfinishedValuationMonthError } from "../../domain/valuation-errors.js";
import { ExportStockMonthHandler, ExportStockMonthQuery } from "../export-stock-month.js";
import { ListedVariances, SettableLedger } from "./valuation-doubles.js";

const clock = new FixedClock(new Date("2000-03-15T12:00:00.000Z"));

const moved = (
  sku: string,
  reason: LedgerSum["reason"],
  pieces: number,
  valueMillicents: bigint,
): LedgerSum => ({ sku, reason, pieces, valueMillicents, entering: pieces > 0 });

async function exported(movements: readonly LedgerSum[], ...skus: readonly string[]) {
  const ledger = new SettableLedger();
  ledger.sums = {
    opening: [{ sku: "TEE", pieces: 3, valueMillicents: 1_234_567n }],
    movements,
  };
  const variances = new ListedVariances();
  variances.rows.push({
    ...{ id: "v", occurredAt: clock.now(), sku: null, amountMillicents: 1_400n },
    source: { type: "folie_shop_stock_receipt", id: "r" },
  });
  const file = await new ExportStockMonthHandler(
    ledger,
    variances,
    new KnownArticles(...skus),
    clock,
  ).execute(new ExportStockMonthQuery("2000-02"));
  return { file, ledger, rows: parseCsv(file.csv).records.map(({ cells }) => cells) };
}

const cents = (amount: string | undefined) => Number((amount ?? "").replace(",", ""));

describe("ExportStockMonthHandler", () => {
  // Six tiers de centime par rubrique : sans ligne d'arrondi, rien ne tomberait juste.
  const uneven = [
    moved("A", "receipt", 1, 400n),
    moved("B", "receipt", 1, 400n),
    moved("C", "receipt", 1, 400n),
    moved("A", "sale", -1, -600n),
    moved("B", "shop_sales", -1, -600n),
    moved("C", "write_off", -1, -333n),
    moved("TEE", "revaluation", 0, 499n),
  ];

  it("chaque rubrique tombe juste : détails et arrondi redonnent le total, au centime", async () => {
    const { rows } = await exported(uneven);
    const sections = new Map<string, readonly (readonly string[])[]>();
    for (const row of rows.slice(1)) {
      const title = row[1] ?? "";
      sections.set(title, [...(sections.get(title) ?? []), row]);
    }
    expect([...sections.keys()]).toEqual([
      "Stock",
      "Variation du stock",
      "Entrées",
      "Sorties",
      "Pertes",
      "Revalorisations",
      "Écarts de coût (hors stock ; positif : une charge)",
    ]);
    for (const lines of sections.values()) {
      const total = lines.filter((line) => line[2] === "Total");
      const others = lines.filter((line) => line[2] !== "Total");
      expect(total).toHaveLength(1);
      expect(others.reduce((sum, line) => sum + cents(line[9]), 0)).toBe(cents(total[0]?.[9]));
    }
  });

  it("les rubriques s'enchaînent : chaque total se relit dans la variation", async () => {
    const { rows } = await exported(uneven);
    const total = (title: string) => rows.find((row) => row[1] === title && row[2] === "Total");
    const inVariation = (nature: string) =>
      rows.find((row) => row[1] === "Variation du stock" && row[3] === nature);
    for (const title of ["Entrées", "Sorties", "Pertes", "Revalorisations"]) {
      expect(inVariation(title)?.[9]).toBe(total(title)?.[9]);
    }
    expect(total("Variation du stock")?.[9]).toBe(
      rows.find((row) => row[3] === "Variation du mois")?.[9],
    );
  });

  it("un CSV pour un tableur français : BOM, point-virgule, virgule, articles nommés", async () => {
    const { file, rows } = await exported([moved("TEE", "receipt", 2, 1_250_000n)], "TEE");
    expect(file.fileName).toBe("folie-shop-stock-2000-02.csv");
    expect(file.csv.startsWith('﻿"Mois";')).toBe(true);
    expect(rows).toContainEqual([
      ...["2000-02", "Entrées", "Détail", "Achat reçu", "TEE"],
      ...["Produit TEE", "M", "Vert", "2", "12,50"],
    ]);
  });

  it("neutralise un SKU qu'un tableur lirait comme une formule", async () => {
    const { rows } = await exported([moved("=1+1", "receipt", 1, 1_000n)]);
    expect(rows.map((row) => row[4])).toContain("'=1+1");
  });

  it("refuse un mois qui n'est pas fini, sans rien lire", async () => {
    const ledger = new SettableLedger();
    await expect(
      new ExportStockMonthHandler(
        ledger,
        new ListedVariances(),
        new KnownArticles(),
        clock,
      ).execute(new ExportStockMonthQuery("2000-03")),
    ).rejects.toBeInstanceOf(UnfinishedValuationMonthError);
    expect(ledger.asked).toEqual([]);
  });
});
