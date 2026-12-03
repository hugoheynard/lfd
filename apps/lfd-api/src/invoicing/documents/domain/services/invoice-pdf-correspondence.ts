import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";
import {
  orderCorrespondenceOf,
  type OrderCorrespondence,
  type OrderCorrespondenceGroup,
  type OrderCorrespondenceRow,
} from "./invoice-order-correspondence.js";
import {
  CONTENT_WIDTH,
  InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  RIGHT,
  type TextStyle,
} from "./invoice-pdf-sheet.js";
import { day, euros } from "./invoice-pdf-wording.js";

/**
 * **La page de correspondance des bons** (plan
 * `reference-de-commande-du-client.md`, § 5) : la DERNIÈRE page du PDF, après
 * les totaux et les mentions, pour le client qui repointe nos factures sur
 * ses bons de commande. La première page ne change pas.
 *
 * Elle n'est dessinée que si un bon porte une référence du client
 * (`orderCorrespondenceOf`) : une pièce sans référence garde ses octets.
 * Elle déborde sur autant de pages qu'il faut, le titre et l'en-tête des
 * colonnes rappelés en tête de chacune ; un groupe ne laisse jamais son titre
 * seul en bas d'une page.
 */

/** Le titre d'un groupe de bons qui partagent une référence : « Votre référence PO-… ». */
export const CORRESPONDENCE_REFERENCE_PREFIX = "Votre référence";
/** Le titre du groupe des bons sans référence, toujours le dernier. */
export const CORRESPONDENCE_WITHOUT_REFERENCE = "Sans référence";

const TITLE: TextStyle = { size: 11, bold: true };
const GROUP: TextStyle = { size: 9, bold: true };
const HEAD: TextStyle = { size: 8, bold: true, color: MUTED };
const CELL: TextStyle = { size: 9 };
const GAP = 4 * MM;
const INDENT = 4 * MM;

/** Les colonnes, de gauche à droite : leur titre, leur abscisse et leur largeur. */
const RECEIVED = { title: "Reçue le", x: LEFT + INDENT, width: 26 * MM };
const ORDER = { title: "Notre commande", x: RECEIVED.x + RECEIVED.width, width: 34 * MM };
const AMOUNT_WIDTH = 34 * MM;
const AMOUNT = { title: "HT", x: RIGHT - AMOUNT_WIDTH, width: AMOUNT_WIDTH };
const NOTES = {
  title: "Bon de livraison",
  x: ORDER.x + ORDER.width,
  width: AMOUNT.x - (ORDER.x + ORDER.width) - 2 * MM,
};
/** Le libellé d'un sous-total ou du total, aligné à droite devant la colonne HT. */
const LABEL_WIDTH = 60 * MM;

/** Dessine la page si la pièce en a une ; ne touche à rien sinon. */
export function drawOrderCorrespondence(sheet: InvoiceSheet, state: InvoiceHead): void {
  const correspondence = orderCorrespondenceOf(state);
  if (correspondence === null) {
    return;
  }
  const withAmounts = correspondence.totalPretaxCents !== null;
  sheet.doc.addPage();
  const page = new InvoiceSheet(sheet.doc, (next) => pageHead(next, state, withAmounts, true));
  pageHead(page, state, withAmounts, false);
  for (const group of correspondence.groups) {
    drawGroup(page, group);
  }
  drawTotal(page, correspondence);
}

/** « Correspondance des bons — facture FA-… », puis l'en-tête des colonnes. */
function pageHead(
  page: InvoiceSheet,
  state: InvoiceHead,
  withAmounts: boolean,
  continued: boolean,
): void {
  const piece = state.correctedInvoiceId === null ? "facture" : "avoir";
  const title = `Correspondance des bons — ${piece} ${state.number}${continued ? " (suite)" : ""}`;
  page.advance(page.put(title, LEFT, page.y, { ...TITLE, width: CONTENT_WIDTH }) + GAP);
  const top = page.y;
  page.put(RECEIVED.title, RECEIVED.x, top, HEAD);
  page.put(ORDER.title, ORDER.x, top, HEAD);
  page.put(NOTES.title, NOTES.x, top, HEAD);
  if (withAmounts) {
    page.put(AMOUNT.title, AMOUNT.x, top, { ...HEAD, width: AMOUNT.width, align: "right" });
  }
  const height = page.heightOf(RECEIVED.title, HEAD) + 1 * MM;
  page.rule(top + height);
  page.advance(height + 2 * MM);
}

/** Un groupe : son titre, ses bons, son sous-total. */
function drawGroup(page: InvoiceSheet, group: OrderCorrespondenceGroup): void {
  const title =
    group.externalOrderNumber === null
      ? CORRESPONDENCE_WITHOUT_REFERENCE
      : `${CORRESPONDENCE_REFERENCE_PREFIX} ${group.externalOrderNumber}`;
  const titleStyle: TextStyle = { ...GROUP, width: CONTENT_WIDTH };
  const titleHeight = page.heightOf(title, titleStyle) + 1 * MM;
  const [first] = group.rows;
  // Le titre ne reste jamais seul en bas de page : il part avec son premier bon.
  page.ensure(titleHeight + (first === undefined ? 0 : rowHeight(page, first)));
  page.put(title, LEFT, page.y, titleStyle);
  page.advance(titleHeight);
  for (const row of group.rows) {
    drawRow(page, row);
  }
  if (group.subtotalCents !== null) {
    drawFigure(page, "Sous-total", group.subtotalCents, false);
  }
  page.advance(GAP);
}

function notesOf(row: OrderCorrespondenceRow): string {
  return row.deliveryNoteNumbers.length === 0 ? "—" : row.deliveryNoteNumbers.join(", ");
}

function rowHeight(page: InvoiceSheet, row: OrderCorrespondenceRow): number {
  return page.heightOf(notesOf(row), { ...CELL, width: NOTES.width }) + 1 * MM;
}

/** Un bon : sa réception, notre commande, ses BL (qui passent à la ligne), son HT. */
function drawRow(page: InvoiceSheet, row: OrderCorrespondenceRow): void {
  const height = rowHeight(page, row);
  page.ensure(height);
  const top = page.y;
  page.put(row.receivedOn === null ? "—" : day(row.receivedOn), RECEIVED.x, top, CELL);
  page.put(row.reference, ORDER.x, top, CELL);
  page.put(notesOf(row), NOTES.x, top, { ...CELL, width: NOTES.width });
  if (row.pretaxCents !== null) {
    page.put(euros(row.pretaxCents), AMOUNT.x, top, {
      ...CELL,
      width: AMOUNT.width,
      align: "right",
    });
  }
  page.advance(height);
}

/** « Sous-total » ou « Total HT de la facture », et son montant, devant la colonne HT. */
function drawFigure(page: InvoiceSheet, label: string, cents: number, strong: boolean): void {
  const style: TextStyle = { ...CELL, bold: strong, align: "right" };
  const height = page.heightOf(label, { ...style, width: LABEL_WIDTH }) + 1 * MM;
  page.ensure(height);
  const top = page.y;
  page.put(label, AMOUNT.x - LABEL_WIDTH, top, { ...style, width: LABEL_WIDTH });
  page.put(euros(cents), AMOUNT.x, top, { ...style, width: AMOUNT.width });
  page.advance(height);
}

/** Le pied de la page : le HT de la facture, que les sous-totaux font. */
function drawTotal(page: InvoiceSheet, correspondence: OrderCorrespondence): void {
  if (correspondence.totalPretaxCents === null) {
    return;
  }
  page.rule(page.y);
  page.advance(1 * MM);
  drawFigure(page, "Total HT de la facture", correspondence.totalPretaxCents, true);
}
