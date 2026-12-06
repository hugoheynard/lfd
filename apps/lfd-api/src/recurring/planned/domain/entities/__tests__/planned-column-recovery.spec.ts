import { IsoDate } from "../../../../basket/domain/value-objects/iso-date.js";
import { PlannedColumnAlreadySettledError } from "../../errors/planned-column-errors.js";
import {
  PlannedColumnDayMismatchError,
  PlannedColumnNotRecoverableError,
} from "../../errors/planned-column-recovery-errors.js";
import { NO_ROUTING_CAUSE, NO_ROUTING_REASON } from "../../value-objects/planned-column-cause.js";
import { PlannedLine } from "../../value-objects/planned-line.js";
import { PlannedColumn, type PlannedRouting } from "../planned-column.js";

// Les dates ne sont comparées qu'entre elles : l'agrégat reçoit son jour.
const TODAY = IsoDate.fromString("2026-12-01");
const DAY = TODAY.plusDays(2);

const PICKUP: PlannedRouting = {
  method: "pickup",
  deliveryAddress: null,
  pickupAddressId: "pickup_1",
  window: { start: "07:00", end: "09:00" },
};

function column(routing: PlannedRouting | null): PlannedColumn {
  const opened = PlannedColumn.open(
    { id: "col_1", buyerUserId: "user_1", companyId: "company_1", serviceDay: DAY, routing },
    TODAY,
  );
  opened.replaceLines([PlannedLine.create("BAG-1", 3)], {
    now: new Date("2026-12-01T08:00:00.000Z"),
    today: TODAY,
  });
  return opened;
}

function missedWithoutRouting(): PlannedColumn {
  const missed = column(null);
  missed.markMissed();
  return missed;
}

describe("PlannedColumn.recover — la reprise par l'équipe d'une manquée sans mode ni heure", () => {
  it("devient commandée, porte la commande, et perd sa cause et sa phrase", () => {
    const missed = missedWithoutRouting();
    expect(missed.snapshot().refusal).toEqual({
      cause: NO_ROUTING_CAUSE,
      reason: NO_ROUTING_REASON,
    });

    missed.recover("order_1", DAY);

    expect(missed.snapshot()).toMatchObject({
      status: "placed",
      orderId: "order_1",
      refusal: null,
      routing: null,
    });
    expect(missed.snapshot().lines).toHaveLength(1);
  });

  it("refuse une commande d'un autre jour, sans rien changer", () => {
    const missed = missedWithoutRouting();
    expect(() => missed.recover("order_1", DAY.plusDays(1))).toThrow(PlannedColumnDayMismatchError);
    expect(missed.snapshot()).toMatchObject({ status: "missed", orderId: null });
  });

  it("refuse une seconde reprise", () => {
    const missed = missedWithoutRouting();
    missed.recover("order_1", DAY);
    expect(() => missed.recover("order_2", DAY)).toThrow(PlannedColumnNotRecoverableError);
    expect(missed.snapshot().orderId).toBe("order_1");
  });

  it("refuse un brouillon : il se convertit, il ne se reprend pas", () => {
    expect(() => column(null).recover("order_1", DAY)).toThrow(PlannedColumnNotRecoverableError);
  });

  it("refuse une manquée qui avait son mode et son heure", () => {
    const missed = column(PICKUP);
    missed.markMissed();
    expect(() => missed.recover("order_1", DAY)).toThrow(PlannedColumnNotRecoverableError);
  });

  it("refuse une colonne refusée par la passation", () => {
    const refused = column(PICKUP);
    refused.markRefused({ cause: "buyer_left", reason: "parti" });
    expect(() => refused.recover("order_1", DAY)).toThrow(PlannedColumnNotRecoverableError);
  });

  it("commandée par la reprise, elle ne reçoit plus d'autre issue", () => {
    const missed = missedWithoutRouting();
    missed.recover("order_1", DAY);
    expect(() => missed.markPlaced("order_2")).toThrow(PlannedColumnAlreadySettledError);
  });
});
