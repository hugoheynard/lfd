import { IsoDate } from "../../../../basket/domain/value-objects/iso-date.js";
import {
  PlannedColumnFrozenError,
  PlannedRoutingRequiredError,
} from "../../errors/planned-column-errors.js";
import { NO_ROUTING_CAUSE, NO_ROUTING_REASON } from "../../value-objects/planned-column-cause.js";
import { PlannedLine } from "../../value-objects/planned-line.js";
import { PlannedColumn, type PlannedColumnMoment, type PlannedRouting } from "../planned-column.js";

// Les dates ne sont comparées qu'entre elles : l'agrégat reçoit son instant.
const TODAY = IsoDate.fromString("2026-12-01");
const NOW = new Date("2026-12-01T08:00:00.000Z");
const MOMENT: PlannedColumnMoment = { now: NOW, today: TODAY };

const PICKUP: PlannedRouting = {
  method: "pickup",
  deliveryAddress: null,
  pickupAddressId: "pickup_1",
  window: { start: "07:00", end: "09:00" },
};

function openWithoutRouting(): PlannedColumn {
  return PlannedColumn.open(
    {
      id: "col_1",
      buyerUserId: "user_1",
      companyId: "company_1",
      serviceDay: TODAY.plusDays(2),
      routing: null,
    },
    TODAY,
  );
}

describe("PlannedColumn — un brouillon avant le choix du mode et de l'heure", () => {
  it("s'ouvre sans acheminement, en brouillon", () => {
    const column = openWithoutRouting();
    expect(column.snapshot()).toMatchObject({ status: "draft", routing: null, lines: [] });
    expect(column.hasRouting).toBe(false);
  });

  it("reçoit ses lignes sans acheminement", () => {
    const column = openWithoutRouting();
    expect(column.replaceLines([PlannedLine.create("BAG-1", 3)], MOMENT)).toBe(true);
    expect(column.hasLines).toBe(true);
  });

  it("choisit son acheminement ensuite", () => {
    const column = openWithoutRouting();
    expect(column.reroute(PICKUP, MOMENT)).toBe(true);
    expect(column.snapshot().routing).toEqual(PICKUP);
    expect(column.hasRouting).toBe(true);
  });

  it("rester sans acheminement n'est pas une écriture", () => {
    expect(openWithoutRouting().reroute(null, MOMENT)).toBe(false);
  });

  it("refuse de retirer un acheminement déjà choisi", () => {
    const column = openWithoutRouting();
    column.reroute(PICKUP, MOMENT);
    expect(() => column.reroute(null, MOMENT)).toThrow(PlannedRoutingRequiredError);
    expect(column.snapshot().routing).toEqual(PICKUP);
  });

  it("refuse de choisir après le gel", () => {
    const column = openWithoutRouting();
    column.scheduleConversion(NOW);
    expect(() => column.reroute(PICKUP, MOMENT)).toThrow(PlannedColumnFrozenError);
  });

  it("manquée au gel, elle porte sa cause et sa phrase", () => {
    const column = openWithoutRouting();
    column.markMissed();
    expect(column.snapshot()).toMatchObject({
      status: "missed",
      orderId: null,
      refusal: { cause: NO_ROUTING_CAUSE, reason: NO_ROUTING_REASON },
    });
    expect(NO_ROUTING_CAUSE).toBe("no_routing");
    expect(NO_ROUTING_REASON).toBe("Mode et heure jamais choisis avant la fermeture du jour.");
  });

  it("une manquée qui avait son acheminement ne porte pas de trace", () => {
    const column = openWithoutRouting();
    column.reroute(PICKUP, MOMENT);
    column.markMissed();
    expect(column.snapshot()).toMatchObject({ status: "missed", refusal: null });
  });
});
