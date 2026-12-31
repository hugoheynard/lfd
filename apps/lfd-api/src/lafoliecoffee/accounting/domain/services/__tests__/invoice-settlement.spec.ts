import {
  settlementOf,
  type InvoiceDebitFact,
  type InvoiceSettlementFacts,
} from "../invoice-settlement.js";

// Dates comparées entre elles seulement : jamais à l'horloge.
const facts = (over: Partial<InvoiceSettlementFacts> = {}): InvoiceSettlementFacts => ({
  isCreditNote: false,
  nothingDue: false,
  paidOn: null,
  dueOn: "2026-10-14",
  debits: [],
  blocked: false,
  paidByTransfer: false,
  transferReceivedOn: null,
  today: "2026-10-10",
  ...over,
});

const debit = (over: Partial<InvoiceDebitFact> = {}): InvoiceDebitFact => ({
  batchId: "01B",
  batchStatus: "constituted",
  constitutedAt: new Date("2026-10-02T08:00:00.000Z"),
  requestedCollectionDay: "2026-10-09",
  noticeCollectionDay: "2026-10-08",
  returnResolution: null,
  returnedOn: null,
  invoiceCountOnDebit: 1,
  ...over,
});

describe("le statut de règlement d'une facture (§7.1)", () => {
  it("1 bis. rien à payer : « rien à régler », sans date, avant le lot et le virement", () => {
    expect(
      settlementOf(
        facts({
          nothingDue: true,
          dueOn: null,
          debits: [debit()],
          blocked: true,
          paidByTransfer: true,
          today: "2026-12-31",
        }),
      ),
    ).toEqual({ status: "nothing_due", date: null, otherInvoicesOnDebit: 0 });
  });

  it("1 ter. un avoir reste sans statut — « pas d'échéance » n'en fait pas un « rien à régler »", () => {
    expect(settlementOf(facts({ isCreditNote: true, dueOn: null }))).toBeNull();
  });

  it("1. un avoir n'a pas de statut, même payé ou prélevé", () => {
    expect(
      settlementOf(facts({ isCreditNote: true, paidOn: "2026-10-01", debits: [debit()] })),
    ).toBeNull();
  });

  it("2. payée par carte : acquittée à son jour, avant tout lot", () => {
    expect(settlementOf(facts({ paidOn: "2026-10-01", debits: [debit()], blocked: true }))).toEqual(
      { status: "card_paid", date: "2026-10-01", otherInvoicesOnDebit: 0 },
    );
  });

  it("3. lot constitué : prélèvement prévu à l'échéance du lot", () => {
    expect(settlementOf(facts({ debits: [debit()] }))).toEqual({
      status: "collection_planned",
      date: "2026-10-09",
      otherInvoicesOnDebit: 0,
    });
  });

  it("3. lot déposé sans retour : prélevée à l'échéance du lot", () => {
    expect(settlementOf(facts({ debits: [debit({ batchStatus: "deposited" })] }))?.status).toBe(
      "collected",
    );
  });

  it("3. un lot d'avant l'échéance figée se replie sur le jour de l'avis", () => {
    const old = debit({ batchStatus: "deposited", requestedCollectionDay: null });
    expect(settlementOf(facts({ debits: [old] }))?.date).toBe("2026-10-08");
    const bare = debit({ requestedCollectionDay: null, noticeCollectionDay: null });
    expect(settlementOf(facts({ debits: [bare] }))?.date).toBeNull();
  });

  it("3. retour à traiter : rejetée au jour du retour, avec les autres factures de la ligne", () => {
    const rejected = debit({
      batchStatus: "deposited",
      returnResolution: "pending",
      returnedOn: "2026-10-12",
      invoiceCountOnDebit: 3,
    });
    expect(settlementOf(facts({ debits: [rejected] }))).toEqual({
      status: "collection_rejected",
      date: "2026-10-12",
      otherInvoicesOnDebit: 2,
    });
  });

  it.each([
    ["represented", "recollection_planned"],
    ["settled_otherwise", "settled"],
    ["written_off", "closed"],
  ] as const)("3. retour %s → %s, sans date", (resolution, status) => {
    const returned = debit({
      batchStatus: "deposited",
      returnResolution: resolution,
      returnedOn: "2026-10-12",
    });
    expect(settlementOf(facts({ debits: [returned] }))).toEqual({
      status,
      date: null,
      otherInvoicesOnDebit: 0,
    });
  });

  it("3. re-présentée puis reprise par un lot : c'est la DERNIÈRE ligne qui dit l'état", () => {
    const first = debit({
      batchId: "01A",
      batchStatus: "deposited",
      constitutedAt: new Date("2026-10-02T08:00:00.000Z"),
      returnResolution: "represented",
    });
    const retry = debit({
      batchId: "01C",
      constitutedAt: new Date("2026-11-02T08:00:00.000Z"),
      requestedCollectionDay: "2026-11-09",
    });
    expect(settlementOf(facts({ debits: [retry, first] }))).toMatchObject({
      status: "collection_planned",
      date: "2026-11-09",
    });
  });

  it("3. un lot annulé APRÈS le lot déposé ne compte pas : il relâche ses factures", () => {
    const deposited = debit({ batchId: "01A", batchStatus: "deposited" });
    const cancelled = debit({
      batchId: "01C",
      batchStatus: "cancelled",
      constitutedAt: new Date("2026-11-02T08:00:00.000Z"),
    });
    expect(settlementOf(facts({ debits: [deposited, cancelled] }))?.status).toBe("collected");
  });

  /**
   * Le lot rejeté par la banque n'a rien prélevé : « Mes factures » ne doit
   * pas dire la facture prélevée (vitruve, 2026-10-23, bloquant c).
   */
  it("3. un lot rejeté par la banque ne règle pas la facture : elle reste à prélever", () => {
    const rejected = debit({ batchId: "01R", batchStatus: "rejected_by_bank" });
    expect(settlementOf(facts({ debits: [rejected] }))?.status).toBe("collection_planned");
    const reconstituted = debit({
      batchId: "01S",
      batchStatus: "constituted",
      constitutedAt: new Date("2026-11-02T08:00:00.000Z"),
    });
    expect(settlementOf(facts({ debits: [rejected, reconstituted] }))?.status).toBe(
      "collection_planned",
    );
    const lateRejected = debit({
      batchId: "01T",
      batchStatus: "rejected_by_bank",
      constitutedAt: new Date("2026-11-03T08:00:00.000Z"),
    });
    expect(
      settlementOf(
        facts({ debits: [debit({ batchId: "01A", batchStatus: "deposited" }), lateRejected] }),
      )?.status,
    ).toBe("collected");
  });

  it("3. à instant égal, le lot d'id le plus grand l'emporte (ULID)", () => {
    const a = debit({ batchId: "01A", batchStatus: "deposited" });
    const b = debit({ batchId: "01B" });
    expect(settlementOf(facts({ debits: [b, a] }))?.status).toBe("collection_planned");
    expect(settlementOf(facts({ debits: [a, b] }))?.status).toBe("collection_planned");
  });

  it("4. aucune ligne : prévue à l'échéance de la facture", () => {
    expect(settlementOf(facts())).toEqual({
      status: "collection_planned",
      date: "2026-10-14",
      otherInvoicesOnDebit: 0,
    });
  });

  it("4. seuls des lots annulés : comme aucune ligne", () => {
    const cancelled = debit({ batchStatus: "cancelled" });
    expect(settlementOf(facts({ debits: [cancelled] }))?.status).toBe("collection_planned");
  });

  it("4. bloquée sans ligne vivante : en cours de traitement, sans date", () => {
    expect(settlementOf(facts({ blocked: true }))).toEqual({
      status: "processing",
      date: null,
      otherInvoicesOnDebit: 0,
    });
    const cancelled = debit({ batchStatus: "cancelled" });
    expect(settlementOf(facts({ blocked: true, debits: [cancelled] }))?.status).toBe("processing");
  });

  it("3 avant 4 : une ligne vivante l'emporte sur des bons qui ont quitté `due`", () => {
    // Un lot déposé passe ses bons à `collected` : ils ne sont plus `due`.
    expect(
      settlementOf(facts({ blocked: true, debits: [debit({ batchStatus: "deposited" })] }))?.status,
    ).toBe("collected");
  });
});

describe("le statut d'une facture au virement (plan virement, V7, V8)", () => {
  const transfer = (over: Partial<InvoiceSettlementFacts> = {}): InvoiceSettlementFacts =>
    facts({ paidByTransfer: true, ...over });

  it("avant l'échéance, et le jour même : virement attendu, à l'échéance", () => {
    expect(settlementOf(transfer({ today: "2026-10-13" }))).toEqual({
      status: "transfer_expected",
      date: "2026-10-14",
      otherInvoicesOnDebit: 0,
    });
    expect(settlementOf(transfer({ today: "2026-10-14" }))?.status).toBe("transfer_expected");
  });

  it("le lendemain de l'échéance, sans virement reçu : en retard", () => {
    expect(settlementOf(transfer({ today: "2026-10-15" }))).toEqual({
      status: "transfer_overdue",
      date: "2026-10-14",
      otherInvoicesOnDebit: 0,
    });
  });

  it("échéance un samedi : attendu le week-end, en retard le lundi (premier jour ouvré qui suit)", () => {
    // Samedi 17 octobre 2026.
    const saturday = (today: string) => transfer({ dueOn: "2026-10-17", today });
    expect(settlementOf(saturday("2026-10-18"))?.status).toBe("transfer_expected");
    expect(settlementOf(saturday("2026-10-19"))?.status).toBe("transfer_overdue");
  });

  it("réglée par un virement reçu, au jour de réception — même en retard, même bloquée", () => {
    expect(
      settlementOf(
        transfer({ today: "2026-10-30", transferReceivedOn: "2026-10-20", blocked: true }),
      ),
    ).toEqual({ status: "settled", date: "2026-10-20", otherInvoicesOnDebit: 0 });
  });

  it("un avoir n'a toujours pas de statut", () => {
    expect(settlementOf(transfer({ isCreditNote: true }))).toBeNull();
  });
});

/** Régression : réglée par virement, elle restait « en cours de traitement » pour le client. */
describe("une facture au prélèvement qu'un virement a réglée", () => {
  it("est réglée au jour de réception, même si un premier débit était revenu", () => {
    const paid = { blocked: true, transferReceivedOn: "2026-10-20" };
    const expected = { status: "settled", date: "2026-10-20", otherInvoicesOnDebit: 0 };

    expect(settlementOf(facts(paid))).toEqual(expected);
    expect(
      settlementOf(facts({ ...paid, debits: [debit({ returnResolution: "represented" })] })),
    ).toEqual(expected);
  });
});

/** Régression : « nouveau prélèvement prévu » alors que l'équipe l'avait réglée autrement. */
describe("une facture représentée, puis réglée autrement", () => {
  it("n'annonce plus de prélèvement ; seulement représentée, si", () => {
    const debits = [debit({ returnResolution: "represented" })];

    expect(settlementOf(facts({ debits, blocked: true }))?.status).toBe("processing");
    expect(settlementOf(facts({ debits }))?.status).toBe("recollection_planned");
  });
});

describe("une facture libre au prélèvement, annulée par un avoir total", () => {
  it("n'a plus rien à régler, sauf si elle avait été prélevée : elle l'a été", () => {
    const creditedInFull = true;

    expect(settlementOf(facts({ creditedInFull }))?.status).toBe("nothing_due");
    expect(
      settlementOf(facts({ creditedInFull, debits: [debit({ batchStatus: "deposited" })] }))
        ?.status,
    ).toBe("collected");
    expect(
      settlementOf(facts({ creditedInFull, debits: [debit({ returnResolution: "represented" })] }))
        ?.status,
    ).toBe("nothing_due");
  });
});
