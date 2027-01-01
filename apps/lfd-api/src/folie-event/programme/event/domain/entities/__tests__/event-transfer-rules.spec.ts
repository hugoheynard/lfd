import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { EventNotEditableError } from "../../errors/event-errors.js";
import {
  InvitationsAloneTransferableError,
  type TransferRules,
} from "../../value-objects/transfer-rules.js";
import type { EventStatus } from "../event-lifecycle.js";
import { Event } from "../event.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";
import { fromSnapshot } from "../event-snapshot.js";
import { newState } from "../event-state.js";

const SEEN = 4;
const PAID_AND_FREE: TransferRules = { transferAllowed: true, transferInvitations: false };
const ALL: TransferRules = { transferAllowed: true, transferInvitations: true };
const NONE: TransferRules = { transferAllowed: false, transferInvitations: false };

function event(status: EventStatus, rules: TransferRules = PAID_AND_FREE): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0042",
    legalEntityId: "arcs",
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
    status,
    cancellationReason: status === "cancelled" ? "Neige" : null,
    archiveReason: null,
    origin: null,
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    ...rules,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: SEEN,
  });
}

describe("Event — les billets qui se cèdent (plan-e6 § 5)", () => {
  it("un événement neuf cède les billets payés et gratuits, pas les invitations", () => {
    const { content } = fromSnapshot(event("draft").toPersistence()).state;
    expect(newState(content)).toMatchObject(PAID_AND_FREE);
  });

  it.each<EventStatus>(["draft", "published", "paused"])(
    "se règle quand l'événement est %s, et avance la version",
    (status) => {
      const held = event(status);
      expect(held.setTransferRules(ALL, SEEN)).toBe(true);
      expect(held.toPersistence()).toMatchObject({ ...ALL, version: SEEN + 1 });
      expect(held.setTransferRules(NONE, SEEN + 1)).toBe(true);
      expect(held.toPersistence()).toMatchObject({ ...NONE, version: SEEN + 2 });
    },
  );

  it("rejoué aux mêmes règles, même sur une version dépassée, rien ne change", () => {
    const held = event("published", ALL);
    expect(held.setTransferRules(ALL, SEEN - 1)).toBe(false);
    expect(held.toPersistence().version).toBe(SEEN);
  });

  it("refuse les invitations seules, en nommant le geste", () => {
    const held = event("published");
    const alone = { transferAllowed: false, transferInvitations: true };
    expect(() => held.setTransferRules(alone, SEEN)).toThrow(InvitationsAloneTransferableError);
    expect(() => held.setTransferRules(alone, SEEN)).toThrow(/permettez d'abord/u);
    expect(held.toPersistence()).toMatchObject({ ...PAID_AND_FREE, version: SEEN });
  });

  it.each<EventStatus>(["cancelled", "archived"])("refusé quand l'événement est %s", (status) => {
    expect(() => event(status).setTransferRules(ALL, SEEN)).toThrow(EventNotEditableError);
  });

  it("refusé sur une version périmée", () => {
    expect(() => event("published").setTransferRules(ALL, SEEN - 1)).toThrow(StaleVersionError);
  });
});
