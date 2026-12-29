import {
  ExactTimeNotRegisteredError,
  ExactWindowNotOfferedError,
} from "../../errors/order-errors.js";
import {
  type DeliveryDefaults,
  NO_DELIVERY_DEFAULTS,
} from "../../ports/delivery-defaults.reader.js";
import type { ZoneWindowsOfDay } from "../../ports/zone-windows.reader.js";
import { agreeWithWindow, preferredWindowOf, SUBSCRIPTION_WINDOW } from "../delivery-window.js";

const SEVEN = { start: "07:00", end: "07:00" };
const EXACT: DeliveryDefaults = {
  ...NO_DELIVERY_DEFAULTS,
  windowMode: "exact",
  deadlines: ["07:00", "11:30"],
};
const GENERATED: ZoneWindowsOfDay = {
  source: "generated",
  slots: [{ start: "06:00", end: "07:00" }],
  deadlines: ["09:00"],
};

describe("une adresse livrée à heure précise", () => {
  it("fige une de ses heures, en reprise du réglage", () => {
    const agreed = agreeWithWindow({ method: "delivery", window: SEVEN }, EXACT, "deadline", "pro");
    expect(agreed.window).toEqual({ value: SEVEN, source: "default" });
  });

  it.each([
    ["une autre heure", { start: "08:00", end: "08:00" }],
    ["un créneau autour de l'heure", { start: "06:30", end: "07:00" }],
    ["« avant 7 h »", { start: null, end: "07:00" }],
  ])("refuse %s, à l'équipe comme au client", (_label, window) => {
    for (const requestedBy of ["pro", "staff"] as const) {
      expect(() =>
        agreeWithWindow({ method: "delivery", window }, EXACT, "deadline", requestedBy),
      ).toThrow(ExactTimeNotRegisteredError);
    }
  });

  it("dit les heures admises, ou qu'il n'y en a aucune ce jour-là", () => {
    expect(new ExactTimeNotRegisteredError(["07:00", "11:30"]).message).toContain("07:00, 11:30");
    expect(() =>
      agreeWithWindow(
        { method: "delivery", window: SEVEN },
        { ...EXACT, deadlines: [] },
        "deadline",
        "pro",
      ),
    ).toThrow("aucune heure pour ce jour");
  });

  it("garde ses heures dans une zone qui génère les siennes", () => {
    const agreed = agreeWithWindow(
      { method: "delivery", window: SEVEN },
      EXACT,
      "deadline",
      "pro",
      GENERATED,
    );
    expect(agreed.window.value).toEqual(SEVEN);
  });

  it("propose sa seule heure, et rien quand elle en a plusieurs", () => {
    expect(preferredWindowOf("exact", null, ["07:00"])).toEqual(SEVEN);
    expect(preferredWindowOf("exact", null, ["07:00", "11:30"])).toBeNull();
  });
});

describe("une heure précise demandée ailleurs", () => {
  it("est refusée en retrait, en créneau, en échéance, et au particulier", () => {
    const refused = [
      () => agreeWithWindow({ method: "pickup", window: SEVEN }, NO_DELIVERY_DEFAULTS, null, "pro"),
      () =>
        agreeWithWindow(
          { method: "delivery", window: SEVEN },
          NO_DELIVERY_DEFAULTS,
          "slot",
          "individual",
        ),
      () =>
        agreeWithWindow(
          { method: "delivery", window: SEVEN },
          NO_DELIVERY_DEFAULTS,
          "deadline",
          "individual",
        ),
    ];
    for (const attempt of refused) {
      expect(attempt).toThrow(ExactWindowNotOfferedError);
    }
  });

  // Décidé par Hugo le 2026-12-29 : il n'a pas de carnet où régler un mode.
  it.each([
    ["une heure précise", { start: "18:30", end: "18:30" }],
    ["une échéance hors de la grille", { start: null, end: "18:30" }],
    ["un créneau hors de la grille", { start: "18:00", end: "18:30" }],
  ])("l'équipe pose %s pour un particulier, même en zone générée", (_label, window) => {
    for (const mode of ["deadline", "slot"] as const) {
      const agreed = agreeWithWindow(
        { method: "delivery", window },
        NO_DELIVERY_DEFAULTS,
        mode,
        "staff",
        GENERATED,
      );
      expect(agreed.window).toEqual({ value: window, source: "override" });
    }
  });

  it("est honorée pour un panier récurrent, même si l'adresse a changé de mode", () => {
    const agreed = agreeWithWindow(
      { method: "delivery", window: SEVEN },
      NO_DELIVERY_DEFAULTS,
      "deadline",
      SUBSCRIPTION_WINDOW,
    );
    expect(agreed.window.value).toEqual(SEVEN);
  });
});
