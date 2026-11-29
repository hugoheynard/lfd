import { randomUUID } from "node:crypto";
/**
 * **Le coût de l'arrêt du plan ne suit pas le nombre de commandes.**
 *
 * Régression : l'arrêt écrivait les BL un par un (≈10 allers-retours par
 * commande), et 15 commandes coûtaient 5 s contre la base de production —
 * la transaction de l'abonné était annulée par son délai (mesuré le 2026-11-28).
 *
 * Le compteur d'opérations (`SchemaOpsCounter`, une par appel ORM — l'unité
 * facturée) est lu pendant que l'abonné du commerce tourne, et lui seul :
 * les autres abonnés de l'arrêt (colisage, tournées) ont leur propre coût,
 * qui n'est pas celui de cette transaction.
 */
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { OnProductionDayClosed } from "../src/lafoliecoffee/orders/application/handlers/on-production-day-closed.handler.js";
import type { DurableDelivery } from "../src/platform/outbox/durable-event.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { DeliveryNoteDocuments } from "../src/lafoliecoffee/delivery-notes/application/services/delivery-note-documents.js";
import { DeliveryNoteVersionWriter } from "../src/lafoliecoffee/delivery-notes/domain/ports/delivery-note-version.writer.js";
import { DeliveryNoteVersionShapeError } from "../src/lafoliecoffee/delivery-notes/infrastructure/delivery-note-version.json.js";
import { bootstrapE2e, daysAgo, serviceDay, type E2eContext } from "./e2e-harness.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";
import { createUser } from "./factories.js";
import { cardProvidersDouble, settleCardPayments } from "./card-payments.js";

const MEMBER = "auth0|member";
const STAFF = "staff-e2e";
const SERVICE_DAY = serviceDay();
const SITE = {
  label: "Boutique",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

const cards = cardProvidersDouble("pi_day_closed_ops");
let ctx: E2eContext;
let counter: SchemaOpsCounter;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      {
        token: AdminTokenVerifier,
        value: { verify: () => Promise.resolve({ subject: STAFF, scopes: [] }) },
      },
      { token: CardProviders, value: cards },
    ],
  });
  counter = ctx.app.get(SchemaOpsCounter);
});

afterAll(async () => {
  await ctx.close();
});

async function freshDay(): Promise<string> {
  await ctx.reset();
  await createUser(ctx.prisma, { auth0Sub: MEMBER });
  return (await ctx.prisma.site.create({ data: { ...SITE, isDefault: true } })).id;
}

async function place(siteId: string): Promise<void> {
  await ctx
    .asSub(MEMBER)
    .post(`/orders`)
    .send({
      idempotencyKey: randomUUID(),
      salesTerms: null,
      companyId: null,
      requestedDeliveryDate: SERVICE_DAY,
      fulfillmentMethod: "pickup",
      requestedWindow: { start: "07:00", end: "08:00" },
      pickupAddressId: siteId,
      note: "",
      lines: [{ sku: "VIE-001-1", quantity: 1 }],
    })
    .expect(201);
  await settleCardPayments(ctx, cards.provider.issued);
}

/** Le premier passage de l'abonné échoue : son vrai passage se rejoue, seul, au balayage. */
class HeldBack extends TypeError {}

/**
 * Les opérations ORM de l'abonné du commerce à l'arrêt d'une journée de
 * `count` commandes. L'arrêt lance aussi le colisage et les tournées, en fond :
 * l'abonné est donc retenu au premier passage, et compté au balayage, quand
 * tout le reste s'est tu.
 */
async function subscriberOperationsFor(count: number): Promise<number> {
  const siteId = await freshDay();
  for (let index = 0; index < count; index += 1) {
    await place(siteId);
  }
  await ctx.drain();
  const subscriber = ctx.app.get(OnProductionDayClosed);
  const handle = subscriber.handle.bind(subscriber);
  let operations = 0;
  subscriber.handle = () => Promise.reject(new HeldBack("retenu pour la mesure"));
  try {
    await ctx.asSub(STAFF).post(`/admin/production/batch/${SERVICE_DAY}/close`).expect(201);
    await ctx.drain();
    subscriber.handle = async (delivery: DurableDelivery) => {
      const before = counter.total();
      await handle(delivery);
      operations += counter.total() - before;
    };
    await ctx.prisma.outboxDelivery.updateMany({ data: { nextAttemptAt: daysAgo(1) } });
    await ctx
      .http()
      .post("/admin/outbox/sweep")
      .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
      .expect(200);
    await ctx.drain();
  } finally {
    subscriber.handle = handle;
  }
  expect(await ctx.prisma.deliveryNote.count()).toBe(count);
  expect(await ctx.prisma.deliveryNoteVersion.count()).toBe(count);
  return operations;
}

describe("l'arrêt du plan écrit ses BL par lot", () => {
  it("l'abonné de dix commandes coûte exactement les opérations de celui de trois", async () => {
    const forThree = await subscriberOperationsFor(3);
    const forTen = await subscriberOperationsFor(10);

    expect(forThree).toBeGreaterThan(0);
    // Mesuré le 2026-11-29 : 18 et 18. Un par un, ≈10 de plus par commande.
    expect(forThree).toBeGreaterThan(0);
    expect(forTen).toBe(forThree);
  });

  it("une version dont la forme est inconnue du contrat est refusée par le lot", async () => {
    await subscriberOperationsFor(1);
    const note = await ctx.prisma.deliveryNote.findFirstOrThrow({
      select: { id: true, orderId: true, number: true },
    });
    const rendered = await ctx.app
      .get(DeliveryNoteDocuments)
      .clientNotes([{ orderId: note.orderId, number: note.number }]);
    const [first] = rendered;
    if (first === undefined) {
      throw new TypeError("aucun bon composé");
    }
    const widened = { ...first, note: { ...first.note, unknownField: "x" } };

    await expect(
      ctx.app.get(DeliveryNoteVersionWriter).recordMany([
        {
          noteId: note.id,
          contentVersion: 2,
          cause: "replanned",
          rendered: widened,
          recordedAt: new Date(0),
        },
      ]),
    ).rejects.toBeInstanceOf(DeliveryNoteVersionShapeError);
    expect(await ctx.prisma.deliveryNoteVersion.count({ where: { contentVersion: 2 } })).toBe(0);
  });
});
