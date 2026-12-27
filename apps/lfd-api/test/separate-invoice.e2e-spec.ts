/**
 * E2E — **facturer une commande à part** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`).
 *
 * Ce que seul le vrai serveur prouve : la clé élargie de
 * `invoice_monthly_outcome`, les marques écrites avec la commande et relues par
 * l'émission, les verrous et la famille d'une commande lus en SQL, la ligne de
 * prélèvement qui réunit deux factures, et l'unique devis d'un payeur public.
 *
 * Mandats, retraits et fiche Chorus : écrits par Prisma, même dette que
 * `collection-returns-scene.ts`. Aucune date absolue : le mois est le précédent
 * du jour du test, l'horloge est celle de la scène.
 */
import type {
  ClosureInvoicesTableView,
  InvoiceDossierView,
  MonthlyInvoiceReportView,
  MonthlyInvoicesView,
} from "@lfd/backoffice-contracts";
import type { AdminPlacedOrderResponse, CustomerOrderView } from "@lfd/contracts";
import type { MyIssuedInvoicesView } from "@lfd/shop-contracts";
import { INVOICE_SEPARATION_ERRORS, type InvoiceSeparationView } from "@lfd/backoffice-contracts";

import { invoicingMomentOf } from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { transferSinceMonthStart } from "./bank-transfer-scene.js";
import {
  backorderDecor,
  convertBackorder,
  conversionBody,
  openBackorder,
  pickupAt,
  placeOrigin,
  SKU,
} from "./backorder-conversion-scene.js";
import {
  clock,
  closesAt,
  ctx,
  DAY_MS,
  depositedLine,
  HOUR_MS,
  invoicedPayer,
  nextClosesAt,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { approve, CROISSANT, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import { proposeSupplement } from "./delivered-supplement-scene.js";
import { E2E_STAFF_ID, jsonBody, serviceDay } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser, handOver } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { placeServedOrder, type ServedOrder } from "./served-order.js";
import { PAIN_AU_CHOCOLAT, proposeSubstitution } from "./substitution-scene.js";

useCollectionReturnScene();

const MONTHLY = "/admin/accounting/monthly-invoices";
const MINUTE_MS = 60 * 1000;

/** Un bon de plus du payeur de la scène, servi `daysBefore` jours avant `closure`. */
async function served(companyId: string, daysBefore: number, closure = closesAt) {
  const { userId } = await ctx.prisma.membership.findFirstOrThrow({ where: { companyId } });
  const servedAt = new Date(closure.getTime() - daysBefore * DAY_MS);
  const order = await placeServedOrder(ctx, { buyerUserId: userId, companyId, servedAt });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
  return order;
}

const put = (orderId: string, separate: boolean) =>
  staff().put(`/admin/orders/${orderId}/invoice-separation`).send({ separate });

async function card(orderId: string): Promise<InvoiceSeparationView> {
  return jsonBody<InvoiceSeparationView>(
    await staff().get(`/admin/orders/${orderId}/invoice-separation`).expect(200),
  );
}

async function issue(entityId: string, closure = closesAt): Promise<MonthlyInvoiceReportView> {
  return jsonBody<MonthlyInvoiceReportView>(
    await staff()
      .post(MONTHLY)
      .send({ legalEntityId: entityId, periodClosesAt: closure.toISOString() })
      .expect(200),
  );
}

async function table(entityId: string, closure = closesAt): Promise<ClosureInvoicesTableView> {
  return jsonBody<ClosureInvoicesTableView>(
    await staff()
      .get(
        `/admin/accounting/collection-procedure/invoices-table?legalEntityId=${entityId}&periodClosesAt=${closure.toISOString()}`,
      )
      .expect(200),
  );
}

/** Les commandes de chaque facture émise, par son numéro. */
async function invoicedOrders(): Promise<readonly (readonly string[])[]> {
  const invoices = await ctx.prisma.invoice.findMany({ orderBy: { number: "asc" } });
  return Promise.all(
    invoices.map(async (invoice) =>
      (await ctx.prisma.invoiceOrder.findMany({ where: { invoiceId: invoice.id } }))
        .map((line) => line.orderId)
        .sort(),
    ),
  );
}

async function markOf(orderId: string): Promise<string | null> {
  const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return row.separateInvoiceOrderId;
}

const named = (order: Pick<ServedOrder, "id" | "orderNumber">) => ({
  orderId: order.id,
  orderNumber: order.orderNumber,
});

async function firstOrderOf(companyId: string): Promise<ServedOrder> {
  const row = await ctx.prisma.order.findFirstOrThrow({ where: { companyId } });
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    paymentIntentId: null,
    totalCents: row.totalCents,
  };
}

/** Celui qui a passé la commande, dans son espace client. */
async function customerOf(orderId: string) {
  const { placedBy } = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { placedBy: { select: { auth0Sub: true } } },
  });
  return ctx.asSub(placedBy.auth0Sub ?? "");
}

/** La mention de la facture à part, sur la fiche du client. */
async function mentionOf(orderId: string): Promise<CustomerOrderView["separateInvoice"]> {
  const customer = await customerOf(orderId);
  return jsonBody<CustomerOrderView>(await customer.get(`/orders/${orderId}`).expect(200))
    .separateInvoice;
}

/** La même mention dans « Mes commandes » de la société, par commande. */
async function listedMentions(companyId: string, anyOrderId: string) {
  const customer = await customerOf(anyOrderId);
  const orders = jsonBody<readonly CustomerOrderView[]>(
    await customer.get(`/companies/${companyId}/orders`).expect(200),
  );
  return new Map(orders.map((order) => [order.id, order.separateInvoice]));
}

function toNextClosure(): void {
  clock.set(new Date(invoicingMomentOf(nextClosesAt).getTime() + 2 * MINUTE_MS));
}

describe("à la clôture", () => {
  it("une marquée et deux ordinaires : deux factures, puis UNE ligne de prélèvement de leur somme", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const [first, second, marked] = [
      await firstOrderOf(companyId),
      await served(companyId, 3),
      await served(companyId, 4),
    ];
    await put(marked.id, true).expect(204);

    expect(await card(marked.id)).toMatchObject({
      concerned: true,
      separateOrder: named(marked),
      refusal: null,
      expectedPeriodLabel: expect.stringMatching(/^du 1er au /u) as unknown,
      invoiceNumber: null,
    });
    const upcoming = (await table(entityId)).rows;
    expect(new Set(upcoming.map((row) => row.key)).size).toBe(2);
    expect(upcoming.map((row) => row.separateOrder)).toEqual(
      expect.arrayContaining([undefined, named(marked)]),
    );

    const dossierOf = async () =>
      jsonBody<InvoiceDossierView>(
        await staff()
          .get(
            `/admin/accounting/invoice-dossiers/companies/${companyId}?periodClosesAt=${closesAt.toISOString()}`,
          )
          .expect(200),
      );
    const upcomingBills = (await dossierOf()).invoices ?? [];
    expect(upcomingBills.map((bill) => [bill.number, bill.separateOrder])).toEqual([
      [null, undefined],
      [null, named(marked)],
    ]);

    // Émet, prépare le lot du 1er et le dépose.
    await depositedLine(entityId);

    expect([...(await invoicedOrders())].sort((a, b) => a.length - b.length)).toEqual([
      [marked.id],
      [first.id, second.id].sort(),
    ]);
    const lines = await ctx.prisma.collectionBatchLine.findMany();
    const invoices = await ctx.prisma.invoice.findMany();
    // Le dossier du comptable : les mêmes factures, au même total que les pièces.
    const issuedBills = (await dossierOf()).invoices ?? [];
    expect(issuedBills.map((bill) => [bill.separateOrder, bill.orderReferences.length])).toEqual([
      [undefined, 2],
      [named(marked), 1],
    ]);
    const totals = new Map(invoices.map((invoice) => [invoice.number, invoice.totalTtcCents]));
    expect(issuedBills.map((bill) => bill.invoice.totalCents)).toEqual(
      issuedBills.map((bill) => totals.get(bill.number ?? "")),
    );
    expect(upcomingBills.map((bill) => bill.invoice.totalCents)).toEqual(
      issuedBills.map((bill) => bill.invoice.totalCents),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]?.amountCents).toBe(
      invoices.reduce((sum, invoice) => sum + invoice.totalTtcCents, 0),
    );

    const view = jsonBody<MonthlyInvoicesView>(
      await staff().get(`${MONTHLY}?legalEntityId=${entityId}`).expect(200),
    );
    expect(view.invoices.map((invoice) => invoice.separateOrder)).toEqual(
      expect.arrayContaining([undefined, named(marked)]),
    );
    expect((await table(entityId)).rows.map((row) => [row.status, row.separateOrder])).toEqual(
      expect.arrayContaining([
        ["issued", undefined],
        ["issued", named(marked)],
      ]),
    );
    const invoicedCard = await card(marked.id);
    expect(invoicedCard.expectedPeriodLabel).toBeNull();
    expect(invoicedCard.invoiceNumber).toMatch(/^FA-LFD-/u);
    const refused = await put(marked.id, false).expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(INVOICE_SEPARATION_ERRORS.alreadyEngaged);
  });

  it("rejouée, rien de plus ; marquée tardive, elle part à la clôture suivante, comme annoncé", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const marked = await served(companyId, 3);
    await put(marked.id, true).expect(204);

    const report = await issue(entityId);
    expect(report.issued.map((issued) => issued.separateOrder)).toEqual(
      expect.arrayContaining([undefined, named(marked)]),
    );
    expect(await issue(entityId)).toMatchObject({ issued: [], blocked: [] });
    expect(await ctx.prisma.invoice.count()).toBe(2);

    const late = await served(companyId, 2);
    await put(late.id, true).expect(204);
    const announced = (await card(late.id)).expectedPeriodLabel;
    expect((await issue(entityId)).issued).toEqual([]);

    toNextClosure();
    const next = await issue(entityId, nextClosesAt);

    expect(next.issued).toEqual([expect.objectContaining({ separateOrder: named(late) })]);
    expect(next.periodLabel).toBe(announced);
  });

  it("refus rangé puis marque retirée : le refus à part ne s'affiche plus", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const marked = await firstOrderOf(companyId);
    await put(marked.id, true).expect(204);
    await ctx.prisma.company.update({ where: { id: companyId }, data: { siren: "" } });
    expect((await issue(entityId)).blocked).toEqual([
      expect.objectContaining({ separateOrder: named(marked) }),
    ]);
    const signaled = async () =>
      jsonBody<MonthlyInvoicesView>(
        await staff().get(`${MONTHLY}?legalEntityId=${entityId}`).expect(200),
      ).signaled;
    expect(await signaled()).toEqual([expect.objectContaining({ separateOrder: named(marked) })]);

    await put(marked.id, false).expect(204);

    expect(await signaled()).toEqual([]);
    expect((await table(entityId)).rows).toEqual([]);
  });
});

describe("la famille d'une commande", () => {
  it("un complément prend la facture de son origine, la suit, et renvoie à elle", async () => {
    clock.set(new Date());
    const entityId = await setUpEntity(staff);
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });
    const companyId = row.companyId ?? "";
    await addBillingAddress(ctx.prisma, companyId);
    await ctx.prisma.company.update({
      where: { id: companyId },
      data: { vatNumber: "FR40303265045" },
    });
    await put(origin.id, true).expect(204);

    const { proposalId } = await proposeSupplement(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);
    const approval = await approve(ctx, approver.agent, proposalId);
    const supplementId = String(approval.result["supplementOrderId"]);

    expect(await markOf(supplementId)).toBe(origin.id);
    const refused = jsonBody<{ code: string; message: string }>(
      await put(supplementId, false).expect(409),
    );
    expect(refused.code).toBe(INVOICE_SEPARATION_ERRORS.followsOrigin);
    expect(refused.message).toContain(origin.orderNumber);
    const mention = { orderNumber: origin.orderNumber };
    expect([await mentionOf(origin.id), await mentionOf(supplementId)]).toEqual([mention, mention]);
    const listed = await listedMentions(companyId, origin.id);
    expect([listed.get(origin.id), listed.get(supplementId)]).toEqual([mention, mention]);

    await put(origin.id, false).expect(204);
    expect([await markOf(origin.id), await markOf(supplementId)]).toEqual([null, null]);
    await put(origin.id, true).expect(204);
    expect([await markOf(origin.id), await markOf(supplementId)]).toEqual([origin.id, origin.id]);

    // Remise aujourd'hui : la clôture du mois en cours la prend.
    const closure = StatementMonth.containing(new Date()).cycle().closesAt;
    clock.set(new Date(invoicingMomentOf(closure).getTime() + 2 * MINUTE_MS));
    expect((await issue(entityId, closure)).blocked).toEqual([]);

    expect(await invoicedOrders()).toEqual([[origin.id, supplementId].sort()]);
  });

  it("un remplacement « au prix d'origine » d'une commande à part garde TVA et TTC au centime", async () => {
    clock.set(new Date());
    const entityId = await setUpEntity(staff);
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });
    const companyId = row.companyId ?? "";
    await addBillingAddress(ctx.prisma, companyId);
    await ctx.prisma.company.update({
      where: { id: companyId },
      data: { vatNumber: "FR40303265045" },
    });
    await put(origin.id, true).expect(204);
    const closure = StatementMonth.containing(new Date()).cycle().closesAt;
    const amountsOf = async () =>
      (await table(entityId, closure)).rows.map(({ htCents, vatCents, ttcCents }) => ({
        htCents,
        vatCents,
        ttcCents,
      }));
    const before = await amountsOf();
    expect(before).toHaveLength(1);

    const { proposalId } = await proposeSubstitution(author.agent, origin.id, {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
      pricing: "as_ordered",
    });
    const approval = await approve(ctx, approver.agent, proposalId);

    expect(await markOf(String(approval.result["supplementOrderId"]))).toBe(origin.id);
    clock.set(new Date(invoicingMomentOf(closure).getTime() + 2 * MINUTE_MS));
    expect((await issue(entityId, closure)).blocked).toEqual([]);
    expect(await amountsOf()).toEqual(before);
  });

  it("un reliquat transformé reprend la marque, et se rend seul par sa fiche", async () => {
    clock.set(new Date());
    const decor = await backorderDecor(ctx);
    const originId = await placeOrigin(ctx, decor, serviceDay(3), [{ sku: SKU, quantity: 4 }]);
    await put(originId, true).expect(204);
    const backorderId = await openBackorder(ctx, decor, originId, [
      { quantity: 2, saleUnit: "piece" },
    ]);

    const converted = await convertBackorder(
      ctx,
      backorderId,
      conversionBody(decor, serviceDay(5)),
    );

    expect(await markOf(converted.id)).toBe(originId);
    expect((await card(converted.id)).separateOrder?.orderId).toBe(originId);
    const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: originId } });
    expect(await mentionOf(converted.id)).toEqual({ orderNumber });
    await put(originId, false).expect(204);
    expect(await markOf(converted.id)).toBeNull();
    await put(converted.id, true).expect(204);
    expect([await markOf(originId), await markOf(converted.id)]).toEqual([null, converted.id]);
  });
});

describe("la saisie de l'équipe et les refus", () => {
  /** Un pro au compte, et une saisie de l'équipe qui demande sa facture à part. */
  async function entry() {
    const decor = await backorderDecor(ctx);
    const body = {
      companyId: decor.companyId,
      buyerUserId: decor.buyerId,
      settlement: "account",
      requestedDeliveryDate: serviceDay(3),
      note: "",
      lines: [{ sku: SKU, quantity: 4 }],
      separateInvoice: true,
      ...pickupAt(decor),
    };
    return { decor, body };
  }

  const send = (body: object) =>
    staff().post("/admin/orders").set(INTENT_KEY, freshIntent()).send(body);

  beforeEach(() => {
    clock.set(new Date());
  });

  it("à part dès la saisie, au compte ; par lien, refusée avant tout, rien écrit", async () => {
    const { body } = await entry();

    const placed = jsonBody<AdminPlacedOrderResponse>(await send(body).expect(201));
    const refused = await send({ ...body, settlement: "link" }).expect(409);

    expect(await markOf(placed.id)).toBe(placed.id);
    expect(jsonBody<{ code: string }>(refused).code).toBe(INVOICE_SEPARATION_ERRORS.notConcerned);
    expect(await ctx.prisma.order.count()).toBe(1);
  });

  it("payeur sur devis de période : refusée à la saisie comme sur la fiche", async () => {
    const { decor, body } = await entry();
    const placed = jsonBody<AdminPlacedOrderResponse>(
      await send({ ...body, separateInvoice: false }).expect(201),
    );
    await onPeriodQuote(decor.companyId);
    // Un organisme public ne commande que ce que son tarif convenu cite.
    await staff()
      .post(`/admin/pricing/companies/${decor.companyId}/mercuriale`)
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Tarif convenu",
        validFrom: new Date(Date.now() - DAY_MS).toISOString(),
        validTo: `${serviceDay(60)}T00:00:00.000Z`,
        lines: [{ sku: SKU, unitPriceMillicents: 90_000 }],
      })
      .expect(201);

    const atEntry = await send(body).expect(409);
    const onSheet = await put(placed.id, true).expect(409);

    for (const refused of [atEntry, onSheet]) {
      expect(jsonBody<{ code: string }>(refused).code).toBe(INVOICE_SEPARATION_ERRORS.payerOnQuote);
    }
    expect((await card(placed.id)).refusal).toContain("devis de période");
  });

  it("payeur maison : refusée, et la carte ne s'affiche pas", async () => {
    const { decor, body } = await entry();
    const placed = jsonBody<AdminPlacedOrderResponse>(
      await send({ ...body, separateInvoice: false }).expect(201),
    );
    await staff()
      .put(`/admin/companies/${decor.companyId}/in-house`)
      .set(INTENT_KEY, freshIntent())
      .send({ inHouse: true })
      .expect(204);

    const refused = await put(placed.id, true).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe(INVOICE_SEPARATION_ERRORS.notConcerned);
    expect((await card(placed.id)).concerned).toBe(false);
    expect(jsonBody<{ code: string }>(await send(body).expect(409)).code).toBe(
      INVOICE_SEPARATION_ERRORS.notConcerned,
    );
  });

  it("commande inconnue : 404 ; forme illisible : 400", async () => {
    await put("inconnue", true).expect(404);
    await staff().get("/admin/orders/inconnue/invoice-separation").expect(404);
    await staff().put("/admin/orders/inconnue/invoice-separation").send({}).expect(400);
  });
});

/** Le payeur devient public et donne son numéro sur le devis de période. */
async function onPeriodQuote(companyId: string): Promise<void> {
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { formeJuridique: "public_state" },
  });
  await ctx.prisma.companyChorusRouting.create({
    data: {
      companyId,
      commitmentRequired: true,
      serviceCodeRequired: false,
      defaultServiceCode: "",
      commitmentTiming: "on_period_quote",
      checkedOn: new Date(closesAt.getTime() - 40 * DAY_MS),
      checkedByStaffId: E2E_STAFF_ID,
    },
  });
}

describe("un payeur passé au devis de période après la marque", () => {
  it("n'a qu'un devis, dont l'engagement reçu émet une seule facture", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const [ordinary, marked] = [await firstOrderOf(companyId), await served(companyId, 3)];
    await put(marked.id, true).expect(204);
    await onPeriodQuote(companyId);
    await transferSinceMonthStart(entityId, companyId);

    expect(await issue(entityId)).toMatchObject({ issued: [], blocked: [], quoted: 1 });
    const quote = await ctx.prisma.periodQuote.findFirstOrThrow();
    clock.set(new Date(closesAt.getTime() + HOUR_MS));
    await staff()
      .post(`/admin/period-quotes/${quote.id}/commitment`)
      .set(INTENT_KEY, freshIntent())
      .send({ number: "1300012345" })
      .expect(200);

    expect(await invoicedOrders()).toEqual([[ordinary.id, marked.id].sort()]);
  });
});

describe("ce que le client en voit", () => {
  const SEND_NOTICES = "/admin/accounting/collection-procedure/send-invoice-notices";

  it("la commande à part est dite, l'ordinaire non ; une autre société ne voit ni l'une ni l'autre", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const [ordinary, marked] = [await firstOrderOf(companyId), await served(companyId, 3)];
    await put(marked.id, true).expect(204);

    expect(await mentionOf(marked.id)).toEqual({ orderNumber: marked.orderNumber });
    expect(await mentionOf(ordinary.id)).toBeUndefined();
    const listed = await listedMentions(companyId, ordinary.id);
    expect([listed.get(marked.id), listed.get(ordinary.id)]).toEqual([
      { orderNumber: marked.orderNumber },
      undefined,
    ]);

    const other = await createCompany(ctx.prisma, { raisonSociale: "Autre maison" });
    const stranger = await createUser(ctx.prisma, { auth0Sub: "separate-stranger" });
    await attachTo(ctx.prisma, stranger.id, other.id, CustomerRole.owner);
    const theirs = ctx.asSub("separate-stranger");
    await theirs.get(`/orders/${marked.id}`).expect(404);
    await theirs.get(`/companies/${companyId}/orders`).expect(404);
    expect(
      jsonBody<unknown[]>(await theirs.get(`/companies/${other.id}/orders`).expect(200)),
    ).toEqual([]);
  });

  it("payeur passé au devis de période : la marque posée avant ne se dit plus", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const marked = await firstOrderOf(companyId);
    await put(marked.id, true).expect(204);
    expect(await mentionOf(marked.id)).toEqual({ orderNumber: marked.orderNumber });

    await onPeriodQuote(companyId);

    expect(await mentionOf(marked.id)).toBeUndefined();
    expect((await listedMentions(companyId, marked.id)).get(marked.id)).toBeUndefined();
  });

  it("deux factures d'une période se distinguent, dans « Mes factures » et par l'e-mail", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const marked = await served(companyId, 3);
    await put(marked.id, true).expect(204);
    await issue(entityId);
    await ctx.drain();

    const customer = await customerOf(marked.id);
    const { invoices } = jsonBody<MyIssuedInvoicesView>(
      await customer.get(`/companies/${companyId}/invoices`).expect(200),
    );
    expect(invoices).toHaveLength(2);
    expect(new Set(invoices.map((invoice) => invoice.periodLabel)).size).toBe(1);
    const separate = invoices.filter((invoice) => invoice.separateOrderNumber !== undefined);
    expect(separate.map((invoice) => invoice.separateOrderNumber)).toEqual([marked.orderNumber]);

    // Retenus à l'émission, les deux e-mails partent à « Envoyer aux clients ».
    await staff()
      .post(SEND_NOTICES)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(204);
    await ctx.drain();
    const requested = await ctx.prisma.outboxMessage.findMany({
      where: { type: "mail.requested", key: { startsWith: "mail.requested:invoice.notice:" } },
    });
    expect(requested).toHaveLength(2);
    const naming = requested.filter((message) =>
      JSON.stringify(message.payload).includes("separateOrderNumber"),
    );
    expect(naming).toHaveLength(1);
    expect(naming[0]?.key).toContain(separate[0]?.invoiceId);
    expect(JSON.stringify(naming[0]?.payload)).toContain(
      `"separateOrderNumber":"${marked.orderNumber}"`,
    );
  });
});
