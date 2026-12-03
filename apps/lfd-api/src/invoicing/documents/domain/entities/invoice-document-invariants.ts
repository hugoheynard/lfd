import { InvalidInvoiceError } from "../../../invoice/domain/errors/invoice-errors.js";
import { InvoiceQuantity } from "../../../invoice/domain/value-objects/invoice-quantity.js";
import type { InvoiceDocumentLine } from "./invoice-document.types.js";
import { assertLines } from "../../../invoice/domain/entities/invoice-invariants.js";
import type { InvoiceState } from "../../../invoice/domain/entities/invoice.types.js";

/**
 * Les invariants des lignes v2 (`plan-bloc-invoicing.md`, § 5.2) : la même
 * exigence que les lignes v1, dite sur la forme générique — un nom, une
 * quantité admise par son unité, des montants entiers positifs, une remise
 * de ligne complète ou absente, des textes non vides quand ils sont là.
 */

/** Les lignes d'une pièce relue, selon son format. @throws {InvalidInvoiceError} */
export function assertStoredLines(state: InvoiceState): void {
  if (state.bodyVersion === 2) {
    assertDocumentLines(state.lines);
  } else {
    assertLines(state.lines);
  }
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
