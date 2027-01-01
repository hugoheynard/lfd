/**
 * Régression : « Préparer le lot » d'un mois plein expirait (P2028), parce que
 * la constitution relisait chaque bon et écrivait client par client. Ici
 * 10 000 bons facturés à 500 clients, et 50 000 bons déjà réglés derrière : le
 * nombre de requêtes ne suit ni les bons, ni les clients, ni l'historique.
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

const PAYERS = 500;
const ORDERS_PER_PAYER = 20;
const ORDERS = PAYERS * ORDERS_PER_PAYER;
const SETTLED_ORDERS = 50_000;
/** 59 mesurées, comme avec un seul client. */
const MAX_OPERATIONS = 80;
const SLOW_TEST_MS = 120_000;

useCollectionReturnScene();

type Tx = Parameters<Parameters<typeof ctx.prisma.$transaction>[0]>[0];

/**
 * Recopie les lignes d'une table `n` fois, `changes` donnant ce qui distingue
 * chaque copie (`t` la ligne, `n` son rang). En SQL et sans déclencheurs :
 * passer ce volume par le vrai chemin prendrait des heures.
 */
async function copyRows(
  tx: Tx,
  table: string,
  copies: number,
  changes: Readonly<Record<string, string>>,
): Promise<void> {
  const columns = await tx.$queryRaw<readonly { readonly name: string }[]>`
    SELECT "column_name" AS "name" FROM information_schema.columns
     WHERE "table_schema" = 'public' AND "table_name" = ${table} AND "is_generated" = 'NEVER'`;
  const target = Prisma.raw(`"public"."${table}"`);
  const names = Prisma.raw(columns.map(({ name }) => `"${name}"`).join(", "));
  const values = Prisma.raw(
    Object.entries(changes)
      .map(([column, value]) => `'${column}', ${value}`)
      .join(", "),
  );
  await tx.$executeRaw`
    INSERT INTO ${target} (${names})
    SELECT ${names} FROM (
      SELECT (jsonb_populate_record(t, jsonb_build_object(${values}))).*
        FROM ${target} t CROSS JOIN generate_series(1, ${copies}::int) n) copy`;
}

/** Un client facturé d'un bon → `PAYERS` clients de `ORDERS_PER_PAYER` bons, et un historique réglé. */
async function multiplyScene(): Promise<void> {
  const order = await ctx.prisma.order.findFirstOrThrow({ select: { id: true } });
  await ctx.prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      // Les bons d'abord, d'un seul client ; puis tout le client, bons compris.
      const ownOrder = {
        id: `t."id" || '-' || n`,
        order_number: `'ORD-' || (1000000 + n)`,
        handover_token: `'copie-' || n`,
      };
      await copyRows(tx, "orders", ORDERS_PER_PAYER - 1, ownOrder);
      await copyRows(tx, "invoice_order", ORDERS_PER_PAYER - 1, {
        position: `t."position" + n`,
        order_id: `t."order_id" || '-' || n`,
        order_number: `'ORD-' || (1000000 + n)`,
      });
      const company = (column: string) => ({ [column]: `t."${column}" || '-' || n` });
      const copies = PAYERS - 1;
      await copyRows(tx, "companies", copies, {
        ...company("id"),
        reference: `'CP-' || n`,
        siret: `''`,
        raison_sociale: `t."raison_sociale" || ' ' || n`,
      });
      await copyRows(tx, "company_bank_accounts", copies, {
        ...company("id"),
        ...company("company_id"),
      });
      await copyRows(tx, "payment_mandates", copies, {
        ...company("id"),
        ...company("company_id"),
        reference: `t."reference" || '-' || n`,
      });
      await copyRows(tx, "memberships", copies, { ...company("id"), ...company("company_id") });
      await copyRows(tx, "invoice", copies, {
        ...company("id"),
        ...company("payer_company_id"),
        rank: `t."rank" + n`,
        number: `left(t."number", -6) || lpad((t."rank" + n)::text, 6, '0')`,
      });
      await copyRows(tx, "invoice_monthly_outcome", copies, {
        ...company("invoice_id"),
        ...company("payer_company_id"),
      });
      await copyRows(tx, "invoice_order", copies, {
        ...company("invoice_id"),
        order_id: `t."order_id" || '-c' || n`,
      });
      await copyRows(tx, "orders", copies, {
        id: `t."id" || '-c' || n`,
        order_number: `'ORD-' || (substr(t."order_number", 5)::bigint * 1000 + n)`,
        handover_token: `t."id" || '-c' || n`,
        ...company("company_id"),
        billed_company_id: `t."billed_company_id" || '-' || n`,
      });
      // L'historique : réglé, donc hors du lot, mais dans la fenêtre relue.
      await tx.$executeRaw`
        CREATE TEMP TABLE one_order ON COMMIT DROP AS
        SELECT * FROM "public"."orders" WHERE "id" = ${order.id}`;
      const columns = await tx.$queryRaw<readonly { readonly name: string }[]>`
        SELECT "column_name" AS "name" FROM information_schema.columns
         WHERE "table_schema" = 'public' AND "table_name" = 'orders' AND "is_generated" = 'NEVER'`;
      const names = Prisma.raw(columns.map(({ name }) => `"${name}"`).join(", "));
      await tx.$executeRaw`
        INSERT INTO "public"."orders" (${names})
        SELECT ${names} FROM (
          SELECT (jsonb_populate_record(t, jsonb_build_object('id', 'settled-' || n,
            'order_number', 'ORD-' || (5000000 + n), 'handover_token', 'settled-' || n))).*
            FROM one_order t CROSS JOIN generate_series(1, ${SETTLED_ORDERS}::int) n) copy`;
      await tx.$executeRaw`
        INSERT INTO "public"."order_collection"
          ("order_id", "state", "amount_cents", "settled_note", "settled_by_staff_id", "updated_at")
        SELECT 'settled-' || n, 'settled_otherwise', 100, 'réglé', 'staff-e2e', now()
          FROM generate_series(1, ${SETTLED_ORDERS}::int) n`;
    },
    { timeout: SLOW_TEST_MS },
  );
}

it(
  "10 000 bons de 500 clients se préparent en quelques dizaines de requêtes",
  async () => {
    const entityId = await setUpEntity(staff);
    await invoicedPayer(ctx, staff, entityId, closesAt);
    await staff()
      .post("/admin/accounting/monthly-invoices")
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    await multiplyScene();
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
    expect(await ctx.prisma.collectionNotice.count()).toBe(PAYERS);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow();
    const lines = await ctx.prisma.collectionBatchLine.findMany();
    expect(lines).toHaveLength(PAYERS);
    expect(new Set(lines.map((line) => line.orderCount))).toEqual(new Set([ORDERS_PER_PAYER]));
    expect(new Set(lines.map((line) => line.amountCents))).toEqual(
      new Set([invoice.totalTtcCents]),
    );
  },
  SLOW_TEST_MS,
);
