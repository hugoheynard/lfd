import { DeadlineNotRegisteredError, SlotNotRegisteredError } from "../../errors/order-errors.js";
import {
  type DeliveryDefaults,
  NO_DELIVERY_DEFAULTS,
} from "../../ports/delivery-defaults.reader.js";
import { COMMERCIAL_ZONE_WINDOWS, type ZoneWindowsOfDay } from "../../ports/zone-windows.reader.js";
import { agreeWithWindow, SUBSCRIPTION_WINDOW, windowsOfDay } from "../delivery-window.js";

/**
 * Les fenêtres d'une zone générée (plan `fenetres-de-livraison.md`, D2, D3,
 * D6) : elles remplacent celles de l'adresse, et tout requérant y est jugé,
 * sauf le panier récurrent.
 */

const INSCRIBED = { start: "10:00", end: "11:00" };
const SIX_SEVEN = { start: "06:00", end: "07:00" };
const SEVEN_EIGHT = { start: "07:00", end: "08:00" };

/** La grille 06:00 → 08:00 au pas d'une heure, rendue dans les deux modes. */
const GENERATED: ZoneWindowsOfDay = {
  source: "generated",
  slots: [SIX_SEVEN, SEVEN_EIGHT],
  deadlines: ["06:00", "07:00", "08:00"],
};

/** Une adresse de carnet : un créneau et une échéance inscrits par le commercial. */
const ADDRESS: DeliveryDefaults = {
  ...NO_DELIVERY_DEFAULTS,
  window: INSCRIBED,
  slots: [INSCRIBED],
  deadlines: ["11:00"],
  bookAddressId: "addr_1",
};

describe("les fenêtres du jour, adresse ou zone", () => {
  it("une zone commerciale laisse l'adresse telle quelle", () => {
    expect(windowsOfDay(ADDRESS, COMMERCIAL_ZONE_WINDOWS)).toBe(ADDRESS);
  });

  it("une zone générée remplace créneaux et échéances, et ne propose pas parmi plusieurs", () => {
    expect(windowsOfDay(ADDRESS, GENERATED)).toEqual({
      ...ADDRESS,
      window: null,
      slots: [SIX_SEVEN, SEVEN_EIGHT],
      deadlines: ["06:00", "07:00", "08:00"],
    });
  });

  it("un seul créneau généré ce jour-là est proposé, comme un créneau inscrit seul", () => {
    const one: ZoneWindowsOfDay = { source: "generated", slots: [SIX_SEVEN], deadlines: [] };
    expect(windowsOfDay(NO_DELIVERY_DEFAULTS, one).window).toEqual(SIX_SEVEN);
  });

  it("garde le contact, la signature, le mode et le lien de l'adresse", () => {
    const address = { ...ADDRESS, windowMode: "slot" as const, signatureRequired: true };
    const merged = windowsOfDay(address, GENERATED);
    expect(merged).toMatchObject({
      windowMode: "slot",
      signatureRequired: true,
      bookAddressId: "addr_1",
    });
  });
});

describe("le juge, en zone générée", () => {
  const agree = (
    window: { start: string | null; end: string },
    requester: "pro" | "individual" | "staff" | typeof SUBSCRIPTION_WINDOW,
    mode: "slot" | "deadline",
    defaults: DeliveryDefaults = ADDRESS,
  ) => agreeWithWindow({ method: "delivery", window }, defaults, mode, requester, GENERATED);

  it("accepte au pro un créneau généré", () => {
    expect(agree(SEVEN_EIGHT, "pro", "slot").window.value).toEqual(SEVEN_EIGHT);
  });

  it("refuse au pro le créneau inscrit sur son adresse (D2)", () => {
    expect(() => agree(INSCRIBED, "pro", "slot")).toThrow(SlotNotRegisteredError);
  });

  it("refuse au pro l'échéance inscrite sur son adresse, accepte une borne générée", () => {
    expect(() => agree({ start: null, end: "11:00" }, "pro", "deadline")).toThrow(
      DeadlineNotRegisteredError,
    );
    expect(agree({ start: null, end: "08:00" }, "pro", "deadline").window.value).toEqual({
      start: null,
      end: "08:00",
    });
  });

  it("juge le particulier, en échéance quand le global l'est (Q1)", () => {
    const none = NO_DELIVERY_DEFAULTS;
    expect(() => agree({ start: null, end: "09:30" }, "individual", "deadline", none)).toThrow(
      DeadlineNotRegisteredError,
    );
    expect(
      agree({ start: null, end: "07:00" }, "individual", "deadline", none).window.value,
    ).toEqual({ start: null, end: "07:00" });
  });

  it("juge le particulier, pas l'équipe qui livre pour lui (Hugo, 2026-12-29)", () => {
    expect(() => agree(INSCRIBED, "individual", "slot", NO_DELIVERY_DEFAULTS)).toThrow(
      SlotNotRegisteredError,
    );
    expect(agree(INSCRIBED, "staff", "slot", NO_DELIVERY_DEFAULTS).window.value).toEqual(INSCRIBED);
  });

  it("honore le créneau d'un panier récurrent hors de la grille (D6)", () => {
    expect(agree(INSCRIBED, SUBSCRIPTION_WINDOW, "slot").window.value).toEqual(INSCRIBED);
  });

  it("laisse le particulier libre hors de toute zone générée", () => {
    const agreed = agreeWithWindow(
      { method: "delivery", window: { start: "09:12", end: "09:47" } },
      NO_DELIVERY_DEFAULTS,
      "slot",
      "individual",
      COMMERCIAL_ZONE_WINDOWS,
    );
    expect(agreed.window.value).toEqual({ start: "09:12", end: "09:47" });
  });

  it("garde « default » à la seule échéance générée du jour, reprise", () => {
    const one: ZoneWindowsOfDay = { source: "generated", slots: [], deadlines: ["06:00"] };
    const agreed = agreeWithWindow(
      { method: "delivery", window: { start: null, end: "06:00" } },
      NO_DELIVERY_DEFAULTS,
      "deadline",
      "individual",
      one,
    );
    expect(agreed.window).toEqual({ value: { start: null, end: "06:00" }, source: "default" });
  });
});
