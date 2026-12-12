/**
 * E2E de **l'e-mail et du PDF de la facture libre** (`plan-facture-libre.md`,
 * § 2.12 nonies).
 *
 * Ce que seul le vrai SQL prouve : le réglage d'envoi de l'entité se relit
 * à l'émission ; en envoi manuel (le défaut, aucune ligne de réglages) la
 * retenue s'écrit SANS clôture avec la facture, et l'abonné de l'émission
 * n'envoie rien ; « Envoyer la facture » pose la demande sous le mur
 * `sent_at IS NULL` et l'abonné de la retenue envoie ; en automatique,
 * l'e-mail part à l'émission vers l'adresse du ponctuel ; sans adresse, rien
 * ne part ; le PDF se lit sous `manual_invoices`, et pas sans.
 *
 * 🔴 Aucun courriel ne part : le mailer est un double qui enregistre.
 */
import type { SendMailArgs } from "@lfd/mailer";
import type { ManualInvoiceDetailView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import type { B2bMails } from "../src/mail/templates/mail-templates.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ROUTE = "/admin/accounting/manual-invoices";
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

function invoiceMails(): readonly SentMail[] {
  return sentMails.filter((mail) => mail.template === "customer.invoice-issued");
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

async function issueToPerson(entityId: string, email?: string): Promise<string> {
  const response = await staff()
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send({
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
          ...(email === undefined ? {} : { email }),
        },
      },
      deliveredOn: instantToLocal(new Date()).day,
      payment: { choice: "transfer" },
      entries: [
        {
          kind: "line",
          line: {
            label: "Coffret",
            quantityThousandths: 1_000,
            unitPriceMillicents: 2_000_000,
            vatRate: 20,
          },
        },
      ],
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function notice(id: string): Promise<ManualInvoiceDetailView["notice"]> {
  return jsonBody<ManualInvoiceDetailView>(await staff().get(`${ROUTE}/${id}`).expect(200)).notice;
}

function sendNotice(id: string) {
  return staff().post(`${ROUTE}/${id}/notice`).set(INTENT_KEY, freshIntent());
}

describe("envoi automatique", () => {
  it("l'e-mail part à l'émission, à l'adresse du ponctuel, sans retenue", async () => {
    const entityId = await setUpEntity(staff);
    await automatic(entityId);

    const id = await issueToPerson(entityId, EMAIL);
    await ctx.drain();

    expect(invoiceMails().map((mail) => mail.to)).toEqual([EMAIL]);
    expect(await ctx.prisma.invoiceNoticeHold.count()).toBe(0);
    await expect(notice(id)).resolves.toMatchObject({ state: "sent", recipients: [EMAIL] });
  });

  it("un ponctuel sans adresse : rien ne part, le détail le dit, le bouton est refusé (409)", async () => {
    const entityId = await setUpEntity(staff);
    await automatic(entityId);

    const id = await issueToPerson(entityId);
    await ctx.drain();

    expect(invoiceMails()).toEqual([]);
    await expect(notice(id)).resolves.toEqual({
      state: "no_recipient",
      sentAt: null,
      recipients: [],
    });
    const refused = await sendNotice(id).expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "accounting.manual_invoice.notice_no_recipient",
    );
  });
});

describe("envoi manuel (le défaut)", () => {
  it("la facture est retenue ; « Envoyer la facture » la fait partir une fois", async () => {
    const entityId = await setUpEntity(staff);

    const id = await issueToPerson(entityId, EMAIL);
    await ctx.drain();

    expect(invoiceMails()).toEqual([]);
    expect(
      await ctx.prisma.invoiceNoticeHold.findUniqueOrThrow({ where: { invoiceId: id } }),
    ).toMatchObject({ legalEntityId: entityId, periodClosesAt: null, sentAt: null });
    await expect(notice(id)).resolves.toMatchObject({ state: "held", recipients: [EMAIL] });

    await sendNotice(id).expect(204);
    await ctx.drain();

    expect(invoiceMails().map((mail) => mail.to)).toEqual([EMAIL]);
    const hold = await ctx.prisma.invoiceNoticeHold.findUniqueOrThrow({
      where: { invoiceId: id },
    });
    expect(hold.sendRequestedBy).not.toBeNull();
    expect(hold.sentAt).not.toBeNull();
    await expect(notice(id)).resolves.toMatchObject({ state: "sent" });

    const refused = await sendNotice(id).expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "accounting.manual_invoice.notice_not_held",
    );
    await ctx.drain();
    expect(invoiceMails()).toHaveLength(1);
  });
});

function creditNoteMails(): readonly SentMail[] {
  return sentMails.filter((mail) => mail.template === "customer.credit-note-issued");
}

async function credit(id: string): Promise<string> {
  return jsonBody<{ id: string }>(
    await staff()
      .post(`${ROUTE}/${id}/credit-notes`)
      .set(INTENT_KEY, freshIntent())
      .send({ amountCents: 1_000, reason: "Geste commercial" })
      .expect(201),
  ).id;
}

async function creditNoteNotice(
  id: string,
): Promise<ManualInvoiceDetailView["notice"] | undefined> {
  const detail = jsonBody<ManualInvoiceDetailView>(await staff().get(`${ROUTE}/${id}`).expect(200));
  return detail.creditNotes[0]?.notice;
}

describe("« Votre avoir »", () => {
  it("en automatique, l'avoir part à son émission vers l'adresse du ponctuel", async () => {
    const entityId = await setUpEntity(staff);
    await automatic(entityId);
    const id = await issueToPerson(entityId, EMAIL);
    await ctx.drain();

    await credit(id);
    await ctx.drain();

    expect(creditNoteMails().map((mail) => mail.to)).toEqual([EMAIL]);
    await expect(creditNoteNotice(id)).resolves.toMatchObject({ state: "sent" });
  });

  it("en manuel, l'avoir est retenu ; « Envoyer l'avoir » le fait partir", async () => {
    const entityId = await setUpEntity(staff);
    const id = await issueToPerson(entityId, EMAIL);
    const noteId = await credit(id);
    await ctx.drain();

    expect(creditNoteMails()).toEqual([]);
    await expect(creditNoteNotice(id)).resolves.toMatchObject({ state: "held" });

    await sendNotice(noteId).expect(204);
    await ctx.drain();

    expect(creditNoteMails().map((mail) => mail.to)).toEqual([EMAIL]);
    await expect(creditNoteNotice(id)).resolves.toMatchObject({ state: "sent" });
  });
});

describe("le PDF sous le droit des factures libres", () => {
  it("se télécharge depuis la facture libre et son avoir ; refusé sans manual_invoices (403)", async () => {
    const entityId = await setUpEntity(staff);
    const id = await issueToPerson(entityId, EMAIL);
    const creditNote = jsonBody<{ id: string }>(
      await staff()
        .post(`${ROUTE}/${id}/credit-notes`)
        .set(INTENT_KEY, freshIntent())
        .send({ amountCents: 1_000, reason: "Geste commercial" })
        .expect(201),
    ).id;
    await ctx.drain();

    for (const pieceId of [id, creditNote]) {
      const pdf = await staff().get(`${ROUTE}/${pieceId}/pdf`).expect(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
    }
    await staff().get(`${ROUTE}/inconnue/pdf`).expect(404);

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
    await outsider.get(`${ROUTE}/${id}/pdf`).expect(403);
    await outsider.post(`${ROUTE}/${id}/notice`).set(INTENT_KEY, freshIntent()).expect(403);
  });
});
