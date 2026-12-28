import {
  EventArchivedError,
  EventPeriodLeavesOutError,
  FunctionSheetDayOutsideError,
  FunctionSheetRetiredError,
} from "../../errors/event-errors.js";
import {
  EventCustomerMissingError,
  EventOrderDayOutsideError,
  EventOrderNotFoundError,
  InvalidEventOrderError,
} from "../../errors/event-order-errors.js";
import { ADDRESS, agreedTerms } from "../../value-objects/__tests__/order-terms-fixtures.js";
import type { Event } from "../event.js";
import type { EventOrderDetails } from "../event-order.js";
import { AT, day, declaredEvent, LATER, pdf, period } from "./event-fixtures.js";

const GESTURE = { by: "staff_2", at: LATER };

function details(over: Partial<EventOrderDetails> = {}): EventOrderDetails {
  return {
    name: "Cocktail",
    day: day("2026-12-06"),
    time: "18:00",
    fulfillment: { method: "delivery", address: ADDRESS },
    ...over,
  };
}

/** Du 5 au 7, un client, une commande et une fiche le 6. */
function threeDays(): Event {
  const event = declaredEvent("Séminaire", "2026-12-05", "2026-12-07");
  event.setOrderTerms(agreedTerms(), "staff_1", AT);
  event.addOrder("o1", details(), GESTURE);
  event.depositSheet({
    sheetId: "s1",
    pdf: pdf("a.pdf"),
    day: day("2026-12-06"),
    uploadedBy: "staff_1",
    at: AT,
  });
  return event;
}

function daysOf(event: Event): readonly (string | undefined)[] {
  return [event.activeOrders[0]?.day.value, event.activeSheets[0]?.day.value];
}

describe("Event.reschedule, sur plusieurs jours", () => {
  it("même durée : les commandes et les fiches se décalent d'autant", () => {
    const event = threeDays();
    event.reschedule(period("2026-12-12", "2026-12-14"), LATER);
    expect(daysOf(event)).toEqual(["2026-12-13", "2026-12-13"]);
    expect(event.isRescheduled).toBe(true);
    expect(event.changedOrders).toHaveLength(1);
  });

  it("durée changée : chacune garde son jour", () => {
    const event = threeDays();
    event.reschedule(period("2026-12-04", "2026-12-07"), LATER);
    expect(daysOf(event)).toEqual(["2026-12-06", "2026-12-06"]);
  });

  it("🔴 refuse des dates qui laissent une commande ou une fiche dehors, en les nommant", () => {
    const event = threeDays();
    const shorter = period("2026-12-05");
    expect(() => event.reschedule(shorter, LATER)).toThrow(EventPeriodLeavesOutError);
    expect(() => event.reschedule(shorter, LATER)).toThrow(/« Cocktail », « a.pdf »/u);
    expect(event.period.end.value).toBe("2026-12-07");
  });

  it("ce qui est retiré ne retient pas les dates", () => {
    const event = threeDays();
    event.archiveOrder("o1", GESTURE, []);
    event.archiveSheet("s1", LATER);
    event.reschedule(period("2026-12-05"), LATER);
    expect(event.period.isSingleDay).toBe(true);
  });

  it("les mêmes dates ne changent rien", () => {
    const event = declaredEvent();
    event.reschedule(period("2026-12-05"), LATER);
    expect(event.isRescheduled).toBe(false);
    expect(event.updatedAt).toBe(AT);
  });
});

describe("les commandes de l'événement", () => {
  it("demandent un client, et un jour de l'événement", () => {
    const bare = declaredEvent();
    expect(() => bare.addOrder("o1", details(), GESTURE)).toThrow(EventCustomerMissingError);
    const event = threeDays();
    const outside = details({ day: day("2026-12-08") });
    expect(() => event.addOrder("o2", outside, GESTURE)).toThrow(EventOrderDayOutsideError);
    expect(() => event.reviseOrder("o1", outside, GESTURE)).toThrow(EventOrderDayOutsideError);
  });

  it.each([
    ["un nom vide", { name: "  " }],
    ["une heure impossible", { time: "24:00" }],
    [
      "une adresse sans ville",
      { fulfillment: { method: "delivery", address: { ...ADDRESS, ville: " " } } } as const,
    ],
  ])("refusent %s", (_label, over) => {
    const event = threeDays();
    expect(() => event.addOrder("o2", details(over), GESTURE)).toThrow(InvalidEventOrderError);
    expect(event.activeOrders).toHaveLength(1);
  });

  it("retirée, elle ne se modifie plus, et un second retrait garde le premier instant", () => {
    const event = threeDays();
    event.archiveOrder("o1", GESTURE, []);
    event.archiveOrder("o1", { by: "staff_3", at: AT }, []);
    expect(event.changedOrders[0]?.snapshot).toMatchObject({
      archivedAt: LATER,
      updatedBy: "staff_2",
    });
    expect(() => event.reviseOrder("o1", details(), GESTURE)).toThrow(EventOrderNotFoundError);
    expect(() => event.archiveOrder("ailleurs", GESTURE, [])).toThrow(EventOrderNotFoundError);
  });

  it("un événement archivé refuse les trois gestes", () => {
    const event = threeDays();
    event.archive(AT);
    expect(() => event.addOrder("o2", details(), GESTURE)).toThrow(EventArchivedError);
    expect(() => event.reviseOrder("o1", details(), GESTURE)).toThrow(EventArchivedError);
    expect(() => event.archiveOrder("o1", GESTURE, [])).toThrow(EventArchivedError);
  });
});

describe("le jour d'une fiche", () => {
  const deposit = { sheetId: "s2", pdf: pdf("b.pdf"), uploadedBy: "staff_1", at: LATER };

  it("est le premier de l'événement sans précision, celui de l'ancienne au remplacement", () => {
    const event = threeDays();
    expect(event.depositSheet({ ...deposit, day: null }).day.value).toBe("2026-12-05");
    const replacement = event.replaceSheet("s1", { ...deposit, sheetId: "s3", day: null });
    expect(replacement.day.value).toBe("2026-12-06");
  });

  it("se change, dans les jours de l'événement et sur une fiche en vigueur", () => {
    const event = threeDays();
    event.setSheetDay("s1", day("2026-12-07"), LATER);
    expect(event.activeSheets[0]?.day.value).toBe("2026-12-07");
    expect(event.isSheetRedated("s1")).toBe(true);
    const outside = day("2026-12-09");
    expect(() => event.setSheetDay("s1", outside, LATER)).toThrow(FunctionSheetDayOutsideError);
    expect(() => event.depositSheet({ ...deposit, day: outside })).toThrow(
      FunctionSheetDayOutsideError,
    );
    event.archiveSheet("s1", LATER);
    expect(() => event.setSheetDay("s1", day("2026-12-05"), LATER)).toThrow(
      FunctionSheetRetiredError,
    );
  });
});
