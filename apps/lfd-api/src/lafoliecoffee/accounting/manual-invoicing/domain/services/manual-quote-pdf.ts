import type { Buffer } from "node:buffer";

import { instantToLocal } from "@lfd/contracts";

import {
  CONTENT_WIDTH,
  day,
  drawLineTable,
  drawTotals,
  drawVatBreakdown,
  drawWatermark,
  euros,
  FOOTER_Y,
  InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  renderFacturXPdf,
  RIGHT,
  type InvoicePdfFonts,
  type TextStyle,
} from "../../../../../invoicing/channels/documents/index.js";
import type { ManualQuoteState } from "../entities/manual-quote.js";

/** Le vendeur tel que le devis l'imprime : la société, lue au rendu. */
export interface ManualQuoteSeller {
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly addressLines: readonly string[];
}

/** L'acheteur tel que le devis l'imprime. */
export interface ManualQuotePrintedBuyer {
  readonly name: string;
  readonly lines: readonly string[];
}

export interface ManualQuotePdfInput {
  readonly quote: ManualQuoteState;
  readonly seller: ManualQuoteSeller;
  readonly buyer: ManualQuotePrintedBuyer;
  readonly fonts: InvoicePdfFonts;
  /** Le filigrane de la planche des documents ; absent, un brouillon porte « BROUILLON ». */
  readonly watermark?: string | undefined;
}

/** La mention qui fait du papier un devis, en tête et au pied de chaque page. */
export const MANUAL_QUOTE_NOT_AN_INVOICE = "Devis — ceci n'est pas une facture";

const TITLE: TextStyle = { size: 20, bold: true };
const BANNER: TextStyle = { size: 11, bold: true, color: "#9a1b1b" };
const BODY: TextStyle = { size: 9, width: CONTENT_WIDTH };
const LABEL: TextStyle = { size: 8, bold: true, color: MUTED };
const SECTION: TextStyle = { size: 10, bold: true };
const FOOT: TextStyle = { size: 7, color: MUTED, width: CONTENT_WIDTH, align: "center" };
const COLUMN = CONTENT_WIDTH / 2;
const GAP = 4 * MM;

/** Le jour (Paris) que le devis porte : celui de son envoi, sinon de sa création. */
export function manualQuoteDay(quote: Pick<ManualQuoteState, "sentAt" | "createdAt">): string {
  return instantToLocal(quote.sentAt ?? quote.createdAt).day;
}

/**
 * **Le PDF d'un devis libre** (`plan-facture-libre.md`, § 2.6) : un PDF
 * ORDINAIRE, sans XML Factur-X ni déclaration PDF/A, sans numéro de facture
 * ni pénalités de retard — un devis n'est pas une pièce comptable. Ses
 * lignes, sa ventilation et ses totaux sont dessinés par les briques de la
 * facture, sur les montants que le devis fige : la facture qui le recopiera
 * imprimera les mêmes. Pur et déterministe.
 */
export function renderManualQuotePdf(input: ManualQuotePdfInput): Promise<Buffer> {
  const { quote } = input;
  const title = `Devis ${quote.number}`;
  return renderFacturXPdf(
    { title, issuedOn: manualQuoteDay(quote), xml: null, fonts: input.fonts },
    (doc) => {
      const sheet = new InvoiceSheet(doc, (next) => {
        const height = next.put(`${title} (suite)`, LEFT, next.y, {
          size: 9,
          bold: true,
          color: MUTED,
        });
        next.advance(height * 2);
      });
      drawHeader(sheet, quote);
      drawParties(sheet, input);
      drawLineTable(sheet, quote.amounts.lines);
      drawAdjustments(sheet, quote);
      drawVatBreakdown(sheet, quote.amounts);
      drawTotals(sheet, { vat: quote.amounts.vat, correctedInvoiceId: null });
      drawValidity(sheet, quote);
      drawFooters(sheet, quote, input.seller);
      const watermark = input.watermark ?? (quote.state === "draft" ? "BROUILLON" : undefined);
      if (watermark !== undefined) {
        drawWatermark(doc, watermark);
      }
    },
  );
}

/** Le nom du fichier remis : `DV-LFD-2026-000012.pdf`. */
export function manualQuoteFileName(quote: Pick<ManualQuoteState, "number">): string {
  return `${quote.number}.pdf`;
}

/**
 * La clé de rangement : la société, le numéro, la révision — un brouillon
 * modifié est un autre document, un devis envoyé n'en a plus qu'un.
 */
export function manualQuoteDocumentKey(
  quote: Pick<ManualQuoteState, "legalEntityId" | "number" | "revision">,
): string {
  return `manual-quotes/${quote.legalEntityId}/${quote.number}-r${String(quote.revision)}.pdf`;
}

function drawHeader(sheet: InvoiceSheet, quote: ManualQuoteState): void {
  const top = sheet.y;
  sheet.put("DEVIS", LEFT, top, TITLE);
  const delivery =
    quote.deliveredUntil === quote.deliveredOn
      ? `Livraison le ${day(quote.deliveredOn)}`
      : `Livraison du ${day(quote.deliveredOn)} au ${day(quote.deliveredUntil)}`;
  const facts = [
    `N° ${quote.number}`,
    `Établi le ${day(manualQuoteDay(quote))}`,
    `Valable jusqu'au ${day(quote.validUntil)}`,
    delivery,
  ].join("\n");
  const height = sheet.put(facts, RIGHT - COLUMN, top, { size: 9, width: COLUMN, align: "right" });
  sheet.advance(Math.max(sheet.heightOf("DEVIS", TITLE), height) + 2 * MM);
  sheet.advance(sheet.put(MANUAL_QUOTE_NOT_AN_INVOICE, LEFT, sheet.y, BANNER) + GAP);
}

function drawParties(sheet: InvoiceSheet, input: ManualQuotePdfInput): void {
  const { seller, buyer, quote } = input;
  const top = sheet.y;
  const sellerText = [
    `${seller.name} (${seller.legalForm})`,
    ...seller.addressLines,
    `SIREN ${seller.siren}`,
    ...(seller.vatNumber === "" ? [] : [`TVA ${seller.vatNumber}`]),
  ].join("\n");
  const buyerText = [buyer.name, ...buyer.lines].join("\n");
  const labelHeight = sheet.put("Vendeur", LEFT, top, LABEL);
  sheet.put("Adressé à", LEFT + COLUMN, top, LABEL);
  const style: TextStyle = { size: 9, width: COLUMN - 2 * MM };
  const left = sheet.put(sellerText, LEFT, top + labelHeight, style);
  const right = sheet.put(buyerText, LEFT + COLUMN, top + labelHeight, style);
  sheet.advance(labelHeight + Math.max(left, right) + GAP);
  if (quote.deliveryAddressLines.length > 0) {
    const text = `Livré à : ${quote.deliveryAddressLines.join(", ")}`;
    sheet.advance(sheet.put(text, LEFT, sheet.y, BODY) + GAP);
  }
}

/** Les remises et frais de document, tous taux confondus, avec leur motif. */
function drawAdjustments(sheet: InvoiceSheet, quote: ManualQuoteState): void {
  const rows = quote.amounts.allowanceChargeReasons
    .map((reason) => {
      const cents = quote.amounts.vat.categories.reduce((total, category) => {
        const parts = reason.isCharge ? category.charges : category.allowances;
        return (
          total +
          parts.filter((part) => part.key === reason.key).reduce((s, p) => s + p.amountCents, 0)
        );
      }, 0);
      return { reason, cents };
    })
    .filter((row) => row.cents !== 0);
  for (const { reason, cents } of rows) {
    const text = `${reason.reason} : ${reason.isCharge ? "+" : "−"}${euros(cents)} HT`;
    sheet.advance(sheet.put(text, LEFT, sheet.y, BODY) + 1 * MM);
  }
  if (rows.length > 0) {
    sheet.advance(GAP);
  }
}

function drawValidity(sheet: InvoiceSheet, quote: ManualQuoteState): void {
  const heading = `Devis valable jusqu'au ${day(quote.validUntil)}`;
  const text =
    "La facture, émise à l'acceptation de ce devis, en reprendra les montants. " +
    "Pour l'accepter, retournez-le-nous ou répondez au message qui l'accompagne.";
  const height = sheet.heightOf(heading, SECTION) + sheet.heightOf(text, BODY);
  sheet.ensure(height);
  const titleHeight = sheet.put(heading, LEFT, sheet.y, SECTION);
  sheet.put(text, LEFT, sheet.y + titleHeight, BODY);
  sheet.advance(height + GAP);
}

function drawFooters(
  sheet: InvoiceSheet,
  quote: ManualQuoteState,
  seller: ManualQuoteSeller,
): void {
  const range = sheet.doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    sheet.doc.switchToPage(index);
    sheet.put(
      `${MANUAL_QUOTE_NOT_AN_INVOICE} — ${quote.number} — ${seller.name} — ` +
        `page ${String(index - range.start + 1)} / ${String(range.count)}`,
      LEFT,
      FOOTER_Y,
      FOOT,
    );
  }
}
