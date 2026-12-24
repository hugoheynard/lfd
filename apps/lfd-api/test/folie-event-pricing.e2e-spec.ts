/**
 * E2E du **tarif payant** de Folie Event (`plan-e4.md`, lot E4.2) : comment un
 * événement se paie, l'échelle de prix d'un tarif, la simulation de recette,
 * et la recopie sur les dates d'un rendez-vous. Publier un payant se prouve
 * dans `folie-event-paid-publication.e2e-spec.ts`.
 *
 * Le vrai Postgres prouve ce que le code seul ne tient pas : les colonnes
 * `NUMERIC(5,2)` relues sans flottant, les refus de la base (marche hors
 * bornes, `sold` au-delà de `taken`, une marche supprimée) et le mur.
 */
import type {
  FolieEventEventView,
  FolieEventPriceHistoryView,
  FolieEventRecurringEventView,
  FolieEventRecurringPreviewView,
  FolieEventRevenueSimulationView as SimulationView,
} from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { weekdayOf } from "../src/folie-event/programme/recurring/domain/services/recurring-calendar.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { resent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const EVENTS = `${EVENT_ROOT}/events`;
const RECURRING = `${EVENT_ROOT}/recurring-events`;
const TODAY = instantToLocal(new Date()).day;
const PARTY_DAY = addDays(TODAY, 30);
/** Une marche datée dans trois jours : jamais une date du calendrier. */
const PRICE_RISES_ON = addDays(TODAY, 3);

let ctx: E2eContext;
let arcs: string;
let isere: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);
async function created(path: string, body: object): Promise<string> {
  const response = await admin().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
  return jsonBody<{ id: string }>(response).id;
}
const venue = (legalEntityId: string) =>
  created(`${EVENT_ROOT}/venues`, {
    legalEntityId,
    name: "La Terrasse",
    address: {
      line1: "Front de neige",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    },
    maxAttendance: 800,
  });

const PAYMENT = {
  vatRatePercent: 5.5,
  holdMinutes: 12,
  latePaymentPolicy: "overbook",
  paymentMethods: ["card"],
  cardAccount: "lfc-stripe",
};
const TICKET = {
  name: { fr: "Plein tarif" },
  priceCents: 1500,
  quota: null,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
};

/** Un brouillon d'une séance de quatre places, un tarif payant à 15 €, borné de 10 à 30 €. */
async function paidDraft(legalEntityId = arcs): Promise<{ id: string; ticketTypeId: string }> {
  const id = await created(EVENTS, {
    legalEntityId,
    title: { fr: "Années 80" },
    venueId: await venue(legalEntityId),
    themeId: null,
  });
  const session = {
    day: PARTY_DAY,
    startTime: "22:00",
    durationMinutes: 300,
    doorsMinutesBefore: 30,
    capacity: 4,
  };
  await admin()
    .put(`${EVENTS}/${id}/sessions`)
    .send({ version: 1, sessions: [session] })
    .expect(204);
  await admin()
    .put(`${EVENTS}/${id}/ticket-types`)
    .send({ version: 2, ticketTypes: [{ ...TICKET, floorCents: 1000, ceilingCents: 3000 }] })
    .expect(204);
  const [type] = await ctx.prisma.folieEventTicketType.findMany({ where: { eventId: id } });
  return { id, ticketTypeId: type?.id ?? "" };
}

describe("Folie Events — comment un événement se paie (plan-e4, § 5.1)", () => {
  it("se règle, se relit sans flottant, se journalise une fois, et se refuse hors bornes", async () => {
    const { id } = await paidDraft();
    const put = (body: object) => admin().put(`${EVENTS}/${id}/payment`).send(body);
    await put({ version: 3, ...PAYMENT }).expect(204);
    await put({ version: 4, ...PAYMENT }).expect(204);
    const row = await ctx.prisma.folieEventEvent.findUniqueOrThrow({ where: { id } });
    expect(row.vatRatePercent?.toString()).toBe("5.5");
    expect(row).toMatchObject({
      holdMinutes: 12,
      latePaymentPolicy: "overbook",
      paymentMethods: ["card"],
      cardAccount: "lfc-stripe",
      version: 4,
    });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.payment_changed" },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({ legalEntityId: arcs });
    expect(JSON.stringify(facts[0]?.payload)).toContain("garde 12 min");
    await put({ version: 4, ...PAYMENT, holdMinutes: 45 }).expect(400);
    await put({ version: 4, ...PAYMENT, vatRatePercent: 5.555 }).expect(400);
  });

  it("un tarif renvoyé tel que l'écran le lit garde son taux et ses bornes", async () => {
    const { id, ticketTypeId } = await paidDraft();
    await admin()
      .put(`${EVENTS}/${id}/ticket-types`)
      .send({ version: 3, ticketTypes: [{ ...TICKET, id: ticketTypeId, vatRatePercent: 20 }] })
      .expect(204);
    const view = jsonBody<FolieEventEventView>(await admin().get(`${EVENTS}/${id}`).expect(200));
    const { version, ticketTypes } = view;
    const renamed = ticketTypes.map((type) => ({ ...resent(type), name: { fr: "Plein" } }));
    await admin()
      .put(`${EVENTS}/${id}/ticket-types`)
      .send({ version, ticketTypes: renamed })
      .expect(204);
    const row = await ctx.prisma.folieEventTicketType.findUniqueOrThrow({
      where: { id: ticketTypeId },
    });
    expect(row).toMatchObject({ floorCents: 1000, ceilingCents: 3000, hidden: false });
    expect(row.vatRatePercent?.toString()).toBe("20");
  });

  it("l'écran relit tout ce qu'il règle : paiement, taux qui s'applique, bornes et échelle", async () => {
    const { id, ticketTypeId } = await paidDraft();
    await admin()
      .put(`${EVENTS}/${id}/payment`)
      .send({ version: 3, ...PAYMENT })
      .expect(204);
    const dated = { day: PRICE_RISES_ON, time: "12:00" };
    await admin()
      .put(`${EVENTS}/${id}/ticket-types/${ticketTypeId}/price-steps`)
      .send({
        version: 4,
        steps: [{ fromRank: null, fromAt: dated, priceCents: 2000 }],
        manualPriceCents: 1200,
      })
      .expect(204);

    const view = jsonBody<FolieEventEventView>(await admin().get(`${EVENTS}/${id}`).expect(200));

    expect(view.payment).toEqual(PAYMENT);
    expect(view.ticketTypes[0]).toMatchObject({
      vatRatePercent: null,
      resolvedVatRatePercent: 5.5,
      floorCents: 1000,
      ceilingCents: 3000,
      hidden: false,
      steps: [
        { fromRank: null, fromAt: dated, priceCents: 2000, byHand: false },
        { priceCents: 1200, byHand: true },
      ],
    });
    expect(JSON.stringify(view)).not.toContain("staff");
  });

  it("n'existe pas hors des sociétés de la personne", async () => {
    const { id } = await paidDraft(isere);
    await marie()
      .put(`${EVENTS}/${id}/payment`)
      .send({ version: 3, ...PAYMENT })
      .expect(404);
    await marie().get(`${EVENTS}/${id}/revenue-simulation`).expect(404);
    await marie().get(`${EVENTS}/${id}/card-accounts`).expect(404);
    await admin().get(`${EVENTS}/inconnu/revenue-simulation`).expect(404);
  });

  it("la base refuse une garde hors de 5 à 30 minutes et un moyen inconnu", async () => {
    const { id } = await paidDraft();
    const events = ctx.prisma.folieEventEvent;
    await expect(events.update({ where: { id }, data: { holdMinutes: 31 } })).rejects.toThrow();
    await expect(
      events.update({ where: { id }, data: { paymentMethods: ["cash"] } }),
    ).rejects.toThrow();
  });

  it("refuse de publier un payant sans réglage, et en dit les gestes", async () => {
    const { id } = await paidDraft();
    const posterUrl = await poster(ctx, 913);
    const event = await ctx.prisma.folieEventEvent.findUniqueOrThrow({ where: { id } });
    await admin()
      .put(`${EVENTS}/${id}/details`)
      .send({
        version: event.version,
        title: { fr: "Années 80" },
        text: null,
        posterUrl,
        slug: "annees-80",
        opensAt: null,
        venueId: event.venueId,
        themeId: null,
      })
      .expect(204);
    const refused = await admin()
      .post(`${EVENTS}/publish`)
      .send({ events: [{ id, version: event.version + 1 }] })
      .expect(409);
    const message = jsonBody<{ message: string }>(refused).message;
    expect(message).toContain("donnez un taux de TVA à l'événement, ou à « Plein tarif »");
    expect(message).toContain("cochez la carte, le seul moyen de paiement ouvert");
  });
});

describe("Folie Events — l'échelle de prix d'un tarif (plan-e4, § 5.5)", () => {
  const steps = (id: string, ticketTypeId: string) =>
    `${EVENTS}/${id}/ticket-types/${ticketTypeId}/price-steps`;

  it("se règle, se journalise, ne s'empile pas rejouée, et la simulation la lit", async () => {
    const { id, ticketTypeId } = await paidDraft();
    await admin()
      .put(`${EVENTS}/${id}/payment`)
      .send({ version: 3, ...PAYMENT })
      .expect(204);
    const body = {
      version: 4,
      steps: [
        { fromRank: 3, fromAt: null, priceCents: 2000 },
        { fromRank: null, fromAt: { day: PRICE_RISES_ON, time: "12:00" }, priceCents: 2500 },
      ],
      manualPriceCents: null,
    };
    await admin().put(steps(id, ticketTypeId)).send(body).expect(204);
    await admin()
      .put(steps(id, ticketTypeId))
      .send({ ...body, version: 5 })
      .expect(204);
    const rows = await ctx.prisma.folieEventTicketTypePriceStep.findMany({
      where: { ticketTypeId, archivedAt: null },
      orderBy: { position: "asc" },
    });
    expect(rows.map(({ fromRank, priceCents }) => [fromRank, priceCents])).toEqual([
      [3, 2000],
      [null, 2500],
    ]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_ticket_type.price_changed" },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ subjectId: ticketTypeId, payload: { eventId: id, from: [] } });

    const simulation = jsonBody<SimulationView>(
      await admin().get(`${EVENTS}/${id}/revenue-simulation`).expect(200),
    );
    expect(simulation.revenueCents).toBe(2 * 1500 + 2 * 2000);
    expect(simulation.ticketTypes[0]).toMatchObject({
      id: ticketTypeId,
      seats: 4,
      vatRatePercent: 5.5,
    });
  });

  it("un prix à la main se signe, se date, et passe devant les marches", async () => {
    const { id, ticketTypeId } = await paidDraft();
    const body = {
      version: 3,
      steps: [{ fromRank: 2, fromAt: null, priceCents: 2000 }],
      manualPriceCents: 1200,
    };
    await admin().put(steps(id, ticketTypeId)).send(body).expect(204);
    await admin()
      .put(steps(id, ticketTypeId))
      .send({ ...body, version: 4 })
      .expect(204);
    const manual = await ctx.prisma.folieEventTicketTypePriceStep.findMany({
      where: { ticketTypeId, manualBy: { not: null } },
    });
    expect(manual).toHaveLength(1);
    expect(manual[0]?.fromAt).not.toBeNull();
    const simulation = jsonBody<SimulationView>(
      await admin().get(`${EVENTS}/${id}/revenue-simulation`).expect(200),
    );
    expect(simulation.revenueCents).toBe(4 * 1200);
  });

  it("l'historique dit quel prix, avant, après et par qui, derrière le mur", async () => {
    const { id, ticketTypeId } = await paidDraft();
    const step = (priceCents: number) => ({ fromRank: 2, fromAt: null, priceCents });
    const set = (version: number, priceCents: number) =>
      admin()
        .put(steps(id, ticketTypeId))
        .send({ version, steps: [step(priceCents)], manualPriceCents: null })
        .expect(204);
    await set(3, 2000);
    await set(4, 2500);
    await paidDraft();

    const { changes, truncated } = jsonBody<FolieEventPriceHistoryView>(
      await admin().get(`${EVENTS}/${id}/price-history`).expect(200),
    );
    expect(truncated).toBe(false);
    expect(changes.map(({ source, from, to }) => ({ source, from, to }))).toEqual([
      {
        source: "steps",
        from: ["dès le 2e billet : 20,00 €"],
        to: ["dès le 2e billet : 25,00 €"],
      },
      { source: "steps", from: [], to: ["dès le 2e billet : 20,00 €"] },
      { source: "ticket_types", from: [], to: [expect.stringContaining("15,00 €")] },
    ]);
    expect(changes[0]).toMatchObject({ subject: "Plein tarif · Années 80" });
    expect(changes[0]?.by).not.toBeNull();

    const theirs = await paidDraft(isere);
    await marie().get(`${EVENTS}/${theirs.id}/price-history`).expect(404);
  });

  it("refuse une marche hors bornes, et la base aussi", async () => {
    const { id, ticketTypeId } = await paidDraft();
    const outside = {
      version: 3,
      steps: [{ fromRank: 2, fromAt: null, priceCents: 3500 }],
      manualPriceCents: null,
    };
    await admin().put(steps(id, ticketTypeId)).send(outside).expect(400);
    const inside = { ...outside, steps: [{ fromRank: 2, fromAt: null, priceCents: 2500 }] };
    await admin().put(steps(id, ticketTypeId)).send(inside).expect(204);
    const step = ctx.prisma.folieEventTicketTypePriceStep;
    const [row] = await step.findMany({ where: { ticketTypeId } });
    const where = { id: row?.id ?? "" };
    await expect(step.update({ where, data: { priceCents: 3500 } })).rejects.toThrow();
    await expect(step.delete({ where })).rejects.toThrow();
    await expect(
      ctx.prisma.folieEventTicketType.update({
        where: { id: ticketTypeId },
        data: { ceilingCents: 2000 },
      }),
    ).rejects.toThrow();
  });

  it("la base refuse plus de places payées que de places prises", async () => {
    const { id, ticketTypeId } = await paidDraft();
    const stock = ctx.prisma.folieEventTicketTypeStock;
    await expect(
      stock.create({
        data: { ticketTypeId, legalEntityId: arcs, eventId: id, taken: 1, sold: 2, highWater: 2 },
      }),
    ).rejects.toThrow();
    await expect(
      stock.create({
        data: { ticketTypeId, legalEntityId: arcs, eventId: id, taken: 2, sold: 2, highWater: 1 },
      }),
    ).rejects.toThrow();
  });
});

describe("Folie Events — un rendez-vous recopie le prix sur ses dates (plan-e4, § 8)", () => {
  it("chaque date préparée porte le paiement, le taux et les bornes du rendez-vous", async () => {
    const first = addDays(TODAY, 7);
    const id = await created(RECURRING, {
      legalEntityId: arcs,
      title: { fr: "Les jeudis" },
      venueId: await venue(arcs),
      periods: [{ startsOn: first, endsOn: addDays(first, 7) }],
      exceptions: [],
      everyWeeks: 1,
      slots: [
        {
          weekdays: [weekdayOf(first)],
          startTime: "18:00",
          durationMinutes: 300,
          doorsMinutesBefore: 30,
          capacity: 500,
          themeIds: [],
        },
      ],
      opensMinutesBefore: null,
      ticketTypes: [
        {
          name: { fr: "Plein" },
          priceCents: 2000,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: null,
          salesCloseMinutesBefore: null,
          vatRatePercent: 20,
          floorCents: 1500,
        },
      ],
      payment: PAYMENT,
    });
    await admin().post(`${RECURRING}/${id}/prepare`).send({ version: 1 }).expect(204);
    const dates = await ctx.prisma.folieEventEvent.findMany({
      where: { recurringEventId: id },
      include: { ticketTypes: true },
    });
    expect(dates).toHaveLength(2);
    for (const date of dates) {
      expect(date).toMatchObject({
        holdMinutes: 12,
        latePaymentPolicy: "overbook",
        cardAccount: "lfc-stripe",
      });
      expect(date.vatRatePercent?.toString()).toBe("5.5");
      expect(date.ticketTypes[0]?.vatRatePercent?.toString()).toBe("20");
      expect(date.ticketTypes[0]?.floorCents).toBe(1500);
    }

    const view = jsonBody<FolieEventRecurringEventView>(
      await admin().get(`${RECURRING}/${id}`).expect(200),
    );
    expect(view.payment).toEqual(PAYMENT);
    const [full] = view.ticketTypes;
    expect(full).toMatchObject({ vatRatePercent: 20, floorCents: 1500, hidden: false });

    // Un tarif s'ajoute devant, le taux change : les dates suivent, « Plein » reste le même.
    const { venue: held, slots, version, startsOn: _first, endsOn: _last, ...settings } = view;
    const { id: _id, legalEntityId: _company, ...plan } = settings;
    const body = {
      ...plan,
      venueId: held.id,
      slots: slots.map(({ rotation: _rotation, ...slot }) => ({ ...slot, themeIds: [] })),
      version,
      payment: { ...PAYMENT, vatRatePercent: 10 },
      ticketTypes: [{ ...full, id: undefined, name: { fr: "Prévente" }, priceCents: 1500 }, full],
    };
    const seen = jsonBody<FolieEventRecurringPreviewView>(
      await admin().post(`${RECURRING}/${id}/preview`).send(body).expect(200),
    );
    expect(seen.updated).toHaveLength(2);
    await admin()
      .put(`${RECURRING}/${id}`)
      .send({ ...body, dates: seen.updated.map((d) => ({ id: d.id, version: d.version })) })
      .expect(204);
    for (const before of dates) {
      const after = jsonBody<FolieEventEventView>(
        await admin().get(`${EVENTS}/${before.id}`).expect(200),
      );
      expect(after.payment.vatRatePercent).toBe(10);
      expect(after.ticketTypes.map(({ name }) => name.fr)).toEqual(["Prévente", "Plein"]);
      expect(after.ticketTypes[1]?.id).toBe(before.ticketTypes[0]?.id);
      const { changes } = jsonBody<FolieEventPriceHistoryView>(
        await admin().get(`${EVENTS}/${before.id}/price-history`).expect(200),
      );
      expect(changes).toEqual([
        expect.objectContaining({
          source: "recurring",
          subject: "Les jeudis",
          from: [expect.stringContaining("Plein, 20,00 €")],
          to: [expect.stringContaining("Prévente, 15,00 €")],
        }),
      ]);
    }
  });
});
