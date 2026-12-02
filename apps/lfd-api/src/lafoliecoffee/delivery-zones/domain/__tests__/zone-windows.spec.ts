import { DeliveryZoneWindowRule } from "../delivery-zone-window-rule.js";
import { windowsOf } from "../zone-windows.js";

const MORNING = DeliveryZoneWindowRule.of({
  weekday: null,
  startTime: "06:00",
  endTime: "09:00",
  slotMinutes: 60,
  badge: null,
});

describe("windowsOf", () => {
  it("en créneau, découpe la plage à pas constant (exemple du plan)", () => {
    expect(windowsOf([MORNING], "mon", "slot")).toEqual({
      mode: "slot",
      slots: [
        { start: "06:00", end: "07:00" },
        { start: "07:00", end: "08:00" },
        { start: "08:00", end: "09:00" },
      ],
    });
  });

  it("en échéance, rend toutes les bornes, début et fin compris", () => {
    expect(windowsOf([MORNING], "mon", "deadline")).toEqual({
      mode: "deadline",
      deadlines: ["06:00", "07:00", "08:00", "09:00"],
    });
  });

  it("dédoublonne la borne partagée de deux règles bout à bout, et trie", () => {
    const late = DeliveryZoneWindowRule.of({
      weekday: "mon",
      startTime: "09:00",
      endTime: "10:00",
      slotMinutes: 30,
      badge: null,
    });
    expect(windowsOf([late, MORNING], "mon", "deadline")).toEqual({
      mode: "deadline",
      deadlines: ["06:00", "07:00", "08:00", "09:00", "09:30", "10:00"],
    });
    const slots = windowsOf([late, MORNING], "mon", "slot");
    expect(slots.mode === "slot" ? slots.slots.slice(-2) : []).toEqual([
      { start: "09:00", end: "09:30" },
      { start: "09:30", end: "10:00" },
    ]);
  });

  it("ne garde que les règles du jour demandé", () => {
    const tuesday = DeliveryZoneWindowRule.of({
      weekday: "tue",
      startTime: "12:00",
      endTime: "13:00",
      slotMinutes: 60,
      badge: null,
    });
    expect(windowsOf([tuesday], "mon", "deadline")).toEqual({ mode: "deadline", deadlines: [] });
    expect(windowsOf([tuesday], "tue", "slot")).toEqual({
      mode: "slot",
      slots: [{ start: "12:00", end: "13:00" }],
    });
  });

  it("une grille vide ne rend rien", () => {
    expect(windowsOf([], "sun", "slot")).toEqual({ mode: "slot", slots: [] });
  });
});
