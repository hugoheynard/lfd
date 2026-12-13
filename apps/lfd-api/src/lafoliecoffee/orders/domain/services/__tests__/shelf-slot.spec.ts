import {
  ShelfDeliverySlotPastError,
  ShelfSlotPastError,
} from "../../errors/shelf-circuit-errors.js";
import { ensureShelfSlotAhead, shelfSlotAhead } from "../shelf-slot.js";

const NOW = "14:30";

describe("shelfSlotAhead — un créneau de retrait sur stock encore devant nous", () => {
  it("garde un créneau à venir", () => {
    expect(shelfSlotAhead({ start: "16:00", end: "17:00" }, NOW)).toBe(true);
  });

  it("garde un créneau en cours : le client peut arriver dans le quart d'heure", () => {
    expect(shelfSlotAhead({ start: "14:00", end: "15:00" }, NOW)).toBe(true);
  });

  it("refuse un créneau fini", () => {
    expect(shelfSlotAhead({ start: "13:00", end: "14:00" }, NOW)).toBe(false);
  });

  it("refuse un créneau qui se termine à la minute même", () => {
    expect(shelfSlotAhead({ start: "14:00", end: NOW }, NOW)).toBe(false);
  });

  it("juge la fin d'une échéance sans début (« avant 15 h »)", () => {
    expect(shelfSlotAhead({ start: null, end: "15:00" }, NOW)).toBe(true);
    expect(shelfSlotAhead({ start: null, end: "14:00" }, NOW)).toBe(false);
  });

  it("ne juge pas une commande sans créneau : une autre garde la refuse", () => {
    expect(shelfSlotAhead(null, NOW)).toBe(true);
    expect(shelfSlotAhead(undefined, NOW)).toBe(true);
  });
});

describe("ensureShelfSlotAhead — la saisie du commercial seulement", () => {
  const past = { start: "09:00", end: "10:00" };

  it("refuse au commercial un créneau fini, en nommant sa fin", () => {
    expect(() => ensureShelfSlotAhead(past, "commercial", NOW, "pickup")).toThrow(
      ShelfSlotPastError,
    );
    expect(() => ensureShelfSlotAhead(past, "commercial", NOW, "pickup")).toThrow(/10:00/);
  });

  it("laisse le comptoir : le client est devant le vendeur", () => {
    expect(() => ensureShelfSlotAhead(past, "counter", NOW, "pickup")).not.toThrow();
  });

  it("laisse le client en ligne : sa porte a sa propre garde", () => {
    expect(() => ensureShelfSlotAhead(past, null, NOW, "pickup")).not.toThrow();
  });

  it("laisse au commercial un créneau à venir", () => {
    expect(() =>
      ensureShelfSlotAhead({ start: "16:00", end: "19:00" }, "commercial", NOW, "pickup"),
    ).not.toThrow();
  });
});

describe("ensureShelfSlotAhead — une livraison sur stock saisie par le commercial", () => {
  const past = { start: "09:00", end: "10:00" };

  it("refuse un créneau de livraison fini, dans les mots de la livraison", () => {
    expect(() => ensureShelfSlotAhead(past, "commercial", NOW, "delivery")).toThrow(
      ShelfDeliverySlotPastError,
    );
    expect(() => ensureShelfSlotAhead(past, "commercial", NOW, "delivery")).toThrow(
      "Ce créneau de livraison est déjà passé : choisissez un créneau à venir.",
    );
  });

  it("laisse un créneau de livraison en cours ou à venir", () => {
    expect(() =>
      ensureShelfSlotAhead({ start: "14:00", end: "15:00" }, "commercial", NOW, "delivery"),
    ).not.toThrow();
  });
});
