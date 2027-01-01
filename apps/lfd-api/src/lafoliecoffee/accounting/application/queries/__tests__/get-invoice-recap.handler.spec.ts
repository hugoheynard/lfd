import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  InvoiceDownloads,
  type InvoiceDownloadEntry,
} from "../../../../../invoicing/channels/readings/invoice-downloads.js";
import {
  InvoiceCardSettlements,
  InvoicePaymentDeclarationsReader,
  type InvoiceCardSettlementRecord,
  type InvoicePaymentDeclaration,
} from "../../../../../invoicing/channels/readings/index.js";
import {
  BUYER,
  issueInput,
  SELLER,
  SELLER_FACTS,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  InvoiceRecapReader,
  type RecapInvoice,
} from "../../../domain/ports/invoice-recap.reader.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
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
import {
  fileNamesOf,
  fileStemOf,
  monthBounds,
  recapRowOf,
  settlementOf,
} from "../../invoice-recap-support.js";
import { recapSummaryOf } from "../../invoice-recap-summary.js";
import { recapArchiveName } from "../export-invoice-recap-archive.handler.js";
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
    prepayment: { amountCents: 100, paidOn: "2026-09-12", roundingCents: 0 },
  }),
);
const NO_MANDATE = Invoice.issue(
  issueInput({ id: "inv_3", number: InvoiceNumber.compose("LFD", 2026, 3), paymentMeans: null }),
);

type Gesture = Omit<InvoicePaymentDeclaration, "id" | "invoiceId">;

class FixedDownloads extends InvoiceDownloads {
  constructor(private readonly entries: ReadonlyMap<string, readonly InvoiceDownloadEntry[]>) {
    super();
  }
  ofInvoices(): Promise<ReadonlyMap<string, readonly InvoiceDownloadEntry[]>> {
    return Promise.resolve(this.entries);
  }
}

class FixedDeclarations extends InvoicePaymentDeclarationsReader {
  constructor(private readonly entries: ReadonlyMap<string, readonly Gesture[]>) {
    super();
  }
  ofInvoices(): Promise<ReadonlyMap<string, readonly Gesture[]>> {
    return Promise.resolve(this.entries);
  }
}

class FixedCardSettlements extends InvoiceCardSettlements {
  constructor(private readonly settled: readonly string[] = []) {
    super();
  }
  of(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceCardSettlementRecord>> {
    const records = invoiceIds
      .filter((id) => this.settled.includes(id))
      .map((invoiceId): [string, InvoiceCardSettlementRecord] => [
        invoiceId,
        {
          invoiceId,
          cardPaymentId: `cp_${invoiceId}`,
          amountCents: 100,
          refundedCents: 0,
          settledAt: new Date(0),
        },
      ]);
    return Promise.resolve(new Map(records));
  }
}

class NoAuthors extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    return Promise.resolve(StaffAuthors.none());
  }
}

function handler(
  recap: InvoiceRecapReader,
  periods: FixedInvoicePeriods,
  gestures: ReadonlyMap<string, readonly Gesture[]> = new Map(),
  downloads: ReadonlyMap<string, readonly InvoiceDownloadEntry[]> = new Map(),
  cardSettled: readonly string[] = [],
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
    new FixedDownloads(downloads),
    new NoAuthors(),
    new FixedDeclarations(gestures),
    new FixedCardSettlements(cardSettled),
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

describe("GetInvoiceRecapHandler — les chiffres du mois et l'entité", () => {
  const OTHER = Invoice.issue(
    issueInput({
      id: "inv_8",
      number: InvoiceNumber.compose("LFD", 2026, 8),
      seller: { ...SELLER, legalEntityId: "le_2", name: "Atelier Deux" },
      sellerFacts: { ...SELLER_FACTS, legalEntityId: "le_2" },
      paymentMeans: { code: "58" },
    }),
  );
  const READ: readonly RecapInvoice[] = [
    { invoice: DEBIT, tradeName: "Le Port", collection: null },
    { invoice: OTHER, tradeName: "Le Port", collection: null },
  ];
  const viewOf = (read: readonly RecapInvoice[], entity: string | null = null) =>
    handler(new MemoryRecap(read), new FixedInvoicePeriods(new Map())).execute(
      new GetInvoiceRecapQuery("2026-09", entity),
    );

  it("sert les entités du mois et leur total, toutes sociétés", async () => {
    const view = await viewOf(READ);
    expect(view.entities?.map((entity) => entity.legalEntityId).sort()).toEqual(["le_1", "le_2"]);
    expect(view.summary?.invoiceCount).toBe(2);
    expect(view.summary?.netTtcCents).toBe(view.netTtcCents);
  });

  it("une entité : ses pièces seules, et les noms de PDF du mois entier, ceux du zip", async () => {
    const all = await viewOf(READ);
    const one = await viewOf(READ, "le_2");
    expect(one.rows.map((row) => row.invoiceId)).toEqual(["inv_8"]);
    expect(one.rows[0]?.fileName).toBe(all.rows[1]?.fileName);
    expect(one.entities).toHaveLength(2);
    expect(one.summary?.netTtcCents).toBe(OTHER.toState().vat.totalCents);
  });

  it("un mois vide : tout à zéro, aucune part", async () => {
    expect((await viewOf([])).summary).toEqual({
      invoiceCount: 0,
      creditNoteCount: 0,
      netTtcCents: 0,
      settledTtcCents: 0,
      unpaidTtcCents: 0,
      unpaidCount: 0,
      shares: [],
    });
  });
});

describe("recapSummaryOf", () => {
  const base = recapRowOf(
    DEBIT,
    null,
    null,
    null,
    { unresolvedReturn: false, declared: null, awaitingCard: false },
    { fileName: "f.pdf", downloads: [], declarations: [] },
  );
  const UNPAID = {
    ...base,
    totalTtcCents: 10_000,
    settlement: "unpaid",
    unpaidReason: "declared",
  } as const;
  const CREDIT = {
    ...base,
    kind: "credit_note",
    totalTtcCents: 10_000,
    paymentMeans: "none",
    settlement: "not_applicable",
  } as const;

  it("les parts somment au net, les avoirs à part et en négatif", () => {
    const transfer = { ...base, paymentMeans: "bank_transfer", totalTtcCents: 30_000 } as const;
    const summary = recapSummaryOf([UNPAID, CREDIT, transfer]);
    expect(summary.shares).toEqual([
      { kind: "bank_transfer", totalTtcCents: 30_000 },
      { kind: "sepa_debit", totalTtcCents: 10_000 },
      { kind: "credit_note", totalTtcCents: -10_000 },
    ]);
    expect(summary.netTtcCents).toBe(30_000);
    expect(summary).toMatchObject({ invoiceCount: 2, creditNoteCount: 1, unpaidCount: 1 });
  });

  it("une facture impayée puis créditée compte encore en impayé : l'encaissé passe sous zéro", () => {
    expect(recapSummaryOf([UNPAID, CREDIT])).toMatchObject({
      netTtcCents: 0,
      unpaidTtcCents: 10_000,
      settledTtcCents: -10_000,
    });
  });
});

describe("GetInvoiceRecapHandler — règlement optimiste", () => {
  const TRANSFER = Invoice.issue(
    issueInput({
      id: "inv_4",
      number: InvoiceNumber.compose("LFD", 2026, 4),
      paymentMeans: { code: "58" },
    }),
  );
  /** Des instants seulement comparés entre eux : l'ordre des gestes est le sujet. */
  const EARLIER = new Date("2026-10-02T08:00:00.000Z");
  const LATER = new Date("2026-10-05T08:00:00.000Z");

  it("réglée sauf rejet ; le dernier geste du staff fait foi, dans les deux sens", async () => {
    const view = await handler(
      new MemoryRecap([
        {
          invoice: DEBIT,
          tradeName: null,
          collection: { ...SEPTEMBER_LOT, unresolvedReturn: true },
        },
        { invoice: CARD, tradeName: null, collection: null },
        { invoice: TRANSFER, tradeName: null, collection: null },
        {
          invoice: NO_MANDATE,
          tradeName: null,
          collection: { ...SEPTEMBER_LOT, unresolvedReturn: true },
        },
      ]),
      new FixedInvoicePeriods(new Map()),
      new Map<string, readonly Gesture[]>([
        // Déclarée impayée, puis de nouveau payée : le rejet ne la rend pas impayée.
        [
          "inv_3",
          [
            { state: "paid", reason: null, staffId: "s_1", at: LATER },
            { state: "unpaid", reason: null, staffId: "s_1", at: EARLIER },
          ],
        ],
        ["inv_2", [{ state: "unpaid", reason: null, staffId: "s_2", at: LATER }]],
      ]),
      new Map([["inv_1", [{ staffId: "s_1", at: LATER }]]]),
    ).execute(new GetInvoiceRecapQuery("2026-10"));

    expect(view.rows.map((row) => [row.settlement, row.unpaidReason])).toEqual([
      ["unpaid", "bank_return"],
      ["unpaid", "declared"],
      ["paid", null],
      ["paid", null],
    ]);
    expect(view.rows[3]?.declarations.map((gesture) => gesture.state)).toEqual(["paid", "unpaid"]);
    expect(view.rows[0]?.downloads).toEqual([{ byName: null, at: LATER.toISOString() }]);
    expect(view.unpaidTtcCents).toBe(
      DEBIT.toState().vat.totalCents + CARD.toState().vat.totalCents,
    );
  });
});

describe("GetInvoiceRecapHandler — retirer un impayé", () => {
  /** Des instants seulement comparés entre eux. */
  const gesture = (state: Gesture["state"], day: number): Gesture => ({
    state,
    reason: state === "unpaid" ? "bank_rejection" : null,
    staffId: "s_1",
    at: new Date(Date.UTC(2026, 9, day)),
  });
  const rowWith = async (unresolvedReturn: boolean, gestures: readonly Gesture[]) => {
    const view = await handler(
      new MemoryRecap([
        { invoice: DEBIT, tradeName: null, collection: { ...SEPTEMBER_LOT, unresolvedReturn } },
      ]),
      new FixedInvoicePeriods(new Map()),
      new Map([["inv_1", gestures]]),
    ).execute(new GetInvoiceRecapQuery("2026-10"));
    return view.rows[0];
  };

  it("la facture redevient payée, et l'historique garde les deux gestes et le motif", async () => {
    const row = await rowWith(false, [gesture("withdrawn", 5), gesture("unpaid", 2)]);
    expect(row).toMatchObject({ settlement: "paid", unpaidReason: null });
    expect(row?.declarations.map(({ state, reason }) => [state, reason])).toEqual([
      ["withdrawn", null],
      ["unpaid", "bank_rejection"],
    ]);
  });

  it("un rejet bancaire non résolu n'est pas masqué par le retrait", async () => {
    expect(await rowWith(true, [gesture("withdrawn", 5), gesture("unpaid", 2)])).toMatchObject({
      settlement: "unpaid",
      unpaidReason: "bank_return",
    });
  });
});

describe("noms des PDF et du zip", () => {
  it("Enseigne-Raison sociale-MMAA, numéroté quand un client a plusieurs pièces du mois", () => {
    const second = Invoice.issue(
      issueInput({ id: "inv_6", number: InvoiceNumber.compose("LFD", 2026, 6) }),
    );
    const names = fileNamesOf([
      fileStemOf(DEBIT, "Le Port", SEPTEMBER_2026),
      fileStemOf(second, "Le Port", SEPTEMBER_2026),
      fileStemOf(CARD, null, SEPTEMBER_2026),
    ]);
    expect(names).toEqual([
      "Le Port-Boulangerie du Port SARL-0926-1.pdf",
      "Le Port-Boulangerie du Port SARL-0926-2.pdf",
      "Café Rouge SAS-0926.pdf",
    ]);
  });

  it("le zip se nomme factures-AAMM", () => {
    expect(recapArchiveName("2026-09")).toBe("factures-2609.zip");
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
    expect(
      settlementOf(true, { unresolvedReturn: true, declared: "unpaid", awaitingCard: true }),
    ).toEqual({
      settlement: "not_applicable",
      unpaidReason: null,
    });
  });
});

describe("settlementOf — la facture à payer par carte", () => {
  const AWAITING = { unresolvedReturn: false, declared: null, awaitingCard: true } as const;

  it("est impayée tant que son lien ne l'a pas réglée", () => {
    expect(settlementOf(false, AWAITING)).toEqual({
      settlement: "unpaid",
      unpaidReason: "card_unpaid",
    });
  });

  it("le dernier geste du staff fait foi, comme pour les autres", () => {
    expect(settlementOf(false, { ...AWAITING, declared: "paid" })).toEqual({
      settlement: "paid",
      unpaidReason: null,
    });
  });
});

describe("GetInvoiceRecapHandler — la facture à payer par carte", () => {
  const TO_PAY = Invoice.issue(
    issueInput({
      id: "inv_9",
      number: InvoiceNumber.compose("LFD", 2026, 9),
      paymentMeans: { code: "48" },
      prepayment: null,
    }),
  );

  async function rowOf(cardSettled: readonly string[]) {
    const recap = new MemoryRecap([{ invoice: TO_PAY, tradeName: null, collection: null }]);
    const view = await handler(
      recap,
      new FixedInvoicePeriods(new Map()),
      new Map(),
      new Map(),
      cardSettled,
    ).execute(new GetInvoiceRecapQuery("2026-10"));
    return view.rows[0];
  }

  it("sans règlement par carte : impayée, au moyen carte", async () => {
    expect(await rowOf([])).toMatchObject({
      paymentMeans: "card",
      settlement: "unpaid",
      unpaidReason: "card_unpaid",
      acquitted: false,
    });
  });

  it("réglée par son lien : payée", async () => {
    expect(await rowOf(["inv_9"])).toMatchObject({ settlement: "paid", unpaidReason: null });
  });
});

describe("recapRowOf — acquitted", () => {
  const FILE = { fileName: "f.pdf", downloads: [], declarations: [] };
  const NO_FACTS = { unresolvedReturn: false, declared: null, awaitingCard: false };

  it("lit le prédicat du bloc de la facture : carte prépayée en entier oui, le reste non", () => {
    const ttc = DEBIT.toState().vat.totalCents;
    const paid = Invoice.issue(
      issueInput({
        id: "inv_7",
        number: InvoiceNumber.compose("LFD", 2026, 7),
        paymentMeans: { code: "48" },
        prepayment: { amountCents: ttc, paidOn: DEBIT.toState().issuedOn, roundingCents: 0 },
      }),
    );
    const rowOf = (invoice: Invoice): boolean | undefined =>
      recapRowOf(invoice, null, null, null, NO_FACTS, FILE).acquitted;

    expect([paid, CARD, DEBIT].map(rowOf)).toEqual([true, false, false]);
  });
});
