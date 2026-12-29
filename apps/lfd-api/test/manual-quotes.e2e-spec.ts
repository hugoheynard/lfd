/**
 * E2E du **devis libre** (`plan-facture-libre.md`, § 2.6, § 2.12 decies).
 *
 * Ce que seul le vrai SQL prouve : le numéro `DV-…` pris au compteur de la
 * société ; le cycle brouillon → envoyé → facturé, la facture tombant au
 * centime sur les montants figés du devis ; `invoice_id` unique (jamais deux
 * factures d'un devis) ; l'expiration jugée à la lecture ; le refus ; l'e-mail
 * « Votre devis » selon l'envoi automatique ou manuel de la société ; le mur
 * du droit `manual_invoices`.
 *
 * 🔴 Aucun courriel ne part : le mailer est un double qui enregistre.
 */
import type { SendMailArgs } from "@lfd/mailer";
import type { ManualInvoiceDetailView, ManualQuoteDetailView } from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import type { B2bMails } from "../src/mail/templates/mail-templates.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const QUOTES = "/admin/accounting/manual-quotes";
const INVOICES = "/admin/accounting/manual-invoices";
const SETTINGS = "/admin/accounting/manual-invoice-settings";
const EMAIL = "jeanne@martin.test";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

type SentMail = SendMailArgs<B2bMails>;
const sentMails: SentMail[] = [];
const recordingMailer = {
  enabled: true,
  send: (args: SentMail): Promise<{ providerId: null }> => {
    sentMails.push(args);
    return Promise.resolve({ providerId: null });
  },
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MAILER, value: recordingMailer },
    ],
  });
});

afterAll(async () => {
  await ctx.reset();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  sentMails.splice(0);
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

const today = (): string => instantToLocal(new Date()).day;

function quoteMails(): readonly SentMail[] {
  return sentMails.filter((mail) => mail.template === "customer.quote-sent");
}

async function automatic(entityId: string): Promise<void> {
  await staff()
    .put(`${SETTINGS}/${entityId}`)
    .send({
      paymentDueDays: 30,
      defaultPaymentChoice: "transfer",
      quoteValidityDays: 30,
      sundryCustomersLedgerCode: "CDIVERS",
      noticeSending: "automatic",
    })
    .expect(204);
}

function quoteBody(entityId: string, extra: Record<string, unknown> = {}): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: {
      kind: "one_off",
      buyer: {
        kind: "business",
        name: "Traiteur Martin",
        legalForm: "SAS",
        siren: "732829320",
        vatNumber: "FR40732829320",
        addressLines: ["4 place du Marché", "73000 Chambéry"],
        countryCode: "FR",
        ledgerChoice: "own",
        email: EMAIL,
      },
    },
    deliveredOn: today(),
    payment: { choice: "transfer" },
    entries: [
      {
        kind: "group",
        heading: "Buffet",
        lines: [
          {
            label: "Coffret",
            quantityThousandths: 3_000,
            unitPriceMillicents: 1_234_567,
            vatRate: 5.5,
          },
          { label: "Vin", quantityThousandths: 2_000, unitPriceMillicents: 999_999, vatRate: 20 },
        ],
        discount: { kind: "percent", basisPoints: 700 },
      },
    ],
    documentDiscount: { kind: "amount", value: 333 },
    deliveryCents: 1_250,
    fees: [{ label: "Location de matériel", amountCents: 4_000 }],
    ...extra,
  };
}

async function createQuote(entityId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const response = await staff()
    .post(QUOTES)
    .set(INTENT_KEY, freshIntent())
    .send(quoteBody(entityId, extra))
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function detail(id: string): Promise<ManualQuoteDetailView> {
  return jsonBody<ManualQuoteDetailView>(await staff().get(`${QUOTES}/${id}`).expect(200));
}

const send = (id: string) => staff().post(`${QUOTES}/${id}/send`).set(INTENT_KEY, freshIntent());
const invoice = (id: string) =>
  staff().post(`${QUOTES}/${id}/invoice`).set(INTENT_KEY, freshIntent());

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

describe("le cycle d'un devis libre", () => {
  it("brouillon numéroté → envoyé → facturé, la facture au centime des montants figés", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);

    const draft = await detail(id);
    expect(draft).toMatchObject({ state: "draft", notice: null, invoice: null });
    expect(draft.number).toMatch(/^DV-[A-Z]{2,6}-\d{4}-000001$/u);
    expect(draft.validUntil).toBe(addDays(today(), 30));
    const pdf = await staff().get(`${QUOTES}/${id}/pdf`).expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");

    await send(id).expect(204);
    const invoiced = await invoice(id).expect(201);
    const invoiceId = jsonBody<{ id: string }>(invoiced).id;

    const piece = jsonBody<ManualInvoiceDetailView>(
      await staff().get(`${INVOICES}/${invoiceId}`).expect(200),
    );
    expect(piece.calculation).toEqual(draft.calculation);
    expect(piece.totalTtcCents).toBe(draft.totalTtcCents);
    await expect(detail(id)).resolves.toMatchObject({
      state: "invoiced",
      invoice: { id: invoiceId, number: piece.number },
    });
  });

  it("un brouillon passe en facture d'un geste, aux mêmes montants, sans e-mail de devis", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    const draft = await detail(id);

    await invoice(id).expect(201);
    await ctx.drain();

    await expect(detail(id)).resolves.toMatchObject({
      state: "invoiced",
      totalTtcCents: draft.totalTtcCents,
    });
    expect(quoteMails()).toHaveLength(0);
  });

  it("se facture sous le choix comptable fait au moment de le transformer", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    const invoiced = await staff()
      .post(`${QUOTES}/${id}/invoice`)
      .set(INTENT_KEY, freshIntent())
      .send({ activityId: "outside-ledger" })
      .expect(201);
    const piece = jsonBody<ManualInvoiceDetailView>(
      await staff()
        .get(`${INVOICES}/${jsonBody<{ id: string }>(invoiced).id}`)
        .expect(200),
    );
    expect(piece.activity.id).toBe("outside-ledger");
  });

  it("le devis signé se joint, se relit à l'octet, et fige le brouillon sans e-mail", async () => {
    const entityId = await setUpEntity(staff);
    await automatic(entityId);
    const id = await createQuote(entityId);
    await staff().get(`${QUOTES}/${id}/signed`).expect(404);

    const pdf = Buffer.from("%PDF-1.4\nsigné par le client\n%%EOF", "latin1");
    await staff()
      .put(`${QUOTES}/${id}/signed`)
      .set(INTENT_KEY, freshIntent())
      .attach("file", pdf, { filename: "signe.pdf", contentType: "application/pdf" })
      .expect(204);
    await ctx.drain();

    await expect(detail(id)).resolves.toMatchObject({
      state: "sent",
      signed: { fileName: "signe.pdf" },
    });
    expect(quoteMails()).toHaveLength(0);
    const file = await staff().get(`${QUOTES}/${id}/signed`).expect(200);
    expect(file.headers["content-disposition"]).toContain("attachment");
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(file.body as Buffer, pdf)).toBe(0);

    await invoice(id).expect(201);
    await expect(detail(id)).resolves.toMatchObject({
      state: "invoiced",
      signed: { fileName: "signe.pdf" },
    });
  });

  it("ne facture jamais deux fois un devis (409), rien de plus n'est émis", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    await send(id).expect(204);
    await invoice(id).expect(201);

    const again = await invoice(id).expect(409);
    expect(codeOf(again)).toBe("accounting.manual_quote.closed");
    expect(await ctx.prisma.manualQuote.count({ where: { invoiceId: { not: null } } })).toBe(1);
    expect(await ctx.prisma.manualInvoice.count()).toBe(1);
  });

  it("un devis expiré se lit expiré et ne se facture pas ; on le duplique", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    await send(id).expect(204);
    // Sa validité passée : le geste du temps, posé en base sans horloge truquée.
    await ctx.prisma.manualQuote.update({
      where: { id },
      data: { validUntil: new Date(`${addDays(today(), -1)}T00:00:00.000Z`) },
    });

    await expect(detail(id)).resolves.toMatchObject({ state: "expired" });
    const refused = await invoice(id).expect(409);
    expect(codeOf(refused)).toBe("accounting.manual_quote.expired");

    const copy = jsonBody<{ id: string }>(
      await staff().post(`${QUOTES}/${id}/duplicate`).set(INTENT_KEY, freshIntent()).expect(201),
    ).id;
    await expect(detail(copy)).resolves.toMatchObject({
      state: "draft",
      duplicatedFrom: { id },
      validUntil: addDays(today(), 30),
    });
  });

  it("un devis refusé garde son motif et ne se facture plus", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    await send(id).expect(204);

    await staff()
      .post(`${QUOTES}/${id}/decline`)
      .set(INTENT_KEY, freshIntent())
      .send({ reason: "Trop cher" })
      .expect(204);

    await expect(detail(id)).resolves.toMatchObject({
      state: "declined",
      declineReason: "Trop cher",
    });
    expect(codeOf(await invoice(id).expect(409))).toBe("accounting.manual_quote.closed");
  });

  it("un brouillon se modifie ; un devis envoyé, non (409)", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    const draft = await detail(id);

    await staff()
      .put(`${QUOTES}/${id}`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...draft.payload, deliveryCents: 2_500 })
      .expect(204);
    await send(id).expect(204);
    const refused = await staff()
      .put(`${QUOTES}/${id}`)
      .set(INTENT_KEY, freshIntent())
      .send(draft.payload)
      .expect(409);
    expect(codeOf(refused)).toBe("accounting.manual_quote.not_draft");
  });
});

describe("l'e-mail « Votre devis »", () => {
  it("en automatique, il part à l'envoi du devis, PDF joint", async () => {
    const entityId = await setUpEntity(staff);
    await automatic(entityId);
    const id = await createQuote(entityId);

    await send(id).expect(204);
    await ctx.drain();

    expect(quoteMails().map((mail) => mail.to)).toEqual([EMAIL]);
    await expect(detail(id)).resolves.toMatchObject({ notice: { state: "sent" } });
  });

  it("en manuel, il attend « Envoyer le devis », puis part une fois", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    await send(id).expect(204);
    await ctx.drain();

    expect(quoteMails()).toEqual([]);
    await expect(detail(id)).resolves.toMatchObject({ notice: { state: "held" } });

    await staff().post(`${QUOTES}/${id}/notice`).set(INTENT_KEY, freshIntent()).expect(204);
    await ctx.drain();
    expect(quoteMails().map((mail) => mail.to)).toEqual([EMAIL]);

    const again = await staff()
      .post(`${QUOTES}/${id}/notice`)
      .set(INTENT_KEY, freshIntent())
      .expect(409);
    expect(codeOf(again)).toBe("accounting.manual_quote.notice_already_requested");
  });
});

describe("le mur du droit", () => {
  it("refuse la liste, le détail et les gestes sans manual_invoices (403)", async () => {
    const entityId = await setUpEntity(staff);
    const id = await createQuote(entityId);
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: "communication",
        email: "communication@lfc.test",
        role: "communication",
        status: "active",
        auth0Id: "staff-communication",
      },
    });
    const outsider = ctx.asSub("staff-communication");

    await outsider.get(QUOTES).expect(403);
    await outsider.get(`${QUOTES}/${id}`).expect(403);
    await outsider.get(`${QUOTES}/${id}/pdf`).expect(403);
    await outsider.post(`${QUOTES}/${id}/send`).set(INTENT_KEY, freshIntent()).expect(403);
    await outsider.post(`${QUOTES}/${id}/invoice`).set(INTENT_KEY, freshIntent()).expect(403);
  });
});
