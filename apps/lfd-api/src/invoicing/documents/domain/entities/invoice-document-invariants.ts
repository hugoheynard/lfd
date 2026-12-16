import type { InvoiceVatBreakdown } from "@lfd/money";

import { InvalidInvoiceError } from "../../../invoice/domain/errors/invoice-errors.js";
import { InvoiceQuantity } from "../../../invoice/domain/value-objects/invoice-quantity.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDocumentLine,
  InvoiceDocumentLineV3,
} from "./invoice-document.types.js";
import {
  INVOICE_BODY_V3,
  type InvoiceState,
} from "../../../invoice/domain/entities/invoice.types.js";
import { assertBodyV3Additions } from "./invoice-document-v3-invariants.js";

/**
 * Les invariants des lignes v2 (`le-bloc-invoicing.md`, § 5), dits sur la
 * forme générique — un nom, une
 * quantité admise par son unité, des montants entiers positifs, une remise
 * de ligne complète ou absente, des textes non vides quand ils sont là.
 */

/** Les lignes d'une pièce relue, selon son corps. @throws {InvalidInvoiceError} */
export function assertStoredLines(state: InvoiceState): void {
  if (state.bodyVersion === INVOICE_BODY_V3) {
    assertDocumentBodyV3(state.lines, state.allowanceChargeReasons, state.vat);
    return;
  }
  assertDocumentLines(state.lines);
}

/** Les lignes v3 et les motifs de document d'une pièce sans bon. @throws {InvalidInvoiceError} */
export function assertDocumentBodyV3(
  lines: readonly InvoiceDocumentLineV3[],
  reasons: readonly InvoiceAllowanceChargeReason[],
  vat: InvoiceVatBreakdown,
): void {
  assertDocumentLines(lines);
  assertBodyV3Additions(lines, reasons, vat);
}

/** @throws {InvalidInvoiceError} */
export function assertDocumentLines(lines: readonly InvoiceDocumentLine[]): void {
  if (lines.length === 0) {
    throw new InvalidInvoiceError("lignes", "une facture porte au moins une ligne");
  }
  for (const line of lines) {
    const name = `ligne ${line.label}`;
    if (line.label.trim() === "" || line.itemReference?.trim() === "") {
      throw new InvalidInvoiceError(
        "ligne",
        "une ligne sans nom, ou à référence vide, ne se facture pas",
      );
    }
    InvoiceQuantity.ofThousandths(line.quantityThousandths, line.unitCode);
    if (
      !isNonNegativeInteger(line.amountCents) ||
      !isNonNegativeInteger(line.unitPriceMillicents)
    ) {
      throw new InvalidInvoiceError(name, "montants en entiers positifs attendus");
    }
    if (!Number.isFinite(line.vatRate) || line.vatRate < 0) {
      throw new InvalidInvoiceError(name, `taux de TVA ${String(line.vatRate)} illisible`);
    }
    assertLineAllowance(name, line);
    assertRounding(name, line);
    assertTexts(name, line);
  }
}

/** Un brut entier au-dessus du net et au moins un motif — ou ni l'un ni l'autre. */
function assertLineAllowance(name: string, line: InvoiceDocumentLine): void {
  const gross = line.grossUnitPriceMillicents;
  const reasons = line.allowanceReasons;
  if (gross === undefined && reasons === undefined) {
    return;
  }
  if (
    gross === undefined ||
    reasons === undefined ||
    !isNonNegativeInteger(gross) ||
    gross <= line.unitPriceMillicents ||
    reasons.length === 0 ||
    reasons.some((reason) => reason.trim() === "")
  ) {
    throw new InvalidInvoiceError(
      name,
      "une remise de ligne porte un prix brut supérieur au prix net et au moins un motif",
    );
  }
}

/** Un millicentime × un millième de quantité : un million de ces unités font un centime. */
const PRODUCT_PER_CENT = 1_000_000n;

/**
 * L'arrondi annoncé est l'écart réel de la ligne : quantité × prix, arrondi,
 * plus lui, fait le montant. Un arrondi nul ne se dit pas.
 */
function assertRounding(name: string, line: InvoiceDocumentLine): void {
  const { roundingCents } = line;
  if (roundingCents === undefined) {
    return;
  }
  const product = BigInt(line.quantityThousandths) * BigInt(line.unitPriceMillicents);
  const productCents = Number((product + PRODUCT_PER_CENT / 2n) / PRODUCT_PER_CENT);
  if (roundingCents === 0 || productCents + roundingCents !== line.amountCents) {
    throw new InvalidInvoiceError(
      name,
      `un arrondi de ${String(roundingCents)} c ne mène pas de ${String(productCents)} c (quantité × prix) au montant de ${String(line.amountCents)} c`,
    );
  }
}

/** Une note, un groupe ou une mention présents ne sont jamais vides ; une mention a son groupe. */
function assertTexts(name: string, line: InvoiceDocumentLine): void {
  const texts = [line.note, line.group, line.printedGroupMention];
  if (texts.some((text) => text?.trim() === "")) {
    throw new InvalidInvoiceError(name, "une note, un groupe ou une mention vide");
  }
  if (line.printedGroupMention !== undefined && line.group === undefined) {
    throw new InvalidInvoiceError(name, "une mention de groupe sans son groupe");
  }
}

function isNonNegativeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
