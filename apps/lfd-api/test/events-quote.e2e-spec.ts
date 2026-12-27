/**
 * E2E **le type et le devis d'un événement**
 * (`documentation/evenements/les-evenements.md`, § 9).
 *
 * Ce que seul le vrai SQL et le vrai câblage prouvent :
 * - le devis et son état sont lus en comptabilité par le canal ;
 * - un devis ne se rattache qu'à un événement, et à son client ;
 * - un événement interne n'a ni client ordinaire ni devis, `CHECK` compris.
 *
 * Doublée : la signature du jeton staff.
 */
import type { EventDetailView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, seedCustomer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { completeEntity } from "./write-replay/seeds.js";

const ROUTE = "/admin/events";
const QUOTES = "/admin/accounting/manual-quotes";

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

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

async function eventOf(customer: Awaited<ReturnType<typeof seedCustomer>>): Promise<string> {
  const id = await createEvent(ctx, serviceDay(10), serviceDay(11));
  await admin().patch(`${ROUTE}/${id}`).send({ kind: "customer" }).expect(204);
  await admin()
    .put(`${ROUTE}/${id}/order-terms`)
    .send({ ...customer, settlement: "transfer", deposit: null })
    .expect(204);
  return id;
}

/** Un brouillon de devis libre, par sa vraie route. */
async function draftQuote(legalEntityId: string, companyId: string): Promise<string> {
  const response = await admin()
    .post(QUOTES)
    .set(INTENT_KEY, freshIntent())
    .send({
      legalEntityId,
      activityId: "btob-sales-pf",
      buyer: { kind: "company", companyId },
      deliveredOn: serviceDay(10),
      deliveredUntil: serviceDay(11),
      payment: { choice: "transfer" },
      entries: [
        {
          kind: "line",
          line: {
            label: "Cocktail",
            quantityThousandths: 1_000,
            unitPriceMillicents: 1_000_000,
            vatRate: 10,
          },
        },
      ],
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function detail(eventId: string): Promise<EventDetailView> {
  return jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
}

async function refused(eventId: string, quoteId: string, status: number): Promise<string> {
  const response = await admin().put(`${ROUTE}/${eventId}/quote`).send({ quoteId }).expect(status);
  return jsonBody<{ code: string }>(response).code;
}

describe("le devis d'un événement", () => {
  it("se rattache, son état suit la comptabilité, et se détache", async () => {
    const who = await seedCustomer(ctx);
    const id = await eventOf(who);
    const quoteId = await draftQuote(await completeEntity(ctx), who.companyId);

    await admin().put(`${ROUTE}/${id}/quote`).send({ quoteId }).expect(204);
    await admin().put(`${ROUTE}/${id}/quote`).send({ quoteId }).expect(204);
    expect((await detail(id)).quote).toMatchObject({ id: quoteId, state: "draft" });
    expect((await detail(id)).quote).not.toHaveProperty("companyId");

    await admin().post(`${QUOTES}/${quoteId}/send`).set(INTENT_KEY, freshIntent()).expect(204);
    expect((await detail(id)).quote?.state).toBe("sent");

    const internal = await admin().patch(`${ROUTE}/${id}`).send({ kind: "internal" }).expect(409);
    expect(jsonBody<{ code: string }>(internal).code).toBe("events.quote.linked");

    await admin().put(`${ROUTE}/${id}/quote`).send({ quoteId: null }).expect(204);
    expect((await detail(id)).quote).toBeNull();
  });

  it("refuse le devis d'un autre client, déjà pris, ou inconnu", async () => {
    const who = await seedCustomer(ctx);
    const entity = await completeEntity(ctx);
    const [first, second] = [await eventOf(who), await eventOf(who)];
    const quoteId = await draftQuote(entity, who.companyId);
    await admin().put(`${ROUTE}/${first}/quote`).send({ quoteId }).expect(204);
    expect(await refused(second, quoteId, 409)).toBe("events.quote.taken");

    const other = await draftQuote(entity, (await seedCustomer(ctx)).companyId);
    expect(await refused(second, other, 409)).toBe("events.quote.other_buyer");
    expect(await refused(second, "inconnu", 404)).toBe("events.quote.not_found");
    expect((await detail(second)).quote).toBeNull();
  });
});

describe("un événement interne", () => {
  it("refuse un client ordinaire, et la base refuse un devis", async () => {
    const id = await createEvent(ctx);
    await admin().patch(`${ROUTE}/${id}`).send({ kind: "internal" }).expect(204);
    expect((await detail(id)).kind).toBe("internal");
    const who = await seedCustomer(ctx);
    const response = await admin()
      .put(`${ROUTE}/${id}/order-terms`)
      .send({ ...who, settlement: "transfer", deposit: null })
      .expect(409);
    expect(jsonBody<{ code: string }>(response).code).toBe("events.kind.customer_for_internal");

    const where = { id };
    await expect(ctx.prisma.event.update({ where, data: { quoteId: "q" } })).rejects.toThrow(
      /event_internal_without_quote/u,
    );
    await expect(ctx.prisma.event.update({ where, data: { kind: "autre" } })).rejects.toThrow(
      /event_kind_known/u,
    );
  });
});
