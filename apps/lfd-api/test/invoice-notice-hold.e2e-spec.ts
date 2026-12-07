/**
 * E2E de **« Émettre, puis envoyer »** (plan
 * `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * § 14 et 14.5).
 *
 * Ce que seul le vrai SQL prouve : émission automatique éteinte (le défaut
 * d'une entité, aucune ligne de réglage), la retenue s'écrit
 * avec la facture et l'abonné de l'émission n'envoie rien ; la table des
 * factures la lit ; « Envoyer aux clients » pose la demande sous l'écriture
 * et le mur des retenues non envoyées (`updateManyAndReturn`), publie son
 * fait, et l'abonné pose `sent_at` avec la demande d'e-mail ; un second clic
 * est refusé (409 nommé).
 *
 * 🔴 Aucun courriel ne part : le mailer est un double qui enregistre.
 *
 * ⚠️ Mandat et retrait écrits par Prisma, même dette que
 * `issued-invoices.e2e-spec.ts`. Aucune date absolue : le mois est le
 * PRÉCÉDENT du jour du test, l'horloge FIXE est posée relativement à lui.
 */
import type { SendMailArgs } from "@lfd/mailer";
import type { MonthlyInvoicesView } from "@lfd/backoffice-contracts";

import { invoicingMomentOf } from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import type { B2bMails } from "../src/mail/templates/mail-templates.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser, handOver } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { placeServedOrder } from "./served-order.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const RIB = {
  iban: "FR7630004000031234567890143",
  bic: "BNPAFRPP",
  holder: "Client e2e",
  line1: "1 rue du Test",
  line2: "",
  postalCode: "73000",
  city: "Chambéry",
  countryCode: "FR",
};
const ENTITIES = "/admin/accounting/legal-entities";
const MONTHLY = "/admin/accounting/monthly-invoices";
const SEND = "/admin/accounting/collection-procedure/send-invoice-notices";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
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

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let closesAt: Date;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MAILER, value: recordingMailer },
      { token: Clock, value: clock },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  sentMails.splice(0);
  const month = StatementMonth.containing(new Date(daysAgo(0))).previous();
  closesAt = month.cycle().closesAt;
  clock.set(new Date(invoicingMomentOf(closesAt).getTime() + 5 * 60 * 1000));
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.collectionFloor.create({ data: { id: true, floorAt: startsAt } });
  await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt: startsAt } });
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

function invoiceMails(): readonly SentMail[] {
  return sentMails.filter((mail) => mail.template === "customer.invoice-issued");
}

/** L'entité, complète, mentions de facture posées. */
async function entity(): Promise<string> {
  const response = await staff()
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "La Folie Douce",
      legalForm: "SAS",
      siren: "552100554",
      rcs: "Chambéry B 552 100 554",
      shareCapitalCents: 1_000_000,
      vatNumber: "FR89552100554",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  const id = jsonBody<{ id: string }>(response).id;
  await staff().put(`${ENTITIES}/${id}/creditor-identifier`).send({ ics: "FR72ZZZ123456" });
  await staff()
    .put(`${ENTITIES}/${id}/creditor-account`)
    .send({ ...RIB, iban: "FR1420041010050500013M02606", holder: "La Folie Douce" })
    .expect(204);
  await staff()
    .put(`${ENTITIES}/${id}/invoice-payment-terms`)
    .send({
      latePenaltyRateBasisPoints: 1_415,
      recoveryIndemnityCents: 4_000,
      earlyPaymentDiscount: "néant",
    })
    .expect(204);
  await staff().put(`${ENTITIES}/${id}/invoice-prefix`).send({ prefix: "LFD" }).expect(204);
  return id;
}

/** Un payeur au compte, mandat actif, et un bon servi deux jours avant la clôture. */
async function payerWithOrder(entityId: string): Promise<string> {
  const company = await createCompany(ctx.prisma, { raisonSociale: "Groupe 1" });
  await addBillingAddress(ctx.prisma, company.id);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045", grantedTerms: ["monthly"] },
  });
  await staff().put(`/admin/companies/${company.id}/bank-account`).send(RIB).expect(204);
  await ctx.prisma.paymentMandate.create({
    data: {
      companyId: company.id,
      creditorId: entityId,
      reference: "RUM-HOLD-1",
      status: "active",
      acceptedAt: new Date(closesAt.getTime() - 60 * DAY_MS),
      scheme: "B2B",
      paymentType: "recurrent",
    },
  });
  const user = await createUser(ctx.prisma, { auth0Sub: "hold-1", email: "patron@groupe.test" });
  await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
  const servedAt = new Date(closesAt.getTime() - 2 * DAY_MS);
  const order = await placeServedOrder(ctx, {
    buyerUserId: user.id,
    companyId: company.id,
    servedAt,
  });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
  return company.id;
}

function send(entityId: string, intent = freshIntent()) {
  return staff()
    .post(SEND)
    .set(INTENT_KEY, intent)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() });
}

describe("Émettre, puis envoyer (§ 14) — émission automatique éteinte", () => {
  it("la facture est émise retenue ; « Envoyer aux clients » la fait partir une fois", async () => {
    const id = await entity();
    const payerId = await payerWithOrder(id);

    await staff()
      .post(MONTHLY)
      .send({ legalEntityId: id, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    await ctx.drain();

    const invoice = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    expect(invoiceMails()).toEqual([]);
    expect(
      await ctx.prisma.invoiceNoticeHold.findUniqueOrThrow({ where: { invoiceId: invoice.id } }),
    ).toMatchObject({ legalEntityId: id, periodClosesAt: closesAt, sentAt: null });
    const read = jsonBody<MonthlyInvoicesView>(
      await staff().get(MONTHLY).query({ legalEntityId: id }).expect(200),
    );
    const listed = [read, ...read.closures].flatMap((closure) => closure.invoices);
    expect(listed.find((row) => row.invoiceId === invoice.id)?.notice).toBe("held");

    await send(id).expect(204);
    await ctx.drain();

    expect(invoiceMails().map((mail) => mail.idempotencyKey ?? "")).toEqual([
      expect.stringMatching(new RegExp(`^invoice\\.notice:${invoice.id}:`, "u")),
    ]);
    const hold = await ctx.prisma.invoiceNoticeHold.findUniqueOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(hold.sendRequestedBy).not.toBeNull();
    expect(hold.sentAt).toEqual(clock.now());

    const refused = await send(id).expect(409);
    expect(JSON.stringify(refused.body)).toContain(
      "Aucune facture de cette clôture n'attend d'être envoyée.",
    );
    await ctx.drain();
    expect(invoiceMails()).toHaveLength(1);
  });

  it("sans clé d'intention la route refuse, et aucune retenue : 409 nommé", async () => {
    const id = await entity();

    await staff()
      .post(SEND)
      .send({ legalEntityId: id, periodClosesAt: closesAt.toISOString() })
      .expect(400);
    await send(id).expect(409);
  });
});

describe("Émettre, puis envoyer (§ 14) — émission automatique allumée pour l'entité", () => {
  it("la facture part à son émission, sans retenue, même émise au bouton", async () => {
    const id = await entity();
    const payerId = await payerWithOrder(id);
    await staff()
      .put(`${ENTITIES}/${id}/auto-invoicing`)
      .set(INTENT_KEY, freshIntent())
      .send({ enabled: true })
      .expect(204);

    await staff()
      .post(MONTHLY)
      .send({ legalEntityId: id, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    await ctx.drain();

    const invoice = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    expect(await ctx.prisma.invoiceNoticeHold.count()).toBe(0);
    expect(invoiceMails().map((mail) => mail.idempotencyKey ?? "")).toEqual([
      expect.stringMatching(new RegExp(`^invoice\\.notice:${invoice.id}:`, "u")),
    ]);
  });
});
