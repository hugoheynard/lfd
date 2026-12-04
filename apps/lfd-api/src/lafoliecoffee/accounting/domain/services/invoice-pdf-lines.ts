import type { InvoiceDocument, InvoiceDocumentLine } from "../entities/invoice-document.types.js";
import { type InvoiceSheet, LEFT, MM, MUTED, type TextStyle } from "./invoice-pdf-sheet.js";
import { euros, quantityLabel, unitPrice, vatRateLabel } from "./invoice-pdf-wording.js";
import { lineAllowanceNote } from "./invoice-line-allowance.js";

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

/** Sous la désignation : la référence de l'article, puis la remise de ligne s'il y en a une. */
function detailOf(line: InvoiceDocumentLine): string {
  const reference = line.itemReference === undefined ? null : `Réf. ${line.itemReference}`;
  const allowance = lineAllowanceNote(line);
  const gross = line.grossUnitPriceMillicents;
  const discount =
    allowance === null || gross === undefined
      ? null
      : `Prix brut HT ${unitPrice(gross)} · ${allowance}`;
  return [reference, discount].filter((part): part is string => part !== null).join("\n");
}

function rowHeight(sheet: InvoiceSheet, line: InvoiceDocumentLine): number {
  const [label] = COLUMNS;
  const width = (label?.width ?? 0) - GUTTER;
  return (
    sheet.heightOf(line.label, { ...CELL, width }) +
    sheet.heightOf(detailOf(line), { ...REFERENCE, width })
  );
}

function drawRow(sheet: InvoiceSheet, line: InvoiceDocumentLine): void {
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
export function drawLineTable(sheet: InvoiceSheet, lines: readonly InvoiceDocumentLine[]): void {
  sheet.ensure(HEAD_RESERVE * 3);
  drawHead(sheet);
  lines.forEach((line, index) => {
    drawRow(sheet, line);
    const mention = closingMentionOf(line, lines[index + 1]);
    if (mention !== null) {
      drawGroupMention(sheet, mention);
    }
  });
  sheet.rule(sheet.y - ROW_GAP / 2);
  sheet.advance(3 * MM);
}
