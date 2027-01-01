import { CurrentTerms } from "../../../channels/__tests__/current-terms.js";
import {
  type EntityPaymentMethods,
  PaymentMethodsOfEntity,
} from "../../../../../payment/channels/requests/index.js";
import { IssuanceReadiness } from "../../../../../invoicing/channels/readings/issuance-readiness.js";
import type { InvoiceRequestRefusal } from "../../../../../invoicing/channels/requests/index.js";
import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import { ProgrammeDesk } from "../../../shared/application/programme-desk.js";
import type { VenueSnapshot } from "../../../venue/domain/entities/venue.js";
import { VenueReader } from "../../../venue/domain/ports/venue.reader.js";
import { Event } from "../../domain/entities/event.js";
import {
  EventNotFoundError,
  EventNotPublishableError,
  EventsNotPublishedError,
} from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { PublicationChecks } from "../publication-checks.js";
import { PublishEventsCommand, PublishEventsHandler } from "../publish-events.js";
import { DEFAULT_PAYMENT } from "../../domain/entities/event-payment.js";

// Les dates sont le sujet : l'horloge du test est fixée.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const ARCS = "arcs";
const VENUE_ID = "v1";

function event(id: string, posterUrl: string | null = "affiche.png"): Event {
  return Event.rehydrate({
    id,
    number: `EV-2026-000${id}`,
    legalEntityId: ARCS,
    title: { fr: "Années 80" },
    text: null,
    posterUrl,
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: `annees-80-${id}`,
    opensAt: null,
    venueId: VENUE_ID,
    themeId: null,
    sessions: [{ id: `s${id}`, doorsAt: START, startsAt: START, endsAt: END, capacity: 500 }],
    ticketTypes: [
      {
        id: `t${id}`,
        name: { fr: "Entrée libre" },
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
    status: "draft",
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
    version: 1,
  });
}

class InMemoryEvents extends EventRepository {
  readonly saved: string[][] = [];

  constructor(private readonly rows: readonly Event[]) {
    super();
  }
  load(id: string): Promise<Event | null> {
    return Promise.resolve(this.rows.find((row) => row.id === id) ?? null);
  }
  loadAll(ids: readonly string[]): Promise<readonly Event[]> {
    return Promise.resolve(this.rows.filter((row) => ids.includes(row.id)));
  }
  saveStandings(events: readonly Event[]): Promise<void> {
    this.saved.push(events.map(({ id }) => id));
    return Promise.resolve();
  }
  save(): Promise<void> {
    return Promise.reject(new Error("publier ne réécrit pas le contenu"));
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
    const texts = { name: "Arcs", legalForm: "SAS", siren: "552100554", vatNumber: "", rcs: "" };
    return Promise.resolve([
      { id: ARCS, ...texts, shareCapitalCents: 0, addressLines: [], archived: false },
    ]);
  }
}
class Venues extends VenueReader {
  reads = 0;

  list(): Promise<readonly VenueSnapshot[]> {
    return Promise.resolve([]);
  }
  one(id: string): Promise<VenueSnapshot | null> {
    this.reads += 1;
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
      name: "La Terrasse",
      address,
      maxAttendance: 800,
      status: "active",
      version: 1,
    });
  }
}

/** Une société qui n'encaisse encore rien : les événements de ces tests sont gratuits. */
class NoPaymentMethods extends PaymentMethodsOfEntity {
  of(): Promise<EntityPaymentMethods | null> {
    return Promise.resolve({
      card: { available: false, accounts: [] },
      transfer: { available: false },
    });
  }
}

/** La facture, qui ne refuse rien au vendeur : les événements de ces tests sont gratuits. */
class ReadySeller extends IssuanceReadiness {
  refusalsOf(): Promise<readonly InvoiceRequestRefusal[]> {
    return Promise.resolve([]);
  }
}

function scene(...rows: readonly Event[]) {
  const events = new InMemoryEvents(rows);
  const journal = new RecordingJournal();
  const venues = new Venues();
  const desk = new ProgrammeDesk(
    new Scopes(),
    new Names(),
    new InService(),
    journal,
    new DirectUnitOfWork(),
  );
  const checks = new PublicationChecks(
    desk,
    venues,
    new NoPaymentMethods(),
    new ReadySeller(),
    new CurrentTerms(),
    new FixedClock(NOW),
  );
  const handler = new PublishEventsHandler(desk, events, checks);
  const publish = (...ids: readonly string[]) =>
    handler.execute(
      new PublishEventsCommand(
        ids.map((id) => ({ id, version: 1 })),
        "marie",
      ),
    );
  return { events, journal, venues, publish };
}

describe("PublishEvents", () => {
  it("écrit le lot en une fois, un fait par événement, et lit leur lieu commun une seule fois", async () => {
    const { events, journal, venues, publish } = scene(event("1"), event("2"));
    await publish("1", "2");
    expect(events.saved).toEqual([["1", "2"]]);
    expect(journal.facts.map(({ subjectId }) => subjectId)).toEqual(["1", "2"]);
    expect(venues.reads).toBe(1);

    await publish("1", "2");
    expect(events.saved).toHaveLength(1);
    expect(journal.facts).toHaveLength(2);
  });

  it("un seul refus retient le lot, et nomme l'événement et son jour", async () => {
    const { events, journal, publish } = scene(event("1"), event("2", null));
    const act = publish("1", "2");
    await expect(act).rejects.toThrow(EventsNotPublishedError);
    await expect(act).rejects.toThrow(/EV-2026-0002 \(2026-03-20\).*une affiche/u);
    expect(events.saved).toEqual([]);
    expect(journal.facts).toEqual([]);
  });

  it("seul, le refus garde ses mots ; inconnu ou hors périmètre, rien ne se publie", async () => {
    await expect(scene(event("2", null)).publish("2")).rejects.toThrow(EventNotPublishableError);
    const { events, publish } = scene(event("1"));
    await expect(publish("1", "9")).rejects.toThrow(EventNotFoundError);
    expect(events.saved).toEqual([]);
  });
});
