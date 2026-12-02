import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Invoice } from "../../../domain/entities/invoice.js";
import {
  UnpaidTransferInvoicesReader,
  type UnpaidTransferInvoice,
} from "../../../domain/ports/unpaid-transfer-invoices.reader.js";
import { NOT_DEPOSITED } from "../../../domain/services/public-invoice-due.js";
import { BUYER, issueInput } from "../../../domain/entities/__tests__/invoice-fixtures.js";
import {
  InvoiceRecapReader,
  type RecapInvoice,
} from "../../../domain/ports/invoice-recap.reader.js";
import { InvoiceNumber } from "../../../domain/value-objects/invoice-number.js";
import {
  FixedInvoicePeriods,
  SEPTEMBER_2026,
} from "../../../application/services/__tests__/issued-invoice-doubles.js";
import {
  ModeDatesStore,
  PayerModesStore,
  StoreModeDatesReader,
  StorePayerModesReader,
} from "../../commands/__tests__/billing-mode-doubles.js";
import { FixedBatches, stored } from "./collection-procedure-doubles.js";
import { monthBounds, settlementOf } from "../../invoice-recap-support.js";
import { GetInvoiceRecapHandler } from "../get-invoice-recap.handler.js";
import { GetInvoiceRecapQuery } from "../issued-invoice-queries.js";

class MemoryRecap extends InvoiceRecapReader {
  readonly calls: [string, string][] = [];
  constructor(private readonly read: readonly RecapInvoice[]) {
    super();
  }
  issuedBetween(fromDay: string, toDay: string): Promise<readonly RecapInvoice[]> {
    this.calls.push([fromDay, toDay]);
    return Promise.resolve(this.read);
  }
}

const DEBIT = Invoice.issue(
  issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-PORT-1" } }),
);
const CARD = Invoice.issue(
  issueInput({
    id: "inv_2",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    buyer: { ...BUYER, companyId: "c_card", name: "Café Rouge", legalForm: "SAS" },
    paymentMeans: { code: "48" },
    prepayment: { amountCents: 100, paidOn: "2026-09-12" },
  }),
);
const NO_MANDATE = Invoice.issue(
  issueInput({ id: "inv_3", number: InvoiceNumber.compose("LFD", 2026, 3), paymentMeans: null }),
);

class FixedUnpaidTransfers extends UnpaidTransferInvoicesReader {
  constructor(private readonly invoices: readonly UnpaidTransferInvoice[]) {
    super();
  }
  unpaid(): Promise<readonly UnpaidTransferInvoice[]> {
    return Promise.resolve(this.invoices);
  }
}

/** Le jour du jugement : seule l'échéance relative à lui compte. */
const NOW = new Date("2026-10-20T10:00:00.000Z");

function unpaidTransfer(invoiceId: string, dueOn: string): UnpaidTransferInvoice {
  return {
    invoiceId,
    number: invoiceId,
    legalEntityId: "le_1",
    legalEntityName: "La Folie Douce",
    payerCompanyId: "c_port",
    payerName: "Le Port",
    issuedOn: "2026-10-01",
    dueOn,
    remainingCents: 1_000,
    buyerLegalForm: "SARL",
    chorus: NOT_DEPOSITED,
  };
}

function handler(
  recap: InvoiceRecapReader,
  periods: FixedInvoicePeriods,
  unpaid: readonly UnpaidTransferInvoice[] = [],
): GetInvoiceRecapHandler {
  const batches = new FixedBatches();
  batches.batches = [
    stored("b_1", { payerRefs: [{ payerCompanyId: "c_port", invoiceId: "inv_1" }] }),
  ];
  return new GetInvoiceRecapHandler(
    recap,
    periods,
    new StoreModeDatesReader(new ModeDatesStore()),
    new StorePayerModesReader(new PayerModesStore()),
    batches,
    new FixedUnpaidTransfers(unpaid),
    new FixedClock(NOW),
  );
}

/** Le lot qui prélève `inv_1` : clôture le 1er octobre à Paris. */
const SEPTEMBER_LOT = {
  legalEntityId: "le_1",
  cycleClosesAt: new Date("2026-09-30T22:00:00.000Z"),
  collectionDay: "2026-10-10",
  unresolvedReturn: false,
};

describe("GetInvoiceRecapHandler", () => {
  it("demande le mois entier, de son premier jour au premier du mois suivant", async () => {
    const recap = new MemoryRecap([]);
    await handler(recap, new FixedInvoicePeriods(new Map())).execute(
      new GetInvoiceRecapQuery("2026-12"),
    );
    expect(recap.calls).toEqual([["2026-12-01", "2027-01-01"]]);
  });

  it("nomme le client sur deux lignes, sa période, son TTC et son moyen de paiement", async () => {
    const recap = new MemoryRecap([
      { invoice: DEBIT, tradeName: "Le Port", collection: SEPTEMBER_LOT },
      { invoice: CARD, tradeName: null, collection: null },
      { invoice: NO_MANDATE, tradeName: "Le Port", collection: null },
    ]);
    const view = await handler(
      recap,
      new FixedInvoicePeriods(new Map([["inv_1", SEPTEMBER_2026]])),
    ).execute(new GetInvoiceRecapQuery("2026-09"));

    expect(view.month).toBe("2026-09");
    expect(view.rows.map((row) => [row.clientName, row.legalName, row.paymentMeans])).toEqual([
      ["Le Port", "Boulangerie du Port SARL", "sepa_debit"],
      [null, "Café Rouge SAS", "card"],
      ["Le Port", "Boulangerie du Port SARL", "none"],
    ]);
    expect(view.rows[0]?.periodLabel).not.toBeNull();
    expect(view.rows[1]?.periodLabel).toBeNull();
    expect(view.rows[0]?.totalTtcCents).toBe(DEBIT.toState().vat.totalCents);
    expect(view.rows[0]?.documentAvailable).toBe(false);
  });

  it("nomme le cycle de prélèvement par son code, ses périodes et son échéance", async () => {
    const view = await handler(
      new MemoryRecap([
        { invoice: DEBIT, tradeName: null, collection: SEPTEMBER_LOT },
        { invoice: CARD, tradeName: null, collection: null },
      ]),
      new FixedInvoicePeriods(new Map()),
    ).execute(new GetInvoiceRecapQuery("2026-09"));

    const cycle = view.rows[0]?.cycle;
    expect(cycle?.code).toBe("PRL-261001-M");
    expect(cycle?.periods.length).toBeGreaterThan(0);
    expect(cycle?.collectionDay).toBe("2026-10-10");
    expect(view.rows[1]?.cycle).toBeNull();
  });
});

describe("GetInvoiceRecapHandler — règlement optimiste", () => {
  const TRANSFER_LATE = Invoice.issue(
    issueInput({
      id: "inv_4",
      number: InvoiceNumber.compose("LFD", 2026, 4),
      paymentMeans: { code: "58" },
    }),
  );
  const TRANSFER_SOON = Invoice.issue(
    issueInput({
      id: "inv_5",
      number: InvoiceNumber.compose("LFD", 2026, 5),
      paymentMeans: { code: "58" },
    }),
  );

  it("réglée sauf rejet non résolu ou virement échu ; le total impayé suit", async () => {
    const view = await handler(
      new MemoryRecap([
        {
          invoice: DEBIT,
          tradeName: null,
          collection: { ...SEPTEMBER_LOT, unresolvedReturn: true },
        },
        { invoice: CARD, tradeName: null, collection: null },
        { invoice: TRANSFER_LATE, tradeName: null, collection: null },
        { invoice: TRANSFER_SOON, tradeName: null, collection: null },
        { invoice: NO_MANDATE, tradeName: null, collection: SEPTEMBER_LOT },
      ]),
      new FixedInvoicePeriods(new Map()),
      [unpaidTransfer("inv_4", "2026-10-10"), unpaidTransfer("inv_5", "2026-11-10")],
    ).execute(new GetInvoiceRecapQuery("2026-10"));

    expect(view.rows.map((row) => [row.settlement, row.unpaidReason])).toEqual([
      ["unpaid", "bank_return"],
      ["paid", null],
      ["unpaid", "transfer_overdue"],
      ["awaiting", null],
      ["paid", null],
    ]);
    expect(view.unpaidTtcCents).toBe(
      DEBIT.toState().vat.totalCents + TRANSFER_LATE.toState().vat.totalCents,
    );
  });
});

describe("monthBounds", () => {
  it("passe l'année en décembre", () => {
    expect(monthBounds("2026-12")).toEqual({ fromDay: "2026-12-01", toDay: "2027-01-01" });
  });
  it("garde l'année ailleurs", () => {
    expect(monthBounds("2026-02")).toEqual({ fromDay: "2026-02-01", toDay: "2026-03-01" });
  });
});

describe("settlementOf", () => {
  it("un avoir n'appelle aucun paiement, même avec un rejet sur la ligne", () => {
    expect(settlementOf(true, { unresolvedReturn: true, unpaidTransferOverdue: true })).toEqual({
      settlement: "not_applicable",
      unpaidReason: null,
    });
  });
});
