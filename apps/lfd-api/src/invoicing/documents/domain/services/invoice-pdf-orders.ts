import type { InvoiceOrderReference } from "../../../invoice/domain/entities/invoice.types.js";
import { INVOICE_FREE_DELIVERY_LABEL } from "./facturx-mentions.js";
import {
  CONTENT_WIDTH,
  type InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  RIGHT,
  type TextStyle,
} from "./invoice-pdf-sheet.js";
import { day, euros } from "./invoice-pdf-wording.js";

/**
 * **Les commandes facturées, en liste** : une commande par rang — sa
 * référence, celle du client s'il en a donné une, sa réception, la livraison
 * offerte, et à droite son HT —, puis ses bons de livraison dessous, un par ligne.
 *
 * Les faits sont ceux de la note du XML (`ordersText`, `freeDeliveryTexts`),
 * posés en liste : une facture de quinzaine couvre quinze commandes, et une
 * phrase de quinze références ne se pointe pas.
 *
 * La liste ouvre toujours sa page, même quand elle tiendrait sous le règlement :
 * la première dit quoi payer, celle-ci se pointe (décidé par Hugo le
 * 2026-12-16). Une commande ne se coupe pas entre deux pages.
 */

const TITLE: TextStyle = { size: 9, bold: true };
const INDENT = 5 * MM;
const ROW_GAP = 1 * MM;
const AMOUNT_WIDTH = 28 * MM;
const OFFER_WIDTH = 68 * MM;
const AMOUNT_X = RIGHT - AMOUNT_WIDTH;
const ORDER: TextStyle = {
  size: 9,
  width: CONTENT_WIDTH - OFFER_WIDTH - AMOUNT_WIDTH - 2 * MM,
};
const AMOUNT: TextStyle = { size: 9, width: AMOUNT_WIDTH, align: "right" };
const OFFER: TextStyle = { size: 9, color: MUTED, width: OFFER_WIDTH, align: "right" };
const NOTE: TextStyle = { size: 8, color: MUTED, width: CONTENT_WIDTH - INDENT };

/** « ORD-97 · votre référence PO-778 · reçue le 01/12/2026 ». */
function orderText(order: InvoiceOrderReference): string {
  return [
    order.reference,
    ...(order.externalOrderNumber === undefined
      ? []
      : [`votre référence ${order.externalOrderNumber}`]),
    order.receivedOn === null ? "réception non constatée" : `reçue le ${day(order.receivedOn)}`,
  ].join(" · ");
}

/** « Livraison offerte : 5,00 € HT », ou le libellé figé de la promotion ; vide sans offre. */
function offerText(order: InvoiceOrderReference): string {
  const free = order.freeDelivery;
  return free === undefined || free.waivedCents === 0
    ? ""
    : `${free.label?.fr ?? INVOICE_FREE_DELIVERY_LABEL} : ${euros(free.waivedCents)} HT`;
}

function headHeight(sheet: InvoiceSheet, order: InvoiceOrderReference): number {
  const offer = offerText(order);
  return Math.max(
    sheet.heightOf(orderText(order), ORDER),
    offer === "" ? 0 : sheet.heightOf(offer, OFFER),
  );
}

function orderHeight(sheet: InvoiceSheet, order: InvoiceOrderReference): number {
  return (order.deliveryNoteNumbers ?? []).reduce(
    (total, note) => total + sheet.heightOf(note, NOTE),
    headHeight(sheet, order) + ROW_GAP,
  );
}

function drawOrder(sheet: InvoiceSheet, order: InvoiceOrderReference): void {
  const height = orderHeight(sheet, order);
  sheet.ensure(height);
  const top = sheet.y;
  sheet.put(orderText(order), LEFT, top, ORDER);
  const offer = offerText(order);
  if (offer !== "") {
    sheet.put(offer, AMOUNT_X - OFFER_WIDTH, top, OFFER);
  }
  if (order.pretaxCents !== undefined) {
    sheet.put(`${euros(order.pretaxCents)} HT`, AMOUNT_X, top, AMOUNT);
  }
  let y = top + headHeight(sheet, order);
  for (const note of order.deliveryNoteNumbers ?? []) {
    y += sheet.put(note, LEFT + INDENT, y, NOTE);
  }
  sheet.advance(height);
}

/**
 * Le pied de la liste : Σ des HT de ses commandes, qui vaut le total HT de la
 * facture (`assertOrdersPretax`). Rien sur un avoir, dont le montant ne se
 * découpe pas par commande.
 */
function drawOrdersTotal(sheet: InvoiceSheet, orders: readonly InvoiceOrderReference[]): void {
  const amounts = orders.map((order) => order.pretaxCents);
  if (!amounts.every((cents) => cents !== undefined)) {
    return;
  }
  const total = `${euros(amounts.reduce((sum, cents) => sum + cents, 0))} HT`;
  const style: TextStyle = { ...AMOUNT, bold: true };
  const height = sheet.heightOf(total, style) + 2 * ROW_GAP;
  sheet.ensure(height);
  sheet.rule(sheet.y);
  sheet.put("Total des commandes", LEFT, sheet.y + ROW_GAP, TITLE);
  sheet.put(total, AMOUNT_X, sheet.y + ROW_GAP, style);
  sheet.advance(height);
}

/** « Commandes facturées » et sa liste ; rien pour une pièce sans bon. */
export function drawOrders(sheet: InvoiceSheet, orders: readonly InvoiceOrderReference[]): void {
  if (orders.length === 0) {
    return;
  }
  sheet.openPage();
  sheet.advance(sheet.put("Commandes facturées", LEFT, sheet.y, TITLE) + ROW_GAP);
  for (const order of orders) {
    drawOrder(sheet, order);
  }
  drawOrdersTotal(sheet, orders);
  sheet.advance(2 * MM);
}
