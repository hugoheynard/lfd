/**
 * E2E de **« Enregistrer le retrait » en lot**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai Postgres prouve :
 * - chaque commande est écrite dans SA transaction : une commande déjà
 *   retirée est refusée avec la phrase du geste unitaire, les autres sont
 *   gravées et tracées ;
 * - le même appel rejoué ne réécrit rien (clés dérivées dans le vrai
 *   registre des intentions) et ne sonne qu'une fois ;
 * - sans heure, chaque commande est reçue à SON jour prévu ;
 * - un lot trop large est un 400 ; sans `:write`, un 403.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import {
  addDays,
  HANDOVER_BATCH_MAX_ORDERS,
  instantToLocal,
  type RecordHandoverBatchResponse,
} from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  placedDaysAgo,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const BATCH = "/admin/accounting/adjustments/handovers";

let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

/** Il y a `days` jours, au jour de Paris. */
function dayAgo(days: number): string {
  return addDays(instantToLocal(new Date()).day, -days);
}

/** Une commande au compte, passée avant son jour prévu, jamais retirée : un bon à constater. */
async function servedUnconfirmed(daysAgo = 1): Promise<PlacedTestOrder> {
  return unconfirmedOrderOf(await termsClient(), daysAgo);
}

interface TermsClient {
  readonly companyId: string;
  readonly buyerUserId: string;
}

/** Une société au compte et son acheteur. */
async function termsClient(): Promise<TermsClient> {
  sequence += 1;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, {
    auth0Sub: `auth0|rattrapage-lot-${String(sequence)}`,
  });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { companyId: company.id, buyerUserId: buyer.id };
}

async function unconfirmedOrderOf(client: TermsClient, daysAgo: number): Promise<PlacedTestOrder> {
  return placeOrder(ctx, {
    ...client,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    placedAt: new Date(placedDaysAgo(daysAgo + 2)),
    forDay: dayAgo(daysAgo),
  });
}

function recordBatch(body: Record<string, unknown>, intent = freshIntent(), agent = admin()) {
  return agent.post(BATCH).set(INTENT_KEY, intent).send(body);
}

async function receivedOnOf(order: PlacedTestOrder): Promise<string | null> {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { receivedOn: true },
  });
  return row.receivedOn?.toISOString().slice(0, 10) ?? null;
}

describe("« Enregistrer le retrait » en lot", () => {
  it("🔴 trois commandes dont une déjà retirée : deux gravées et tracées, la troisième refusée et intacte", async () => {
    const first = await servedUnconfirmed();
    const handed = await servedUnconfirmed();
    const third = await servedUnconfirmed();
    await admin().post(`/admin/handover/manual/${handed.orderNumber}`).expect(201);
    await ctx.drain();
    const handedBefore = await ctx.prisma.orderHandover.findMany({
      where: { orderId: handed.id },
    });

    const response = jsonBody<RecordHandoverBatchResponse>(
      await recordBatch({
        orderIds: [first.id, handed.id, third.id],
        reasonCode: "scan_missed",
      }).expect(200),
    );
    await ctx.drain();

    expect(response.results.map((one) => [one.orderId, one.outcome])).toEqual([
      [first.id, "recorded"],
      [handed.id, "refused"],
      [third.id, "recorded"],
    ]);
    const refused = response.results[1];
    expect(refused?.outcome === "refused" ? refused.message : "").toMatch(/déjà été retirée/u);
    const traces = await ctx.prisma.accountingAdjustment.findMany({
      orderBy: { recordedAt: "asc" },
    });
    expect(traces.map((trace) => trace.orderId).sort()).toEqual([first.id, third.id].sort());
    expect(await ctx.prisma.orderHandover.findMany({ where: { orderId: handed.id } })).toEqual(
      handedBefore,
    );
    expect(
      await ctx.prisma.orderHandover.count({ where: { orderId: { in: [first.id, third.id] } } }),
    ).toBe(2);
  });

  it("dix commandes du même client, plusieurs à la fois : toutes gravées, dans l'ordre reçu", async () => {
    const client = await termsClient();
    const orders: PlacedTestOrder[] = [];
    for (let index = 0; index < 10; index += 1) {
      orders.push(await unconfirmedOrderOf(client, 1));
    }
    const orderIds = orders.map((order) => order.id);

    const response = jsonBody<RecordHandoverBatchResponse>(
      await recordBatch({ orderIds, reasonCode: "scan_missed" }).expect(200),
    );
    await ctx.drain();

    expect(response.results.map((one) => [one.orderId, one.outcome])).toEqual(
      orderIds.map((orderId) => [orderId, "recorded"]),
    );
    expect(await ctx.prisma.orderHandover.count()).toBe(10);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(10);
    expect(
      await ctx.prisma.staffNotification.count({ where: { kind: "accounting.adjustment" } }),
    ).toBe(1);
  });

  it("le même lot rejoué ne réécrit rien, et la cloche ne sonne qu'une fois, vers « À constater »", async () => {
    const first = await servedUnconfirmed();
    const second = await servedUnconfirmed();
    const intent = freshIntent();
    const body = { orderIds: [first.id, second.id], reasonCode: "scan_missed" };

    const once = jsonBody<RecordHandoverBatchResponse>(await recordBatch(body, intent).expect(200));
    const twice = jsonBody<RecordHandoverBatchResponse>(
      await recordBatch(body, intent).expect(200),
    );
    await ctx.drain();

    expect(twice).toEqual(once);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(2);
    expect(await ctx.prisma.orderHandover.count()).toBe(2);
    const notices = await ctx.prisma.staffNotification.findMany({
      where: { kind: "accounting.adjustment" },
      select: { idempotencyKey: true, link: true, subject: true },
    });
    expect(notices).toEqual([
      {
        idempotencyKey: `accounting.adjustment:${E2E_STAFF_ID}:${intent}`,
        link: "/commandes/a-constater",
        subject: "Rattrapage : 2 retraits enregistrés après coup",
      },
    ]);
  });

  it("sans heure, chaque commande est reçue à SON jour prévu", async () => {
    const yesterday = await servedUnconfirmed(1);
    const earlier = await servedUnconfirmed(3);

    await recordBatch({
      orderIds: [yesterday.id, earlier.id],
      reasonCode: "not_recorded_in_staff_app",
    }).expect(200);
    await ctx.drain();

    expect(await receivedOnOf(yesterday)).toBe(dayAgo(1));
    expect(await receivedOnOf(earlier)).toBe(dayAgo(3));
  });

  it("plus de 50 commandes : 400, rien n'est écrit", async () => {
    const orderIds = Array.from(
      { length: HANDOVER_BATCH_MAX_ORDERS + 1 },
      (_, index) => `ord_${String(index)}`,
    );

    await recordBatch({ orderIds, reasonCode: "scan_missed" }).expect(400);

    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
  });

  it("sans le droit d'écrire les rattrapages : 403", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "rattrapages-lecture",
        label: "Rattrapages (lecture)",
        grants: [{ resource: "b2b_accounting_adjustments", action: "read" }],
      })
      .expect(201);
    const reader = await staffWithRole(ctx, "lecteur-rattrapages", "rattrapages-lecture");
    const order = await servedUnconfirmed();

    await recordBatch(
      { orderIds: [order.id], reasonCode: "scan_missed" },
      freshIntent(),
      reader.agent,
    ).expect(403);

    expect(await ctx.prisma.orderHandover.count()).toBe(0);
  });
});
