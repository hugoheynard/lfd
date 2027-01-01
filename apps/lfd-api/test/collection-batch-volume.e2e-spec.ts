/**
 * Régression : « Préparer le lot » de décembre 2026 rendait une 500 (P2028).
 * La clôture portait plus d'un millier de bons : les relire sous verrou
 * dépassait les 5 s par défaut de la transaction, et chaque bon s'écrivait
 * ensuite par son propre aller-retour.
 */
import { OrderCollection } from "../src/lafoliecoffee/accounting/domain/entities/order-collection.js";
import { OrderCollectionRepository } from "../src/lafoliecoffee/accounting/domain/ports/order-collection.repository.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import {
  client,
  collectingEntity,
  constitute,
  ctx,
  mandated,
  orderOf,
  stateOf,
  useCollectionBatchScene,
} from "./collection-batch-scene.js";
import { daysAgo } from "./e2e-harness.js";

/** Plus que les 5 s par défaut de Prisma. */
const HELD_MS = 6_000;
const SLOW_TEST_MS = 40_000;
const MONTH_OF_ORDERS = 1_500;

useCollectionBatchScene();

it(
  "une constitution qui dépasse 5 s aboutit",
  async () => {
    const entity = await collectingEntity();
    const port = await client("Boulangerie du Port");
    await mandated(entity, port);
    const order = await orderOf(port);

    // Un autre geste tient la ligne du bon : la constitution l'attend, dans sa transaction.
    let locked = (): void => undefined;
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = ctx.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "public"."orders" WHERE "id" = ${order.id} FOR UPDATE`;
        locked();
        await new Promise((resolve) => setTimeout(resolve, HELD_MS));
      },
      { timeout: HELD_MS * 2 },
    );
    await isLocked;

    const [batchIds] = await Promise.all([constitute(entity), holder]);

    expect(batchIds).toHaveLength(1);
    expect(await stateOf(order.id)).toBe("batched");
  },
  SLOW_TEST_MS,
);

it("les états d'un mois de bons s'écrivent en une requête, neufs comme réécrits", async () => {
  const repository = ctx.app.get(OrderCollectionRepository);
  const counter = ctx.app.get(SchemaOpsCounter);
  const operations = (): number =>
    counter.snapshot().reduce((total, entry) => total + entry.operations, 0);
  const createdAt = new Date(daysAgo(2));
  const excludedAt = new Date(daysAgo(1));
  const collections = Array.from({ length: MONTH_OF_ORDERS }, (_, index) =>
    OrderCollection.due(`order-${String(index)}`, index + 1, createdAt),
  );

  const before = operations();
  await repository.saveAll(collections);
  for (const collection of collections) {
    collection.exclude("no_mandate", excludedAt);
  }
  await repository.saveAll(collections);
  expect(operations() - before).toBe(2);

  expect(await ctx.prisma.orderCollection.count()).toBe(MONTH_OF_ORDERS);
  expect(await ctx.prisma.orderCollection.findUnique({ where: { orderId: "order-41" } })).toEqual({
    orderId: "order-41",
    state: "excluded",
    batchId: null,
    lineRank: null,
    exclusionReason: "no_mandate",
    amountCents: 42,
    settledNote: null,
    settledByStaffId: null,
    bankTransferId: null,
    updatedAt: excludedAt,
  });
});
