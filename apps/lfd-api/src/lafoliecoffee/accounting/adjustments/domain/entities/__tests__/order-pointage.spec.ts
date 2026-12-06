import { POINTAGE_NOTE_MAX } from "@lfd/backoffice-contracts";

import { OrderPointage } from "../order-pointage.js";
import {
  PointageAlreadyRetractedError,
  PointageNoteTooLongError,
} from "../../errors/pointage-errors.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const POINTED_AT = new Date(1_900_000_000_000);
const LATER = new Date(POINTED_AT.getTime() + 3_600_000);

function pointage(note = "  vu avec le chauffeur  "): OrderPointage {
  return OrderPointage.point({
    id: "pt-1",
    orderId: "o1",
    orderReference: "ORD-001",
    pointedAt: POINTED_AT,
    pointedByStaffId: "fiche-compta",
    note,
    intentKey: "k1",
  });
}

describe("OrderPointage — le pointage d'une commande", () => {
  it("pointé : vivant, sa note rognée, sans retrait", () => {
    const point = pointage();

    expect(point.isLive).toBe(true);
    expect(point.toSnapshot()).toMatchObject({
      orderId: "o1",
      orderReference: "ORD-001",
      note: "vu avec le chauffeur",
      retraction: null,
    });
  });

  it("refuse une note plus longue que la colonne", () => {
    expect(() => pointage("x".repeat(POINTAGE_NOTE_MAX + 1))).toThrow(PointageNoteTooLongError);
    expect(pointage("x".repeat(POINTAGE_NOTE_MAX)).toSnapshot().note).toHaveLength(
      POINTAGE_NOTE_MAX,
    );
  });

  it("dépointé à la main : par son auteur, à l'instant du geste", () => {
    const point = pointage();

    point.retractBy("fiche-chef", LATER);

    expect(point.isLive).toBe(false);
    expect(point.retraction).toEqual({ at: LATER, byStaffId: "fiche-chef", cause: "staff" });
  });

  it("tombé tout seul : sans auteur, avec sa cause", () => {
    const point = pointage();

    point.fall("adjusted", LATER);

    expect(point.retraction).toEqual({ at: LATER, byStaffId: null, cause: "adjusted" });
  });

  it("ne se retire pas deux fois, et le refus nomme le bon", () => {
    const point = pointage();
    point.fall("settlement_corrected", LATER);

    expect(() => point.retractBy("fiche-chef", LATER)).toThrow(PointageAlreadyRetractedError);
    expect(() => point.fall("adjusted", LATER)).toThrow(/ORD-001/u);
  });

  it("une horloge en retard ne fait pas un retrait antérieur au pointage", () => {
    const point = pointage();

    point.retractBy("fiche-chef", new Date(POINTED_AT.getTime() - 1_000));

    expect(point.retraction?.at).toEqual(POINTED_AT);
  });
});
