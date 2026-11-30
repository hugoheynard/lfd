/**
 * E2E du **prix d'un article remplacé** (`documentation/comptabilite/facturation/plan-prix-du-remplacement.md`, lots R1 et R2).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux et la
 * vraie lecture de la facture du mois :
 * - « au prix d'origine », un remplaçant plus cher : la base HT de chaque
 *   taux, la TVA et le TTC de la facture sont ceux d'avant, au centime —
 *   quantités égales ou différentes ;
 * - « au prix du remplacement » : aucun plafond, le client paie plus ;
 * - une proposition rangée avant le choix du prix se valide toujours.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { SubstitutionDesk } from "../src/lafoliecoffee/delivery-notes/domain/ports/substitution.desk.js";
import { approve, CROISSANT, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import { supplementStateOf } from "./delivered-supplement-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import {
  PAIN_AU_CHOCOLAT,
  proposeSubstitution,
  type SubstitutionSeed,
} from "./substitution-scene.js";

const DAY_MS = 24 * 60 * 60 * 1000;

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

/** La facture du mois de ces commandes, par la lecture et le calcul mêmes de la facture. */
async function invoiceOf(originId: string, orderIds: readonly string[]) {
  const settled = await supplementStateOf(ctx, originId);
  const day = new Date(`${settled.settledOn?.toISOString().slice(0, 10) ?? ""}T00:00:00.000Z`);
  const billable = await ctx.app
    .get(MonthlyInvoicingReader)
    .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));
  const orders = billable.filter((order) => orderIds.includes(order.orderId));
  expect(orders).toHaveLength(orderIds.length);
  const { invoice } = simulateInvoiceDossier(orders.map((order) => order.frozen));
  return {
    categories: invoice.vat.categories.map(({ rate, taxableBaseCents, vatCents }) => ({
      rate,
      taxableBaseCents,
      vatCents,
    })),
    totalCents: invoice.totalCents,
  };
}

/** `replaced` croissants sur 5 remplacés par `quantity` pains au chocolat, au prix `pricing`. */
async function substituted(seed: SubstitutionSeed) {
  const { author, approver } = await team(ctx);
  const origin = await remittedAccountOrder(ctx, 5);
  const before = await invoiceOf(origin.id, [origin.id]);
  const { proposalId, seen } = await proposeSubstitution(author.agent, origin.id, seed);
  const approval = await approve(ctx, approver.agent, proposalId);
  const supplementId = approval.result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  const after = await invoiceOf(origin.id, [origin.id, supplementId]);
  return { origin, seen, supplementId, before, after };
}

function painsFor(replaced: number, quantity: number, pricing: SubstitutionSeed["pricing"]) {
  return {
    replaced: { sku: CROISSANT, quantity: replaced },
    replacement: { sku: PAIN_AU_CHOCOLAT, quantity },
    pricing,
  };
}

describe("au prix de l'article d'origine — la facture du mois au centime", () => {
  it("🔴 2 croissants remplacés par 2 pains au chocolat plus chers : base de chaque taux, TVA et TTC inchangés", async () => {
    const { seen, before, after } = await substituted(painsFor(2, 2, "as_ordered"));

    expect(seen.pricing).toBe("as_ordered");
    expect(seen.ceilingCents).toBeGreaterThan(0);
    expect(after.categories).toEqual(before.categories);
    expect(after.totalCents).toBe(before.totalCents);
  });

  it("🔴 des quantités différentes : 3 pains au chocolat pour 2 croissants, la facture au centime", async () => {
    const { seen, before, after } = await substituted(painsFor(2, 3, "as_ordered"));

    expect(seen.ceilingCents).toBeGreaterThan(0);
    expect(after.categories).toEqual(before.categories);
    expect(after.totalCents).toBe(before.totalCents);
  });
});

describe("au prix de l'article de remplacement", () => {
  it("🔴 un remplaçant plus cher, sans plafond : le client paie plus qu'avant", async () => {
    const { seen, supplementId, before, after } = await substituted(painsFor(2, 2, "replacement"));

    expect(seen.ceilingCents).toBe(0);
    expect(await ctx.prisma.orderDiscount.count({ where: { orderId: supplementId } })).toBe(0);
    expect(after.totalCents).toBeGreaterThan(before.totalCents);
  });
});

describe("une proposition d'avant le choix du prix", () => {
  it("🔴 rangée sans `pricing`, elle se valide au plafond d'hier", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const { proposalId } = await proposeSubstitution(
      author.agent,
      origin.id,
      painsFor(2, 2, "as_ordered"),
    );
    const articles = {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2, saleUnit: "piece" as const },
    };
    const legacy = await ctx.app
      .get(SubstitutionDesk)
      .preview(origin.id, { lines: [articles] }, "legacy_ceiling");
    if (legacy.kind !== "possible") {
      throw new TypeError(`Aperçu d'hier refusé : ${legacy.message}`);
    }
    // La proposition telle qu'elle était rangée avant le choix du prix.
    const { correction, supplement, ceilingCents } = legacy.seen;
    await ctx.prisma.accountingAdjustmentProposal.update({
      where: { id: proposalId },
      data: {
        payload: articles,
        seen: {
          correction: { ...correction },
          supplement: {
            totalHtCents: supplement.totalHtCents,
            totalCents: supplement.totalCents,
            unitPrices: supplement.unitPrices.map((line) => ({ ...line })),
          },
          ceilingCents,
        },
      },
    });

    const approval = await approve(ctx, approver.agent, proposalId);

    const supplementId = approval.result["supplementOrderId"];
    expect(typeof supplementId).toBe("string");
    const placed = await supplementStateOf(ctx, String(supplementId));
    expect(placed.totalCents).toBe(supplement.totalCents);
    expect(placed.discountCents).toBe(ceilingCents);
  });
});

describe("une proposition rangée à une ligne, au prix choisi", () => {
  it("🔴 le remplacé et le remplaçant à la racine : elle se relit en une ligne et se valide au prix choisi", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const { proposalId, seen } = await proposeSubstitution(
      author.agent,
      origin.id,
      painsFor(2, 2, "as_ordered"),
    );
    // La proposition telle qu'elle était rangée avant les lignes.
    await ctx.prisma.accountingAdjustmentProposal.update({
      where: { id: proposalId },
      data: {
        payload: {
          replaced: { sku: CROISSANT, quantity: 2 },
          replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2, saleUnit: "piece" },
          pricing: "as_ordered",
        },
      },
    });

    const approval = await approve(ctx, approver.agent, proposalId);

    const placed = await supplementStateOf(ctx, String(approval.result["supplementOrderId"]));
    expect(placed.totalCents).toBe(seen.supplement.totalCents);
    expect(placed.discountCents).toBe(seen.ceilingCents);
  });
});
