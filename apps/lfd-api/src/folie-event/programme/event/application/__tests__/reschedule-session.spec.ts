import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import {
  TicketsOfRescheduledSession,
  type RescheduledSession,
} from "../../../channels/tickets-of-rescheduled-session.js";
import { ProgrammeDesk } from "../../../shared/application/programme-desk.js";
import { ThemeReader } from "../../../theme/domain/ports/theme.reader.js";
import type { ThemeSnapshot } from "../../../theme/domain/entities/theme.js";
import type { VenueSnapshot } from "../../../venue/domain/entities/venue.js";
import { VenueReader } from "../../../venue/domain/ports/venue.reader.js";
import { DEFAULT_PAYMENT } from "../../domain/entities/event-payment.js";
import { Event } from "../../domain/entities/event.js";
import { RescheduleNeedsClosedSaleError } from "../../domain/errors/reschedule-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { EventChoiceReader } from "../event-choices.js";
import { RescheduleSessionCommand, RescheduleSessionHandler } from "../reschedule-session.js";

// L'horloge est fixée : la séance est à venir par rapport à elle, la nouvelle date aussi.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const START = new Date("2026-03-20T21:00:00.000Z");
const ARCS = "arcs";
const SEEN = 4;
const LATER = {
  day: "2026-04-03",
  startTime: "22:00",
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 400,
};

function paused(status: "paused" | "published" = "paused"): Event {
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
    sessions: [{ id: "s1", doorsAt: START, startsAt: START, endsAt: START, capacity: 500 }],
    ticketTypes: [
      {
        id: "t1",
        name: { fr: "Entrée" },
        priceCents: 0,
        quota: null,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
    ],
    payment: DEFAULT_PAYMENT,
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
    return Promise.resolve();
  }
  save(): Promise<void> {
    this.log.push("séances écrites");
    return Promise.resolve();
  }
}

class Reissues extends TicketsOfRescheduledSession {
  readonly calls: RescheduledSession[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  reissue(session: RescheduledSession): Promise<number> {
    this.log.push("billets réémis");
    this.calls.push(session);
    return Promise.resolve(12);
  }
}

class Venues extends VenueReader {
  list(): Promise<readonly VenueSnapshot[]> {
    return Promise.resolve([]);
  }
  one(id: string): Promise<VenueSnapshot | null> {
    const address = {
      line1: "a",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    };
    return Promise.resolve({
      id,
      legalEntityId: ARCS,
      name: id === "v2" ? "Le Grand Hall" : "La Terrasse",
      address,
      maxAttendance: 800,
      status: "active",
      version: 1,
    });
  }
}
class Themes extends ThemeReader {
  list(): Promise<readonly ThemeSnapshot[]> {
    return Promise.resolve([]);
  }
  among(): Promise<readonly ThemeSnapshot[]> {
    return Promise.resolve([]);
  }
  one(): Promise<ThemeSnapshot | null> {
    return Promise.resolve(null);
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

function scene(event = paused()) {
  const log: string[] = [];
  const journal = new RecordingJournal();
  const desk = new ProgrammeDesk(
    new Scopes(),
    new Names(),
    new InService(),
    journal,
    new DirectUnitOfWork(),
  );
  const reissues = new Reissues(log);
  const handler = new RescheduleSessionHandler(
    desk,
    new LockedEvents(event, log),
    new EventChoiceReader(new Venues(), new Themes()),
    reissues,
    new FixedIdGenerator("s"),
    new FixedClock(NOW),
  );
  const reschedule = (venueId = "v2") =>
    handler.execute(new RescheduleSessionCommand("e1", "s1", LATER, venueId, SEEN, "marie"));
  return { log, journal, reissues, reschedule, event };
}

describe("RescheduleSessionHandler — reporter une séance (plan-e5, § 6.3)", () => {
  it("la nouvelle séance s'écrit AVANT que la billetterie réémette : les billets la désignent", async () => {
    const { log, reissues, reschedule } = scene();

    await reschedule();

    expect(log).toEqual(["événement verrouillé", "séances écrites", "billets réémis"]);
    expect(reissues.calls).toEqual([
      {
        eventId: "e1",
        legalEntityId: ARCS,
        fromSessionId: "s1",
        to: { sessionId: "s_000001", startsAt: expect.any(Date) as Date, capacity: 400 },
        venueName: "Le Grand Hall",
        at: NOW,
      },
    ]);
  });

  it("le journal dit l'ancienne et la nouvelle séance, le lieu et les billets réémis", async () => {
    const { journal, reschedule } = scene();

    await reschedule();

    expect(journal.facts).toMatchObject([
      {
        type: "folie_event_event.session_rescheduled",
        payload: { number: "EV-2026-0001", venue: "Le Grand Hall", tickets: 12 },
      },
    ]);
  });

  it("vente ouverte : refusé avant d'écrire, la billetterie n'est pas appelée", async () => {
    const { log, reissues, reschedule } = scene(paused("published"));

    await expect(reschedule()).rejects.toThrow(RescheduleNeedsClosedSaleError);
    expect(log).toEqual(["événement verrouillé"]);
    expect(reissues.calls).toEqual([]);
  });

  it("rejoué, il ne refait rien", async () => {
    const { reissues, journal, reschedule } = scene();
    await reschedule();
    await reschedule();

    expect(reissues.calls).toHaveLength(1);
    expect(journal.facts).toHaveLength(1);
  });
});
