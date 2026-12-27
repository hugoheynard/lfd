import { Test } from "@nestjs/testing";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PeriodQuotePayersReader } from "../../domain/ports/period-quote-payers.reader.js";
import {
  OrderSeparateInvoiceReadings,
  type SeparableOrderRow,
} from "../order-separate-invoice-readings.js";

class FixedQuotePayers extends PeriodQuotePayersReader {
  readonly calls: (readonly string[])[] = [];
  constructor(private readonly onQuote: readonly string[]) {
    super();
  }
  among(payerCompanyIds: readonly string[]): Promise<ReadonlySet<string>> {
    this.calls.push(payerCompanyIds);
    return Promise.resolve(new Set(payerCompanyIds.filter((id) => this.onQuote.includes(id))));
  }
}

function row(id: string, overrides: Partial<SeparableOrderRow> = {}): SeparableOrderRow {
  return {
    id,
    orderNumber: `CMD-${id}`,
    companyId: "c_site",
    billedCompanyId: "c_payer",
    separateInvoiceOrderId: null,
    ...overrides,
  };
}

/** Les commandes relues par numéro : toute commande demandée existe, sauf `lost`. */
async function world(onQuote: readonly string[] = []) {
  const numberReads: (readonly string[])[] = [];
  const payers = new FixedQuotePayers(onQuote);
  const findMany = ({ where }: { where: { id: { in: readonly string[] } } }) => {
    numberReads.push(where.id.in);
    return Promise.resolve(
      where.id.in.filter((id) => id !== "lost").map((id) => ({ id, orderNumber: `CMD-${id}` })),
    );
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      OrderSeparateInvoiceReadings,
      { provide: PrismaService, useValue: { order: { findMany } } },
      { provide: PeriodQuotePayersReader, useValue: payers },
    ],
  }).compile();
  return { readings: moduleRef.get(OrderSeparateInvoiceReadings), payers, numberReads };
}

describe("la facture à part des commandes d'un lot", () => {
  it("aucune commande à part : rien n'est lu", async () => {
    const h = await world();

    expect(await h.readings.readingsOf([row("1"), row("2")])).toEqual(new Map());
    expect([h.payers.calls, h.numberReads]).toEqual([[], []]);
  });

  it("l'origine et son complément nomment l'origine, sans relire un numéro du lot", async () => {
    const h = await world();

    const readings = await h.readings.readingsOf([
      row("1", { separateInvoiceOrderId: "1" }),
      row("2", { separateInvoiceOrderId: "1" }),
      row("3"),
    ]);

    expect([...readings]).toEqual([
      ["1", { orderNumber: "CMD-1" }],
      ["2", { orderNumber: "CMD-1" }],
    ]);
    expect(h.payers.calls).toHaveLength(1);
    expect(h.numberReads).toEqual([]);
  });

  it("des compléments sans leur origine : une seule lecture des numéros pour le lot", async () => {
    const h = await world();

    const readings = await h.readings.readingsOf([
      row("2", { separateInvoiceOrderId: "1" }),
      row("3", { separateInvoiceOrderId: "1" }),
      row("5", { separateInvoiceOrderId: "4" }),
    ]);

    expect(readings.get("5")).toEqual({ orderNumber: "CMD-4" });
    expect(h.numberReads).toEqual([["1", "4"]]);
  });

  it("payeur sur devis de période : la marque ne dit rien ; jugée sur le payeur, pas le site", async () => {
    const h = await world(["c_payer"]);

    const readings = await h.readings.readingsOf([
      row("1", { separateInvoiceOrderId: "1" }),
      row("2", { separateInvoiceOrderId: "2", billedCompanyId: null }),
    ]);

    expect([...readings.keys()]).toEqual(["2"]);
    expect(h.payers.calls).toEqual([["c_payer", "c_site"]]);
  });

  it("une commande introuvable ne sort jamais son identifiant au client", async () => {
    const h = await world();

    expect(await h.readings.readingsOf([row("1", { separateInvoiceOrderId: "lost" })])).toEqual(
      new Map(),
    );
  });
});
