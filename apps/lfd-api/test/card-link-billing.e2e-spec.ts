/**
 * E2E de **la facture de période payée par lien** (plan
 * `documentation/comptabilite/facturation/plan-facture-payee-par-lien.md`,
 * lot I2) : un payeur au compte, hebdomadaire, à la carte par lien.
 *
 * Ce que seul le vrai serveur prouve :
 * - la carte par lien se refuse sur la fiche d'un payeur qui n'est pas au
 *   compte, et s'accepte au compte ; la fiche dit ce qui est permis ;
 * - la clôture émet la facture au moyen 48, sans mandat ni déjà payé, à
 *   l'échéance du virement, et ouvre SON lien dans la même transaction —
 *   une seule fois, clôture rejouée comprise ;
 * - payée par la page `/payer/…`, la facture est réglée, « Mes factures » le
 *   dit, et rien du payeur n'entre dans le lot de prélèvement, bien qu'il ait
 *   un mandat actif.
 *
 * ⚠️ Le segment « carte par lien depuis le début du mois » est écrit par
 * Prisma : la route date un changement d'un payeur qui a commandé à sa
 * PROCHAINE clôture, et les bons de la scène sont passés avant. Même dette
 * que `collection-means-invoices.e2e-spec.ts`. Le geste lui-même est éprouvé
 * par la route, sur un autre payeur. Aucune date absolue : le mois est le
 * précédent du jour du test.
 *
 * Frontières doublées : la signature des jetons, l'e-mail, le prestataire de
 * carte, la racine publique de l'origine.
 */
import { instantToLocal, weekdayOf, type PayerCollectionMeansView } from "@lfd/contracts";
import type { MyIssuedInvoicesView, PayLinkIntent } from "@lfd/shop-contracts";

import { nextClosureAfter } from "../src/lafoliecoffee/accounting/domain/services/billing-cycle.js";
import { invoicingMomentOf } from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { BillingRhythm } from "../src/lafoliecoffee/accounting/domain/value-objects/billing-rhythm.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { PayLinks } from "../src/payment/channels/requests/index.js";
import { FixedOrigins } from "../src/payment/link/application/__tests__/pay-link-doubles.js";
import { PayLinkOrigins } from "../src/payment/link/domain/ports/pay-link-origins.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardPaid, cardProvidersDouble } from "./card-payments.js";
import {
  DAY_MS,
  HOUR_MS,
  COLLECTION,
  invoicedPayer,
  recordingMailer,
  setUpEntity,
  stubAdminVerifier,
} from "./collection-returns-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany, handOver } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { placeServedOrder } from "./served-order.js";

const ROOT = "https://app.lfc.test";
const ENTITIES = "/admin/accounting/legal-entities";
const MONTHLY = "/admin/accounting/monthly-invoices";
const REASON = "Le client règle chaque facture par carte, à sa demande écrite";
/** Le propriétaire que `invoicedPayer` attache au payeur. */
const OWNER_SUB = "r5-owner";

const clock = new FixedClock(new Date());
const cards = cardProvidersDouble("pi_period");
let ctx: E2eContext;
let month: StatementMonth;
let closesAt: Date;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MAILER, value: recordingMailer },
      { token: Clock, value: clock },
      { token: CardProviders, value: cards },
      {
        token: PayLinkOrigins,
        value: new FixedOrigins([
          {
            name: "lafoliecoffee",
            label: "La Folie Coffee",
            providerApp: "la-folie-coffee",
            publicRoot: ROOT,
          },
        ]),
      },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  month = StatementMonth.containing(new Date(daysAgo(0))).previous();
  closesAt = month.cycle().closesAt;
  clock.set(new Date(invoicingMomentOf(closesAt).getTime() + 2 * 60 * 1000));
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.collectionFloor.create({ data: { id: true, floorAt: startsAt } });
  await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt: startsAt } });
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

/** Le payeur réglé par carte par lien depuis le début du mois (dette Prisma, voir l'en-tête). */
async function cardLinkSinceMonthStart(entityId: string, payerId: string): Promise<void> {
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.payerCollectionMeans.create({
    data: {
      id: `means_${payerId}`,
      legalEntityId: entityId,
      payerCompanyId: payerId,
      effectiveFrom: startsAt,
      means: "card_link",
      reason: REASON,
      createdAt: startsAt,
      createdByStaffId: "staff-e2e",
    },
  });
}

/**
 * L'hebdomadaire de l'entité, au jour de semaine de la clôture du mois, puis
 * le payeur passé à l'hebdomadaire à cette clôture — la mise en place de
 * `monthly-invoices.e2e-spec.ts` (R3, M2). Rend la clôture de sa semaine.
 */
async function weeklyFromMonthClosure(entityId: string, payerId: string): Promise<Date> {
  const startsAt = month.cycle().startsAt;
  const closingDay = instantToLocal(closesAt).day;
  const isoWeekday = weekdayOf(closingDay) === 0 ? 7 : weekdayOf(closingDay);
  clock.set(new Date(startsAt.getTime() - 8 * DAY_MS + HOUR_MS));
  await staff()
    .put(`${ENTITIES}/${entityId}/billing-modes/weekly`)
    .send({ days: [isoWeekday] })
    .expect(204);
  clock.set(new Date(startsAt.getTime() + HOUR_MS));
  await staff()
    .put(`${ENTITIES}/${entityId}/payers/${payerId}/billing-mode`)
    .send({ mode: "weekly" })
    .expect(204);
  return nextClosureAfter(closesAt, BillingRhythm.weekly(isoWeekday));
}

/** Un bon de la semaine, servi après la clôture du mois. */
async function orderOfTheWeek(payerId: string): Promise<void> {
  const owner = await ctx.prisma.user.findFirstOrThrow({ where: { auth0Sub: OWNER_SUB } });
  const servedAt = new Date(closesAt.getTime() + 2 * DAY_MS);
  const order = await placeServedOrder(ctx, {
    buyerUserId: owner.id,
    companyId: payerId,
    servedAt,
  });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
}

async function issueByHand(entityId: string, closure: Date): Promise<void> {
  await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closure.toISOString() })
    .expect(200);
  await ctx.drain();
}

/** Le jeton du lien vivant de la facture, relu par la porte des liens. */
async function tokenOf(invoiceId: string): Promise<string> {
  const url = await ctx.app.get(PayLinks).urlOf({ type: "invoice", id: invoiceId });
  expect(url).not.toBeNull();
  return (url ?? "").slice(`${ROOT}/payer/`.length);
}

async function payThroughPage(invoiceId: string, amountCents: number): Promise<void> {
  const token = await tokenOf(invoiceId);
  const before = cards.provider.issued.length;
  const intent = jsonBody<PayLinkIntent>(
    await ctx.http().post("/pay-links/intent").send({ token }).expect(200),
  );
  expect(intent.amountCents).toBe(amountCents);
  await cardPaid(ctx, cards.provider.issued[before] ?? "");
}

describe("la carte par lien, sur la fiche du payeur", () => {
  it("refusée hors du compte, avec le geste à faire d'abord ; la fiche ne la propose pas", async () => {
    const entityId = await setUpEntity(staff);
    const { id: payerId } = await createCompany(ctx.prisma, { raisonSociale: "Café Comptant" });

    const refused = await staff()
      .put(`${ENTITIES}/${entityId}/payers/${payerId}/collection-means`)
      .send({ means: "card_link", reason: REASON })
      .expect(409);

    expect(refused.body).toMatchObject({
      code: "accounting.collection_means.card_link_without_account_terms",
    });
    expect(JSON.stringify(refused.body)).toContain("Accordez d'abord le paiement au compte");
    expect(await ctx.prisma.payerCollectionMeans.count()).toBe(0);
    const view = jsonBody<PayerCollectionMeansView>(
      await staff().get(`${ENTITIES}/${entityId}/payers/${payerId}/collection-means`).expect(200),
    );
    expect(view).toMatchObject({ onAccount: false, allowedMeans: ["sepa_debit", "bank_transfer"] });
  });

  it("acceptée au compte, et la fiche la propose", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);

    await staff()
      .put(`${ENTITIES}/${entityId}/payers/${payerId}/collection-means`)
      .send({ means: "card_link", reason: REASON })
      .expect(204);

    const view = jsonBody<PayerCollectionMeansView>(
      await staff().get(`${ENTITIES}/${entityId}/payers/${payerId}/collection-means`).expect(200),
    );
    expect(view).toMatchObject({
      onAccount: true,
      allowedMeans: ["sepa_debit", "bank_transfer", "card_link"],
      scheduled: { means: "card_link" },
    });
  });
});

describe("la facture de la semaine d'un payeur à la carte par lien", () => {
  it("48, son lien ouvert une fois, payée par la page, réglée — et rien dans le lot", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await cardLinkSinceMonthStart(entityId, payerId);
    const week = await weeklyFromMonthClosure(entityId, payerId);
    await orderOfTheWeek(payerId);
    clock.set(new Date(invoicingMomentOf(week).getTime() + 2 * 60 * 1000));

    await issueByHand(entityId, closesAt);
    await issueByHand(entityId, week);
    // La clôture rejouée : rien de réémis, aucun second lien.
    await issueByHand(entityId, week);

    const invoices = await ctx.prisma.invoice.findMany({
      where: { payerCompanyId: payerId },
      orderBy: { rank: "asc" },
    });
    expect(invoices).toHaveLength(2);
    for (const invoice of invoices) {
      expect(invoice.paymentMeans).toEqual({ code: "48" });
      expect(invoice.dueOn).not.toBeNull();
      expect(
        await ctx.prisma.payLink.count({
          where: { subjectType: "invoice", subjectId: invoice.id, createdBy: "system" },
        }),
      ).toBe(1);
    }
    const [monthInvoice, weekInvoice] = invoices;
    if (monthInvoice === undefined || weekInvoice === undefined) {
      throw new Error("deux factures attendues");
    }

    await payThroughPage(weekInvoice.id, weekInvoice.totalTtcCents);

    expect(
      await ctx.prisma.invoiceCardSettlement.findUniqueOrThrow({
        where: { invoiceId: weekInvoice.id },
      }),
    ).toMatchObject({ amountCents: weekInvoice.totalTtcCents });
    const mine = jsonBody<MyIssuedInvoicesView>(
      await ctx.asSub(OWNER_SUB).get(`/companies/${payerId}/invoices`).expect(200),
    );
    const byNumber = new Map(mine.invoices.map((one) => [one.number, one]));
    expect(byNumber.get(weekInvoice.number)).toMatchObject({
      settlement: { status: "settled" },
      payByCardUrl: null,
    });
    expect(byNumber.get(monthInvoice.number)?.settlement?.status).toMatch(
      /^card_(expected|overdue)$/u,
    );
    expect(byNumber.get(monthInvoice.number)?.payByCardUrl).toMatch(
      /^https:\/\/app\.lfc\.test\/payer\//u,
    );

    // Le lot de prélèvement : le payeur a un mandat actif, mais rien de lui n'y entre.
    clock.set(new Date(week.getTime() + 2 * HOUR_MS));
    await staff()
      .post(`${COLLECTION}/batches`)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(409);
    expect(await ctx.prisma.collectionBatchLine.count()).toBe(0);
    expect(await ctx.prisma.orderCollection.count()).toBe(0);
  });
});
