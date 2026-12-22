import { settlementOf, type InvoiceSettlementFacts } from "../invoice-settlement.js";

/**
 * Une facture à payer par carte, vue par le client
 * (`plan-facture-payee-par-lien.md`, § 5.3) : jamais « prélèvement prévu ».
 * Le jour de lecture est passé en fait, jamais lu sur le calendrier.
 */
const DUE_ON = "2026-10-15";

function facts(overrides: Partial<InvoiceSettlementFacts>): InvoiceSettlementFacts {
  return {
    isCreditNote: false,
    nothingDue: false,
    paidOn: null,
    dueOn: DUE_ON,
    debits: [],
    blocked: false,
    paidByTransfer: false,
    transferReceivedOn: null,
    today: "2026-10-10",
    ...overrides,
  };
}

describe("settlementOf — à payer par carte", () => {
  it("avant l'échéance : à payer par carte, à l'échéance", () => {
    expect(settlementOf(facts({ cardLink: { settledOn: null } }))).toEqual({
      status: "card_expected",
      date: DUE_ON,
      otherInvoicesOnDebit: 0,
    });
  });

  it("le jour de l'échéance : pas encore en retard", () => {
    expect(settlementOf(facts({ cardLink: { settledOn: null }, today: DUE_ON }))?.status).toBe(
      "card_expected",
    );
  });

  it("le lendemain de l'échéance : en retard, toujours à payer", () => {
    expect(
      settlementOf(facts({ cardLink: { settledOn: null }, today: "2026-10-16" }))?.status,
    ).toBe("card_overdue");
  });

  it("réglée par son lien : réglée, au jour du paiement", () => {
    expect(settlementOf(facts({ cardLink: { settledOn: "2026-10-12" } }))).toEqual({
      status: "settled",
      date: "2026-10-12",
      otherInvoicesOnDebit: 0,
    });
  });

  it("un rejet bancaire d'une autre facture ne la touche pas : elle ne passe par aucun lot", () => {
    expect(settlementOf(facts({ cardLink: { settledOn: null }, blocked: true }))?.status).toBe(
      "card_expected",
    );
  });
});
