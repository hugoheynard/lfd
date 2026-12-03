import { z } from "zod";

import { Prisma } from "../../../../platform/database/client/client.js";
import { Invoice } from "../../domain/entities/invoice.js";
import {
  breakdownOf,
  issuedInvoice,
  issueInput,
  line,
} from "../../domain/entities/__tests__/invoice-fixtures.js";
import { UnreadableInvoiceError } from "../../domain/errors/invoice-errors.js";
import { invoiceDocumentLinesOf } from "../../domain/services/invoice-document-lines.js";
import { InvoiceNumber } from "../../domain/value-objects/invoice-number.js";
import { toInvoice, toInvoiceCreate, type InvoiceRow } from "../invoice.mapper.js";

/**
 * Le mapper de la facture émise (lot E2) : ce qu'il écrit se relit à
 * l'identique par `Invoice.restore`, et une colonne hors schéma est refusée.
 */

/** Ce que Postgres rend d'un `jsonb` : la valeur écrite, relue sans cast. */
function stored(value: unknown): Prisma.JsonValue {
  return value === undefined ? null : z.json().parse(JSON.parse(JSON.stringify(value)));
}

/** Une colonne `jsonb` nullable : `Prisma.DbNull` s'écrit NULL. */
function storedOrNull(value: unknown): Prisma.JsonValue {
  return value === undefined || value === Prisma.DbNull ? null : stored(value);
}

function dateOf(value: string | Date | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value);
}

/** La ligne que la base rendrait après `create` — bons et pièces citées dans leur rang d'écriture. */
function rowOf(invoice: Invoice, correctsNumber: string | null = null): InvoiceRow {
  const data = toInvoiceCreate(invoice);
  const created = data.orders?.create;
  const orders = Array.isArray(created) ? created : [];
  const cited = data.references?.create;
  const references = Array.isArray(cited) ? cited : [];
  return {
    id: data.id,
    legalEntityId: data.legalEntityId,
    number: data.number,
    invoicePrefix: data.invoicePrefix,
    year: data.year,
    rank: data.rank,
    type: data.type,
    correctsInvoiceId: data.correctsInvoiceId ?? null,
    issuedOn: new Date(data.issuedOn),
    dueOn: dateOf(data.dueOn),
    seller: stored(data.seller),
    buyer: stored(data.buyer),
    payerCompanyId: data.payerCompanyId,
    mentions: stored(data.mentions),
    lines: stored(data.lines),
    vatBreakdown: stored(data.vatBreakdown),
    totalHtCents: data.totalHtCents,
    totalVatCents: data.totalVatCents,
    totalTtcCents: data.totalTtcCents,
    deliveryAddress: data.deliveryAddress === undefined ? null : stored(data.deliveryAddress),
    bodyVersion: data.bodyVersion,
    documentKey: data.documentKey ?? null,
    documentSha256: data.documentSha256 ?? null,
    paymentMeans: data.paymentMeans === undefined ? null : stored(data.paymentMeans),
    prepaidCents: data.prepaidCents ?? null,
    paidOn: dateOf(data.paidOn),
    budgetCommitmentNumber: data.budgetCommitmentNumber ?? null,
    budgetCommitmentServiceCode: data.budgetCommitmentServiceCode ?? null,
    createdAt: new Date(0),
    orders: orders
      .map((order) => ({ orderId: order.orderId, position: order.position }))
      .sort((a, b) => a.position - b.position),
    references: references
      .map((cited) => ({
        invoiceId: data.id,
        position: cited.position,
        reference: cited.reference,
        buyerReference: cited.buyerReference ?? null,
        receivedOn: dateOf(cited.receivedOn),
        pretaxCents: cited.pretaxCents ?? null,
        despatchAdviceNumbers: Array.isArray(cited.despatchAdviceNumbers)
          ? [...cited.despatchAdviceNumbers]
          : [],
        freeDelivery: storedOrNull(cited.freeDelivery),
      }))
      .sort((a, b) => a.position - b.position),
    corrects: correctsNumber === null ? null : { number: correctsNumber },
  };
}

describe("invoice.mapper — écrire puis relire", () => {
  it("relit une facture à l'identique, document compris", () => {
    const invoice = issuedInvoice();
    invoice.attachDocument("invoices/FA-LFD-2026-000001.pdf", "c".repeat(64));

    expect(toInvoice(rowOf(invoice)).toState()).toEqual(invoice.toState());
  });

  it("écrit et relit l'engagement budgétaire ; sans engagement, deux NULL", () => {
    const commitment = { number: "1300012345", serviceCode: "SERV-RH-01" };
    const invoice = Invoice.issue(
      issueInput({ paymentMeans: { code: "58" }, budgetCommitment: commitment }),
    );

    const data = toInvoiceCreate(invoice);

    expect([data.budgetCommitmentNumber, data.budgetCommitmentServiceCode]).toEqual([
      "1300012345",
      "SERV-RH-01",
    ]);
    expect(toInvoice(rowOf(invoice)).toState().budgetCommitment).toEqual(commitment);
    const none = toInvoiceCreate(issuedInvoice());
    expect([none.budgetCommitmentNumber, none.budgetCommitmentServiceCode]).toEqual([null, null]);
  });

  it("écrit l'année et le rang du numéro, le payeur, les totaux de la ventilation", () => {
    const data = toInvoiceCreate(issuedInvoice());

    expect(data).toMatchObject({
      year: 2026,
      rank: 1,
      type: "380",
      payerCompanyId: "c_port",
      bodyVersion: 2,
      totalTtcCents: data.totalHtCents + data.totalVatCents,
    });
    expect(data.deliveryAddress).toBeUndefined();
  });

  it("relit une adresse de livraison distincte", () => {
    const invoice = Invoice.issue(
      issueInput({ deliveryAddressLines: ["Quai 3", "73000 Chambéry"] }),
    );

    expect(toInvoice(rowOf(invoice)).toState().deliveryAddressLines).toEqual([
      "Quai 3",
      "73000 Chambéry",
    ]);
  });

  it("relit un avoir lié à sa facture, sans échéance", () => {
    const corrected = issuedInvoice();
    const given = [line("PAIN", 5.5, 500)];
    const vat = breakdownOf(given);
    const lines = invoiceDocumentLinesOf(given, vat);
    const note = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: "2026-10-03",
      corrected,
      priorCreditNotes: [],
      orders: [],
      lines,
      vat,
    });

    const read = toInvoice(rowOf(note, corrected.number)).toState();

    expect(read).toEqual(note.toState());
    expect(read.dueOn).toBeNull();
  });
});

describe("invoice.mapper — la livraison offerte figée (plan livraison offerte, § 2.9)", () => {
  const offered = Invoice.issue(
    issueInput({
      orders: [
        {
          orderId: "o_1",
          reference: "ORD-001",
          receivedOn: "2026-09-12",
          freeDelivery: {
            waivedCents: 2_400,
            waivedTtcCents: null,
            label: { fr: "Client fidèle", en: "Loyal customer", it: "Cliente fedele" },
          },
        },
        { orderId: "o_2", reference: "ORD-002", receivedOn: "2026-09-13" },
      ],
    }),
  );

  it("l'écrit sur le bon qui l'a, NULL sur l'autre, et la relit à l'identique", () => {
    const created = toInvoiceCreate(offered).orders?.create;
    const orders = Array.isArray(created) ? created : [];

    expect(orders.map((order) => order.freeDelivery)).toEqual([
      {
        waivedCents: 2_400,
        waivedTtcCents: null,
        label: { fr: "Client fidèle", en: "Loyal customer", it: "Cliente fedele" },
      },
      Prisma.DbNull,
    ]);
    expect(toInvoice(rowOf(offered)).toState()).toEqual(offered.toState());
  });

  it("une pièce émise avant (colonne NULL) se relit sans mention", () => {
    const read = toInvoice(rowOf(issuedInvoice())).toState();

    expect(read.orders.every((order) => order.freeDelivery === undefined)).toBe(true);
  });

  it("refuse une mention hors schéma plutôt que de la taire", () => {
    const row = rowOf(offered);
    const references = row.references.map((cited) => ({
      ...cited,
      freeDelivery: { waivedCents: "24" },
    }));

    expect(() => toInvoice({ ...row, references })).toThrow(UnreadableInvoiceError);
  });
});

describe("invoice.mapper — refuser une ligne illisible", () => {
  it("refuse une forme inconnue", () => {
    const row = { ...rowOf(issuedInvoice()), bodyVersion: 3 };

    expect(() => toInvoice(row)).toThrow(UnreadableInvoiceError);
  });

  it("refuse des mentions qui prendraient l'option sur les débits", () => {
    const row = rowOf(issuedInvoice());
    const mentions = z.record(z.string(), z.json()).parse(row.mentions);

    expect(() => toInvoice({ ...row, mentions: { ...mentions, vatOnDebits: true } })).toThrow(
      UnreadableInvoiceError,
    );
  });

  it("refuse une ligne dont l'unité n'existe pas", () => {
    const row = rowOf(issuedInvoice());

    expect(() => toInvoice({ ...row, lines: [{ sku: "PAIN", unitCode: "LTR" }] })).toThrow(
      UnreadableInvoiceError,
    );
  });

  it("refuse un type de pièce inconnu", () => {
    const row = { ...rowOf(issuedInvoice()), type: "384" };

    expect(() => toInvoice(row)).toThrow(UnreadableInvoiceError);
  });
});

describe("invoice.mapper — les pièces citées (`invoice_reference`, plan bloc invoicing § 5.1)", () => {
  const cited = Invoice.issue(
    issueInput({
      orders: [
        {
          orderId: "o_1",
          reference: "ORD-001",
          receivedOn: "2026-09-12",
          deliveryNoteNumbers: ["BL-1", "BL-2"],
          externalOrderNumber: "PO-778",
        },
        { orderId: "o_2", reference: "ORD-002", receivedOn: "2026-09-13" },
      ],
    }),
  );

  it("écrit une pièce citée par bon, au même rang, BL et référence de l'acheteur compris", () => {
    const created = toInvoiceCreate(cited).references?.create;

    expect(created).toEqual([
      expect.objectContaining({
        position: 0,
        reference: "ORD-001",
        buyerReference: "PO-778",
        despatchAdviceNumbers: ["BL-1", "BL-2"],
        freeDelivery: Prisma.DbNull,
      }),
      expect.objectContaining({ position: 1, reference: "ORD-002", buyerReference: null }),
    ]);
  });

  it("relit ce qui s'imprime dans la pièce citée, la commande dans le bon", () => {
    const row = rowOf(cited);
    const references = row.references.map((reference) => ({
      ...reference,
      reference: `${reference.reference}-cité`,
    }));

    const orders = toInvoice({ ...row, references }).toState().orders;

    expect(orders.map((order) => [order.orderId, order.reference])).toEqual([
      ["o_1", "ORD-001-cité"],
      ["o_2", "ORD-002-cité"],
    ]);
  });

  it("refuse un bon sans pièce citée plutôt que de deviner ce qu'elle imprime", () => {
    const row = rowOf(cited);

    expect(() => toInvoice({ ...row, references: row.references.slice(1) })).toThrow(
      UnreadableInvoiceError,
    );
  });

  it("refuse une pièce citée dont le rang n'a pas de bon", () => {
    const row = rowOf(cited);
    const references = row.references.map((reference) => ({ ...reference, position: 7 }));

    expect(() => toInvoice({ ...row, references })).toThrow(UnreadableInvoiceError);
  });
});
