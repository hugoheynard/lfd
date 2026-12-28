import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import {
  FiscalExportEntityNotFoundError,
  FiscalPeriodReversedError,
} from "../../domain/fiscal-export-errors.js";
import type { FiscalPeriod } from "../../domain/fiscal-period.js";
import type { FiscalSale } from "../../domain/fiscal-sale.js";
import { FiscalSalesReader } from "../../domain/ports/fiscal-sales.reader.js";
import { ExportFiscalSalesHandler, ExportFiscalSalesQuery } from "../export-fiscal-sales.js";

class Reader extends FiscalSalesReader {
  readonly asked: (readonly [string, string, string])[] = [];
  of(legalEntityId: string, period: FiscalPeriod): Promise<readonly FiscalSale[]> {
    this.asked.push([legalEntityId, period.from, period.to]);
    return Promise.resolve([]);
  }
}

function exporter(companies: readonly string[] = ["arcs"]) {
  const reader = new Reader();
  const handler = new ExportFiscalSalesHandler(new Scopes(companies), reader);
  return {
    reader,
    run: (from = "2026-01-01", to = "2026-01-31") =>
      handler.execute(new ExportFiscalSalesQuery("arcs", from, to, "staff-1")),
  };
}

describe("ExportFiscalSalesHandler — l'export fiscal d'une société", () => {
  it("lit les ventes de la société sur la période, et rend le fichier nommé par ses jours", async () => {
    const { reader, run } = exporter();

    const file = await run();

    expect(reader.asked).toEqual([["arcs", "2026-01-01", "2026-01-31"]]);
    expect(file.fileName).toBe("folie-event-ventes-2026-01-01-2026-01-31.csv");
    expect(file.csv).toContain('"Exploitant"');
  });

  it("404 sur une société hors du mur, sans rien lire", async () => {
    const { reader, run } = exporter(["isere"]);

    await expect(run()).rejects.toThrow(FiscalExportEntityNotFoundError);
    expect(reader.asked).toEqual([]);
  });

  it("refuse une période à l'envers avant toute lecture", async () => {
    const { reader, run } = exporter();

    await expect(run("2026-02-01", "2026-01-01")).rejects.toThrow(FiscalPeriodReversedError);
    expect(reader.asked).toEqual([]);
  });
});
