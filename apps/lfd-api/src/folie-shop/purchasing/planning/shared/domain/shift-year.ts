import { addDays } from "@lfd/contracts";

/** Le même jour un an plus tôt ; le 29 février rend le 28. */
export function yearBefore(day: string): string {
  const shifted = `${String(Number(day.slice(0, 4)) - 1).padStart(4, "0")}${day.slice(4)}`;
  return addDays(shifted, 0) === shifted ? shifted : addDays(shifted, -1);
}
