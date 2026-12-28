import { Event } from "../../../../event/domain/entities/event.js";
import type { Choice } from "../../../../event/domain/entities/event-choices.js";
import { UnknownTemplateError } from "../../errors/recurring-errors.js";
import { dateContent, NO_THEME } from "../../services/date-content.js";
import { RecurringEvent } from "../recurring-event.js";
import type { RecurringSettingsInput, TicketTemplateInput } from "../recurring-settings.js";

/**
 * Régression : les tarifs se rapprochaient par leur rang. Retirer le premier
 * donnait son identifiant, son taux et ses codes promo au suivant.
 */

// Les dates ne se comparent qu'entre elles.
const DAY = "2026-12-03";
const ticket = (name: string, over: Partial<TicketTemplateInput> = {}): TicketTemplateInput => ({
  name: { fr: name },
  priceCents: 2000,
  quota: null,
  maxPerOrder: 6,
  salesOpenMinutesBefore: null,
  salesCloseMinutesBefore: null,
  ...over,
});
const settings = (ticketTypes: readonly TicketTemplateInput[]): RecurringSettingsInput => ({
  title: { fr: "Les jeudis" },
  periods: [{ startsOn: DAY, endsOn: "2027-01-14" }],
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
  ticketTypes,
});
const choice = (id: string): Choice => ({ id, legalEntityId: "arcs", inService: true });
const CHOICES = { venue: choice("v1"), rotations: [[]] };

function slotOf({ settings }: RecurringEvent) {
  const [slot] = settings.slots;
  if (slot === undefined) {
    throw new RangeError("un événement récurrent a toujours un créneau");
  }
  return slot;
}

function scene() {
  let rank = 0;
  const next = () => `n${String((rank += 1))}`;
  const recurring = RecurringEvent.declare(
    { id: "r1", legalEntityId: "arcs" },
    settings([
      ticket("Prévente", { vatRatePercent: 20, hidden: true }),
      ticket("Plein", { vatRatePercent: 5.5 }),
    ]),
    CHOICES,
    next,
  );
  const content = () =>
    dateContent(
      recurring,
      { slot: slotOf(recurring), day: DAY, slug: "jeudi", theme: NO_THEME },
      next,
    );
  const identity = { id: "e1", number: "EV-2026-0042", legalEntityId: "arcs" };
  const date = Event.dateOf(
    identity,
    { recurringEventId: "r1", slotId: slotOf(recurring).id, day: DAY },
    content(),
  );
  const templates = () => recurring.settings.ticketTypes;
  const [presale, full] = templates().map(({ id }) => id);
  const types = () =>
    Object.fromEntries(date.toPersistence().ticketTypes.map((type) => [type.name.fr, type]));
  let version = 1;
  const change = (ticketTypes: readonly TicketTemplateInput[]) => {
    recurring.change(settings(ticketTypes), CHOICES, next, version);
    version += 1;
    date.rewrite(content());
  };
  return { recurring, date, content, templates, types, change, presale, full };
}

describe("Un tarif de rendez-vous garde son identité, sur le modèle comme sur ses dates", () => {
  it("un retrait et un ajout ensemble : le neuf ne prend ni l'identité ni les réglages du retiré", () => {
    const { types, templates, change, full } = scene();
    const [before, presale] = [types()["Plein"]?.id, types()["Prévente"]?.id];
    change([ticket("Plein", { id: full }), ticket("VIP")]);
    expect(templates()[0]?.id).toBe(full);
    expect(templates()[0]?.vatRate?.percent).toBe(5.5);
    expect(templates()[1]).toMatchObject({ vatRate: null, hidden: false });
    expect(types()["Plein"]?.id).toBe(before);
    expect(types()["VIP"]?.id).not.toBe(presale);
  });

  it("renommé et déplacé, un tarif reste le même", () => {
    const { types, change, presale, full } = scene();
    const [a, b] = [types()["Prévente"]?.id, types()["Plein"]?.id];
    change([ticket("Prévente", { id: full }), ticket("Early", { id: presale })]);
    expect(types()["Early"]).toMatchObject({ id: a, hidden: true });
    expect(types()["Prévente"]).toMatchObject({ id: b, hidden: false });
  });

  it("une date écartée puis reprise retrouve ses tarifs après plusieurs changements", () => {
    const { recurring, date, content, types, full } = scene();
    const before = types()["Plein"]?.id;
    date.setAside("skipped", { evenIfEdited: false });
    recurring.change(settings([ticket("Plein", { id: full })]), CHOICES, () => "x", 1);
    recurring.change(settings([ticket("Entrée", { id: full })]), CHOICES, () => "y", 2);
    date.bringBack(content());
    expect(Object.keys(types())).toEqual(["Entrée"]);
    expect(types()["Entrée"]?.id).toBe(before);
  });

  it("refuse un tarif que le rendez-vous n'a plus, ou deux fois le même", () => {
    const { recurring, full } = scene();
    for (const lines of [
      [ticket("A", { id: "parti" })],
      [0, 1].map(() => ticket("A", { id: full })),
    ]) {
      expect(() => recurring.change(settings(lines), CHOICES, () => "x", 1)).toThrow(
        UnknownTemplateError,
      );
    }
  });
});
