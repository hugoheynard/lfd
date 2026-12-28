/**
 * **Folie Event — la facture de chaque achat et l'avoir de chaque
 * remboursement** (`plan-e5.md`, § 12.5, lot E5.6), sur le vrai Postgres :
 *
 * - « payer » demande l'adresse de facturation ;
 * - l'encaissement écrit le fait `folie_event_purchase.paid`, et l'abonné
 *   de Folie Event émet la facture dans sa propre transaction, vendue par
 *   `folie-event`, sans e-mail — le commerce l'ignore ;
 * - « mes billets » la télécharge ;
 * - un remboursement d'une commande facturée émet son avoir ;
 * - une facture refusée attend dans « Factures à reprendre », et se reprend.
 */
import { Buffer } from "node:buffer";

import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { nextEmail, nextIp } from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  newSecret,
  SECRET_HEADER,
  SELECTIONS,
  hold,
  linkAccount,
  pay,
  paying,
  sellingEvent,
  settled,
  ticked,
  type Opened,
} from "./folie-event-purchases-scene.js";
import type { ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_inv"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 937);
  await linkAccount(ctx, arcs);
});

/** La boîte d'envoi, relayée jusqu'au calme. */
async function relayAll(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < 4; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
}

async function paidAndInvoiced(event: ReadyEvent, count = 2) {
  const buyer = await paying(ctx, event, count);
  await settled(ctx, buyer);
  await relayAll();
  return buyer;
}

/** Une sélection ouverte SANS adresse de facturation. */
async function bareSelection(event: ReadyEvent): Promise<Opened> {
  const response = await ctx
    .http()
    .post(SELECTIONS)
    .set("x-lfc-client-ip", nextIp())
    .send({
      eventSlug: event.slug,
      email: nextEmail("sans"),
      name: "Léa",
      language: "fr",
      secret: newSecret(),
    })
    .expect(201);
  return jsonBody<Opened>(response);
}

function download(token: string) {
  return ctx
    .http()
    .get("/folie-event/public/tickets/invoice")
    .set("x-folie-event-access-token", token)
    .buffer()
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    });
}

describe("Folie Events — la facture de chaque achat (plan-e5 § 12.5)", () => {
  it("« payer » refuse une place payante sans adresse de facturation, et l'adresse se donne", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const selection = await bareSelection(event);
    await hold(ctx, event, selection, 1).expect(202);

    const refused = await pay(ctx, selection).expect(409);
    expect(JSON.stringify(refused.body)).toContain("adresse de facturation");

    await ctx
      .http()
      .put(`${SELECTIONS}/${selection.id}/billing`)
      .set("x-lfc-client-ip", nextIp())
      .set(SECRET_HEADER, selection.secret)
      .send({ line1: "1 place", postalCode: "73000", city: "Chambéry", countryCode: "France" })
      .expect(400);
    await ctx
      .http()
      .put(`${SELECTIONS}/${selection.id}/billing`)
      .set("x-lfc-client-ip", nextIp())
      .set(SECRET_HEADER, selection.secret)
      .send({ line1: "1 place", postalCode: "73000", city: "Chambéry", countryCode: "FR" })
      .expect(204);
    await ticked(ctx, selection);
    await pay(ctx, selection).expect(200);
  });

  it("encaissée : une facture vendue par Folie Events, acquittée, sans e-mail, téléchargeable par « mes billets »", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paidAndInvoiced(event);

    const link = await ctx.prisma.folieEventPurchaseInvoice.findUniqueOrThrow({
      where: { purchaseId: buyer.purchaseId },
    });
    const invoice = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: link.invoiceId } });
    expect(invoice).toMatchObject({
      issuingApplication: "folie-event",
      buyerKind: "one_off_person",
      legalEntityId: arcs,
    });
    expect(invoice.number).toContain("-ARC-");
    // Le commerce ignore une pièce qui n'est pas la sienne : ni e-mail, ni échec d'envoi.
    const notices = await ctx.prisma.activityEvent.count({
      where: { type: { in: ["invoice.notice_sent", "invoice.notice_failed"] } },
    });
    expect(notices).toBe(0);

    const token = ctx.app
      .get(AccessTokens, { strict: false })
      .issue({ kind: "purchase", id: buyer.purchaseId });
    const served = await download(token).expect(200);
    expect(served.headers["content-type"]).toBe("application/pdf");
    expect(Buffer.from(jsonBody<Uint8Array>(served)).subarray(0, 5).toString("latin1")).toBe(
      "%PDF-",
    );
    await download("faux").expect(404);
  });

  it("le fait relivré ne prend pas un second numéro", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paidAndInvoiced(event, 1);

    await ctx
      .asSub("staff-e2e")
      .post(`/folie-event/admin/purchases/${buyer.purchaseId}/invoice`)
      .expect(204);

    expect(await ctx.prisma.invoice.count({ where: { issuingApplication: "folie-event" } })).toBe(
      1,
    );
  });

  it("un remboursement d'une commande facturée émet son avoir, du montant rendu", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paidAndInvoiced(event);
    const [first] = await ctx.prisma.folieEventTicket.findMany({
      where: { purchaseId: buyer.purchaseId },
      orderBy: { id: "asc" },
    });

    await ctx
      .asSub("staff-e2e")
      .post(`/folie-event/admin/purchases/${buyer.purchaseId}/refunds`)
      .set(INTENT_KEY, freshIntent())
      .send({ ticketIds: [first?.id ?? ""] })
      .expect(204);

    const [note] = await ctx.prisma.folieEventPurchaseCreditNote.findMany({
      where: { purchaseId: buyer.purchaseId },
    });
    const creditNote = await ctx.prisma.invoice.findUniqueOrThrow({
      where: { id: note?.creditNoteId ?? "" },
    });
    expect(creditNote).toMatchObject({ type: "381", issuingApplication: "folie-event" });
    expect(creditNote.totalTtcCents).toBe(first?.printPriceCents);
  });

  it("refusée : la commande attend dans « Factures à reprendre », puis se reprend une fois corrigée", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 1);
    const purchase = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: buyer.purchaseId },
    });
    // Une commande payée avant que l'adresse ne soit demandée.
    const selection = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
      where: { id: purchase.selectionId },
    });
    await ctx.prisma.$executeRaw`
      UPDATE "folie_event"."selection" SET "billing" = NULL WHERE "id" = ${purchase.selectionId}`;
    await settled(ctx, buyer);
    await relayAll();

    const listed = await ctx
      .asSub("staff-e2e")
      .get(`/folie-event/admin/events/${event.id}/invoice-refusals`)
      .expect(200);
    expect(jsonBody<readonly { purchaseId: string; reasons: string[] }[]>(listed)).toEqual([
      expect.objectContaining({
        purchaseId: buyer.purchaseId,
        reasons: [expect.stringContaining("adresse de facturation")],
      }),
    ]);
    await ctx
      .asSub("staff-e2e")
      .post(`/folie-event/admin/purchases/${buyer.purchaseId}/invoice`)
      .expect(409);
    // Régression : le refus défaisait sa propre trace, l'essai de l'équipe ne se comptait pas.
    const retried = await ctx
      .asSub("staff-e2e")
      .get(`/folie-event/admin/events/${event.id}/invoice-refusals`)
      .expect(200);
    expect(jsonBody<readonly unknown[]>(retried)).toEqual([
      expect.objectContaining({ purchaseId: buyer.purchaseId, attempts: 2 }),
    ]);

    await ctx.prisma.folieEventSelection.update({
      where: { id: selection.id },
      data: { billing: selection.billing ?? {} },
    });
    await ctx
      .asSub("staff-e2e")
      .post(`/folie-event/admin/purchases/${buyer.purchaseId}/invoice`)
      .expect(204);
    const after = await ctx
      .asSub("staff-e2e")
      .get(`/folie-event/admin/events/${event.id}/invoice-refusals`)
      .expect(200);
    expect(jsonBody<readonly unknown[]>(after)).toEqual([]);
    await ctx
      .asSub("staff-e2e")
      .get("/folie-event/admin/events/inconnu/invoice-refusals")
      .expect(404);
  });
});
