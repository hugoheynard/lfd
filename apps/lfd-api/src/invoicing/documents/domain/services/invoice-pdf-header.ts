import type { Buffer } from "node:buffer";

import {
  COMPANY_BUYER_KIND,
  type InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";
import type { InvoiceDocument } from "../entities/invoice-document.types.js";
import {
  CONTENT_WIDTH,
  type InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  RIGHT,
  type TextStyle,
} from "./invoice-pdf-sheet.js";
import { creditReasonText, dueFactsOf } from "./facturx-mentions.js";
import { day, documentTitle, euros } from "./invoice-pdf-wording.js";
import { publicDeadlineDaysOf, publicPaymentConditionText } from "./public-invoice-due.js";

/**
 * **L'en-tête de la facture** (E3b) : le logo à gauche et la pièce à droite
 * (titre, numéro, dates), puis le vendeur et l'acheteur côte à côte. Tout est
 * lu sur la pièce figée : rien ne vient de l'entité du jour.
 */

const LOGO_SIZE = 22 * MM;
const COLUMN = CONTENT_WIDTH / 2 - 4 * MM;
const RIGHT_COLUMN_X = RIGHT - COLUMN;
const BODY: TextStyle = { size: 9, width: COLUMN };
const STRONG: TextStyle = { size: 11, bold: true, width: COLUMN };
const LABEL: TextStyle = { size: 8, bold: true, color: MUTED, width: COLUMN };

/** Pose des lignes l'une sous l'autre ; rend la hauteur totale. */
function stack(
  sheet: InvoiceSheet,
  lines: readonly string[],
  x: number,
  y: number,
  style: TextStyle,
): number {
  let height = 0;
  for (const line of lines) {
    height += sheet.put(line, x, y + height, style);
  }
  return height;
}

/**
 * Le siège figé finit par un code pays (`LegalAddress.lines`) ; imprimé, la
 * France se dit en toutes lettres, comme sur l'adresse de l'acheteur. Le XML
 * garde le code.
 */
function printedCountry(line: string): string {
  return line === "FR" ? "France" : line;
}

/** Les mentions du vendeur que le Code de commerce exige sur la pièce. */
function sellerLines(state: InvoiceHead): readonly string[] {
  const { seller } = state;
  return [
    `${seller.legalForm} au capital de ${euros(seller.shareCapitalCents)}`,
    ...seller.addressLines.map(printedCountry),
    seller.rcs.trim() === ""
      ? `SIREN ${seller.siren}`
      : `SIREN ${seller.siren} — RCS ${seller.rcs.trim()}`,
    ...(seller.vatNumber === "" ? [] : [`TVA intracommunautaire ${seller.vatNumber}`]),
  ];
}

/**
 * L'acheteur sous son nom. Un particulier n'a pas de SIREN : la ligne se tait. Le
 * pays d'un acheteur ponctuel est saisi en code ; celui d'une société s'imprime
 * comme sa fiche l'écrit.
 */
function buyerLinesOf({ buyer, buyerKind }: InvoiceHead): readonly string[] {
  return [
    buyer.legalForm,
    ...(buyerKind === COMPANY_BUYER_KIND
      ? buyer.billingAddressLines
      : buyer.billingAddressLines.map(printedCountry)),
    ...(buyer.siren === "" ? [] : [`SIREN ${buyer.siren}`]),
    ...(buyer.vatNumber === "" ? [] : [`TVA intracommunautaire ${buyer.vatNumber}`]),
  ].filter((line) => line !== "");
}

/** Le bloc de la pièce, aligné à droite : ce qu'un service comptable cherche d'abord. */
function pieceLines(state: InvoiceDocument): readonly string[] {
  return [
    `N° ${state.number}`,
    `Date d'émission : ${day(state.issuedOn)}`,
    ...billingPeriodLines(state),
    ...deliveryLines(state),
    ...dueLines(state),
    ...(state.correctedInvoiceNumber === null
      ? []
      : [`Avoir sur la facture ${state.correctedInvoiceNumber}`]),
    ...(state.creditReason === undefined ? [] : [creditReasonText(state.creditReason)]),
    ...budgetCommitmentLines(state),
  ];
}

/**
 * « Période : du … au … » : la période du payeur, premier et dernier jour inclus,
 * telle que la facture l'a figée ; rien sur une pièce qui n'en a pas.
 */
export function billingPeriodLines(state: Pick<InvoiceHead, "billingPeriod">): readonly string[] {
  const period = state.billingPeriod;
  if (period === undefined) {
    return [];
  }
  return period.start === period.end
    ? [`Période : le ${day(period.start)}`]
    : [`Période : du ${day(period.start)} au ${day(period.end)}`];
}

/**
 * « Livraison le … » ou « Livraison du … au … » : la mention qu'exige une
 * pièce sans bon (CGI, art. 242 nonies A). Une pièce de bons la dit par ses
 * bons ; rien ici.
 */
function deliveryLines(state: Pick<InvoiceDocument, "deliveryPeriod">): readonly string[] {
  const delivery = state.deliveryPeriod;
  if (delivery === undefined) {
    return [];
  }
  return delivery.start === delivery.end
    ? [`Livraison le ${day(delivery.start)}`]
    : [`Livraison du ${day(delivery.start)} au ${day(delivery.end)}`];
}

/**
 * La date d'échéance ; une facture publique dit la condition de Chorus à la
 * place (le délai part du dépôt, T1″).
 */
function dueLines(state: InvoiceHead): readonly string[] {
  const publicDays = publicDeadlineDaysOf(dueFactsOf(state));
  if (publicDays !== null) {
    return [publicPaymentConditionText(publicDays)];
  }
  return state.dueOn === null ? [] : [`Date d'échéance : ${day(state.dueOn)}`];
}

/**
 * « Engagement n° … — Service … » : ce que le service comptable d'un
 * organisme public rapproche de son bon de commande (BT-13, BT-10). Rien sans
 * engagement.
 */
export function budgetCommitmentLines(
  state: Pick<InvoiceHead, "budgetCommitment">,
): readonly string[] {
  const number = state.budgetCommitment?.number ?? "";
  const service = state.budgetCommitment?.serviceCode ?? "";
  const parts = [
    ...(number === "" ? [] : [`Engagement n° ${number}`]),
    ...(service === "" ? [] : [`Service ${service}`]),
  ];
  return parts.length === 0 ? [] : [parts.join(" — ")];
}

/** Le logo et la pièce, côte à côte. */
export function drawHeader(sheet: InvoiceSheet, state: InvoiceDocument, logo: Buffer | null): void {
  const top = sheet.y;
  if (logo !== null) {
    sheet.doc.image(logo, LEFT, top, { fit: [LOGO_SIZE, LOGO_SIZE] });
  }
  const titleStyle: TextStyle = { size: 20, bold: true, width: COLUMN, align: "right" };
  let pieceY = top + sheet.put(documentTitle(state), RIGHT_COLUMN_X, top, titleStyle);
  pieceY += stack(sheet, pieceLines(state), RIGHT_COLUMN_X, pieceY, { ...BODY, align: "right" });
  sheet.advance(Math.max(logo === null ? 0 : LOGO_SIZE, pieceY - top) + 6 * MM);
}

/** Un bloc d'identité : son intitulé, son nom, ses lignes. */
interface PartyBlock {
  readonly label: string;
  readonly name: string | null;
  readonly lines: readonly string[];
}

/** Pose un bloc ; rend sa hauteur. */
function drawParty(sheet: InvoiceSheet, party: PartyBlock, x: number, y: number): number {
  const labelHeight = sheet.put(party.label, x, y, LABEL);
  const nameHeight = party.name === null ? 0 : sheet.put(party.name, x, y + labelHeight, STRONG);
  const head = labelHeight + nameHeight;
  return head + stack(sheet, party.lines, x, y + head, BODY);
}

/**
 * Le vendeur à gauche et l'acheteur (le payeur légal, Q3) à droite, à la même
 * hauteur ; sous l'acheteur, l'adresse de livraison si elle diffère. Toujours
 * en première page, juste sous l'en-tête : aucun saut de page à prévoir.
 */
export function drawParties(sheet: InvoiceSheet, state: InvoiceHead): void {
  const { buyer, seller } = state;
  const buyerLines = buyerLinesOf(state);
  const delivery = state.deliveryAddressLines ?? [];
  const top = sheet.y;
  const sellerHeight = drawParty(
    sheet,
    { label: "Émetteur", name: seller.name, lines: sellerLines(state) },
    LEFT,
    top,
  );
  let buyerHeight = drawParty(
    sheet,
    { label: "Facturé à", name: buyer.name, lines: buyerLines },
    RIGHT_COLUMN_X,
    top,
  );
  if (delivery.length > 0) {
    buyerHeight += 3 * MM;
    buyerHeight += drawParty(
      sheet,
      { label: "Livré à", name: null, lines: delivery },
      RIGHT_COLUMN_X,
      top + buyerHeight,
    );
  }
  sheet.advance(Math.max(sellerHeight, buyerHeight) + 6 * MM);
}
