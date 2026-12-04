/**
 * E2E du **retrait des déclencheurs de transition** —
 * `20261204200000_le_retrait_des_declencheurs_de_transition`
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 3.1).
 *
 * Ce que seul le vrai SQL prouve : la migration contrôle d'abord que toute
 * facture 380 dont un bon est réglé par virement a sa ligne au registre, et
 * refuse de s'appliquer sinon ; sur un registre complet, elle retire les deux
 * déclencheurs et leur fonction. Un bon réglé sans facture 380 n'attend pas
 * de ligne.
 *
 * Le rejeu se fait par un client `pg` à part, dans une transaction toujours
 * annulée : le retour arrière repose les déclencheurs, puis le fichier de
 * migration est joué tel quel. Le registre incomplet s'obtient en effaçant
 * une ligne, déclencheur d'immuabilité suspendu dans cette même transaction —
 * c'est le sujet, et plus rien d'autre ne sait le faire.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";

import { FIRST_KEY, record, today, transferSinceMonthStart } from "./bank-transfer-scene.js";
import {
  closesAt,
  ctx,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { testDatabaseUrl } from "./setup-env.js";

useCollectionReturnScene();

const NAME = "20261204200000_le_retrait_des_declencheurs_de_transition";
const MIGRATION = join(process.cwd(), `prisma/migrations/${NAME}/migration.sql`);
const ROLLBACK = join(process.cwd(), `prisma/rollback/${NAME}.sql`);

const TRIGGERS_AND_FUNCTION = `
  SELECT (SELECT count(*)::int FROM pg_trigger
            WHERE tgname IN ('order_collection_settles_invoice',
                             'order_collection_settles_invoice_on_insert'))
       + (SELECT count(*)::int FROM pg_proc
            WHERE proname = 'invoice_transfer_settlement_from_order') AS n`;

/** Une entité, un payeur au virement, sa facture du mois réglée par la route. */
async function settledInvoice(): Promise<{ readonly id: string; readonly number: string }> {
  const entityId = await setUpEntity(staff);
  const payer = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub: "x3-settled" });
  await transferSinceMonthStart(entityId, payer);
  await staff()
    .post("/admin/accounting/monthly-invoices")
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  const invoice = await ctx.prisma.invoice.findFirstOrThrow({
    where: { payerCompanyId: payer, type: "380" },
  });
  await record(
    entityId,
    {
      amountCents: invoice.totalTtcCents,
      receivedOn: today(),
      reference: "VIR",
      invoiceIds: [invoice.id],
    },
    FIRST_KEY,
  ).expect(201);
  return { id: invoice.id, number: invoice.number };
}

interface Replayed {
  readonly error: Error | null;
  /** Déclencheurs et fonction présents avant la migration, puis après. */
  readonly before: number;
  readonly after: number;
}

/** Retour arrière, `prepare`, puis la migration, dans une transaction toujours annulée. */
async function replay(prepare: (client: Client) => Promise<void>): Promise<Replayed> {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  const count = async () => (await client.query<{ n: number }>(TRIGGERS_AND_FUNCTION)).rows[0]?.n;
  try {
    await client.query("BEGIN");
    await client.query(readFileSync(ROLLBACK, "utf8"));
    await prepare(client);
    const before = (await count()) ?? -1;
    try {
      await client.query(readFileSync(MIGRATION, "utf8"));
    } catch (error) {
      return {
        error: error instanceof Error ? error : new Error(String(error)),
        before,
        after: -1,
      };
    }
    return { error: null, before, after: (await count()) ?? -1 };
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

describe("la migration du retrait des déclencheurs de transition", () => {
  it("refuse de s'appliquer quand une facture réglée n'a pas sa ligne au registre, et la nomme", async () => {
    const invoice = await settledInvoice();

    const replayed = await replay(async (client) => {
      await client.query(
        `ALTER TABLE "public"."invoice_transfer_settlement" DISABLE TRIGGER "invoice_transfer_settlement_immutable"`,
      );
      await client.query(
        `DELETE FROM "public"."invoice_transfer_settlement" WHERE "invoice_id" = $1`,
        [invoice.id],
      );
      await client.query(
        `ALTER TABLE "public"."invoice_transfer_settlement" ENABLE TRIGGER "invoice_transfer_settlement_immutable"`,
      );
    });

    expect(replayed.error?.message).toMatch(/le_retrait_des_declencheurs_de_transition/u);
    expect(replayed.error?.message).toContain(invoice.number);
    expect(replayed.error?.message).toMatch(/rejouer la recopie/u);
  });

  it("s'applique sur un registre complet et retire les deux déclencheurs et leur fonction", async () => {
    await settledInvoice();

    const replayed = await replay(() => Promise.resolve());

    expect(replayed).toEqual({ error: null, before: 3, after: 0 });
  });

  it("un bon réglé sans facture 380 n'attend pas de ligne", async () => {
    const entityId = await setUpEntity(staff);
    const payer = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub: "x3-free" });
    const order = await ctx.prisma.order.findFirstOrThrow({
      where: { companyId: payer },
      select: { id: true },
    });

    const replayed = await replay(async (client) => {
      await client.query(
        `INSERT INTO "public"."order_collection"
           ("order_id", "state", "amount_cents", "bank_transfer_id", "settled_by_staff_id", "updated_at")
         VALUES ($1, 'settled_by_transfer', 100, 'vir_sans_facture', 'staff-e2e', now())
         ON CONFLICT ("order_id") DO UPDATE SET "state" = EXCLUDED."state",
           "bank_transfer_id" = EXCLUDED."bank_transfer_id",
           "settled_by_staff_id" = EXCLUDED."settled_by_staff_id"`,
        [order.id],
      );
    });

    expect(replayed).toEqual({ error: null, before: 3, after: 0 });
  });
});
