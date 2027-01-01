import { CurrentTerms } from "../../../channels/__tests__/current-terms.js";
import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import { ProgrammeDesk } from "../../../shared/application/programme-desk.js";
import { Event } from "../../domain/entities/event.js";
import {
  checkedPayment,
  DEFAULT_PAYMENT,
  type PaymentSettings,
} from "../../domain/entities/event-payment.js";
import type { EventStatus } from "../../domain/entities/event-lifecycle.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventReader, type EventRecord } from "../../domain/ports/event.reader.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { TakenSeats, type SeatsTaken } from "../../../../ticketing/channels/index.js";
import { SetEventPaymentCommand, SetEventPaymentHandler } from "../set-event-payment.js";
import {
  SetTicketTypePriceStepsCommand,
  SetTicketTypePriceStepsHandler,
} from "../set-ticket-type-price-steps.js";
import {
  SetEventTicketTypesCommand,
  SetEventTicketTypesHandler,
} from "../set-event-ticket-types.js";
import { SimulateRevenueHandler, SimulateRevenueQuery } from "../simulate-revenue.js";
import { ReadyCardAccounts } from "./card-accounts.js";

// L'horloge est fixée : l'instant n'est que transmis, ou comparé aux marches qui en dérivent.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const ARCS = "arcs";
const SEEN = 3;

interface Shape {
  readonly status: EventStatus;
  readonly priceCents: number;
  readonly payment: PaymentSettings;
}

const DRAFT: Shape = { status: "draft", priceCents: 1500, payment: DEFAULT_PAYMENT };

function draft({ status, priceCents, payment }: Shape = DRAFT): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0001",
    legalEntityId: ARCS,
    title: { fr: "Années 80" },
    text: null,
    posterUrl: status === "draft" ? null : "affiche.png",
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: status === "draft" ? null : "v1",
    themeId: null,
    sessions: [{ id: "s1", doorsAt: NOW, startsAt: NOW, endsAt: NOW, capacity: 4 }],
    ticketTypes: [
      {
        id: "t1",
        name: { fr: "Plein" },
        priceCents,
        quota: null,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: priceCents === 0 ? null : 1000,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
    ],
    payment,
    status,
    cancellationReason: null,
    archiveReason: null,
    origin: null,
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    transferAllowed: true,
    transferInvitations: false,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: SEEN,
  });
}

class LockedEvents extends EventRepository {
  saved = 0;
  constructor(readonly row: Event) {
    super();
  }
  load(): Promise<Event | null> {
    return Promise.resolve(this.row);
  }
  loadAll(): Promise<readonly Event[]> {
    return Promise.resolve([this.row]);
  }
  saveStandings(): Promise<void> {
    return Promise.resolve();
  }
  save(): Promise<void> {
    this.saved += 1;
    return Promise.resolve();
  }
}

class Reader extends EventReader {
  constructor(private readonly event: Event) {
    super();
  }
  list(): Promise<readonly EventRecord[]> {
    return Promise.resolve([]);
  }
  datesOf(): Promise<readonly EventRecord[]> {
    return Promise.resolve([]);
  }
  one(id: string, scope: CompanyScope): Promise<EventRecord | null> {
    return Promise.resolve(
      id === "e1" && scope.includes(ARCS)
        ? { event: this.event.toPersistence(), venue: null, theme: null }
        : null,
    );
  }
}

class NoSeats extends TakenSeats {
  of(): Promise<SeatsTaken> {
    return Promise.resolve({
      bySession: new Map(),
      byTicketType: new Map(),
      rankByTicketType: new Map(),
    });
  }
}

class Scopes extends CompanyScopes {
  of(staffUserId: string): Promise<CompanyScope> {
    const companies = staffUserId === "ailleurs" ? ["isere"] : [ARCS];
    return Promise.resolve(CompanyAccess.restore(staffUserId, companies).scope());
  }
}
class Names extends EntityNames {
  namesOf(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map([[ARCS, "La Folie Douce Les Arcs"]]));
  }
}
class InService extends EntitiesInService {
  list(): Promise<readonly PrintableIdentityView[]> {
    return Promise.resolve([]);
  }
}

function scene(shape: Shape = DRAFT, ready: readonly string[] = []) {
  const journal = new RecordingJournal();
  const desk = new ProgrammeDesk(
    new Scopes(),
    new Names(),
    new InService(),
    journal,
    new DirectUnitOfWork(),
  );
  const events = new LockedEvents(draft(shape));
  const clock = new FixedClock(NOW);
  const accounts = new ReadyCardAccounts(new Map([[ARCS, ready]]));
  const ids = new FixedIdGenerator("p");
  return {
    journal,
    events,
    accounts,
    payment: new SetEventPaymentHandler(desk, events, clock, accounts, new CurrentTerms()),
    steps: new SetTicketTypePriceStepsHandler(
      desk,
      events,
      ids,
      clock,
      accounts,
      new CurrentTerms(),
    ),
    ticketTypes: new SetEventTicketTypesHandler(
      desk,
      events,
      ids,
      clock,
      new NoSeats(),
      accounts,
      new CurrentTerms(),
    ),
    simulate: new SimulateRevenueHandler(new Scopes(), new Reader(events.row), clock),
  };
}

const PAYMENT = {
  vatRatePercent: 5.5,
  holdMinutes: 10,
  latePaymentPolicy: "refund" as const,
  paymentMethods: ["card" as const],
  cardAccount: "lfc-stripe",
};

describe("Régler le paiement d'un événement (plan-e4, § 5.1)", () => {
  it("s'enregistre avec son fait, avant et après ; rejoué, rien ne s'écrit", async () => {
    const { events, journal, payment } = scene();
    await payment.execute(new SetEventPaymentCommand("e1", PAYMENT, SEEN, "marie"));
    await payment.execute(new SetEventPaymentCommand("e1", PAYMENT, SEEN + 1, "marie"));
    expect(events.saved).toBe(1);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.payment_changed",
      subjectId: "e1",
      payload: {
        number: "EV-2026-0001",
        from: "sans TVA d'événement, garde 10 min, paiement tardif remboursé, aucun moyen, compte non choisi",
        to: "TVA 5,5 %, garde 10 min, paiement tardif remboursé, card, compte lfc-stripe",
      },
    });
  });
});

describe("Régler l'échelle d'un tarif (plan-e4, § 5.5)", () => {
  it("date le prix à la main de l'horloge, le signe, et journalise avant et après", async () => {
    const { events, journal, steps } = scene();
    const rank = { fromRank: 3, fromAt: null, priceCents: 2000 };
    await steps.execute(
      new SetTicketTypePriceStepsCommand("e1", "t1", [rank], 1200, SEEN, "marie"),
    );
    const [written, manual] = events.row.toPersistence().ticketTypes[0]?.steps ?? [];
    expect(written).toMatchObject({ fromRank: 3, manualBy: null });
    expect(manual).toMatchObject({ fromAt: NOW, priceCents: 1200, manualBy: "marie" });
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_ticket_type.price_changed",
      subjectType: "folie_event_ticket_type",
      subjectId: "t1",
      payload: {
        eventId: "e1",
        from: [],
        to: ["dès le 3e billet : 20,00 €", "dès 2026-03-01 11:00 : 12,00 € (à la main)"],
      },
    });
  });

  it("refuse un prix à la main sous le plancher, sans rien écrire", async () => {
    const { events, journal, steps } = scene();
    await expect(
      steps.execute(new SetTicketTypePriceStepsCommand("e1", "t1", [], 900, SEEN, "marie")),
    ).rejects.toThrow(/sort des bornes/u);
    expect(events.saved).toBe(0);
    expect(journal.facts).toHaveLength(0);
  });
});

describe("La simulation de recette (plan-e4, § 5.5)", () => {
  it("lit l'échelle à l'horloge et additionne place par place", async () => {
    const { steps, simulate } = scene();
    const rank = { fromRank: 3, fromAt: null, priceCents: 2000 };
    await steps.execute(
      new SetTicketTypePriceStepsCommand("e1", "t1", [rank], null, SEEN, "marie"),
    );
    const view = await simulate.execute(new SimulateRevenueQuery("e1", "marie"));
    expect(view).toEqual({
      at: NOW.toISOString(),
      revenueCents: 2 * 1500 + 2 * 2000,
      ticketTypes: [
        {
          id: "t1",
          name: "Plein",
          seats: 4,
          vatRatePercent: null,
          revenueCents: 7000,
          slices: [
            { count: 2, priceCents: 1500, rule: "base" },
            { count: 2, priceCents: 2000, rule: "step:p_000001" },
          ],
        },
      ],
    });
  });

  it("répond comme si l'événement n'existait pas hors des sociétés de la personne", async () => {
    const { simulate } = scene();
    await expect(simulate.execute(new SimulateRevenueQuery("e1", "ailleurs"))).rejects.toThrow(
      EventNotFoundError,
    );
  });
});

describe("Un événement en ligne qui vend : le compte se relit à chaque écriture (plan-e4, § 13)", () => {
  const SOLD = checkedPayment(PAYMENT);
  const FREE_ONLINE: Shape = { status: "published", priceCents: 0, payment: SOLD };
  const PAID_ONLINE: Shape = { status: "published", priceCents: 1500, payment: SOLD };
  const PAID_TYPE = {
    id: "t1",
    name: { fr: "Plein" },
    priceCents: 1500,
    quota: null,
    maxPerOrder: 6,
    salesOpenAt: null,
    salesCloseAt: null,
  };

  it("refuse un tarif gratuit rendu payant quand le compte n'encaisse pas pour la société", async () => {
    const { events, journal, accounts, ticketTypes } = scene(FREE_ONLINE, []);
    await expect(
      ticketTypes.execute(new SetEventTicketTypesCommand("e1", [PAID_TYPE], SEEN, "marie")),
    ).rejects.toThrow(/« lfc-stripe » n'encaisse pas pour elle/u);
    expect(accounts.asked).toEqual([ARCS]);
    expect(events.saved).toBe(0);
    expect(journal.facts).toHaveLength(0);
  });

  it("le rend payant quand le compte est prêt pour la société", async () => {
    const { events, ticketTypes } = scene(FREE_ONLINE, ["lfc-stripe"]);
    await ticketTypes.execute(new SetEventTicketTypesCommand("e1", [PAID_TYPE], SEEN, "marie"));
    expect(events.saved).toBe(1);
  });

  it("refuse la carte décochée ou un compte qui n'encaisse pas pour la société", async () => {
    const { events, payment } = scene(PAID_ONLINE, ["lfc-stripe"]);
    const without = { ...PAYMENT, paymentMethods: [] };
    await expect(
      payment.execute(new SetEventPaymentCommand("e1", without, SEEN, "marie")),
    ).rejects.toThrow(/cochez la carte/u);
    const elsewhere = { ...PAYMENT, cardAccount: "isere-stripe" };
    await expect(
      payment.execute(new SetEventPaymentCommand("e1", elsewhere, SEEN, "marie")),
    ).rejects.toThrow(/\(« lfc-stripe »\) : « isere-stripe » ne l'est pas/u);
    expect(events.saved).toBe(0);
  });

  it("refuse une échelle réglée quand le compte n'encaisse plus, sans rien écrire", async () => {
    const { events, steps } = scene(PAID_ONLINE, []);
    const rank = { fromRank: 3, fromAt: null, priceCents: 2000 };
    await expect(
      steps.execute(new SetTicketTypePriceStepsCommand("e1", "t1", [rank], null, SEEN, "marie")),
    ).rejects.toThrow(/faites rattacher un compte de carte prêt/u);
    expect(events.saved).toBe(0);
  });

  it("un brouillon ne relit pas le compte pour enregistrer", async () => {
    const { events, payment } = scene(DRAFT, []);
    await payment.execute(new SetEventPaymentCommand("e1", PAYMENT, SEEN, "marie"));
    expect(events.saved).toBe(1);
  });
});
