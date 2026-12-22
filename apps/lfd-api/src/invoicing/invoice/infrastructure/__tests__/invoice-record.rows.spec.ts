import { invoiceHeaderOf, invoiceRecordOf } from "../invoice-record.rows.js";

const DAY = new Date("2026-01-15T00:00:00.000Z");

const COLUMNS = {
  id: "inv_1",
  number: "FA-LFD-2026-000001",
  type: "380",
  legalEntityId: "le_1",
  issuingApplication: "lafoliecoffee",
  buyerKind: "company",
  payerCompanyId: "co_1",
  issuedOn: DAY,
  dueOn: null,
  totalHtCents: 1000,
  totalVatCents: 55,
  totalTtcCents: 1055,
  prepaidCents: null,
  roundingCents: 0,
  paidOn: null,
  correctsInvoiceId: null,
  buyer: { name: "Café", legalForm: "SAS" },
  paymentMeans: null,
  nothingDue: false,
  budgetCommitmentNumber: null,
  budgetCommitmentServiceCode: null,
  documentKey: null,
};

describe("les lignes du canal de la facture", () => {
  it("la tête rend le nombre d'avoirs sous un nom, sans le `_count` de Prisma", () => {
    const header = invoiceHeaderOf({ ...COLUMNS, _count: { creditNotes: 2 } });

    expect(header.creditNoteCount).toBe(2);
    expect(header).not.toHaveProperty("_count");
    expect(header.number).toBe(COLUMNS.number);
  });

  it("la pièce entière rend le numéro corrigé et ses pièces citées sans leur clé", () => {
    const record = invoiceRecordOf({
      ...COLUMNS,
      invoicePrefix: "LFD",
      year: 2026,
      rank: 1,
      seller: {},
      mentions: {},
      lines: [],
      vatBreakdown: {},
      deliveryAddress: null,
      billingPeriodStart: null,
      billingPeriodEnd: null,
      bodyVersion: 2,
      documentSha256: null,
      createdAt: DAY,
      corrects: { number: "FA-LFD-2025-000009" },
      _count: { creditNotes: 0 },
      references: [
        {
          invoiceId: "inv_1",
          position: 0,
          reference: "CMD-1",
          buyerReference: null,
          receivedOn: DAY,
          pretaxCents: 1000,
          despatchAdviceNumbers: ["BL-1"],
          freeDelivery: null,
        },
      ],
    });

    expect(record.correctedInvoiceNumber).toBe("FA-LFD-2025-000009");
    expect(record.references).toEqual([
      {
        position: 0,
        reference: "CMD-1",
        buyerReference: null,
        receivedOn: DAY,
        pretaxCents: 1000,
        despatchAdviceNumbers: ["BL-1"],
        freeDelivery: null,
      },
    ]);
    expect(record).not.toHaveProperty("corrects");
    expect(record).not.toHaveProperty("createdAt");
  });

  it("une pièce qui ne corrige rien n'a pas de numéro corrigé", () => {
    const record = invoiceRecordOf({
      ...COLUMNS,
      invoicePrefix: "LFD",
      year: 2026,
      rank: 1,
      seller: {},
      mentions: {},
      lines: [],
      vatBreakdown: {},
      deliveryAddress: null,
      billingPeriodStart: null,
      billingPeriodEnd: null,
      bodyVersion: 2,
      documentSha256: null,
      createdAt: DAY,
      corrects: null,
      _count: { creditNotes: 0 },
      references: [],
    });

    expect(record.correctedInvoiceNumber).toBeNull();
  });
});
