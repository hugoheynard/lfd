/**
 * E2E : les **quatre formes de compléments « geste commercial » à ramener en
 * production** (inventaire du 2026-12-15), au centime
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, § 4.2).
 *
 * Chacune est passée en livraison offerte, sous une mercuriale à −20 %, avec un
 * motif de revue qui n'est pas celui du geste. Ce que la facture du mois compte
 * HT — l'origine et son complément avant, le bon seul après — est le même.
 *
 * Et le pointage : l'équipe pointe déjà. La reprise fait tomber celui de
 * l'origine ET celui du complément, et la clôture ne propose plus ce dernier.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */

import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { BASE } from "./delivered-correction-scene.js";
import { invoiceOf } from "./delivered-review-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { legacyGestureOrder } from "./legacy-gesture-order-scene.js";
import { handOver } from "./order-factory.js";
import { placeServedOrder } from "./served-order.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

const ADDRESS = {
  label: "Hôtel",
  ligne1: "1 rue du Four",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};
const FEE_CENTS = 500;
const DEADLINE = "10:00";
/** Des articles du semis, un par ligne, chacun à son prix négocié. */
const SKUS = ["CHO-001-1", "CHO-002-1", "CHO-003-1", "CHO-004-1", "CHO-005-1"] as const;

interface Line {
  readonly quantity: number;
  /** Le prix de base du catalogue, et celui de la mercuriale (−20 %), en millicentimes. */
  readonly base: number;
  readonly negotiated: number;
}

const line = (quantity: number, base: number): Line => ({
  quantity,
  base,
  negotiated: (base * 4) / 5,
});

/** Les lignes d'une commande, la première portant le geste. */
interface Shape {
  readonly lines: readonly [Line, ...Line[]];
  readonly gestured: number;
  readonly offered: boolean;
  /** HT : ce que la facture compte, avant comme après. */
  readonly billedCents: number;
}

const ALL_OFFERED: Shape = {
  lines: [line(50, 119_000), line(15, 237_000), line(15, 151_000)],
  gestured: 50,
  offered: true,
  billedCents: 4_656,
};
const ALL_HALVED: Shape = {
  lines: [line(150, 127_900), line(25, 151_000), line(4, 1_043_000)],
  gestured: 150,
  offered: false,
  billedCents: 14_032,
};
const OFFERED_AMONG_FIVE: Shape = {
  lines: [
    line(15, 119_000),
    line(120, 127_900),
    line(3, 151_000),
    line(9, 189_000),
    line(20, 151_000),
  ],
  gestured: 15,
  offered: true,
  billedCents: 16_417,
};
const PARTIAL_ALONE: Shape = {
  lines: [line(7, 151_000)],
  gestured: 6,
  offered: false,
  billedCents: 483,
};

/** La commande livrée franco, au compte, sous sa mercuriale, et son complément d'hier. */
async function legacyOrderOf(shape: Shape) {
  const members = await gestureTeam(ctx);
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: "auth0|reprise" });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  await ctx.prisma.deliveryZone.create({
    data: {
      postalPrefixes: [ADDRESS.codePostal],
      label: "A",
      feeMode: "amount",
      feeValue: FEE_CENTS,
      b2bFeeMode: "amount",
      b2bFeeValue: FEE_CENTS,
      b2bFreeDeliveryThresholdCents: 1,
    },
  });
  const { id: addressId } = jsonBody<{ readonly id: string }>(
    await staff()
      .post(`/admin/companies/${company.id}/delivery-addresses`)
      .set(INTENT_KEY, freshIntent())
      .send({
        ...ADDRESS,
        isDefault: false,
        specs: {
          signatureRequired: null,
          note: "",
          slotList: { mode: "everyday", slots: [] },
          deliveryContact: null,
          gps: null,
          windowMode: "deadline",
          deadlines: { mode: "everyday", times: [DEADLINE] },
        },
      })
      .expect(201),
  );
  const articles = shape.lines.map((one, index) => ({ ...one, sku: SKUS[index] ?? "" }));
  for (const { sku, base } of articles) {
    await ctx.prisma.catalogItem.update({ where: { sku }, data: { priceMillicents: base } });
  }
  await staff()
    .post(`/admin/pricing/companies/${company.id}/mercuriale`)
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Mercuriale −20 %",
      validFrom: daysAgo(30),
      validTo: daysAgo(-300),
      lines: articles.map(({ sku, negotiated }) => ({ sku, unitPriceMillicents: negotiated })),
    })
    .expect(201);
  ctx.app.get(PricingMaterialsCache).invalidate();
  const origin = await placeServedOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    servedAt: new Date(daysAgo(1)),
    fulfillment: { method: "delivery", address: ADDRESS, addressId },
    window: { start: null, end: DEADLINE },
    lines: articles.map(({ sku, quantity }) => ({ sku, quantity })),
  });
  await handOver(ctx, origin);
  const supplement = await legacyGestureOrder(ctx, origin.id, members, {
    sku: SKUS[0],
    quantity: shape.gestured,
    offered: shape.offered,
  });
  return { members, origin, supplement, companyId: company.id };
}

async function pretaxOf(originId: string, orderIds: readonly string[]): Promise<number> {
  const { categories } = await invoiceOf(ctx, originId, orderIds);
  return categories.reduce((sum, category) => sum + category.taxableBaseCents, 0);
}

describe("les quatre formes de production", () => {
  it.each([
    ["50 × 0,952 € tous offerts, à côté de deux autres lignes : 46,56 €", ALL_OFFERED],
    ["150 × 1,0232 € tous à −50 %, à côté de deux autres lignes : 140,32 €", ALL_HALVED],
    ["15 × 0,952 € offerts parmi cinq lignes : 164,17 €", OFFERED_AMONG_FIVE],
    ["6 articles sur 7 à −50 %, seul article de la commande : 4,83 €", PARTIAL_ALONE],
  ])("🔴 %s HT avant et après", async (_case, shape) => {
    const { members, origin, supplement } = await legacyOrderOf(shape);
    const order = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
      select: { deliveryFeeCents: true, freeDeliveryWaivedCents: true },
    });
    expect(order).toEqual({ deliveryFeeCents: 0, freeDeliveryWaivedCents: FEE_CENTS });
    expect(await pretaxOf(origin.id, [origin.id, supplement.id])).toBe(shape.billedCents);

    await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: [supplement.id] });

    expect(await pretaxOf(origin.id, [origin.id])).toBe(shape.billedCents);
    const [first] = shape.lines;
    const notes = await ctx.prisma.deliveryNoteLine.findMany({
      where: { sku: SKUS[0], note: { orderId: origin.id } },
      orderBy: { id: "asc" },
      select: { quantity: true, unitPriceMillicents: true },
    });
    const rest = first.quantity - shape.gestured;
    expect(notes).toEqual([
      ...(rest === 0 ? [] : [{ quantity: rest, unitPriceMillicents: first.negotiated }]),
      {
        quantity: shape.gestured,
        unitPriceMillicents: shape.offered ? 0 : first.negotiated / 2,
      },
    ]);
  });
});

describe("le pointage", () => {
  it("🔴 tombe sur l'origine ET sur le complément ; la clôture ne propose plus le complément", async () => {
    const entityId = await setUpEntity(staff);
    const month = StatementMonth.containing(new Date()).cycle();
    // La facture du mois n'a pas encore de plancher : posé au mois d'avant, comme en production.
    await ctx.prisma.invoicingFloor.create({
      data: { id: true, floorAt: new Date(daysAgo(60)) },
    });
    const { members, origin, supplement, companyId } = await legacyOrderOf(ALL_HALVED);
    const closesAt = month.closesAt.toISOString();
    const payer = `${BASE}/closures/${closesAt}/companies/${companyId}`;
    await staff()
      .post(`${payer}/pointage`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: [origin.id, supplement.id], note: "vu" })
      .expect((response) => {
        expect([response.status, response.body]).toEqual([204, {}]);
      });
    const proposed = async () =>
      JSON.stringify((await staff().get(`${payer}?entityId=${entityId}`).expect(200)).body);
    expect(await proposed()).toContain(supplement.id);

    await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: [supplement.id] });

    const pointages = await ctx.prisma.orderPointage.findMany({
      where: { orderId: { in: [origin.id, supplement.id] } },
      select: { orderId: true, retractedAt: true },
    });
    expect(pointages).toHaveLength(2);
    expect(pointages.every((one) => one.retractedAt !== null)).toBe(true);
    expect(await proposed()).not.toContain(supplement.id);
    expect(await proposed()).toContain(origin.id);
    // Rien à repointer sur lui : une commande annulée n'est dans aucune facture à venir.
    await staff()
      .post(`${payer}/pointage`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: [supplement.id], note: "vu" })
      .expect((response) => {
        expect(response.status).toBeGreaterThanOrEqual(400);
      });
  });
});
