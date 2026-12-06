import type { SheetCrate } from "../../../channels/commerce/day-orders.reader.js";
import type { ProductionOrderSnapshot } from "../../../day/index.js";

/**
 * **Un moment de récupération de contenant** — une ligne de la dernière partie
 * du dossier (décidé par Hugo le 2026-12-06) : quand, chez qui, où.
 */
export interface CratePickup {
  /** Le jour de la récupération, `YYYY-MM-DD` : la journée, ou le lendemain. */
  readonly day: string;
  /** `HH:mm` : l'heure fixe, le début du créneau ou l'échéance — la clé du tri. */
  readonly time: string;
  /** Le moment tel qu'il s'imprime : « 14 h 30 », « 14 h 00 – 16 h 00 », « avant 18 h 00 ». */
  readonly moment: string;
  readonly reference: string;
  /** L'enseigne, `""` sans enseigne. */
  readonly tradeName: string;
  readonly legalName: string;
  /** L'adresse, une ligne par élément non vide. */
  readonly addressLines: readonly string[];
}

/**
 * Les récupérations de contenant des commandes du jour, dans l'ordre où on
 * les fait : par jour, par heure, puis par référence pour que deux tirages
 * rendent la même liste. Une commande sans contenant figé n'y est pas.
 */
export function cratePickupsOf(
  serviceDay: string,
  orders: readonly ProductionOrderSnapshot[],
): readonly CratePickup[] {
  const pickups: CratePickup[] = [];
  for (const order of orders) {
    const details = order.sheetDetails;
    const crate = details?.crate ?? null;
    if (details === null || crate === null) {
      continue;
    }
    const address = details.address;
    pickups.push({
      day: crate.pickupDay === "next_day" ? nextDayOf(serviceDay) : serviceDay,
      time: crate.pickupTime,
      moment: momentOf(crate),
      reference: order.reference,
      tradeName: details.tradeName,
      legalName: details.legalName,
      addressLines:
        address === null
          ? []
          : [address.line1, address.line2, `${address.postalCode} ${address.city}`.trim()].filter(
              (line) => line !== "",
            ),
    });
  }
  return pickups.sort(
    (left, right) =>
      left.day.localeCompare(right.day) ||
      left.time.localeCompare(right.time) ||
      left.reference.localeCompare(right.reference),
  );
}

/**
 * Le moment d'une récupération, écrit comme la fenêtre du bon (« 8 h 00 –
 * 10 h 00 », « avant 10 h 00 ») : une seule écriture des heures par dossier.
 */
export function momentOf(crate: SheetCrate): string {
  if (crate.mode === "deadline") {
    return `avant ${timeLabel(crate.pickupTime)}`;
  }
  if (crate.mode === "slot" && crate.pickupEnd !== null) {
    return `${timeLabel(crate.pickupTime)} – ${timeLabel(crate.pickupEnd)}`;
  }
  return timeLabel(crate.pickupTime);
}

/** « 8 h 30 » à partir de « 08:30 », comme la fenêtre du bon (`dossier-sheet-head.ts`). */
function timeLabel(time: string): string {
  const [hours = "", minutes = "00"] = time.split(":");
  return `${String(Number(hours))} h ${minutes}`;
}

const MONTHS_IN_YEAR = 12;
const LEAP_CYCLE = 4;
const CENTURY = 100;
const LEAP_CENTURY = 400;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** Le lendemain d'un jour `YYYY-MM-DD`, par le calendrier seul : aucune horloge, aucun fuseau. */
export function nextDayOf(iso: string): string {
  const [year = 0, month = 1, day = 1] = iso.slice(0, 10).split("-").map(Number);
  const leap = (year % LEAP_CYCLE === 0 && year % CENTURY !== 0) || year % LEAP_CENTURY === 0;
  const length = month === 2 && leap ? 29 : (DAYS_IN_MONTH[month - 1] ?? 31);
  if (day < length) {
    return formatDay(year, month, day + 1);
  }
  return month < MONTHS_IN_YEAR ? formatDay(year, month + 1, 1) : formatDay(year + 1, 1, 1);
}

function formatDay(year: number, month: number, day: number): string {
  return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
