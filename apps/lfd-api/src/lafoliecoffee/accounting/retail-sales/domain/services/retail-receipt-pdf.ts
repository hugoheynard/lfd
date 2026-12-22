import type { Buffer } from "node:buffer";

import {
  type Doc,
  drawPageFolios,
  LEFT,
  longDate,
  MARGIN_Y,
  MM,
  PAGE_HEIGHT,
  put,
  putCaps,
  putRight,
  render,
  RIGHT,
  ROW_GRAY,
  rule,
  WIDTH,
} from "../../../../../platform/pdf/paper-pdf-kit.js";
import { putNameBlock } from "../../../../../platform/pdf/paper-name-block.js";
import {
  articlesHeading,
  money,
  perUnitSuffix,
  quantityText,
} from "../../../../orders/domain/services/order-sheet-pdf-format.js";
import { paperHeader } from "../../../../orders/domain/services/order-sheet-pdf-header.js";
import type { ReceiptLine, ReceiptMovement, RetailReceipt } from "./retail-receipt.js";

/**
 * **Le reçu en PDF**, sur le kit papier et l'en-tête du bon de commande.
 *
 * Son titre est « Reçu » : notre système n'est ni une caisse certifiée ni le
 * lieu où cette pièce se numérote
 * (`documentation/comptabilite/caisse/pas-de-logiciel-de-caisse.md`). Il ne dit
 * de la carte que son usage. Rendu à la demande, jamais archivé : un
 * remboursement ultérieur doit y paraître.
 */

const TITLE = "REÇU";
export const PAID_ONLINE = "Payé par carte en ligne";
export const INVOICE_ON_REQUEST = "Une facture peut être demandée à notre équipe.";

const X_NAME = LEFT + 22 * MM;
const X_UNIT_RIGHT = RIGHT - 26 * MM;
/** La colonne des prix unitaires, que le nom ne mord pas. */
const NAME_WIDTH = X_UNIT_RIGHT - 32 * MM - X_NAME;
const NAME_SIZE = 11;
const LINE_HEIGHT = 4.6 * MM;
/** Assez large pour « Remboursement annulé le 24 septembre 2026 » sur une ligne. */
const TOTALS_LEFT = RIGHT - 110 * MM;
const TOTALS_VALUE_WIDTH = 28 * MM;
const TOTALS_SIZE = 10.5;
/** Le bas de page utile : le folio est dessous. */
const BOTTOM = PAGE_HEIGHT - MARGIN_Y - 4 * MM;
/** Les colonnes de la TVA, par leur bord droit. */
const RATE_COLUMNS = [LEFT + 60 * MM, LEFT + 95 * MM, LEFT + 130 * MM] as const;
const RATE_ROW = 5 * MM;

/** Une ligne du pavé de totaux. */
interface TotalLine {
  readonly label: string;
  readonly value: string;
  readonly strong?: true;
}

/** Les mentions du vendeur ; un siège « FR » s'écrit en toutes lettres. */
function sellerLines({ seller }: RetailReceipt): readonly string[] {
  const rcs = seller.rcs.trim();
  return [
    ...seller.addressLines.map((line) => (line === "FR" ? "France" : line)),
    rcs === "" ? `SIREN ${seller.siren}` : `SIREN ${seller.siren} — RCS ${rcs}`,
    ...(seller.vatNumber === "" ? [] : [`TVA intracommunautaire ${seller.vatNumber}`]),
  ];
}

function head(doc: Doc, receipt: RetailReceipt, logo: Buffer): number {
  const received = receipt.method === "pickup" ? "Retirée le" : "Livrée le";
  return paperHeader(
    doc,
    {
      title: TITLE,
      reference: `Commande ${receipt.orderNumber}`,
      dateLine: `${received} ${longDate(receipt.settledOn)}`,
      subLine: null,
      externalLine: null,
    },
    logo,
    null,
  );
}

function sellerBlock(doc: Doc, receipt: RetailReceipt, top: number): number {
  putCaps(doc, "VENDEUR", LEFT, top + 5 * MM);
  const nameY = top + 10 * MM;
  const block = { name: receipt.seller.name, second: null, x: LEFT, y: nameY, width: WIDTH };
  let y = nameY + 6 * MM + putNameBlock(doc, block);
  for (const line of sellerLines(receipt)) {
    put(doc, line, LEFT, y, { size: 10, width: WIDTH });
    y = doc.y + 0.4 * MM;
  }
  rule(doc, y + 2 * MM, 1);
  return y + 2 * MM + 1;
}

function tableHead(doc: Doc, top: number, heading: string | null): number {
  let y = top + 5 * MM;
  if (heading !== null) {
    putCaps(doc, heading, LEFT, y);
    y += 5 * MM;
  }
  putCaps(doc, "Qté", LEFT, y);
  putCaps(doc, "Article", X_NAME, y);
  putRight(doc, "PU TTC", X_UNIT_RIGHT, y, 9);
  putRight(doc, "Total TTC", RIGHT, y, 9);
  rule(doc, y + 4 * MM, 1);
  return y + 4 * MM + 1;
}

/** La hauteur d'un article : un nom long passe à la ligne et pousse la suite. */
function rowHeight(doc: Doc, line: ReceiptLine): number {
  doc.font("Helvetica").fontSize(NAME_SIZE);
  const name = doc.heightOfString(line.productName, { width: NAME_WIDTH });
  return Math.max(LINE_HEIGHT, name) + 3.4 * MM;
}

function articleRow(doc: Doc, line: ReceiptLine, top: number): number {
  const y = top + 1.9 * MM;
  put(doc, quantityText(line), LEFT, y, { size: NAME_SIZE, bold: true });
  const unit = money(line.unitPriceTtcCents) + perUnitSuffix(line);
  putRight(doc, unit, X_UNIT_RIGHT, y, NAME_SIZE);
  putRight(doc, money(line.totalTtcCents), RIGHT, y, NAME_SIZE, true);
  put(doc, line.productName, X_NAME, y, { size: NAME_SIZE, width: NAME_WIDTH });
  const bottom = top + rowHeight(doc, line);
  rule(doc, bottom, 0.6, ROW_GRAY);
  return bottom + 0.6;
}

function movementLine(movement: ReceiptMovement): TotalLine {
  return movement.kind === "refund"
    ? {
        label: `Remboursement du ${longDate(movement.day)}`,
        value: money(-movement.ttcCents),
      }
    : {
        label: `Remboursement annulé le ${longDate(movement.day)}`,
        value: money(movement.ttcCents),
      };
}

/** Le pavé de totaux, dans l'ordre où il se lit. */
function totalLines(receipt: RetailReceipt): readonly TotalLine[] {
  return [
    { label: "Articles", value: money(receipt.articlesCents) },
    ...receipt.gestures.map(({ label, cents }) => ({ label, value: money(cents) })),
    { label: "Total TTC", value: money(receipt.totalCents), strong: true },
    { label: PAID_ONLINE, value: money(receipt.totalCents) },
    ...(receipt.movements.length === 0
      ? []
      : [
          ...receipt.movements.map(movementLine),
          { label: "Net payé", value: money(receipt.netPaidCents), strong: true } as const,
        ]),
  ];
}

function totalLineHeight(doc: Doc, line: TotalLine): number {
  const width = RIGHT - TOTALS_LEFT - TOTALS_VALUE_WIDTH;
  doc.font(line.strong === true ? "Helvetica-Bold" : "Helvetica").fontSize(TOTALS_SIZE);
  const text = doc.heightOfString(line.label, { width });
  return Math.max(5 * MM, text + 1 * MM) + (line.strong === true ? 2 * MM : 0);
}

function totalRow(doc: Doc, line: TotalLine, top: number): number {
  const strong = line.strong === true;
  const y = strong ? top + 2 * MM : top;
  if (strong) {
    doc
      .save()
      .rect(TOTALS_LEFT, top, RIGHT - TOTALS_LEFT, 1)
      .fill()
      .restore();
  }
  const width = RIGHT - TOTALS_LEFT - TOTALS_VALUE_WIDTH;
  putRight(doc, line.value, RIGHT, y, TOTALS_SIZE, strong);
  put(doc, line.label, TOTALS_LEFT, y, { size: TOTALS_SIZE, bold: strong, width });
  return top + totalLineHeight(doc, line);
}

/** La TVA de la vente, taux par taux — lue, jamais recalculée. */
function vatTable(doc: Doc, receipt: RetailReceipt, top: number): number {
  const [ht, vat, ttc] = RATE_COLUMNS;
  let y = top;
  putCaps(doc, "TVA", LEFT, y);
  putRight(doc, "HT", ht, y, 9);
  putRight(doc, "TVA", vat, y, 9);
  putRight(doc, "TTC", ttc, y, 9);
  y += RATE_ROW;
  for (const part of receipt.rates) {
    put(doc, `${String(part.rate).replace(".", ",")} %`, LEFT, y, { size: 10 });
    putRight(doc, money(part.htCents), ht, y, 10);
    putRight(doc, money(part.vatCents), vat, y, 10);
    putRight(doc, money(part.ttcCents), ttc, y, 10);
    y += RATE_ROW;
  }
  return y;
}

function draw(doc: Doc, receipt: RetailReceipt, logo: Buffer): void {
  /** Une page neuve quand `space` ne tient plus : aucun bloc ne se coupe. */
  const fitting = (y: number, space: number): number => {
    if (y + space <= BOTTOM) {
      return y;
    }
    doc.addPage();
    return head(doc, receipt, logo) + 5 * MM;
  };
  let y = tableHead(
    doc,
    sellerBlock(doc, receipt, head(doc, receipt, logo)),
    articlesHeading(receipt.lines),
  );
  for (const line of receipt.lines) {
    if (y + rowHeight(doc, line) > BOTTOM) {
      doc.addPage();
      y = tableHead(doc, head(doc, receipt, logo), null);
    }
    y = articleRow(doc, line, y);
  }
  const totals = totalLines(receipt);
  const totalsHeight = totals.reduce((sum, line) => sum + totalLineHeight(doc, line), 0);
  // Le pavé reste d'un tenant ; au-delà d'une demi-page, il se coupe entre deux lignes.
  y = fitting(y + 5 * MM, Math.min(totalsHeight, PAGE_HEIGHT / 2));
  for (const line of totals) {
    y = totalRow(doc, line, fitting(y, totalLineHeight(doc, line)));
  }
  y = fitting(y + 6 * MM, (receipt.rates.length + 1) * RATE_ROW);
  y = vatTable(doc, receipt, y);
  y = fitting(y + 4 * MM, 8 * MM);
  rule(doc, y, 1);
  put(doc, INVOICE_ON_REQUEST, LEFT, y + 3 * MM, { size: 9 });
}

/** Rend le reçu. Déterministe : sa date est celle de la dernière écriture de la vente. */
export async function renderRetailReceiptPdf(
  receipt: RetailReceipt,
  art: { readonly logo: Buffer },
): Promise<Buffer> {
  return render(
    receipt.asOf,
    `Reçu ${receipt.orderNumber}`,
    (doc) => {
      draw(doc, receipt, art.logo);
      drawPageFolios(doc, `Reçu — commande ${receipt.orderNumber}`);
    },
    true,
  );
}
