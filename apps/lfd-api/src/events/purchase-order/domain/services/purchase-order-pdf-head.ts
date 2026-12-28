import {
  LEFT,
  MM,
  putCaps,
  RIGHT,
  WIDTH,
  weekdayLongDate,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { fillBox, strokeBox } from "../../../../platform/pdf/paper-pdf-shapes.js";
import type { PurchaseOrderState } from "../entities/purchase-order.js";
import type { PurchaseOrderContent } from "../value-objects/purchase-order-content.js";
import type { PurchaseOrderSheet, SheetText } from "./purchase-order-pdf-sheet.js";

const GUTTER = 8 * MM;
const HALF = (WIDTH - GUTTER) / 2;
const CAPS_DROP = 5 * MM;
const BOX_PAD = 4 * MM;
const TIME_WIDTH = 34 * MM;
const WHITE = "#FFFFFF";
const BANNER: SheetText = { size: 20, bold: true, color: WHITE };

/** Un paragraphe d'une colonne. */
interface Paragraph extends SheetText {
  readonly text: string;
}

/** Un nom en tête du bon, sous son titre. */
interface Party {
  readonly title: string;
  readonly paragraphs: readonly Paragraph[];
}

/** Ce qu'un bon qui ne vaut plus dit de lui ; `null` pour un bon en vigueur. */
export function purchaseOrderStandingText(
  order: PurchaseOrderState,
  latestVersion: number,
): string | null {
  if (order.status === "issued") {
    return null;
  }
  return order.status === "cancelled"
    ? "ANNULÉ"
    : `REMPLACÉ PAR LA VERSION ${String(latestVersion)}`;
}

/** Le bandeau d'un bon qui ne vaut plus ; rien pour un bon en vigueur. */
export function drawPurchaseOrderStanding(sheet: PurchaseOrderSheet, text: string | null): void {
  if (text === null) {
    return;
  }
  const height = 14 * MM;
  fillBox(sheet.doc, { x: LEFT, y: sheet.y, width: WIDTH, height }, "#000000");
  sheet.putAt(text, LEFT + BOX_PAD, sheet.y + 4 * MM, BANNER, WIDTH - 2 * BOX_PAD);
  sheet.y += height + 6 * MM;
}

/**
 * Qui commande, à qui, et pour quel événement : deux blocs par rangée. Un bon figé
 * sans organisateur n'en montre pas.
 */
export function drawPurchaseOrderParties(
  sheet: PurchaseOrderSheet,
  content: PurchaseOrderContent,
): void {
  const { organizerName, supplierName, eventName, orderName } = content;
  const supplier = party("FOURNISSEUR", { text: supplierName, size: 15, bold: true });
  const event = party(
    "ÉVÉNEMENT",
    { text: eventName, size: 13, bold: true },
    { text: orderName, size: 11 },
  );
  if (organizerName === null) {
    drawPartyRow(sheet, [supplier, event]);
    return;
  }
  const organizer = party("COMMANDÉ PAR", { text: organizerName, size: 15, bold: true });
  drawPartyRow(sheet, [organizer, supplier]);
  drawPartyRow(sheet, [event]);
}

function party(title: string, ...paragraphs: readonly Paragraph[]): Party {
  return { title, paragraphs };
}

function drawPartyRow(sheet: PurchaseOrderSheet, parties: readonly Party[]): void {
  const top = sheet.y + CAPS_DROP;
  const heights = parties.map(({ title, paragraphs }, index) => {
    const x = LEFT + index * (HALF + GUTTER);
    putCaps(sheet.doc, title, x, sheet.y);
    return column(sheet, x, top, HALF, paragraphs);
  });
  sheet.y = top + Math.max(...heights) + 5 * MM;
}

/** Le jour et l'heure en gros, puis le lieu, dans un même cadre. */
export function drawPurchaseOrderWhere(sheet: PurchaseOrderSheet, order: PurchaseOrderState): void {
  const { content } = order;
  const inner = WIDTH - 2 * BOX_PAD;
  const left = LEFT + BOX_PAD;
  const day = capitalised(weekdayLongDate(content.day));
  const place = placeParagraphs(order);
  const placeHeight = heightOf(sheet, inner, place);
  const height = BOX_PAD + CAPS_DROP + 11 * MM + CAPS_DROP + placeHeight + BOX_PAD;
  sheet.room(height);
  strokeBox(sheet.doc, { x: LEFT, y: sheet.y, width: WIDTH, height }, 1.2);
  let y = sheet.y + BOX_PAD;
  putCaps(sheet.doc, "À REMETTRE LE", left, y);
  y += CAPS_DROP;
  sheet.putAt(day, left, y, { size: 18, bold: true }, inner - TIME_WIDTH);
  const timeLeft = RIGHT - BOX_PAD - TIME_WIDTH;
  sheet.putAt(`à ${content.time}`, timeLeft, y, { size: 22, bold: true }, TIME_WIDTH);
  y += 11 * MM;
  putCaps(sheet.doc, "À REMETTRE À :", left, y);
  column(sheet, left, y + CAPS_DROP, inner, place);
  sheet.y += height + 7 * MM;
}

function placeParagraphs({ content, recipient }: PurchaseOrderState): readonly Paragraph[] {
  if (content.handover.method === "pickup") {
    return [{ text: `Point de retrait : ${content.handover.pickupName}`, size: 13, bold: true }];
  }
  if (recipient.kind !== "known") {
    return [{ text: "Livraison — coordonnées effacées", size: 13, bold: true }];
  }
  const { address, name, phone } = recipient;
  const town = `${address.codePostal} ${address.ville}`;
  const lines = [address.label, address.ligne1, address.ligne2, `${town}, ${address.pays}`];
  return [
    ...(name === null ? [] : [{ text: name, size: 13, bold: true }]),
    ...(phone === null ? [] : [{ text: `Tél. ${phone}`, size: 12, bold: true }]),
    ...lines.filter((line) => line !== "").map((text) => ({ text, size: 11 })),
  ];
}

/** Pose des paragraphes l'un sous l'autre ; rend leur hauteur. */
function column(
  sheet: PurchaseOrderSheet,
  x: number,
  top: number,
  width: number,
  paragraphs: readonly Paragraph[],
): number {
  let y = top;
  for (const { text, ...style } of paragraphs) {
    y += sheet.putAt(text, x, y, style, width) + MM;
  }
  return y - top;
}

function heightOf(
  sheet: PurchaseOrderSheet,
  width: number,
  paragraphs: readonly Paragraph[],
): number {
  return paragraphs.reduce(
    (sum, { text, ...style }) => sum + sheet.heightOf(text, style, width) + MM,
    0,
  );
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
