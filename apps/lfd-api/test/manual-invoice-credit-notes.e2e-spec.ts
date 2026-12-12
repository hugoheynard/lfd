/**
 * E2E de **l'avoir d'une facture libre** —
 * `POST /admin/accounting/manual-invoices/:invoiceId/credit-notes`
 * (`plan-facture-libre.md`, § 2.6 bis, L5), et son passage au journal VE3.
 *
 * Ce que seul le vrai SQL prouve : l'avoir, son activité (`manual_invoice`)
 * et son fait partent dans UNE transaction ; la facture et ses avoirs sont
 * relus en base, et le reste qu'ils laissent borne le suivant ; l'export du
 * mois passe l'avoir sur les comptes de l'activité de sa facture, au crédit
 * du client. Le jour d'émission est celui de l'horloge : les assertions le
 * relisent sur la pièce, jamais une date écrite en dur.
 */
import { instantToLocal } from "@lfd/contracts";
import { z } from "zod";

import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, createCompany } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ROUTE = "/admin/accounting/manual-invoices";
const EXPORT = "/admin/accounting/ledger-export";
const ACCOUNTS = "/admin/accounting/ledger-accounts";
const CLIENT_CODE = "CPORTAVOIR";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite avoir libre)", null));
  }
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: InvoiceFontSource, value: new NoFonts() },
    ],
  });
});

afterAll(async () => {
  await ctx.reset();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

async function client(): Promise<string> {
  const company = await createCompany(ctx.prisma, { raisonSociale: "Boulangerie du Port" });
  await addBillingAddress(ctx.prisma, company.id);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045" },
  });
  return company.id;
}

/** Deux taux, une remise sur la facture et une livraison au prorata. */
function invoiceBody(entityId: string, companyId: string, overrides: object = {}): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: { kind: "company", companyId },
    deliveredOn: instantToLocal(new Date()).day,
    payment: { choice: "transfer" },
    entries: [
      {
        kind: "line",
        line: {
          label: "Coffret",
          quantityThousandths: 2_000,
          unitPriceMillicents: 2_000_000,
          vatRate: 20,
        },
      },
      {
        kind: "line",
        line: {
          label: "Brioche",
          quantityThousandths: 3_000,
          unitPriceMillicents: 850_000,
          vatRate: 5.5,
        },
      },
    ],
    documentDiscount: { kind: "percent", basisPoints: 500 },
    deliveryCents: 1_500,
    ...overrides,
  };
}

async function post(path: string, payload: object, status: number) {
  const response = await staff()
    .post(path)
    .set(INTENT_KEY, freshIntent())
    .send(payload)
    .expect(status);
  return jsonBody<{ id?: string; code?: string }>(response);
}

async function issuedInvoice(entityId: string, companyId: string, overrides: object = {}) {
  const { id } = await post(ROUTE, invoiceBody(entityId, companyId, overrides), 201);
  return ctx.prisma.invoice.findUniqueOrThrow({ where: { id: id ?? "" } });
}

function creditRoute(invoiceId: string): string {
  return `${ROUTE}/${invoiceId}/credit-notes`;
}

describe("POST …/manual-invoices/:invoiceId/credit-notes — l'avoir d'une facture libre", () => {
  it("émet un partiel puis le total : le reste exact, l'activité de la facture, ses faits", async () => {
    const entityId = await setUpEntity(staff);
    const invoice = await issuedInvoice(entityId, await client());

    const partial = await post(
      creditRoute(invoice.id),
      { amountCents: 1_000, reason: "Casse" },
      201,
    );
    const total = await post(creditRoute(invoice.id), { total: true, reason: "Annulation" }, 201);

    const notes = await ctx.prisma.invoice.findMany({
      where: { correctsInvoiceId: invoice.id },
      orderBy: { rank: "asc" },
    });
    expect(notes.map((note) => note.id)).toEqual([partial.id, total.id]);
    expect(notes[0]?.totalTtcCents).toBe(1_000);
    expect(notes.reduce((sum, note) => sum + note.totalTtcCents, 0)).toBe(invoice.totalTtcCents);
    expect(notes.reduce((sum, note) => sum + note.totalHtCents, 0)).toBe(invoice.totalHtCents);
    expect(notes.every((note) => note.type === "381" && note.bodyVersion === 3)).toBe(true);
    await expect(
      ctx.prisma.manualInvoice.findMany({ where: { invoiceId: { in: notes.map((n) => n.id) } } }),
    ).resolves.toHaveLength(2);
    await expect(
      ctx.prisma.activityEvent.count({ where: { type: "invoice.manual_credit_note_issued" } }),
    ).resolves.toBe(2);
  });

  it("l'avoir total d'une facture entière la reprend à l'identique, remise et livraison comprises", async () => {
    const entityId = await setUpEntity(staff);
    const invoice = await issuedInvoice(entityId, await client());

    const { id } = await post(creditRoute(invoice.id), { total: true, reason: "Annulation" }, 201);

    const note = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: id ?? "" } });
    expect(note.vatBreakdown).toEqual(invoice.vatBreakdown);
    const invoiceBodyColumn = z
      .object({ lines: z.array(z.unknown()), allowanceChargeReasons: z.array(z.unknown()) })
      .parse(invoice.lines);
    expect(invoiceBodyColumn.allowanceChargeReasons).toHaveLength(2);
    expect(note.lines).toEqual({ ...invoiceBodyColumn, creditReason: "Annulation" });
  });

  it("refuse au-delà du reste, une facture offerte, un montant nul et une facture inconnue", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await client();
    const invoice = await issuedInvoice(entityId, companyId);
    const offered = await issuedInvoice(entityId, companyId, {
      payment: { choice: "offered" },
      documentDiscount: undefined,
      deliveryCents: undefined,
    });

    const exceeds = await post(
      creditRoute(invoice.id),
      { amountCents: invoice.totalTtcCents + 1, reason: "Trop" },
      409,
    );
    const free = await post(creditRoute(offered.id), { total: true, reason: "Offerte" }, 409);
    const zero = await post(creditRoute(invoice.id), { amountCents: 0, reason: "Rien" }, 400);
    const unknown = await post(creditRoute("inconnue"), { total: true, reason: "?" }, 404);

    expect(exceeds.code).toBe("accounting.manual_credit_note.exceeds_remaining");
    expect(free.code).toBe("accounting.manual_credit_note.offered");
    expect(zero.code).toBe("accounting.manual_credit_note.amount_not_positive");
    expect(unknown.code).toBe("accounting.manual_credit_note.invoice_not_found");
    await expect(ctx.prisma.invoice.count({ where: { type: "381" } })).resolves.toBe(0);
  });
});

describe("l'export VE3 d'un mois qui porte l'avoir d'une facture libre", () => {
  it("passe l'avoir au crédit du client, sur les comptes de l'activité de sa facture", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await client();
    const invoice = await issuedInvoice(entityId, companyId);
    const { id } = await post(
      creditRoute(invoice.id),
      { amountCents: 1_000, reason: "Casse" },
      201,
    );
    const note = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: id ?? "" } });
    await staff()
      .post(ACCOUNTS)
      .set(INTENT_KEY, freshIntent())
      .send({ accounts: [{ payerCompanyId: companyId, code: CLIENT_CODE }] })
      .expect(204);
    const month = invoice.issuedOn.toISOString().slice(0, 7);

    const response = await staff().get(EXPORT).query({ entity: entityId, month }).expect(200);

    const noteRows = response.text
      .split("\n")
      .filter((row) => row.includes(`"${note.number}"`))
      .map((row) => row.trim());
    // L'avoir au crédit du client, pour son TTC ; ses produits au débit, sur
    // les comptes de l'activité de sa facture (BTOB - ventes PF : 701400 à
    // 20 %, 701402 à 5,5 %), au prorata des deux taux.
    expect(noteRows).toContainEqual(
      expect.stringMatching(new RegExp(`"${CLIENT_CODE}";"Boulangerie du Port";;10,00$`, "u")),
    );
    for (const account of ["701400", "701402"]) {
      expect(noteRows).toContainEqual(
        expect.stringMatching(new RegExp(`"${account}";"Boulangerie du Port";\\d+,\\d{2};$`, "u")),
      );
    }
  });
});
