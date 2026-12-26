/**
 * E2E de la **facture d'une vente à un particulier, à sa demande**
 * (`documentation/comptabilite/facturation/plan-factures-des-particuliers.md`,
 * § 2.4, § 2.5).
 *
 * Ce que seul le vrai SQL prouve : la facture reprend la vente au centime sous
 * les CHECK du bloc, une seule sous deux gestes simultanés et sans trou de
 * numéro, ses avoirs suivent les mouvements de la vente, son e-mail reste
 * retenu, et rien d'elle n'entre dans l'export comptable. Jours relatifs.
 */
import { Buffer } from "node:buffer";

import type { InvoiceRecapView, RetailInvoiceDeskView } from "@lfd/backoffice-contracts";
import type { OrderInvoicesView, SetLoyaltySettingsPayload } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";
import type request from "supertest";

import { RefundCreditLinks } from "../src/lafoliecoffee/accounting/domain/ports/refunds-to-credit.js";
import { IssueCardInvoiceCommand } from "../src/lafoliecoffee/accounting/application/commands/issue-card-invoice.command.js";
import { OneOffBuyerSearch } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { ConvertLoyaltyPointsCommand } from "../src/lafoliecoffee/loyalty/application/commands/convert-loyalty-points.command.js";
import { CardRefunds } from "../src/payment/channels/requests/index.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { StaffAccessResolver } from "../src/platform/auth/staff-access.resolver.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { exportedCsv, ledgerExports } from "./ledger-export-gesture.js";
import type { OrderSeed, PlacedTestOrder } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import {
  BREAD,
  dashboardRefund,
  deliver,
  JUICE,
  PASTRY,
  pay,
  retailOrder,
  saleOf,
  sellingEntity,
  setStart,
  threeRateLabels,
  today,
} from "./retail-sales-scene.js";
import { splitInTwoNotes } from "./retail-two-notes-scene.js";
import {
  bootShortfallCardScene,
  departIncomplete,
  paidCardShortfall,
  refundSettles,
  relayAll,
  resetScene,
  shortfallRequests,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";
import { SCENE_DELIVERY } from "./shortfall-decision-scene.js";

const NOTICE = "customer.invoice-issued";
const BUYER = {
  name: "Camille Martin",
  addressLines: ["3 rue de Boigne", "73000 Chambéry"],
  countryCode: "FR",
};
const LOYALTY: SetLoyaltySettingsPayload = {
  pointsPerStep: 1_000,
  stepValueCents: 500,
  openToPublic: true,
  openToPro: false,
  voucherValidityDays: 365,
  welcomeBonusPoints: null,
};

let ctx: E2eContext;
let issued: string[];
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;
let entityId: string;

beforeAll(async () => {
  ({ ctx, issued, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  issued.splice(0);
  await threeRateLabels(ctx);
  entityId = await sellingEntity(ctx);
  await setStart(ctx, entityId, today()).expect(204);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);
const route = (orderId: string): string => `/admin/accounting/orders/${orderId}/retail-invoice`;

const establish = (orderId: string, over: object = {}, key = freshIntent()) =>
  staff()
    .post(route(orderId))
    .set(INTENT_KEY, key)
    .send({ ...BUYER, ...over });

async function established(orderId: string, over: object = {}): Promise<string> {
  const { id } = jsonBody<{ id: string }>(await establish(orderId, over).expect(201));
  await relayAll(ctx);
  return id;
}

async function deskOf(orderId: string): Promise<RetailInvoiceDeskView> {
  return jsonBody<RetailInvoiceDeskView>(await staff().get(route(orderId)).expect(200));
}

/** Une commande payée et livrée : sa vente est enregistrée. */
async function sold(over: Partial<OrderSeed> = {}): Promise<PlacedTestOrder> {
  const order = await retailOrder(ctx, over);
  await pay(ctx, order);
  await deliver(ctx, order);
  expect(await saleOf(ctx, order.id)).not.toBeNull();
  return order;
}

const piecesOf = (orderId: string) =>
  ctx.prisma.invoice.findMany({
    where: { orders: { some: { orderId } } },
    orderBy: { rank: "asc" },
  });

interface Rate {
  readonly rate: number;
  readonly ht: number;
  readonly vat: number;
}

/** HT et TVA par taux, les taux qui ne portent rien tus. */
function ratesOf(breakdown: unknown): readonly Rate[] {
  const { categories } = breakdown as {
    readonly categories: readonly {
      readonly rate: number;
      readonly taxableBaseCents: number;
      readonly vatCents: number;
    }[];
  };
  return categories
    .map((one) => ({ rate: one.rate, ht: one.taxableBaseCents, vat: one.vatCents }))
    .filter((one) => one.ht + one.vat !== 0);
}

function net(signed: readonly (readonly [1 | -1, readonly Rate[]])[]): readonly Rate[] {
  const byRate = new Map<number, Rate>();
  for (const [sign, rates] of signed) {
    for (const { rate, ht, vat } of rates) {
      const known = byRate.get(rate) ?? { rate, ht: 0, vat: 0 };
      byRate.set(rate, { rate, ht: known.ht + sign * ht, vat: known.vat + sign * vat });
    }
  }
  return [...byRate.values()]
    .filter((one) => one.ht !== 0 || one.vat !== 0)
    .sort((a, b) => a.rate - b.rate);
}

/** La règle du lot : facture − avoirs = vente − mouvements, taux par taux. */
async function expectNetOfSale(orderId: string): Promise<void> {
  const sale = await saleOf(ctx, orderId);
  const saleRates = (value: unknown): readonly Rate[] =>
    (
      value as readonly {
        readonly rate: number;
        readonly htCents: number;
        readonly vatCents: number;
      }[]
    ).map((one) => ({ rate: one.rate, ht: one.htCents, vat: one.vatCents }));
  const pieces = await piecesOf(orderId);
  expect(
    net(pieces.map((piece) => [piece.type === "380" ? 1 : -1, ratesOf(piece.vatBreakdown)])),
  ).toEqual(
    net([
      [1, saleRates(sale?.amountsByRate)],
      ...(sale?.movements ?? []).map(
        (one) => [one.kind === "refund" ? -1 : 1, saleRates(one.amountsByRate)] as const,
      ),
    ]),
  );
}

async function expectInvoiceIsSale(orderId: string): Promise<void> {
  const sale = await saleOf(ctx, orderId);
  const [invoice] = await piecesOf(orderId);
  expect(invoice).toMatchObject({
    type: "380",
    buyerKind: "one_off_person",
    totalHtCents: sale?.htCents,
    totalVatCents: sale?.vatCents,
    totalTtcCents: sale?.ttcCents,
    prepaidCents: sale?.ttcCents,
    // Une vente n'a pas de période à dire.
    billingPeriodStart: null,
    paymentMeans: { code: "48" },
  });
  // Rendue : son XML a passé les contrôles.
  expect(invoice?.documentKey).not.toBeNull();
}

/** Le PDF archivé de la facture ; supertest ne le lit pas tout seul. */
async function pdfOf(invoiceId: string): Promise<Buffer> {
  const test: request.Test = staff().get(`/admin/accounting/invoices/${invoiceId}/pdf`);
  const response = await test
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const body: unknown = response.body;
  return Buffer.isBuffer(body) ? body : Buffer.alloc(0);
}

const notices = () => mailer.sent.filter((mail) => mail.template === NOTICE);

async function expectNothingWritten(): Promise<void> {
  expect(await ctx.prisma.invoice.count()).toBe(0);
  expect(await ctx.prisma.oneOffBuyer.count()).toBe(0);
  expect(await ctx.prisma.invoiceNumberCounter.count()).toBe(0);
  expect(await ctx.prisma.invoiceNoticeHold.count()).toBe(0);
}

describe("« Établir la facture »", () => {
  it("un taux : la vente au centime, acquittée, téléchargeable, et rien ne part", async () => {
    const user = await createUser(ctx.prisma, {
      auth0Sub: "auth0|retail-invoice",
      email: "camille@test.fr",
    });
    const order = await sold({ buyerUserId: user.id });
    const before = await deskOf(order.id);
    expect(before).toMatchObject({ refusal: null, invoice: null, orderNumber: order.orderNumber });
    expect(before.prefill).toMatchObject({ email: "camille@test.fr", addressLines: [] });

    const id = await established(order.id, { email: "camille@test.fr" });

    await expectInvoiceIsSale(order.id);
    expect((await pdfOf(id)).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const desk = await deskOf(order.id);
    expect(desk.refusal).toContain(desk.invoice?.number ?? "—");
    expect(desk.invoice).toMatchObject({
      invoiceId: id,
      buyerName: "Camille Martin",
      totalTtcCents: 2_100,
      creditedTtcCents: 0,
      documentAvailable: true,
      notice: { state: "held", recipients: ["camille@test.fr"] },
    });
    expect(notices()).toEqual([]);
    expect(await ctx.prisma.oneOffBuyer.findFirstOrThrow()).toMatchObject({
      kind: "person",
      ledgerChoice: "retail",
      orderId: order.id,
      createdByStaffId: E2E_STAFF_ID,
    });
    expect(await ctx.prisma.manualInvoice.count()).toBe(0);
  });

  it("trois taux, remise, bon de fidélité et port : HT et TVA de la vente", async () => {
    await ctx.prisma.deliveryZone.create({
      data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 500 },
    });
    await posePromotion(
      staff(),
      promotionTerms({
        effect: { kind: "percent_off", value: 1_500 },
        fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
      }),
    );
    await threeRateLabels(ctx);
    await staff().put("/admin/loyalty/settings").send(LOYALTY).expect(204);
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|retail-invoice-voucher" });
    await staff()
      .post("/admin/loyalty/adjustments")
      .set(INTENT_KEY, freshIntent())
      .send({ holderKind: "user", holderId: user.id, points: 1_000, reason: "reprise" })
      .expect(204);
    const voucherId = await ctx.app
      .get(CommandBus)
      .execute<ConvertLoyaltyPointsCommand, string>(
        new ConvertLoyaltyPointsCommand("user", user.id, user.id, 1, null),
      );
    const order = await sold({
      buyerUserId: user.id,
      voucherId,
      fulfillment: SCENE_DELIVERY.fulfillment,
      window: { start: null, end: "10:00" },
      lines: [BREAD, PASTRY, JUICE].map((sku) => ({ sku, quantity: 3 })),
    });
    const { prefill } = await deskOf(order.id);
    expect(prefill?.addressLines.length).toBeGreaterThan(0);

    await established(order.id);
    await expectInvoiceIsSale(order.id);
    await expectNetOfSale(order.id);
    const [invoice] = await piecesOf(order.id);
    expect(ratesOf(invoice?.vatBreakdown)).toHaveLength(3);
  });

  it("deux bons : la somme des bons, dont la TVA dépasse le calcul de deux arrondis", async () => {
    const order = await retailOrder(ctx, { lines: [{ sku: BREAD, quantity: 2 }] });
    await deliver(ctx, order);
    await (
      await splitInTwoNotes(ctx, order.id)
    )();
    await pay(ctx, order);
    await established(order.id);
    await expectInvoiceIsSale(order.id);
    expect((await piecesOf(order.id))[0]).toMatchObject({ totalVatCents: 220 });
  });

  it("deux gestes simultanés : une seule facture, un seul acheteur, pas de numéro perdu", async () => {
    const [order, next] = [await sold(), await sold()];
    const answers = await Promise.all([establish(order.id), establish(order.id)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await ctx.prisma.oneOffBuyer.count()).toBe(1);

    const key = freshIntent();
    const first = jsonBody<{ id: string }>(await establish(next.id, {}, key).expect(201));
    expect(jsonBody<{ id: string }>(await establish(next.id, {}, key).expect(201))).toEqual(first);
    const ranks = await ctx.prisma.invoice.findMany({ orderBy: { rank: "asc" } });
    expect(ranks.map(({ rank }) => rank)).toEqual([1, 2]);
  });

  it("chaque refus nomme le cas, et ne laisse ni numéro, ni acheteur", async () => {
    const waiting = await retailOrder(ctx);
    const noSale = await establish(waiting.id).expect(409);
    expect(JSON.stringify(noSale.body)).toContain("sa vente n'est pas enregistrée");
    expect((await deskOf(waiting.id)).refusal).toContain("pas encore payée");

    const order = await sold();
    const noAddress = await establish(order.id, { addressLines: [] }).expect(400);
    expect(JSON.stringify(noAddress.body)).toContain("l'adresse est vide");
    await establish(order.id, { siren: "552100554" }).expect(400);
    await dashboardRefund(ctx, order, "re_all", 2_100);
    const refunded = await establish(order.id).expect(409);
    expect(JSON.stringify(refunded.body)).toContain("entièrement remboursée");
    await establish("ord_inconnue").expect(404);
    await staff().get(route("ord_inconnue")).expect(404);
    await expectNothingWritten();
  });

  it("une commande de pro a sa facture carte, et n'en reçoit pas une seconde", async () => {
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|retail-invoice-pro" });
    const company = await createCompany(ctx.prisma);
    await attachTo(ctx.prisma, user.id, company.id);
    const order = await retailOrder(ctx, {
      buyerUserId: user.id,
      companyId: company.id,
      settlement: "card",
    });
    await pay(ctx, order);
    await deliver(ctx, order);
    const refusal = await establish(order.id).expect(409);
    expect(JSON.stringify(refusal.body)).toContain("n'est pas celle d'un particulier");
    expect(await ctx.prisma.oneOffBuyer.count()).toBe(0);
  });

  it("aucun chemin automatique n'émet pour un particulier", async () => {
    const order = await sold();
    const answer: unknown = await ctx.app
      .get(CommandBus)
      .execute(new IssueCardInvoiceCommand(order.id));
    expect(answer).toMatchObject({ outcome: "not_card" });
    await relayAll(ctx);
    expect(await ctx.prisma.invoice.count()).toBe(0);
  });
});

describe("les avoirs suivent les mouvements de la vente", () => {
  it("un remboursement d'avant la facture, puis un d'après, puis le reste", async () => {
    const order = await sold({
      lines: [BREAD, PASTRY, JUICE].map((sku) => ({ sku, quantity: 1 })),
    });
    const total = (await saleOf(ctx, order.id))?.ttcCents ?? 0;
    await dashboardRefund(ctx, order, "re_before", 1_001);
    await established(order.id);
    expect((await piecesOf(order.id)).map(({ type }) => type)).toEqual(["380", "381"]);
    await expectNetOfSale(order.id);

    await dashboardRefund(ctx, order, "re_after", 333);
    await expectNetOfSale(order.id);
    await dashboardRefund(ctx, order, "re_rest", total - 1_334);

    await expectNetOfSale(order.id);
    const pieces = await piecesOf(order.id);
    expect(pieces.map((piece) => piece.totalTtcCents)).toEqual([total, 1_001, 333, total - 1_334]);
    expect(pieces.every((piece) => piece.documentKey !== null)).toBe(true);
    expect((await deskOf(order.id)).invoice?.creditedTtcCents).toBe(total);
    expect(notices()).toEqual([]);
  });

  /** Un ajustement d'avant la vente (le reste d'un départ incomplet), et un d'après. */
  async function adjusted() {
    const drawn = await paidCardShortfall(ctx, issued, "individual", 3);
    await departIncomplete(ctx, drawn);
    const { requests, payments } = await shortfallRequests(ctx, drawn.id);
    await refundSettles(ctx, refunds.forRequest(requests[0]?.id ?? ""));
    expect((await saleOf(ctx, drawn.id))?.absorbedRefundIds).toHaveLength(1);
    const adjust = async (amountCents: number): Promise<void> => {
      const later = await ctx.app.get(UnitOfWork).run(() =>
        ctx.app.get(CardRefunds).requestAmount({
          paymentId: payments[0]?.id ?? "",
          amountCents,
          nature: "adjustment",
          reason: "revision",
          requestedBy: null,
        }),
      );
      await relayAll(ctx);
      await refundSettles(ctx, refunds.forRequest(later.requestId));
    };
    return { orderId: drawn.id, adjust };
  }

  it("l'ajustement absorbé n'a pas d'avoir ; celui d'après la vente en a un, avant ou après la facture", async () => {
    const { orderId, adjust } = await adjusted();
    await adjust(20);
    await established(orderId);
    expect((await piecesOf(orderId)).map((one) => one.totalTtcCents).slice(1)).toEqual([20]);
    await adjust(30);
    expect((await piecesOf(orderId)).map((one) => one.totalTtcCents).slice(1)).toEqual([20, 30]);
    await expectNetOfSale(orderId);
    expect(await ctx.prisma.refundCredit.count({ where: { creditNoteId: null } })).toBe(1);
  });

  it("noté « sans avoir » par une version d'avant la facture, il prend le sien une fois", async () => {
    const { orderId, adjust } = await adjusted();
    await adjust(20);
    const refundId = (await saleOf(ctx, orderId))?.movements[0]?.refundId ?? "";
    await ctx.app.get(RefundCreditLinks).noteAdjustment(refundId, new Date());
    await established(orderId);
    await expectNetOfSale(orderId);
    const credit = await ctx.prisma.refundCredit.findUniqueOrThrow({ where: { refundId } });
    expect(credit).toMatchObject({ reason: "credit_note" });
    await expect(
      ctx.prisma.refundCredit.update({ where: { refundId }, data: { createdAt: new Date(0) } }),
    ).rejects.toThrow(/ne change plus/u);
    // L'absorbé, lui, n'a pas de mouvement : la base lui refuse un avoir.
    await expect(
      ctx.prisma.refundCredit.updateMany({
        where: { creditNoteId: null },
        data: { reason: "credit_note", creditNoteId: "inv_autre" },
      }),
    ).rejects.toThrow(/ne change plus/u);
  });

  it("un remboursement qui échoue après son avoir : signalé, aucune pièce inverse", async () => {
    const order = await sold();
    await established(order.id);
    await dashboardRefund(ctx, order, "re_back", 700);
    const bells = await ctx.prisma.staffNotification.count();
    await dashboardRefund(ctx, order, "re_back", 700, "failed");

    expect((await piecesOf(order.id)).map(({ type }) => type)).toEqual(["380", "381"]);
    expect((await saleOf(ctx, order.id))?.movements.map(({ kind }) => kind)).toEqual([
      "refund",
      "cancellation",
    ]);
    expect(await ctx.prisma.staffNotification.count()).toBeGreaterThan(bells);
  });
});

describe("l'e-mail ne part qu'au geste", () => {
  const send = (orderId: string) =>
    staff()
      .post(`${route(orderId)}/notice`)
      .set(INTENT_KEY, freshIntent());

  it("« Envoyer » fait partir la facture, une fois, à l'adresse saisie", async () => {
    const order = await sold();
    await send(order.id).expect(404);
    await established(order.id, { email: "camille@test.fr" });
    expect(notices()).toEqual([]);

    await send(order.id).expect(204);
    await relayAll(ctx);
    expect(notices()).toHaveLength(1);
    expect((await deskOf(order.id)).invoice?.notice.state).toBe("sent");
    const again = await send(order.id).expect(409);
    expect(JSON.stringify(again.body)).toContain("déjà partie");
    expect(notices()).toHaveLength(1);
  });

  it("sans e-mail, il n'est pas offert, et se refuse", async () => {
    const order = await sold();
    await established(order.id);
    expect((await deskOf(order.id)).invoice?.notice.state).toBe("no_recipient");
    const refusal = await send(order.id).expect(409);
    expect(JSON.stringify(refusal.body)).toContain("sans e-mail");
    expect(notices()).toEqual([]);
  });
});

describe("la facture reste hors de l'export comptable", () => {
  it("demandée avant ou après l'export de la vente, elle et son avoir sont écartés", async () => {
    const before = await sold();
    await established(before.id);
    await dashboardRefund(ctx, before, "re_before", 500);
    expect((await ledgerExports(staff())).entities).toEqual([
      expect.objectContaining({ readyCount: 2, blocked: [], retailInvoicesSetAside: 2 }),
    ]);
    const first = await exportedCsv(staff(), entityId);
    expect(first).toContain(before.orderNumber);

    const after = await sold();
    const second = await exportedCsv(staff(), entityId);
    await established(after.id);
    await dashboardRefund(ctx, after, "re_after", 2_100);
    const third = await exportedCsv(staff(), entityId);

    const numbers = (await ctx.prisma.invoice.findMany()).map(({ number }) => number);
    expect(numbers).toHaveLength(4);
    for (const csv of [first, second, third]) {
      expect(numbers.filter((number) => csv.includes(number))).toEqual([]);
      expect(csv).not.toContain("Camille");
    }
    expect((await ledgerExports(staff())).entities).toEqual([
      expect.objectContaining({ readyCount: 0, retailInvoicesSetAside: 4 }),
    ]);
    expect(
      await ctx.prisma.ledgerExportPiece.count({ where: { exportId: { not: "export_1" } } }),
    ).toBe(0);
    for (const { id, number } of await piecesOf(after.id)) {
      await expect(
        ctx.prisma.ledgerExportPiece.create({
          data: { invoiceId: id, invoiceNumber: number, exportId: "export_1" },
        }),
      ).rejects.toThrow(/ledger_export_piece_not_retail/u);
    }
  });

  it("les autres écrans la lisent sans la compter ailleurs", async () => {
    const order = await sold();
    const id = await established(order.id);
    const get = async <T>(path: string): Promise<T> =>
      jsonBody<T>(await staff().get(path).expect(200));

    const recap = await get<InvoiceRecapView>(
      `/admin/accounting/invoice-recap?month=${today().slice(0, 7)}`,
    );
    expect(recap.rows).toEqual([
      expect.objectContaining({
        invoiceId: id,
        legalName: "Camille Martin",
        paymentMeans: "card",
        settlement: "paid",
        acquitted: true,
      }),
    ]);
    expect([recap.netTtcCents, recap.unpaidTtcCents]).toEqual([2_100, 0]);
    const { invoices } = await get<OrderInvoicesView>(
      `/admin/accounting/orders/${order.id}/invoices`,
    );
    expect(invoices.map(({ invoiceId }) => invoiceId)).toEqual([id]);
    for (const path of [
      "/admin/accounting/ledger-accounts",
      "/admin/accounting/transfer-invoices/unpaid",
      "/admin/accounting/manual-invoices",
    ]) {
      expect(JSON.stringify(await get<unknown>(path))).not.toContain("Camille");
    }
    expect(await ctx.app.get(OneOffBuyerSearch).byName({ text: "camille", limit: 5 })).toEqual([]);
  });
});

describe("qui la lit", () => {
  it("sans le droit de la comptabilité : ni la lire, ni l'établir, ni l'envoyer", async () => {
    const order = await sold();
    // Le jeton doublé de cette scène désigne toujours la même personne : c'est
    // donc son rôle qui change.
    await ctx.prisma.staffUser.updateMany({
      where: { auth0Id: STAFF },
      data: { role: "communication" },
    });
    // Écrit en base sans passer par le geste du back-office, qui oublie les accès gardés :
    // la notification de la base peut arriver après la première requête.
    ctx.app.get(StaffAccessResolver).forgetAll();
    await staff().get(route(order.id)).expect(403);
    await establish(order.id).expect(403);
    await staff()
      .post(`${route(order.id)}/notice`)
      .set(INTENT_KEY, freshIntent())
      .expect(403);
    await expectNothingWritten();
  });

  it("la société à qui la commande est rattachée ensuite ne voit pas la facture de la personne", async () => {
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|retail-invoice-later" });
    const order = await sold({ buyerUserId: user.id });
    const id = await established(order.id);
    const company = await createCompany(ctx.prisma);
    await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
    await ctx.prisma.order.update({ where: { id: order.id }, data: { companyId: company.id } });

    const mine = ctx.asSub("auth0|retail-invoice-later");
    const list = await mine.get(`/companies/${company.id}/invoices`).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(id);
    await mine.get(`/companies/${company.id}/invoices/${id}`).expect(404);
  });
});

describe("ce que la base refuse", () => {
  it("un second acheteur pour la même vente, une commande sans vente, un acheteur de facture libre", async () => {
    const order = await sold();
    await established(order.id);
    const waiting = await retailOrder(ctx);
    const free = await sold();
    const { id: _id, orderId: _order, ...row } = await ctx.prisma.oneOffBuyer.findFirstOrThrow();
    const create = (orderId: string, over: object = {}) =>
      ctx.prisma.oneOffBuyer.create({ data: { ...row, id: "oob_x", orderId, ...over } });
    await expect(create(order.id)).rejects.toMatchObject({ code: "P2002" });
    await expect(create(waiting.id)).rejects.toMatchObject({ code: "P2003" });
    await expect(create(free.id, { ledgerChoice: "common" })).rejects.toThrow(
      /one_off_buyer_order_is_retail/u,
    );
  });
});
