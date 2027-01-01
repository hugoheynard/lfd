import { SetResaleSettingsCommand, SetResaleSettingsHandler } from "../set-resale-settings.js";
import { EntitiesInService } from "../../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/printable-identity.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import {
  TicketsOfCancelledEvent,
  type CancelledEvent,
} from "../../../channels/tickets-of-cancelled-event.js";
import {
  PaidEventCancellations,
  type PaidCancellationRequest,
} from "../../../channels/paid-event-cancellations.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { ProgrammeDesk } from "../../../shared/application/programme-desk.js";
import { CancelPaidEventCommand, CancelPaidEventHandler } from "../cancel-paid-event.js";
import { Event } from "../../domain/entities/event.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { CancelEventCommand, CancelEventHandler } from "../cancel-event.js";
import { SetOfferQuotaCommand, SetOfferQuotaHandler } from "../set-offer-quota.js";
import {
  SetBuyerRefundHoursCommand,
  SetBuyerRefundHoursHandler,
} from "../set-buyer-refund-hours.js";
import { SetTransferRulesCommand, SetTransferRulesHandler } from "../set-transfer-rules.js";
import { SetEventSibilCommand, SetEventSibilHandler } from "../set-event-sibil.js";
import { DEFAULT_PAYMENT } from "../../domain/entities/event-payment.js";
import { InvitationsAloneTransferableError } from "../../domain/value-objects/transfer-rules.js";

// L'horloge est fixée : l'instant n'est que transmis à la billetterie.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const ARCS = "arcs";
const SEEN = 4;

function published(): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0001",
    legalEntityId: ARCS,
    title: { fr: "Années 80" },
    text: null,
    posterUrl: null,
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: null,
    themeId: null,
    sessions: [],
    ticketTypes: [],
    payment: DEFAULT_PAYMENT,
    status: "published",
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
  saved: Event | null = null;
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
  saveStandings(events: readonly Event[]): Promise<void> {
    this.log.push("état écrit");
    this.saved = events[0] ?? null;
    return Promise.resolve();
  }
  save(event: Event): Promise<void> {
    this.log.push("fiche écrite");
    this.saved = event;
    return Promise.resolve();
  }
}

class CancelledTickets extends TicketsOfCancelledEvent {
  readonly calls: { readonly event: CancelledEvent; readonly at: Date }[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  cancelAll(event: CancelledEvent, at: Date): Promise<void> {
    this.log.push("billets annulés");
    this.calls.push({ event, at });
    return Promise.resolve();
  }
}

class PaidCancellations extends PaidEventCancellations {
  readonly requests: PaidCancellationRequest[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  decide(request: PaidCancellationRequest): Promise<void> {
    this.log.push("décision écrite");
    this.requests.push(request);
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

function scene() {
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
  const tickets = new CancelledTickets(log);
  const clock = new FixedClock(NOW);
  const paid = new PaidCancellations(log);
  return {
    paid,
    cancelPaid: new CancelPaidEventHandler(desk, events, paid, new FixedIdGenerator("ec"), clock),
    log,
    journal,
    events,
    tickets,
    cancel: new CancelEventHandler(desk, events, tickets, clock),
    quota: new SetOfferQuotaHandler(desk, events, clock),
    buyerRefund: new SetBuyerRefundHoursHandler(desk, events, clock),
    transfer: new SetTransferRulesHandler(desk, events, clock),
    resale: new SetResaleSettingsHandler(desk, events, clock),
    sibil: new SetEventSibilHandler(desk, events, clock),
  };
}

describe("Annuler une soirée annule ses billets (plan-e2, § 7)", () => {
  it("sous le verrou de l'événement, dans la même transaction que l'annulation", async () => {
    const { log, tickets, journal, cancel } = scene();
    await cancel.execute(new CancelEventCommand("e1", "Tempête", SEEN, "marie"));
    expect(log).toEqual(["événement verrouillé", "billets annulés", "état écrit"]);
    expect(tickets.calls).toEqual([{ event: { eventId: "e1", legalEntityId: ARCS }, at: NOW }]);
    expect(journal.facts.map(({ type }) => type)).toEqual(["folie_event_event.cancelled"]);
  });

  it("rejouée pour le même motif, ne demande rien à la billetterie", async () => {
    const { tickets, cancel } = scene();
    await cancel.execute(new CancelEventCommand("e1", "Tempête", SEEN, "marie"));
    await cancel.execute(new CancelEventCommand("e1", "Tempête", SEEN, "marie"));
    expect(tickets.calls).toHaveLength(1);
  });
});

describe("Annuler une soirée payante (plan-e5, § 6.4)", () => {
  const SEEN_PREVIEW = { purchases: 3, amountCents: 4500 };

  it("la décision s'écrit sous le verrou, avec l'aperçu lu, dans la transaction de l'annulation", async () => {
    const { log, paid, journal, cancelPaid } = scene();
    await cancelPaid.execute(
      new CancelPaidEventCommand("e1", "Tempête", SEEN, SEEN_PREVIEW, "marie"),
    );
    expect(log).toEqual(["événement verrouillé", "décision écrite", "état écrit"]);
    expect(paid.requests).toEqual([
      {
        event: { eventId: "e1", legalEntityId: ARCS },
        cancellationId: "ec_000001",
        decidedBy: "marie",
        at: NOW,
        seen: SEEN_PREVIEW,
      },
    ]);
    expect(journal.facts.map(({ type }) => type)).toEqual(["folie_event_event.cancelled"]);
  });

  it("rejouée pour le même motif, aucune décision de plus", async () => {
    const { paid, cancelPaid } = scene();
    const command = new CancelPaidEventCommand("e1", "Tempête", SEEN, SEEN_PREVIEW, "marie");
    await cancelPaid.execute(command);
    await cancelPaid.execute(command);
    expect(paid.requests).toHaveLength(1);
  });
});

describe("Le quota de billets offerts (plan-e2, § 5.5)", () => {
  it("s'enregistre et se journalise ; rejoué, ne s'écrit pas", async () => {
    const { events, journal, quota } = scene();
    await quota.execute(new SetOfferQuotaCommand("e1", { offerQuota: 30 }, SEEN, "marie"));
    await quota.execute(new SetOfferQuotaCommand("e1", { offerQuota: 30 }, SEEN, "marie"));
    expect(events.saved?.toPersistence().offerQuota).toBe(30);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.offer_quota_changed",
      payload: { number: "EV-2026-0001", offerQuota: 30 },
    });
  });
});

describe("Le remboursement demandé par l'acheteur (plan-e5, § 12.5)", () => {
  it("s'enregistre et se journalise ; rejoué au même délai, ne s'écrit pas", async () => {
    const { events, journal, buyerRefund } = scene();
    await buyerRefund.execute(new SetBuyerRefundHoursCommand("e1", 48, SEEN, "marie"));
    await buyerRefund.execute(new SetBuyerRefundHoursCommand("e1", 48, SEEN, "marie"));
    expect(events.saved?.toPersistence().buyerRefundHoursBefore).toBe(48);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.buyer_refund_changed",
      payload: { number: "EV-2026-0001", buyerRefundHoursBefore: 48 },
    });
  });
});

describe("La revente des billets (plan-e6, § 6.1)", () => {
  it("s'enregistre et se journalise ; rejouée aux mêmes réglages, ne s'écrit pas", async () => {
    const { events, journal, resale } = scene();
    const settings = {
      price: "seller",
      opens: "always",
      closesMinutesBefore: 180,
      feeCents: 150,
    } as const;
    await resale.execute(new SetResaleSettingsCommand("e1", settings, SEEN, "marie"));
    await resale.execute(new SetResaleSettingsCommand("e1", settings, SEEN, "marie"));
    expect(events.saved?.toPersistence().resale).toEqual(settings);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.resale_changed",
      payload: {
        number: "EV-2026-0001",
        resalePrice: "seller",
        resaleOpens: "always",
        resaleClosesMinutesBefore: 180,
        resaleFeeCents: 150,
      },
    });
  });
});

describe("Les billets qui se cèdent (plan-e6, § 5)", () => {
  const ALL = { transferAllowed: true, transferInvitations: true };

  it("s'enregistre et se journalise ; rejoué aux mêmes règles, ne s'écrit pas", async () => {
    const { events, journal, log, transfer } = scene();
    await transfer.execute(new SetTransferRulesCommand("e1", ALL, SEEN, "marie"));
    await transfer.execute(new SetTransferRulesCommand("e1", ALL, SEEN, "marie"));
    expect(events.saved?.toPersistence()).toMatchObject(ALL);
    expect(log.filter((step) => step === "fiche écrite")).toHaveLength(1);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.transfer_changed",
      payload: { number: "EV-2026-0001", ...ALL },
    });
  });

  it("les invitations seules : refusé, rien ne s'écrit ni ne se journalise", async () => {
    const { events, journal, transfer } = scene();
    const alone = { transferAllowed: false, transferInvitations: true };
    await expect(
      transfer.execute(new SetTransferRulesCommand("e1", alone, SEEN, "marie")),
    ).rejects.toThrow(InvitationsAloneTransferableError);
    expect(events.saved).toBeNull();
    expect(journal.facts).toHaveLength(0);
  });
});

describe("Le réglage SIBIL (plan-e5, § 12.2 q14)", () => {
  it("s'enregistre et se journalise ; rejoué au même réglage, ne s'écrit pas", async () => {
    const { events, journal, sibil } = scene();
    await sibil.execute(new SetEventSibilCommand("e1", true, SEEN, "marie"));
    await sibil.execute(new SetEventSibilCommand("e1", true, SEEN, "marie"));
    expect(events.saved?.toPersistence().reportsToSibil).toBe(true);
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_event.sibil_changed",
      payload: { number: "EV-2026-0001", reportsToSibil: true },
    });
  });
});
