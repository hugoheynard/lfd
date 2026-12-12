import { issuedCreditNoteOf } from "../issued-credit-note.rows.js";

describe("issuedCreditNoteOf — un avoir émis, lu tel quel", () => {
  it("rend le jour d'émission écrit, les montants figés et les commandes nommées", () => {
    expect(
      issuedCreditNoteOf({
        number: "FA-LFD-2026-000012",
        issuedOn: new Date("2026-03-31T00:00:00.000Z"),
        payerCompanyId: "c1",
        totalHtCents: 1000,
        totalVatCents: 55,
        totalTtcCents: 1055,
        orders: [{ orderNumber: "C-2" }, { orderNumber: "C-1" }],
      }),
    ).toEqual({
      number: "FA-LFD-2026-000012",
      issuedOn: "2026-03-31",
      payerCompanyId: "c1",
      totalHtCents: 1000,
      totalVatCents: 55,
      totalTtcCents: 1055,
      orderNumbers: ["C-2", "C-1"],
    });
  });

  it("un geste global ne nomme aucune commande", () => {
    expect(
      issuedCreditNoteOf({
        number: "FA-LFD-2026-000013",
        issuedOn: new Date("2026-04-01T00:00:00.000Z"),
        payerCompanyId: "c1",
        totalHtCents: 0,
        totalVatCents: 0,
        totalTtcCents: 0,
        orders: [],
      }).orderNumbers,
    ).toEqual([]);
  });

  it("l'avoir d'un acheteur ponctuel porte le nom figé sur la pièce", () => {
    const note = issuedCreditNoteOf({
      id: "cn_1",
      number: "FA-LFD-2026-000014",
      issuedOn: new Date("2026-04-02T00:00:00.000Z"),
      payerCompanyId: "oneoff_1",
      totalHtCents: 1000,
      totalVatCents: 200,
      totalTtcCents: 1200,
      orders: [],
      buyerKind: "one_off_person",
      buyer: {
        companyId: "oneoff_1",
        name: "Jeanne Martin",
        legalForm: "",
        siret: "",
        siren: "",
        vatNumber: "",
        billingAddressLines: ["3 rue des Lilas", "73000 Chambéry", "FR"],
      },
    });

    expect(note.oneOffBuyerName).toBe("Jeanne Martin");
  });

  it("l'avoir d'une société ne porte pas de nom figé : l'export lit son enseigne", () => {
    const note = issuedCreditNoteOf({
      number: "FA-LFD-2026-000015",
      issuedOn: new Date("2026-04-02T00:00:00.000Z"),
      payerCompanyId: "c1",
      totalHtCents: 0,
      totalVatCents: 0,
      totalTtcCents: 0,
      orders: [],
      buyerKind: "company",
      buyer: {},
    });

    expect(note.oneOffBuyerName).toBeUndefined();
  });
});
