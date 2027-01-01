import { CurrentTerms } from "../../../channels/__tests__/current-terms.js";
import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { TakenSeats, type SeatsTaken } from "../../../../ticketing/channels/index.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import { ProgrammeDesk } from "../../../shared/application/programme-desk.js";
import { Event } from "../../domain/entities/event.js";
import {
  EventHasTakenSeatsError,
  QuotaBelowTakenError,
  TicketTypeHasTakenSeatsError,
} from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import {
  SetEventTicketTypesCommand,
  SetEventTicketTypesHandler,
} from "../set-event-ticket-types.js";
import { WithdrawEventCommand, WithdrawEventHandler } from "../withdraw-event.js";
import { DEFAULT_PAYMENT } from "../../domain/entities/event-payment.js";
import { ReadyCardAccounts } from "./card-accounts.js";

// Les dates sont le sujet : l'horloge du test est fixée, rien ne la compare.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const ARCS = "arcs";
const SEEN = 4;
const TICKET = {
  id: "t1",
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: 300,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
  vatRate: null,
  floorCents: null,
  ceilingCents: null,
  hidden: false,
  steps: [],
};

function published(): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0001",
    legalEntityId: ARCS,
    title: { fr: "Années 80" },
    text: null,
    posterUrl: "affiche.png",
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: "v1",
    themeId: null,
    sessions: [{ id: "s1", doorsAt: START, startsAt: START, endsAt: END, capacity: 500 }],
    ticketTypes: [TICKET],
    status: "published",
    cancellationReason: null,
    archiveReason: null,
    origin: null,
    payment: DEFAULT_PAYMENT,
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

/** Le double de la billetterie : il note ce qu'on lui demande, et quand. */
class CountedSeats extends TakenSeats {
  readonly asked: { readonly eventIds: readonly string[]; readonly walls: readonly string[] }[] =
    [];

  constructor(
    private readonly answer: SeatsTaken,
    private readonly log: string[],
  ) {
    super();
  }
  of(eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken> {
    this.asked.push({ eventIds, walls: legalEntityIds });
    this.log.push("places lues");
    return Promise.resolve(this.answer);
  }
}

class LockedEvents extends EventRepository {
  saves = 0;

  constructor(
    private readonly row: Event,
    private readonly log: string[],
  ) {
    super();
  }
  load(): Promise<Event | null> {
    this.log.push("événement verrouillé");
    return Promise.resolve(this.row);
  }
  loadAll(): Promise<readonly Event[]> {
    return Promise.resolve([this.row]);
  }
  saveStandings(): Promise<void> {
    this.saves += 1;
    return Promise.resolve();
  }
  save(): Promise<void> {
    this.saves += 1;
    return Promise.resolve();
  }
}

class Scopes extends CompanyScopes {
  of(staffUserId: string): Promise<CompanyScope> {
    return Promise.resolve(CompanyAccess.restore(staffUserId, [ARCS]).scope());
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

function scene(bySession: number, byTicketType: number) {
  const log: string[] = [];
  const journal = new RecordingJournal();
  const desk = new ProgrammeDesk(
    new Scopes(),
    new Names(),
    new InService(),
    journal,
    new DirectUnitOfWork(),
  );
  const events = new LockedEvents(published(), log);
  const seats = new CountedSeats(
    {
      bySession: new Map([["s1", bySession]]),
      byTicketType: new Map([["t1", byTicketType]]),
      rankByTicketType: new Map(),
    },
    log,
  );
  const withdraw = new WithdrawEventHandler(desk, events, seats);
  const ids = new FixedIdGenerator();
  const ticketTypes = new SetEventTicketTypesHandler(
    desk,
    events,
    ids,
    new FixedClock(NOW),
    seats,
    new ReadyCardAccounts(),
    new CurrentTerms(),
  );
  return { log, journal, events, seats, withdraw, ticketTypes };
}

describe("Les gestes du programme face aux places prises (plan-e2, § 7)", () => {
  it("retirer lit les places sous le verrou, au mur de la société, et refuse sans rien écrire", async () => {
    const { log, journal, events, seats, withdraw } = scene(2, 2);
    const act = withdraw.execute(new WithdrawEventCommand("e1", SEEN, "marie"));
    await expect(act).rejects.toThrow(EventHasTakenSeatsError);
    expect(log).toEqual(["événement verrouillé", "places lues"]);
    expect(seats.asked).toEqual([{ eventIds: ["e1"], walls: [ARCS] }]);
    expect(events.saves).toBe(0);
    expect(journal.facts).toEqual([]);
  });

  it("retirer passe et se journalise quand rien n'est pris", async () => {
    const { journal, events, withdraw } = scene(0, 0);
    await withdraw.execute(new WithdrawEventCommand("e1", SEEN, "marie"));
    expect(events.saves).toBe(1);
    expect(journal.facts.map(({ type }) => type)).toEqual(["folie_event_event.withdrawn"]);
  });

  it("enlever un tarif qui a des places prises est refusé", async () => {
    const { events, ticketTypes } = scene(1, 1);
    const act = ticketTypes.execute(new SetEventTicketTypesCommand("e1", [], SEEN, "marie"));
    await expect(act).rejects.toThrow(TicketTypeHasTakenSeatsError);
    expect(events.saves).toBe(0);
  });

  it("baisser un quota sous les places prises est refusé, à leur niveau il passe", async () => {
    const lower = scene(120, 120);
    const below = [{ ...TICKET, quota: 100 }];
    await expect(
      lower.ticketTypes.execute(new SetEventTicketTypesCommand("e1", below, SEEN, "marie")),
    ).rejects.toThrow(QuotaBelowTakenError);
    const exact = [{ ...TICKET, quota: 120 }];
    await lower.ticketTypes.execute(new SetEventTicketTypesCommand("e1", exact, SEEN, "marie"));
    expect(lower.events.saves).toBe(1);
  });
});
