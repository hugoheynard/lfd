/**
 * Régression : « Préparer le lot » d'un mois plein expirait (P2028), parce que
 * la constitution relisait le détail de chaque bon. Ici une clôture de
 * 10 000 bons facturés : le nombre de requêtes ne suit pas celui des bons.
 */
import { Prisma } from "../src/platform/database/client/client.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import {
  clock,
  closesAt,
  COLLECTION,
  ctx,
  HOUR_MS,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ORDERS = 10_000;
/** Mesuré à 59 ; un aller-retour par bon en ferait des milliers. */
const MAX_OPERATIONS = 100;
const SLOW_TEST_MS = 90_000;

useCollectionReturnScene();

/**
 * Multiplie le bon facturé, et sa place sur la facture. Recopié en SQL, sans
 * déclencheurs : passer 10 000 commandes par le vrai chemin prendrait une heure.
 */
async function copyInvoicedOrder(copies: number): Promise<void> {
  const columnsOf = async (table: string): Promise<Prisma.Sql> => {
    const rows = await ctx.prisma.$queryRaw<readonly { readonly name: string }[]>`
      SELECT "column_name" AS "name" FROM information_schema.columns
       WHERE "table_schema" = 'public' AND "table_name" = ${table} AND "is_generated" = 'NEVER'
       ORDER BY "ordinal_position"`;
    return Prisma.raw(rows.map(({ name }) => `"${name}"`).join(", "));
  };
  const orders = await columnsOf("orders");
  const links = await columnsOf("invoice_order");
  await ctx.prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.$executeRaw`
        INSERT INTO "public"."orders" (${orders})
        SELECT ${orders} FROM (
          SELECT (jsonb_populate_record(o, jsonb_build_object(
            'id', o."id" || '-' || n, 'order_number', 'ORD-' || (900000 + n),
            'handover_token', 'copie-' || n))).*
            FROM "public"."orders" o CROSS JOIN generate_series(1, ${copies}::int) n) c`;
      await tx.$executeRaw`
        INSERT INTO "public"."invoice_order" (${links})
        SELECT ${links} FROM (
          SELECT (jsonb_populate_record(l, jsonb_build_object('position', l."position" + n,
            'order_id', l."order_id" || '-' || n, 'order_number', 'ORD-' || (900000 + n)))).*
            FROM "public"."invoice_order" l CROSS JOIN generate_series(1, ${copies}::int) n) c`;
    },
    { timeout: SLOW_TEST_MS },
  );
}

it(
  "un lot de 10 000 bons facturés se prépare en quelques dizaines de requêtes",
  async () => {
    const entityId = await setUpEntity(staff);
    await invoicedPayer(ctx, staff, entityId, closesAt);
    await staff()
      .post("/admin/accounting/monthly-invoices")
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    await copyInvoicedOrder(ORDERS - 1);
    clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
    const counter = ctx.app.get(SchemaOpsCounter);
    const operations = (): number =>
      counter.snapshot().reduce((total, entry) => total + entry.operations, 0);

    const before = operations();
    await staff()
      .post(`${COLLECTION}/batches`)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(201);

    expect(operations() - before).toBeLessThan(MAX_OPERATIONS);
    expect(await ctx.prisma.orderCollection.count({ where: { state: "batched" } })).toBe(ORDERS);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow();
    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow();
    expect(line).toMatchObject({ orderCount: ORDERS, amountCents: invoice.totalTtcCents });
    await ctx.drain();
  },
  SLOW_TEST_MS,
);
