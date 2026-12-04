import { addDays } from "@lfd/contracts";

/**
 * Jusqu'où, après un jour, chercher la clôture qui en prend les bons : le
 * rythme le plus long est le mensuel, qui clôt au plus un mois après une
 * réception. Cinq jours de marge.
 */
export const POINTAGE_DAY_HORIZON_DAYS = 36;

/**
 * La borne de clôtures d'une lecture par jour : un mois et un horizon, aux
 * trois rythmes réunis (hebdomadaire, deux fois par mois, mensuel), en
 * comptent une vingtaine.
 */
export const POINTAGE_DAY_MAX_CLOSURES = 40;

/** Le premier jour du mois suivant `AAAA-MM`. */
export function nextMonthStart(month: string): string {
  const [year, monthOfYear] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 0, monthOfYear ?? 1, 1));
  return next.toISOString().slice(0, 10);
}

/** La fenêtre de clôtures qui prend les bons reçus dans `[from, to[`. */
export function windowForReceipts(from: string, to: string): { from: string; to: string } {
  return { from, to: addDays(to, POINTAGE_DAY_HORIZON_DAYS) };
}
