import { InvoiceCollection } from "../../entities/invoice-collection.js";
import type { CollectableManualInvoice } from "../../ports/manual-collection-candidates.reader.js";
import { assembleCollection, type AssemblyInput } from "../collection-assembly.js";
import { gapCentsOf } from "../collection-debit-drafts.js";
import { ENTITY_ID, SEPTEMBER, mandate, order } from "./collection-fixtures.js";

/**
 * Le lot encaisse aussi les factures libres, sans commande
 * (`plan-facture-libre-au-prelevement.md`, § 2.3). Les dates ne sont comparées
 * qu'entre elles.
 */
const ISSUED = new Date("2026-09-12T08:00:00.000Z");

function free(number: string, amountCents: number, payerId = "c_port"): CollectableManualInvoice {
  const invoiceId = `inv_${number}`;
  return {
    invoiceId,
    number,
    payerId,
    issuedAt: ISSUED,
    amountCents,
    collection: InvoiceCollection.await({
      invoiceId,
      invoiceNumber: number,
      amountCents,
      issuedAt: ISSUED,
    }).toPersistence(),
  };
}

function input(overrides: Partial<AssemblyInput>): AssemblyInput {
  return {
    legalEntityId: ENTITY_ID,
    at: new Date("2026-10-02T09:00:00.000Z"),
    payerPeriodStartsAt: () => SEPTEMBER.startsAt,
    statementMeansOf: () => "sepa_debit",
    orders: [],
    manualInvoices: [free("FA-2", 19_800)],
    follows: [],
    mandates: [mandate("c_port")],
    collectionForms: new Map(),
    consumedMandates: new Set(),
    inHousePayers: new Set(),
    companyNames: new Map([["c_port", "Boulangerie du Port"]]),
    liveSchemes: [],
    invoices: new Map(),
    invoicingFloor: SEPTEMBER.startsAt,
    ...overrides,
  };
}

describe("une facture libre dans le lot", () => {
  it("rejoint la facture du mois : deux factures, un seul débit, aucun écart", () => {
    const bon = order("c_port");
    const monthly = {
      invoiceId: "inv_FA-1",
      number: "FA-1",
      totalCents: 1_000,
      orderIds: [bon.orderId],
      collectableOrderIds: [bon.orderId],
      means: "sepa_debit" as const,
    };

    const { debits } = assembleCollection(
      input({ orders: [bon], invoices: new Map([[bon.orderId, monthly]]) }),
    );

    const lines = debits.get("B2B") ?? [];
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      amountCents: 20_800,
      ordersTotalCents: 1_000,
      manualInvoices: { count: 1, totalCents: 19_800 },
      settles: { kind: "invoices", invoices: [{ number: "FA-1" }, { number: "FA-2" }] },
    });
    expect(lines.map(gapCentsOf)).toEqual([0]);
  });

  it("se prélève seule quand le client n'a rien commandé", () => {
    const { debits, exclusions } = assembleCollection(input({}));

    expect(debits.get("B2B")).toMatchObject([{ amountCents: 19_800, orders: [] }]);
    expect(exclusions).toEqual([]);
  });

  it("prend le mandat d'aujourd'hui, pas celui qu'elle imprime", () => {
    const renewed = mandate("c_port", { mandateId: "m_neuf", reference: "RUM-NEUF" });

    const { debits } = assembleCollection(input({ mandates: [renewed] }));

    expect(debits.get("B2B")?.[0]?.mandate.mandateId).toBe("m_neuf");
  });

  it("sans mandat : écartée, et son client est nommé", () => {
    const { debits, manualExclusions, unmandatedCompanies } = assembleCollection(
      input({ mandates: [] }),
    );

    expect(debits.size).toBe(0);
    expect(manualExclusions).toMatchObject([{ invoice: { number: "FA-2" }, reason: "no_mandate" }]);
    expect(unmandatedCompanies).toEqual(["Boulangerie du Port"]);
  });

  it("un mandat chez une autre société ne la laisse pas attendre en silence", () => {
    const { debits, manualExclusions } = assembleCollection(
      input({ mandates: [mandate("c_port", { creditorId: "le_2" })] }),
    );

    expect(debits.size).toBe(0);
    expect(manualExclusions.map(({ reason }) => reason)).toEqual(["no_mandate"]);
  });

  it("un second mandat, chez une autre société, n'empêche pas de prendre le nôtre", () => {
    const elsewhere = mandate("c_port", { mandateId: "m_ailleurs", creditorId: "le_2" });

    const { debits } = assembleCollection(input({ mandates: [elsewhere, mandate("c_port")] }));

    expect(debits.get("B2B")?.map((line) => line.mandate.mandateId)).toEqual(["m_c_port"]);
  });

  it("un de nos restaurants n'est jamais prélevé", () => {
    const { debits, manualExclusions } = assembleCollection(
      input({ inHousePayers: new Set(["c_port"]) }),
    );

    expect(debits.size).toBe(0);
    expect(manualExclusions.map(({ reason }) => reason)).toEqual(["in_house_payer"]);
  });

  it("le lot de ce schéma vit déjà : elle attend le suivant, ni prélevée ni écartée", () => {
    const { debits, manualExclusions } = assembleCollection(input({ liveSchemes: ["B2B"] }));

    expect([debits.size, manualExclusions.length]).toEqual([0, 0]);
  });

  it.each(["bank_transfer", "card_link"] as const)(
    "son client est passé à « %s », sans mandat ici : écartée, jamais perdue de vue",
    (means) => {
      const { manualExclusions } = assembleCollection(
        input({ mandates: [], currentMeansOf: () => means }),
      );

      expect(manualExclusions.map(({ reason }) => reason)).toEqual(["no_mandate"]);
    },
  );

  it("ne tire pas les bons d'un autre client avec elle", () => {
    const { debits } = assembleCollection(
      input({
        manualInvoices: [free("FA-2", 100), free("FA-3", 200, "c_quai")],
        mandates: [mandate("c_port"), mandate("c_quai")],
      }),
    );

    expect(
      debits
        .get("B2B")
        ?.map((line) => line.amountCents)
        .sort(),
    ).toEqual([100, 200]);
  });
});
