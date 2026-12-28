import {
  LEFT,
  MM,
  putCaps,
  putRight,
  RIGHT,
  ROW_GRAY,
  rule,
  WIDTH,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import type { PurchaseOrderLine } from "../value-objects/purchase-order-content.js";
import type { PurchaseOrderSheet, SheetText } from "./purchase-order-pdf-sheet.js";
import { lineQuantityText } from "./purchase-order-wording.js";

const QUANTITY_WIDTH = 38 * MM;
const SKU_WIDTH = 30 * MM;
const LABEL_LEFT = LEFT + QUANTITY_WIDTH;
const ROW_PAD = 1.8 * MM;
const SECTION: SheetText = { size: 13, bold: true };
const QUANTITY: SheetText = { size: 13, bold: true };
const LABEL: SheetText = { size: 11.5 };
const NOTE: SheetText = { size: 10 };
/** Une rubrique ne reste pas seule en bas de page : son titre emmène une ligne. */
const SECTION_HEIGHT = 9 * MM;
const HEAD_HEIGHT = 7 * MM;

interface Section {
  readonly title: string | null;
  readonly lines: PurchaseOrderLine[];
}

/** Les lignes du fournisseur, rangées par rubrique, l'en-tête repris à chaque page. */
export function drawPurchaseOrderLines(
  sheet: PurchaseOrderSheet,
  lines: readonly PurchaseOrderLine[],
): void {
  const sections = sectionsOf(lines);
  const firstLine = lines[0];
  sheet.room(HEAD_HEIGHT + SECTION_HEIGHT + (firstLine ? rowHeight(sheet, firstLine) : 0));
  drawHead(sheet);
  for (const { title, lines: rows } of sections) {
    const [first] = rows;
    const heading = title ?? (sections.length > 1 ? "Autres" : null);
    if (heading !== null && first !== undefined) {
      const height = sheet.heightOf(heading, SECTION, WIDTH) + 4 * MM;
      roomForRow(sheet, height + rowHeight(sheet, first));
      sheet.putAt(heading, LEFT, sheet.y + 2.5 * MM, SECTION, WIDTH);
      sheet.y += height;
    }
    for (const line of rows) {
      drawRow(sheet, line);
    }
  }
  sheet.y += 5 * MM;
}

/** Par rubrique, dans l'ordre où elles apparaissent. */
function sectionsOf(lines: readonly PurchaseOrderLine[]): readonly Section[] {
  const sections: Section[] = [];
  for (const line of lines) {
    const known = sections.find(({ title }) => title === line.section);
    if (known === undefined) {
      sections.push({ title: line.section, lines: [line] });
    } else {
      known.lines.push(line);
    }
  }
  return sections;
}

function drawHead(sheet: PurchaseOrderSheet): void {
  putCaps(sheet.doc, "QUANTITÉ", LEFT, sheet.y);
  putCaps(sheet.doc, "À PRÉPARER", LABEL_LEFT, sheet.y);
  rule(sheet.doc, sheet.y + 5 * MM, 1);
  sheet.y += HEAD_HEIGHT;
}

function drawRow(sheet: PurchaseOrderSheet, line: PurchaseOrderLine): void {
  const height = rowHeight(sheet, line);
  roomForRow(sheet, height);
  const top = sheet.y + ROW_PAD;
  const width = labelWidth(line);
  sheet.putAt(lineQuantityText(line), LEFT, top, QUANTITY, QUANTITY_WIDTH - 3 * MM);
  const labelHeight = sheet.putAt(line.label, LABEL_LEFT, top, LABEL, width);
  if (line.item.kind === "article") {
    putRight(sheet.doc, line.item.sku, RIGHT, top + 0.8 * MM, 8.5);
  }
  if (line.note !== null) {
    sheet.putAt(line.note, LABEL_LEFT, top + labelHeight + 0.8 * MM, NOTE, width);
  }
  sheet.y += height;
  rule(sheet.doc, sheet.y, 0.5, ROW_GRAY);
}

function rowHeight(sheet: PurchaseOrderSheet, line: PurchaseOrderLine): number {
  const width = labelWidth(line);
  const note = line.note === null ? 0 : sheet.heightOf(line.note, NOTE, width) + 0.8 * MM;
  const text = sheet.heightOf(line.label, LABEL, width) + note;
  const quantity = sheet.heightOf(lineQuantityText(line), QUANTITY, QUANTITY_WIDTH - 3 * MM);
  return Math.max(text, quantity) + 2 * ROW_PAD;
}

function labelWidth({ item }: PurchaseOrderLine): number {
  return RIGHT - LABEL_LEFT - (item.kind === "article" ? SKU_WIDTH : 0);
}

/** Tourne la page au besoin, en y reprenant les titres de colonnes. */
function roomForRow(sheet: PurchaseOrderSheet, height: number): void {
  if (!sheet.fits(height)) {
    sheet.room(height);
    drawHead(sheet);
  }
}
