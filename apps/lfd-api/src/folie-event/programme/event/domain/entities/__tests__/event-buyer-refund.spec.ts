import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { EventNotEditableError } from "../../errors/event-errors.js";
import {
  InvalidBuyerRefundHoursError,
  MAX_BUYER_REFUND_HOURS,
} from "../../value-objects/buyer-refund-window.js";
import type { EventStatus } from "../event-lifecycle.js";
import { Event } from "../event.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

const SEEN = 4;

function event(status: EventStatus, buyerRefundHoursBefore: number | null = null): Event {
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
    buyerRefundHoursBefore,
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

describe("Event — le remboursement demandé par l'acheteur (plan-e5 § 12.5)", () => {
  it.each<EventStatus>(["draft", "published", "paused"])(
    "se règle quand l'événement est %s, et avance la version",
    (status) => {
      const held = event(status);
      expect(held.setBuyerRefundHours(48, SEEN)).toBe(true);
      expect(held.toPersistence()).toMatchObject({
        buyerRefundHoursBefore: 48,
        version: SEEN + 1,
      });
    },
  );

  it("zéro permet de demander jusqu'au début ; vide ne le permet plus ; rejoué, rien ne change", () => {
    const held = event("published", 48);
    expect(held.setBuyerRefundHours(48, SEEN - 1)).toBe(false);
    expect(held.setBuyerRefundHours(0, SEEN)).toBe(true);
    expect(held.setBuyerRefundHours(null, SEEN + 1)).toBe(true);
    expect(held.toPersistence().buyerRefundHoursBefore).toBeNull();
  });

  it.each([-1, 2.5, MAX_BUYER_REFUND_HOURS + 1])(
    "refuse %p : un nombre entier d'heures, de 0 à trente jours",
    (value) => {
      expect(() => event("published").setBuyerRefundHours(value, SEEN)).toThrow(
        InvalidBuyerRefundHoursError,
      );
    },
  );

  it.each<EventStatus>(["cancelled", "archived"])("refusé quand l'événement est %s", (status) => {
    expect(() => event(status).setBuyerRefundHours(24, SEEN)).toThrow(EventNotEditableError);
  });

  it("refusé sur une version périmée", () => {
    expect(() => event("published").setBuyerRefundHours(24, SEEN - 1)).toThrow(StaleVersionError);
  });
});
