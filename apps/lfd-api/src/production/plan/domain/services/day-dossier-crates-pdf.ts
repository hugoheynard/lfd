import type { CratePickup } from "./day-dossier-crates.js";
import {
  LEFT,
  MM,
  ROW_GRAY,
  WIDTH,
  put,
  putCaps,
  rule,
  weekdayLongDate,
  type Doc,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { putOnOneLine } from "../../../../platform/pdf/paper-one-line.js";
import type { MakeRoom } from "./day-dossier-resupplies-pdf.js";

const TIME_WIDTH = 42 * MM;
const CLIENT_WIDTH = 58 * MM;
const ROW_GAP = 3 * MM;
const LINE_HEIGHT = 4.6 * MM;

/**
 * **La récupération de contenant** — la dernière partie du dossier (décidé par
 * Hugo le 2026-12-06) : tous les moments où l'on récupère un contenant laissé
 * en livraison, groupés par jour, dans l'ordre des heures. Chaque ligne dit
 * le moment (heure fixe, créneau ou « avant » une échéance), le client
 * (enseigne, raison sociale dessous) et l'adresse.
 *
 * L'appelant ne l'appelle pas sur une liste vide : un lot sans contenant
 * n'a pas cette page. Rend le `y` sous la dernière ligne.
 */
export function drawCratePickups(
  doc: Doc,
  pickups: readonly CratePickup[],
  top: number,
  banner: string,
  room: MakeRoom,
): number {
  let y = top;
  putCaps(doc, banner, LEFT, y);
  y += 6 * MM;
  let day: string | null = null;
  for (const pickup of pickups) {
    if (pickup.day !== day) {
      day = pickup.day;
      y = room(y, 20 * MM);
      y += 2 * MM;
      put(doc, capitalized(weekdayLongDate(day)), LEFT, y, { size: 14, bold: true });
      y += 7 * MM;
      rule(doc, y, 1.5);
      y += 3 * MM;
    }
    y = drawRow(doc, pickup, room(y, rowHeight(pickup)));
  }
  return y;
}

function rowHeight(pickup: CratePickup): number {
  const client = pickup.tradeName === "" ? 1 : 2;
  return Math.max(client, pickup.addressLines.length) * LINE_HEIGHT + ROW_GAP;
}

function drawRow(doc: Doc, pickup: CratePickup, top: number): number {
  put(doc, pickup.moment, LEFT, top, { size: 11, bold: true, width: TIME_WIDTH - 2 * MM });
  const clientX = LEFT + TIME_WIDTH;
  const first = pickup.tradeName === "" ? pickup.legalName : pickup.tradeName;
  // Une ligne : un nom long rapetisse plutôt que de passer sur la raison sociale.
  putOnOneLine(doc, first, clientX, top, { size: 11, bold: true, width: CLIENT_WIDTH });
  if (pickup.tradeName !== "") {
    put(doc, pickup.legalName, clientX, top + LINE_HEIGHT, { size: 9, width: CLIENT_WIDTH });
  }
  const addressX = clientX + CLIENT_WIDTH + 4 * MM;
  pickup.addressLines.forEach((line, index) => {
    put(doc, line, addressX, top + index * LINE_HEIGHT, {
      size: 10,
      width: WIDTH - (addressX - LEFT),
    });
  });
  const bottom = top + rowHeight(pickup) - ROW_GAP / 2;
  rule(doc, bottom, 0.4, ROW_GRAY);
  return bottom + ROW_GAP / 2;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
