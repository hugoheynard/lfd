import {
  resolveWindowMode,
  type AddressWindowMode,
  type DeliverySlot,
  type PreferredDeadlines,
  type PreferredSlots,
  type Weekday,
  type WindowMode,
} from "@lfd/contracts";

import type { CompanyDeliveryTiming } from "../ports/delivery-timings.reader.js";

const MODE: Readonly<Record<AddressWindowMode, string>> = {
  slot: "Créneau",
  deadline: "Échéance",
  exact: "Heure fixe",
};

const DAYS: readonly (readonly [Weekday, string])[] = [
  ["mon", "lun"],
  ["tue", "mar"],
  ["wed", "mer"],
  ["thu", "jeu"],
  ["fri", "ven"],
  ["sat", "sam"],
  ["sun", "dim"],
];

const UNREADABLE = "Réglage illisible";

/** « Créneau », « Échéance », « Heure fixe » — dit si l'adresse suit le réglage général. */
export function deliveryModeWording(address: CompanyDeliveryTiming, general: WindowMode): string {
  if (address.timing === "unreadable") {
    return UNREADABLE;
  }
  const own = address.timing?.windowMode ?? null;
  const mode = MODE[resolveWindowMode(own, general)];
  return own === null ? `${mode} (réglage général)` : mode;
}

/** Les heures du mode qui s'applique ; vide quand aucune n'est réglée. */
export function deliveryHoursWording(address: CompanyDeliveryTiming, general: WindowMode): string {
  const { timing } = address;
  if (timing === null || timing === "unreadable") {
    return "";
  }
  switch (resolveWindowMode(timing.windowMode, general)) {
    case "slot":
      return slotsWording(timing.slotList);
    case "deadline":
      return timesWording(timing.deadlines ?? null, "avant ");
    case "exact":
      return timesWording(timing.deadlines ?? null, "à ");
  }
}

function slotsWording(list: PreferredSlots): string {
  const write = (slots: readonly DeliverySlot[]): string =>
    slots.map((slot) => `${slot.start}-${slot.end}`).join(" et ");
  return list.mode === "everyday"
    ? write(list.slots)
    : byDay((day) => write(list.byDay[day] ?? []));
}

function timesWording(list: PreferredDeadlines | null, prefix: string): string {
  const write = (times: readonly string[]): string =>
    times.map((time) => `${prefix}${time}`).join(" et ");
  if (list === null) {
    return "";
  }
  return list.mode === "everyday"
    ? write(list.times)
    : byDay((day) => write(list.byDay[day] ?? []));
}

/** Les jours aux mêmes heures se disent ensemble ; un jour sans heure se tait. */
function byDay(hoursOf: (day: Weekday) => string): string {
  const daysByHours = new Map<string, string[]>();
  for (const [day, name] of DAYS) {
    const hours = hoursOf(day);
    if (hours !== "") {
      daysByHours.set(hours, [...(daysByHours.get(hours) ?? []), name]);
    }
  }
  return [...daysByHours].map(([hours, days]) => `${days.join(" ")} ${hours}`).join(", ");
}
