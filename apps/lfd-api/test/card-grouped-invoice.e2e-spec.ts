/**
 * E2E de **la facture regroupée d'un pro qui paie par carte** (plan
 * `documentation/comptabilite/facturation/plan-facture-carte-regroupee.md`,
 * lots G2 et G3 : § 3.3, § 3.4, § 8.1 à § 8.4).
 *
 * Ce que seul le vrai serveur prouve : les réveils de la facture carte
 * (encaissement, retrait, solde) tombent sur « regroupée » et n'émettent
 * rien ; l'émission de la période, à la clôture du payeur, écrit UNE facture
 * 380 acquittée pour ses commandes carte, son issue dans
 * `card_grouped_invoice_outcome`, et rien de prélevable ; une semaine à
 * cheval sur deux mois fait deux factures ; une commande soldée après
 * l'émission reçoit sa facture seule ; un payeur sans réglage n'y voit rien
 * changer. La TVA du total qui s'écarte d'un centime de celle des commandes
 * devient l'arrondi (BT-114, § 8.12) ; un remboursement après l'émission
 * devient un avoir plafonné à la part de sa commande (§ 8.2).
 *
 * Les commandes passent par le vrai chemin (`placeOrder`), l'encaissement
 * par le vrai webhook, le retrait par la vraie commande du bus. Aucune date
 * absolue : le mois est le PRÉCÉDENT du jour du test, et l'horloge FIXE est
 * posée relativement à lui.
 */
import { CommandBus } from "@nestjs/cqrs";
import { instantToLocal, type IssuedInvoiceView, type IssuedInvoicesView } from "@lfd/contracts";

import { billableOrderWhere } from "../src/lafoliecoffee/accounting/infrastructure/billable-order-criterion.js";
import { nextClosureAfter } from "../src/lafoliecoffee/accounting/domain/services/billing-cycle.js";
import {
  invoicingMomentOf,
  invoicePeriodOf,
  periodLabelOf,
} from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { BillingRhythm } from "../src/lafoliecoffee/accounting/domain/value-objects/billing-rhythm.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { invoicesOfRecords } from "../src/invoicing/channels/readings/index.js";
import { InvoiceById } from "../src/invoicing/channels/readings/invoice-by-id.js";
import {
  facturXArithmeticViolations,
  renderFacturXml,
} from "../src/invoicing/channels/documents/index.js";
import { schematronFailures } from "../src/lafoliecoffee/accounting/domain/services/__tests__/en16931-schematron.js";
import { cardPaid, recordCardEvent } from "./card-payments.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { cardGatewayDouble, pickupSite, placeOrder } from "./order-factory.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const STAFF = "staff-e2e";
const ENTITIES = "/admin/accounting/legal-entities";
const MONTHLY = "/admin/accounting/monthly-invoices";
/** 200 c × 5,5 % = 11 c pile : la TVA d'une commande et celle du total tombent juste. */
const LINES = [{ sku: "VIE-001-1", quantity: 10 }] as const;
/**
 * 2 × 2,20 € = 4,40 € HT × 5,5 % = 24,2 c → 24 c par commande ; trois font
 * 13,20 € HT, dont la TVA (72,6 c) s'arrondit à 73 c : un centime de plus que
 * ce que les trois cartes ont payé — l'arrondi est de −1 c.
 */
const ROUNDING_LINES = [{ sku: "VIE-002-1", quantity: 2 }] as const;

type OrderLines = typeof LINES | typeof ROUNDING_LINES;

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: STAFF, scopes: [] }),
};
const recordingMailer = {
  enabled: true,
  send: (): Promise<{ providerId: null }> => Promise.resolve({ providerId: null }),
};

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let seq = 0;
/** Le 1er du mois PRÉCÉDENT le jour du test, minuit à Paris. */
let monthStart: Date;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cardGatewayDouble("pi_grouped") },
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
  seq = 0;
  monthStart = StatementMonth.containing(new Date(daysAgo(0)))
    .previous()
    .cycle().startsAt;
  clock.set(new Date(monthStart.getTime() - 20 * DAY_MS));
  const floorAt = new Date(monthStart.getTime() - 40 * DAY_MS);
  await ctx.prisma.collectionFloor.create({ data: { id: true, floorAt } });
  await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt } });
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub(STAFF);
}

/** Les faits durables en chaîne (paiement, retrait, solde → facture) : quelques passes du relais. */
async function settle(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < 4; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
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
    .send({
      iban: "FR1420041010050500013M02606",
      bic: "BNPAFRPP",
      holder: "La Folie Douce",
      line1: "12 rue du Fournil",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    })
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

interface Payer {
  readonly companyId: string;
  readonly ownerId: string;
  readonly ownerSub: string;
}

/** Un pro sans compte : il paie par carte. */
async function payer(): Promise<Payer> {
  seq += 1;
  const company = await createCompany(ctx.prisma, { raisonSociale: `Bistrot ${String(seq)}` });
  await addBillingAddress(ctx.prisma, company.id);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045" },
  });
  const ownerSub = `grouped-owner-${String(seq)}`;
  const owner = await createUser(ctx.prisma, { auth0Sub: ownerSub });
  await attachTo(ctx.prisma, owner.id, company.id, CustomerRole.owner);
  return { companyId: company.id, ownerId: owner.id, ownerSub };
}

/** Hebdomadaire, puis regroupé — tous deux immédiats : il n'a jamais commandé. */
async function weeklyGrouped(entityId: string, companyId: string): Promise<void> {
  await staff()
    .put(`${ENTITIES}/${entityId}/payers/${companyId}/billing-mode`)
    .set(INTENT_KEY, freshIntent())
    .send({ mode: "weekly" })
    .expect(204);
  await staff()
    .put(`${ENTITIES}/${entityId}/payers/${companyId}/card-invoicing`)
    .set(INTENT_KEY, freshIntent())
    .send({ grouping: "per_period", reason: "Le client veut une facture par semaine" })
    .expect(204);
}

interface Served {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly totalCents: number;
  /** L'intention de paiement, par laquelle le prestataire annonce un remboursement. */
  readonly intent: string;
}

/**
 * Une commande carte servie à `servedAt` : passée trois jours avant, payée
 * la veille, retirée ce jour-là — l'horloge suit, puis revient.
 */
async function servedByCard(
  who: Payer,
  servedAt: Date,
  lines: OrderLines = LINES,
): Promise<Served> {
  const back = clock.now();
  const served = await paidByCard(who, servedAt, lines);
  clock.set(new Date(servedAt.getTime() + HOUR_MS));
  await handOverAt(served.orderNumber, servedAt);
  clock.set(back);
  return served;
}

/** Passée trois jours avant `servedAt`, payée la veille ; pas encore retirée. */
async function paidByCard(who: Payer, servedAt: Date, lines: OrderLines = LINES): Promise<Served> {
  const back = clock.now();
  clock.set(new Date(servedAt.getTime() - 3 * DAY_MS));
  const order = await placeOrder(ctx, {
    buyerUserId: who.ownerId,
    companyId: who.companyId,
    settlement: "card",
    placedAt: clock.now(),
    forDay: instantToLocal(servedAt).day,
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines,
  });
  clock.set(new Date(servedAt.getTime() - DAY_MS));
  await cardPaid(ctx, order.paymentIntentId ?? "");
  await settle();
  clock.set(back);
  const { totalCents } = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { totalCents: true },
  });
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    totalCents,
    intent: order.paymentIntentId ?? "",
  };
}

async function handOverAt(orderNumber: string, at: Date): Promise<void> {
  await ctx.app
    .get(CommandBus)
    .execute(new MarkOrderFulfilledCommand(orderNumber, STAFF, at, "manual"));
  await settle();
}

/** L'émission de la période, au bouton, la veille de la clôture à 23h57. */
async function issueAt(entityId: string, closesAt: Date): Promise<void> {
  clock.set(new Date(invoicingMomentOf(closesAt).getTime() + 2 * 60 * 1000));
  await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  await settle();
}

function invoicesOf(orderIds: readonly string[]) {
  return ctx.prisma.invoice.findMany({
    where: { type: "380", orders: { some: { orderId: { in: [...orderIds] } } } },
    include: { orders: { orderBy: { position: "asc" } } },
    orderBy: [{ year: "asc" }, { rank: "asc" }],
  });
}

/** Le lundi qui suit `instant`, minuit à Paris — une clôture hebdomadaire par défaut. */
function mondayAfter(instant: Date): Date {
  return nextClosureAfter(instant, BillingRhythm.weekly(1));
}

describe("la facture regroupée d'un payeur hebdomadaire qui paie par carte", () => {
  it("trois commandes dans la semaine : aucune facture par commande, UNE facture à la clôture, 0 € dû", async () => {
    const id = await entity();
    const who = await payer();
    await weeklyGrouped(id, who.companyId);
    const weekStart = mondayAfter(new Date(monthStart.getTime() + DAY_MS));
    const weekEnd = mondayAfter(weekStart);
    const orders: Served[] = [];
    for (const offset of [1, 2, 3]) {
      orders.push(
        await servedByCard(who, new Date(weekStart.getTime() + offset * DAY_MS + 10 * HOUR_MS)),
      );
    }
    const ids = orders.map((order) => order.orderId);

    expect(await invoicesOf(ids)).toEqual([]);
    const retried = await staff()
      .post(`/admin/accounting/card-invoices/${ids[0] ?? ""}/retry`)
      .set(INTENT_KEY, freshIntent())
      .expect(200);
    const view = jsonBody<{ outcome: string; message: string }>(retried);
    expect(view.outcome).toBe("grouped");
    expect(view.message).toMatch(/^Facture regroupée à la clôture du /u);

    await issueAt(id, weekEnd);

    const [invoice, ...others] = await invoicesOf(ids);
    expect(others).toEqual([]);
    const total = orders.reduce((sum, order) => sum + order.totalCents, 0);
    expect(invoice).toMatchObject({
      payerCompanyId: who.companyId,
      totalTtcCents: total,
      prepaidCents: total,
      paymentMeans: { code: "48" },
    });
    expect(invoice?.orders.map((line) => line.orderId).sort()).toEqual([...ids].sort());
    expect(
      await ctx.prisma.cardGroupedInvoiceOutcome.findMany({
        select: { outcome: true, invoiceId: true, periodClosesAt: true },
      }),
    ).toEqual([{ outcome: "issued", invoiceId: invoice?.id, periodClosesAt: weekEnd }]);
    // La facture porte la SEMAINE de son payeur, premier et dernier jour inclus.
    expect(
      [invoice?.billingPeriodStart, invoice?.billingPeriodEnd].map((at) =>
        at?.toISOString().slice(0, 10),
      ),
    ).toEqual(Object.values(invoicePeriodOf({ startsAt: weekStart, closesAt: weekEnd })));
    // Rien de prélevable : l'assiette du lot ne voit aucune commande carte.
    expect(
      await ctx.prisma.order.count({
        where: { id: { in: ids }, ...billableOrderWhere(weekStart, weekEnd) },
      }),
    ).toBe(0);
    expect(await ctx.prisma.cardInvoiceOutcome.count()).toBe(0);

    // Rejouée : rien de plus.
    await issueAt(id, weekEnd);
    expect(await invoicesOf(ids)).toHaveLength(1);
  });

  it("« Mes factures » et la facture ouverte disent la SEMAINE du payeur (§ 8.3)", async () => {
    const id = await entity();
    const who = await payer();
    await weeklyGrouped(id, who.companyId);
    const weekStart = mondayAfter(new Date(monthStart.getTime() + DAY_MS));
    const weekEnd = mondayAfter(weekStart);
    await servedByCard(who, new Date(weekStart.getTime() + DAY_MS + 10 * HOUR_MS));
    await issueAt(id, weekEnd);
    const week = { startsAt: weekStart, closesAt: weekEnd };
    const base = `/companies/${who.companyId}/invoices`;

    const [mine, ...others] = jsonBody<IssuedInvoicesView>(
      await ctx.asSub(who.ownerSub).get(base).expect(200),
    ).invoices;
    const opened = jsonBody<IssuedInvoiceView>(
      await ctx
        .asSub(who.ownerSub)
        .get(`${base}/${mine?.invoiceId ?? ""}`)
        .expect(200),
    );

    expect(others).toEqual([]);
    const period = {
      periodLabel: periodLabelOf(week),
      periodClosesAt: weekEnd.toISOString(),
    };
    expect(mine).toMatchObject(period);
    expect(opened).toMatchObject(period);
  });

  it("une commande soldée après l'émission : sa facture seule, au solde", async () => {
    const id = await entity();
    const who = await payer();
    await weeklyGrouped(id, who.companyId);
    const weekStart = mondayAfter(new Date(monthStart.getTime() + DAY_MS));
    const weekEnd = mondayAfter(weekStart);
    const first = await servedByCard(who, new Date(weekStart.getTime() + DAY_MS + 10 * HOUR_MS));
    const lateDay = new Date(weekStart.getTime() + 2 * DAY_MS + 10 * HOUR_MS);
    const late = await paidByCard(who, lateDay);
    await issueAt(id, weekEnd);

    // Sa remise est constatée après l'émission, au jour où elle a eu lieu.
    clock.set(new Date(clock.now().getTime() + HOUR_MS));
    await handOverAt(late.orderNumber, lateDay);

    const [grouped] = await invoicesOf([first.orderId]);
    const [alone, ...others] = await invoicesOf([late.orderId]);
    expect(others).toEqual([]);
    expect(alone?.id).not.toBe(grouped?.id);
    expect(alone?.orders.map((line) => line.orderId)).toEqual([late.orderId]);
    expect(alone).toMatchObject({
      totalTtcCents: late.totalCents,
      prepaidCents: late.totalCents,
      // La facture d'une commande seule n'a pas de période.
      billingPeriodStart: null,
      billingPeriodEnd: null,
    });
  });

  it("une semaine à cheval sur deux mois : deux factures, une par mois", async () => {
    const id = await entity();
    const who = await payer();
    await weeklyGrouped(id, who.companyId);
    const before = await servedByCard(who, new Date(monthStart.getTime() - DAY_MS + 10 * HOUR_MS));
    const after = await servedByCard(who, new Date(monthStart.getTime() + 10 * HOUR_MS));
    const nextMonday = mondayAfter(monthStart);

    await issueAt(id, monthStart);
    await issueAt(id, nextMonday);

    const invoices = await invoicesOf([before.orderId, after.orderId]);
    expect(invoices.map((invoice) => invoice.orders.map((line) => line.orderId))).toEqual([
      [before.orderId],
      [after.orderId],
    ]);
    expect(
      (
        await ctx.prisma.cardGroupedInvoiceOutcome.findMany({
          orderBy: { periodClosesAt: "asc" },
          select: { outcome: true, periodClosesAt: true },
        })
      ).map((row) => [row.outcome, row.periodClosesAt]),
    ).toEqual([
      ["issued", monthStart],
      ["issued", nextMonday],
    ]);
  });

  it("un payeur sans réglage : sa facture par commande, au retrait, comme avant", async () => {
    const id = await entity();
    const who = await payer();
    await staff()
      .put(`${ENTITIES}/${id}/payers/${who.companyId}/billing-mode`)
      .set(INTENT_KEY, freshIntent())
      .send({ mode: "weekly" })
      .expect(204);
    const weekStart = mondayAfter(new Date(monthStart.getTime() + DAY_MS));
    const served = await servedByCard(who, new Date(weekStart.getTime() + DAY_MS + 10 * HOUR_MS));

    const [invoice] = await invoicesOf([served.orderId]);
    expect(invoice).toMatchObject({
      totalTtcCents: served.totalCents,
      prepaidCents: served.totalCents,
    });

    await issueAt(id, mondayAfter(weekStart));
    expect(await invoicesOf([served.orderId])).toHaveLength(1);
    expect(await ctx.prisma.cardGroupedInvoiceOutcome.count()).toBe(0);
  });
});

/** Trois commandes servies dans la semaine, puis l'émission de la période. */
async function groupedWeek(lines: OrderLines): Promise<{
  readonly orders: readonly Served[];
  readonly invoiceId: string;
}> {
  const id = await entity();
  const who = await payer();
  await weeklyGrouped(id, who.companyId);
  const weekStart = mondayAfter(new Date(monthStart.getTime() + DAY_MS));
  const orders: Served[] = [];
  for (const offset of [1, 2, 3]) {
    orders.push(
      await servedByCard(
        who,
        new Date(weekStart.getTime() + offset * DAY_MS + 10 * HOUR_MS),
        lines,
      ),
    );
  }
  await issueAt(id, mondayAfter(weekStart));
  const [invoice] = await invoicesOf(orders.map((order) => order.orderId));
  if (invoice === undefined) {
    throw new TypeError("La facture regroupée de la semaine doit être émise.");
  }
  return { orders, invoiceId: invoice.id };
}

/** Le Factur-X de la pièce, rendu depuis ce que le canal de la facture en relit. */
async function facturXOf(invoiceId: string): Promise<string> {
  const [invoice] = await invoicesOfRecords(await ctx.app.get(InvoiceById).byIds([invoiceId]));
  if (invoice === undefined) {
    throw new TypeError(`La pièce ${invoiceId} doit se relire.`);
  }
  return renderFacturXml(invoice);
}

describe("l'arrondi de la facture regroupée (BT-114, § 8.12)", () => {
  it("3 × 4,40 € HT à 5,5 % : émise, arrondi −1 c, 0 € dû, Factur-X valide", async () => {
    const { orders, invoiceId } = await groupedWeek(ROUNDING_LINES);
    const paid = orders.reduce((sum, order) => sum + order.totalCents, 0);

    const invoice = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(orders.map((order) => order.totalCents)).toEqual([464, 464, 464]);
    expect(invoice).toMatchObject({
      totalHtCents: 1_320,
      totalVatCents: 73,
      totalTtcCents: paid + 1,
      roundingCents: -1,
      prepaidCents: paid,
    });
    expect(invoice.totalTtcCents + invoice.roundingCents - (invoice.prepaidCents ?? 0)).toBe(0);
    expect(
      await ctx.prisma.cardGroupedInvoiceOutcome.findMany({ select: { outcome: true } }),
    ).toEqual([{ outcome: "issued" }]);
    const xml = await facturXOf(invoiceId);
    expect(xml).toContain("<ram:RoundingAmount>-0.01</ram:RoundingAmount>");
    expect(xml).toContain("<ram:DuePayableAmount>0.00</ram:DuePayableAmount>");
    expect(facturXArithmeticViolations(xml)).toEqual([]);
    expect(schematronFailures(xml)).toEqual([]);
  });
});

/** Un remboursement réussi, annoncé par le vrai webhook du prestataire. */
async function refund(order: Served, refundId: string, amountCents: number): Promise<void> {
  await recordCardEvent(ctx, (eventId) => ({
    kind: "refund",
    eventId,
    eventType: "refund.updated",
    providerRef: order.intent,
    refundId,
    amountCents,
    currency: "eur",
    status: "succeeded",
    createdAt: clock.now(),
  }));
  await settle();
}

/** Les avoirs de la facture regroupée, avec la commande que chacun cite. */
async function creditNotesOf(invoiceId: string) {
  return ctx.prisma.invoice.findMany({
    where: { type: "381", correctsInvoiceId: invoiceId },
    include: { orders: { select: { orderId: true } } },
    orderBy: [{ year: "asc" }, { rank: "asc" }],
  });
}

describe("le remboursement d'une commande après sa facture regroupée (§ 8.2)", () => {
  it("un remboursement partiel : un avoir de son montant, qui ne cite que sa commande", async () => {
    const { orders, invoiceId } = await groupedWeek(LINES);
    const [, second] = orders;
    if (second === undefined) {
      throw new TypeError("trois commandes attendues");
    }

    await refund(second, "re_grouped_partial", 300);

    const notes = await creditNotesOf(invoiceId);
    expect(notes.map((note) => [note.totalTtcCents, note.orders.map((o) => o.orderId)])).toEqual([
      [300, [second.orderId]],
    ]);
  });

  it("le remboursement total d'une commande, en deux fois : ses avoirs font sa part exacte, base et TVA", async () => {
    const { orders, invoiceId } = await groupedWeek(LINES);
    const [first] = orders;
    if (first === undefined) {
      throw new TypeError("trois commandes attendues");
    }

    await refund(first, "re_grouped_partial", 500);
    await refund(first, "re_grouped_rest", first.totalCents - 500);

    const notes = await creditNotesOf(invoiceId);
    expect(notes.map((note) => note.totalTtcCents)).toEqual([500, first.totalCents - 500]);
    expect(notes.reduce((sum, note) => sum + note.totalHtCents, 0)).toBe(2_000);
    expect(notes.reduce((sum, note) => sum + note.totalVatCents, 0)).toBe(110);
    expect(notes.every((note) => note.orders.every((o) => o.orderId === first.orderId))).toBe(true);
    // Les deux autres commandes gardent toute leur part : rien d'autre n'est crédité.
    expect(await ctx.prisma.invoice.count({ where: { type: "381" } })).toBe(2);
  });
});
