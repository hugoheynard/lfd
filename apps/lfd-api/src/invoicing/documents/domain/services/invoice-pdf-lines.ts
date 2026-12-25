import type {
  InvoiceDocument,
  InvoiceDocumentLine,
  InvoiceDocumentLineV3,
} from "../entities/invoice-document.types.js";
import { type InvoiceSheet, LEFT, MM, MUTED, type TextStyle } from "./invoice-pdf-sheet.js";
import { euros, quantityLabel, unitPrice, vatRateLabel } from "./invoice-pdf-wording.js";
import { LINE_ROUNDING_LABEL, lineAllowanceNote } from "./invoice-line-allowance.js";

/**
 * **Les lignes de la facture** (E3b) — une par produit, par prix et par taux
 * (D2), telles que la pièce les a figées : désignation et référence,
 * quantité et unité (H87 pièce, KGM kilogramme ; millièmes entiers), prix
 * unitaire HT, taux, montant HT. Rien n'est recalculé.
 *
 * Une ligne qui porte une remise de ligne (BT-147/148) imprime, sous sa
 * désignation, le prix brut et la remise (taux et motifs) : le prix unitaire
 * de la colonne est le net.
 *
 * Les lignes d'un groupe se suivent ; sous la dernière, la mention du groupe
 * telle que la pièce l'a figée (`printedGroupMention`) — un remplacement
 * d'article et la remise qui l'a ramené au prix commandé, par exemple.
 *
 * Corps v3 : un groupe titré imprime son intitulé au-dessus de sa première
 * ligne et son sous-total HT (Σ des montants HT de ses lignes) sous la
 * dernière ; une remise de ligne en montant (BG-27) s'imprime sous la
 * désignation, avec son motif. Une ligne v2 n'a ni l'un ni l'autre.
 *
 * Une page qui déborde rouvre l'en-tête des colonnes : une ligne lue seule
 * en haut d'une page deux doit dire ce que sont ses nombres.
 */

interface Column {
  readonly title: string;
  readonly width: number;
  readonly align: "left" | "right";
  readonly cell: (line: InvoiceDocumentLine) => string;
}

const COLUMNS: readonly Column[] = [
  { title: "Désignation", width: 215, align: "left", cell: (line) => line.label },
  { title: "Quantité", width: 85, align: "right", cell: quantityLabel },
  {
    title: "Prix unitaire HT",
    width: 80,
    align: "right",
    cell: (line) => unitPrice(line.unitPriceMillicents),
  },
  { title: "TVA", width: 50, align: "right", cell: (line) => vatRateLabel(line.vatRate) },
  { title: "Montant HT", width: 80, align: "right", cell: (line) => euros(line.amountCents) },
];

const GUTTER = 2 * MM;
const HEAD: TextStyle = { size: 8, bold: true, color: MUTED };
const CELL: TextStyle = { size: 9 };
const REFERENCE: TextStyle = { size: 7, color: MUTED };
const MENTION: TextStyle = { size: 8, color: MUTED };
const HEADING: TextStyle = { size: 9, bold: true };
const SUBTOTAL: TextStyle = { size: 9, bold: true };
const ROW_GAP = 1.5 * MM;
/** La hauteur gardée pour l'en-tête des colonnes et une première ligne. */
const HEAD_RESERVE = 12 * MM;

/** La largeur du tableau : la phrase d'un remplacement court sous toutes les colonnes. */
const CONTENT_WIDTH_OF_TABLE = COLUMNS.reduce((total, column) => total + column.width, 0);

function columnX(index: number): number {
  return LEFT + COLUMNS.slice(0, index).reduce((total, column) => total + column.width, 0);
}

function drawHead(sheet: InvoiceSheet): void {
  const top = sheet.y;
  let height = 0;
  COLUMNS.forEach((column, index) => {
    height = Math.max(
      height,
      sheet.put(column.title, columnX(index), top, {
        ...HEAD,
        width: column.width - GUTTER,
        align: column.align,
      }),
    );
  });
  sheet.rule(top + height + 1);
  sheet.advance(height + ROW_GAP + 1);
}

/**
 * Sous la désignation : la référence de l'article, puis la remise de ligne
 * s'il y en a une, la note d'une ligne sans groupe, la remise de ligne en montant
 * (v3), puis l'arrondi des bons regroupés.
 */
function detailOf(line: InvoiceDocumentLineV3): string {
  const reference = line.itemReference === undefined ? null : `Réf. ${line.itemReference}`;
  const allowance = lineAllowanceNote(line);
  const gross = line.grossUnitPriceMillicents;
  const discount =
    allowance === null || gross === undefined
      ? null
      : `Prix brut HT ${unitPrice(gross)} · ${allowance}`;
  const amount =
    line.lineAllowance === undefined
      ? null
      : `${line.lineAllowance.reason} : −${euros(line.lineAllowance.amountCents)}`;
  // La note d'un groupe se dit une fois, sous sa dernière ligne (`printedGroupMention`).
  const note = line.group === undefined ? (line.note ?? null) : null;
  return [reference, discount, note, amount, roundingText(line)]
    .filter((part): part is string => part !== null)
    .join("\n");
}

/** « Arrondi des bons : −0,02 € », le signe toujours dit. */
function roundingText({ roundingCents }: InvoiceDocumentLineV3): string | null {
  return roundingCents === undefined
    ? null
    : `${LINE_ROUNDING_LABEL} : ${roundingCents < 0 ? "−" : "+"}${euros(Math.abs(roundingCents))}`;
}

function rowHeight(sheet: InvoiceSheet, line: InvoiceDocumentLineV3): number {
  const [label] = COLUMNS;
  const width = (label?.width ?? 0) - GUTTER;
  return (
    sheet.heightOf(line.label, { ...CELL, width }) +
    sheet.heightOf(detailOf(line), { ...REFERENCE, width })
  );
}

function drawRow(sheet: InvoiceSheet, line: InvoiceDocumentLineV3): void {
  const height = rowHeight(sheet, line);
  if (!sheet.fits(height + ROW_GAP)) {
    sheet.ensure(HEAD_RESERVE + height + ROW_GAP);
    drawHead(sheet);
  }
  const top = sheet.y;
  COLUMNS.forEach((column, index) => {
    const style = { ...CELL, width: column.width - GUTTER, align: column.align };
    const used = sheet.put(column.cell(line), columnX(index), top, style);
    if (index === 0) {
      sheet.put(detailOf(line), columnX(index), top + used, {
        ...REFERENCE,
        width: style.width,
      });
    }
  });
  sheet.advance(height + ROW_GAP);
}

/** Sous la dernière ligne d'un groupe, sa mention. */
function drawGroupMention(sheet: InvoiceSheet, mention: string): void {
  const style = { ...MENTION, width: CONTENT_WIDTH_OF_TABLE };
  const height = sheet.heightOf(mention, style);
  sheet.ensure(height + ROW_GAP);
  sheet.put(mention, LEFT, sheet.y, style);
  sheet.advance(height + ROW_GAP);
}

/** L'intitulé d'un groupe titré (v3), au-dessus de sa première ligne. */
function drawHeading(sheet: InvoiceSheet, heading: string): void {
  const style = { ...HEADING, width: CONTENT_WIDTH_OF_TABLE };
  const height = sheet.heightOf(heading, style);
  sheet.ensure(height + ROW_GAP + HEAD_RESERVE);
  sheet.put(heading, LEFT, sheet.y, style);
  sheet.advance(height + ROW_GAP);
}

/** Sous la dernière ligne d'un groupe titré (v3) : son sous-total HT. */
function drawSubtotal(
  sheet: InvoiceSheet,
  heading: string,
  lines: readonly InvoiceDocumentLineV3[],
): void {
  const cents = lines
    .filter((line) => line.heading === heading)
    .reduce((total, line) => total + line.amountCents, 0);
  const amountColumn = COLUMNS.length - 1;
  const labelWidth = columnX(amountColumn) - LEFT - GUTTER;
  const amountWidth = (COLUMNS[amountColumn]?.width ?? 0) - GUTTER;
  const label = `Sous-total HT — ${heading}`;
  const height = sheet.heightOf(label, { ...SUBTOTAL, width: labelWidth });
  sheet.ensure(height + ROW_GAP);
  const top = sheet.y;
  sheet.put(label, LEFT, top, { ...SUBTOTAL, width: labelWidth, align: "right" });
  sheet.put(euros(cents), columnX(amountColumn), top, {
    ...SUBTOTAL,
    width: amountWidth,
    align: "right",
  });
  sheet.advance(height + ROW_GAP);
}

/** La mention à imprimer sous cette ligne : la ligne suivante n'est plus du même groupe. */
function closingMentionOf(
  line: InvoiceDocumentLine,
  next: InvoiceDocumentLine | undefined,
): string | null {
  const { group } = line;
  if (group === undefined || next?.group === group) {
    return null;
  }
  return line.printedGroupMention ?? null;
}

/** Le tableau des lignes, sur autant de pages qu'il faut. */
export function drawLines(sheet: InvoiceSheet, state: InvoiceDocument): void {
  drawLineTable(sheet, state.lines);
}

/** Le même tableau, sur des lignes qui ne sont pas encore une pièce (le devis de période). */
export function drawLineTable(sheet: InvoiceSheet, lines: readonly InvoiceDocumentLineV3[]): void {
  sheet.ensure(HEAD_RESERVE * 3);
  drawHead(sheet);
  lines.forEach((line, index) => {
    if (line.heading !== undefined && lines[index - 1]?.heading !== line.heading) {
      drawHeading(sheet, line.heading);
    }
    drawRow(sheet, line);
    const mention = closingMentionOf(line, lines[index + 1]);
    if (mention !== null) {
      drawGroupMention(sheet, mention);
    }
    if (line.heading !== undefined && lines[index + 1]?.heading !== line.heading) {
      drawSubtotal(sheet, line.heading, lines);
    }
  });
  sheet.rule(sheet.y - ROW_GAP / 2);
  sheet.advance(3 * MM);
}
