import { CANNOT_SELL } from "./sale-readiness-fixtures.js";
import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { InvalidTicketTypeError, UnknownEventLineError } from "../../errors/event-errors.js";
import { InvalidPaymentSettingsError } from "../../errors/pricing-errors.js";
import { VatRate } from "../../value-objects/vat-rate.js";
import { Event } from "../event.js";
import { DEFAULT_PAYMENT, type PaymentSettingsInput } from "../event-payment.js";
import { missingContent } from "../publishability.js";
import { NO_SEATS_IN_USE } from "../seats-in-use.js";
import type { TicketTypeInput } from "../ticket-type-list.js";
import { resolveVatRate } from "../vat-resolution.js";
import { NO_ENTRY_RULES } from "../../value-objects/entry-rules.js";

// Les dates sont le sujet : elles ne se comparent qu'entre elles, jamais à l'horloge.
const DAY = "2026-03-20";
const NOW = new Date("2026-03-01T10:00:00.000Z");

const IDENTITY = { id: "e1", number: "EV-2026-0042", legalEntityId: "arcs" };
const INPUT = {
  title: { fr: "Années 80" },
  text: null,
  posterUrl: null,
  posterColor: null,
  slug: "annees-80",
  opensAt: null,
};
const NONE = { venue: null, theme: null };
const PAYMENT: PaymentSettingsInput = {
  vatRatePercent: 5.5,
  holdMinutes: 15,
  latePaymentPolicy: "overbook",
  paymentMethods: ["transfer", "card"],
  cardAccount: "lfc-stripe",
};
const ticket = (over: Partial<TicketTypeInput> = {}): TicketTypeInput => ({
  name: { fr: "Plein tarif" },
  priceCents: 2500,
  quota: null,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
  ...over,
});
function ids(prefix = "n") {
  let rank = 0;
  return () => `${prefix}${String((rank += 1))}`;
}

function withTicket(over: Partial<TicketTypeInput> = {}): Event {
  const event = Event.draft(IDENTITY, INPUT, NONE);
  event.setTicketTypes([ticket(over)], ids("t"), 1, NO_SEATS_IN_USE, CANNOT_SELL);
  return event;
}

describe("Event — comment il se paie (plan-e4, § 5.1)", () => {
  it("naît à dix minutes, remboursé, rien de coché", () => {
    expect(Event.draft(IDENTITY, INPUT, NONE).payment).toEqual(DEFAULT_PAYMENT);
  });

  it("règle ses réglages, range les moyens, dit avant et après ; rejoué, rien", () => {
    const event = Event.draft(IDENTITY, INPUT, NONE);
    const change = event.setPayment(PAYMENT, 1, CANNOT_SELL);
    expect(change?.to).toBe(
      "TVA 5,5 %, garde 15 min, jauge dépassable, card + transfer, compte lfc-stripe",
    );
    expect(event.payment.paymentMethods).toEqual(["card", "transfer"]);
    expect(event.version).toBe(2);
    expect(event.setPayment(PAYMENT, 2, CANNOT_SELL)).toBeNull();
    expect(() => event.setPayment({ ...PAYMENT, holdMinutes: 20 }, 1, CANNOT_SELL)).toThrow(
      StaleVersionError,
    );
  });

  it.each([4, 31, 10.5])("refuse une garde de %p minutes", (holdMinutes) => {
    const event = Event.draft(IDENTITY, INPUT, NONE);
    expect(() => event.setPayment({ ...PAYMENT, holdMinutes }, 1, CANNOT_SELL)).toThrow(
      InvalidPaymentSettingsError,
    );
  });

  it("refuse un nom de compte qui n'a pas la forme du registre", () => {
    const event = Event.draft(IDENTITY, INPUT, NONE);
    expect(() =>
      event.setPayment({ ...PAYMENT, cardAccount: "LFC Stripe" }, 1, CANNOT_SELL),
    ).toThrow(InvalidPaymentSettingsError);
  });

  it("garde ses réglages quand il est copié", () => {
    const event = Event.draft(IDENTITY, INPUT, NONE);
    event.setPayment(PAYMENT, 1, CANNOT_SELL);
    const copy = event.copyFor(
      { ...IDENTITY, id: "e2" },
      { day: null, slug: "copie", nextId: ids("c") },
      NONE,
    );
    expect(copy.payment).toEqual(event.payment);
  });
});

describe("resolveVatRate — le taux d'un tarif (plan-e4, § 5.1)", () => {
  const EVENT_RATE = { vatRate: VatRate.of(5.5, "Événement") };

  it("prend l'exception du tarif, sinon celui de l'événement, sinon aucun", () => {
    expect(resolveVatRate(EVENT_RATE, { vatRate: VatRate.of(20, "Tarif") })?.percent).toBe(20);
    expect(resolveVatRate(EVENT_RATE, { vatRate: null })?.percent).toBe(5.5);
    expect(resolveVatRate({ vatRate: null }, { vatRate: null })).toBeNull();
  });
});

describe("Le tarif payant : taux, bornes, caché", () => {
  it("garde taux, bornes et « caché » qu'un envoi ne dit pas", () => {
    const event = withTicket({
      vatRatePercent: 20,
      floorCents: 1000,
      ceilingCents: 3000,
      hidden: true,
    });
    const [held] = event.toPersistence().ticketTypes;
    event.setTicketTypes(
      [ticket({ id: held?.id, priceCents: 2000 })],
      ids("u"),
      2,
      NO_SEATS_IN_USE,
      CANNOT_SELL,
    );
    const [type] = event.toPersistence().ticketTypes;
    expect(type).toMatchObject({
      priceCents: 2000,
      floorCents: 1000,
      ceilingCents: 3000,
      hidden: true,
    });
    expect(type?.vatRate?.percent).toBe(20);
  });

  it("refuse un prix hors de son plancher ou de son plafond", () => {
    expect(() => withTicket({ floorCents: 3000 })).toThrow(InvalidTicketTypeError);
    expect(() => withTicket({ ceilingCents: 2000 })).toThrow(/plancher et le plafond/u);
  });

  it("refuse un taux hors de 0 à 100", () => {
    expect(() => withTicket({ vatRatePercent: 101 })).toThrow(/taux de TVA/u);
  });
});

describe("Event — l'échelle de prix d'un tarif (plan-e4, § 5.5)", () => {
  const STEP = { fromRank: 101, fromAt: null, priceCents: 3000 };

  it("se règle, dit ses marches avant et après ; rejouée, rien", () => {
    const event = withTicket();
    const typeId = event.toPersistence().ticketTypes[0]?.id ?? "";
    const edit = { ticketTypeId: typeId, steps: [STEP], manual: null };
    expect(event.setPriceSteps(edit, ids("s"), 2, CANNOT_SELL)).toEqual({
      ticketTypeId: typeId,
      ticketTypeName: "Plein tarif",
      from: [],
      to: ["dès le 101e billet : 30,00 €"],
    });
    expect(event.setPriceSteps(edit, ids("x"), 3, CANNOT_SELL)).toBeNull();
    expect(event.version).toBe(3);
  });

  it("refuse un tarif que l'événement n'a pas", () => {
    const edit = { ticketTypeId: "inconnu", steps: [STEP], manual: null };
    expect(() => withTicket().setPriceSteps(edit, ids("s"), 2, CANNOT_SELL)).toThrow(
      UnknownEventLineError,
    );
  });

  it("garde l'échelle quand la liste des tarifs revient, et la tient dans les bornes", () => {
    const event = withTicket();
    const typeId = event.toPersistence().ticketTypes[0]?.id ?? "";
    event.setPriceSteps(
      { ticketTypeId: typeId, steps: [STEP], manual: null },
      ids("s"),
      2,
      CANNOT_SELL,
    );
    event.setTicketTypes(
      [ticket({ id: typeId, name: { fr: "Plein" } })],
      ids("u"),
      3,
      NO_SEATS_IN_USE,
      CANNOT_SELL,
    );
    expect(event.toPersistence().ticketTypes[0]?.steps).toHaveLength(1);
    expect(() =>
      event.setTicketTypes(
        [ticket({ id: typeId, ceilingCents: 2800 })],
        ids("u"),
        4,
        NO_SEATS_IN_USE,
        CANNOT_SELL,
      ),
    ).toThrow(/sort des bornes/u);
    expect(() =>
      event.setTicketTypes(
        [ticket({ id: typeId, priceCents: 0 })],
        ids("u"),
        4,
        NO_SEATS_IN_USE,
        CANNOT_SELL,
      ),
    ).toThrow(/ne passe pas gratuit/u);
  });

  it("retire le prix à la main : l'échelle reprend, et le tarif peut redevenir gratuit", () => {
    const event = withTicket();
    const typeId = event.toPersistence().ticketTypes[0]?.id ?? "";
    const manual = { priceCents: 2600, by: "marie", at: NOW };
    event.setPriceSteps({ ticketTypeId: typeId, steps: [], manual }, ids("s"), 2, CANNOT_SELL);
    const back = { ticketTypeId: typeId, steps: [], manual: null, backToLadder: true };
    expect(event.setPriceSteps(back, ids("x"), 3, CANNOT_SELL)?.to).toEqual([]);
    const free = [ticket({ id: typeId, priceCents: 0 })];
    expect(event.setTicketTypes(free, ids("u"), 4, NO_SEATS_IN_USE, CANNOT_SELL)).not.toBeNull();
  });

  it("copie les marches écrites d'avance, décalées, et laisse les prix à la main", () => {
    const event = Event.draft(IDENTITY, INPUT, NONE);
    event.setSessions(
      [
        {
          day: DAY,
          startTime: "22:00",
          durationMinutes: 300,
          doorsMinutesBefore: 30,
          capacity: 500,
        },
      ],
      ids("s"),
      1,
      NO_SEATS_IN_USE,
    );
    event.setTicketTypes([ticket()], ids("t"), 2, NO_SEATS_IN_USE, CANNOT_SELL);
    const typeId = event.toPersistence().ticketTypes[0]?.id ?? "";
    const dated = {
      fromRank: null,
      fromAt: { day: "2026-03-10", time: "12:00" },
      priceCents: 2800,
    };
    const manual = { priceCents: 2600, by: "marie", at: NOW };
    event.setPriceSteps({ ticketTypeId: typeId, steps: [dated], manual }, ids("p"), 3, CANNOT_SELL);
    const copy = event.copyFor(
      { ...IDENTITY, id: "e2" },
      { day: "2026-03-27", slug: "copie", nextId: ids("c") },
      NONE,
    );
    const [step, ...others] = copy.toPersistence().ticketTypes[0]?.steps ?? [];
    expect(others).toEqual([]);
    expect(step?.fromAt).toEqual(new Date("2026-03-17T11:00:00.000Z"));
    expect(step?.manualBy).toBeNull();
  });
});

describe("Publier un payant (plan-e4, § 5.1) : le refus reste, ses manques disent les gestes", () => {
  const content = (payment: PaymentSettingsInput | null) => {
    const event = withTicket({ name: { fr: "Plein" } });
    if (payment !== null) {
      event.setPayment(payment, 2, CANNOT_SELL);
    }
    const { sessions, ticketTypes } = event.toPersistence();
    return {
      details: {
        ...INPUT,
        venueId: "v1",
        themeId: null,
        posterUrl: "a.png",
        posterColor: null,
        ...NO_ENTRY_RULES,
        needsSeatingPlan: false,
        sellsAfterStart: false,
      },
      sessions,
      ticketTypes,
      payment: event.payment,
    };
  };

  it("sans réglage : un taux et la carte", () => {
    expect(missingContent(content(null))).toEqual([
      "ajoutez une séance",
      "donnez un taux de TVA à l'événement, ou à « Plein »",
      "cochez la carte, le seul moyen de paiement ouvert",
    ]);
  });

  it("le virement attend la facture, la carte demande son compte", () => {
    const missing = missingContent(
      content({
        ...PAYMENT,
        vatRatePercent: null,
        paymentMethods: ["card", "transfer"],
        cardAccount: null,
      }),
    );
    expect(missing).toContain("décochez le virement : il arrive avec la facture");
    expect(missing).toContain("choisissez le compte qui encaisse par carte");
  });

  it("tout réglé, le payant se vend : il ne manque que la séance", () => {
    expect(missingContent(content({ ...PAYMENT, paymentMethods: ["card"] }))).toEqual([
      "ajoutez une séance",
    ]);
  });

  it("le virement seul ne vend pas : il faut la carte", () => {
    const missing = missingContent(content({ ...PAYMENT, paymentMethods: ["transfer"] }));
    expect(missing).toContain("cochez la carte, le seul moyen de paiement ouvert");
    expect(missing).toContain("décochez le virement : il arrive avec la facture");
  });

  it("un tarif gratuit ne demande rien de tout cela", () => {
    const event = withTicket({ priceCents: 0 });
    const { ticketTypes } = event.toPersistence();
    expect(
      missingContent({
        details: {
          ...INPUT,
          venueId: "v1",
          themeId: null,
          posterUrl: "a.png",
          posterColor: null,
          ...NO_ENTRY_RULES,
          needsSeatingPlan: false,
          sellsAfterStart: false,
        },
        sessions: [],
        ticketTypes,
        payment: DEFAULT_PAYMENT,
      }),
    ).toEqual(["ajoutez une séance"]);
  });
});
