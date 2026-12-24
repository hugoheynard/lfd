import { DEFAULT_PAYMENT } from "../../../../event/domain/entities/event-payment.js";
import type { Choice } from "../../../../event/domain/entities/event-choices.js";
import { dateContent } from "../../services/date-content.js";
import { RecurringEvent } from "../recurring-event.js";
import type { RecurringSettingsInput, TicketTemplateInput } from "../recurring-settings.js";

// L'horloge est donnée au domaine : ces dates ne se comparent qu'entre elles.
const FIRST = "2026-12-03";

const TICKET: TicketTemplateInput = {
  name: { fr: "Plein" },
  priceCents: 2000,
  quota: null,
  maxPerOrder: 6,
  salesOpenMinutesBefore: null,
  salesCloseMinutesBefore: null,
};
const PAYMENT = {
  vatRatePercent: 5.5,
  holdMinutes: 12,
  latePaymentPolicy: "refund" as const,
  paymentMethods: ["card" as const],
  cardAccount: "lfc-stripe",
};
const INPUT: RecurringSettingsInput = {
  title: { fr: "Les jeudis" },
  periods: [{ startsOn: FIRST, endsOn: "2027-01-14" }],
  exceptions: [],
  everyWeeks: 1,
  slots: [
    {
      weekdays: [4],
      startTime: "18:00",
      durationMinutes: 240,
      doorsMinutesBefore: 30,
      capacity: 500,
    },
  ],
  opensMinutesBefore: null,
  ticketTypes: [
    { ...TICKET, vatRatePercent: 20, floorCents: 1500, ceilingCents: 2500, hidden: true },
  ],
  payment: PAYMENT,
};
const choice = (id: string): Choice => ({ id, legalEntityId: "arcs", inService: true });
const CHOICES = { venue: choice("v1"), rotations: [[]] };

function ids(prefix: string) {
  let rank = 0;
  return () => `${prefix}${String((rank += 1))}`;
}
const declare = (input: RecurringSettingsInput) =>
  RecurringEvent.declare({ id: "r1", legalEntityId: "arcs" }, input, CHOICES, ids("n"));

/** Le créneau en place, que l'écran renvoie avec son identifiant. */
const kept = ({ settings }: RecurringEvent) =>
  settings.slots.map(({ rotation: _rotation, ...slot }) => slot);

function slotOf({ settings }: RecurringEvent) {
  const [slot] = settings.slots;
  if (slot === undefined) {
    throw new RangeError("un événement récurrent a toujours un créneau");
  }
  return slot;
}

describe("Un rendez-vous recopie le prix sur ses dates (plan-e4, § 8)", () => {
  it("naît aux réglages par défaut quand l'envoi n'en dit rien", () => {
    const { payment: _unused, ...bare } = INPUT;
    expect(declare({ ...bare, ticketTypes: [TICKET] }).settings.payment).toEqual(DEFAULT_PAYMENT);
  });

  it("donne à chaque date le paiement, le taux, les bornes et « caché », sans échelle", () => {
    const recurring = declare(INPUT);
    const content = dateContent(
      { settings: recurring.settings, venueId: "v1" },
      {
        slot: slotOf(recurring),
        day: FIRST,
        slug: "jeudi",
        theme: { themeId: null, posterUrl: null, text: null },
      },
      ids("d"),
    );
    expect(content.payment).toEqual(recurring.settings.payment);
    expect(content.payment.vatRate?.percent).toBe(5.5);
    expect(content.ticketTypes[0]).toMatchObject({
      floorCents: 1500,
      ceilingCents: 2500,
      hidden: true,
      steps: [],
    });
    expect(content.ticketTypes[0]?.vatRate?.percent).toBe(20);
  });

  it("garde ce que l'envoi ne dit pas, et dit le paiement changé", () => {
    const recurring = declare(INPUT);
    const { payment: _unused, ...bare } = INPUT;
    expect(
      recurring.change(
        { ...bare, slots: kept(recurring), ticketTypes: [{ ...TICKET, id: "n2" }] },
        CHOICES,
        ids("c"),
        1,
      ),
    ).toBeNull();
    const changes = recurring.change(
      {
        ...INPUT,
        slots: kept(recurring),
        ticketTypes: [{ ...TICKET, id: "n2" }],
        payment: { ...PAYMENT, holdMinutes: 20 },
      },
      CHOICES,
      ids("c"),
      1,
    );
    expect(changes?.payment).toEqual({
      from: "TVA 5,5 %, garde 12 min, paiement tardif remboursé, card, compte lfc-stripe",
      to: "TVA 5,5 %, garde 20 min, paiement tardif remboursé, card, compte lfc-stripe",
    });
  });

  it("efface un taux de tarif modèle seulement quand l'envoi le dit vide", () => {
    const recurring = declare(INPUT);
    recurring.change(
      {
        ...INPUT,
        slots: kept(recurring),
        ticketTypes: [{ ...TICKET, id: "n2", vatRatePercent: null }],
      },
      CHOICES,
      ids("c"),
      1,
    );
    expect(recurring.settings.ticketTypes[0]).toMatchObject({ vatRate: null, floorCents: 1500 });
  });
});
