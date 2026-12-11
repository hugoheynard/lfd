import {
  fractionByBasisPoints,
  fromCents,
  fromMillicents,
  lineTotalCents,
  roundToCents,
  roundToMillicents,
  saleQuantity,
  type SaleQuantity,
} from "@lfd/money";

import {
  InvalidManualInvoiceError,
  ManualDiscountRoundsToZeroError,
  ManualGroupDiscountTooLargeError,
  ManualInvoiceWithoutLinesError,
  ManualLineDiscountTooLargeError,
} from "../errors/manual-invoice-errors.js";
import { ManualAmount } from "../value-objects/manual-amount.js";
import type {
  ManualDocumentLine,
  ManualGroupEntry,
  ManualInvoiceInput,
  ManualLineInput,
} from "./manual-invoice-input.js";
import { splitByLine } from "./split-by-line.js";

/**
 * Les étapes 1 et 2 du calcul (`plan-facture-libre.md`, § 2.9) : chaque
 * ligne avec son rabais unitaire (BT-147), puis chaque groupe avec sa remise
 * répartie par ligne et portée en remise de ligne en montant (BG-27).
 */

/** L'unité d'une ligne libre par défaut : la pièce (§ 2.12 bis). */
const PIECE_UNIT: ManualDocumentLine["unitCode"] = "H87";

/** Les millièmes d'une unité entière. */
const THOUSANDTHS_PER_UNIT = 1_000;

/** Le motif imprimé d'un rabais unitaire en montant. */
const LINE_DISCOUNT_REASON = "Remise";

/**
 * Les lignes du corps v3, dans l'ordre de la saisie, nettes des remises de
 * ligne et de groupe.
 *
 * @throws {ManualInvoiceWithoutLinesError} aucune ligne.
 * @throws {InvalidManualInvoiceError} intitulé, quantité, prix ou taux impossible.
 * @throws {ManualLineDiscountTooLargeError} un rabais qui annule une ligne.
 * @throws {ManualGroupDiscountTooLargeError} une remise qui annule un groupe ou une de ses lignes.
 */
export function manualDocumentLines(input: ManualInvoiceInput): readonly ManualDocumentLine[] {
  const lines: ManualDocumentLine[] = [];
  const headings = new Set<string>();
  for (const entry of input.entries) {
    if (entry.kind === "line") {
      lines.push(discountedLine(entry.line, lines.length + 1));
      continue;
    }
    assertNewHeading(entry, headings);
    lines.push(...groupLines(entry, lines.length + 1));
  }
  if (lines.length === 0) {
    throw new ManualInvoiceWithoutLinesError();
  }
  return lines;
}

/** « ligne 3 (Croissant) » — la position comptée sur toute la facture, à partir de 1. */
export function lineName(position: number, label: string): string {
  return `ligne ${String(position)} (${label})`;
}

function assertNewHeading(group: ManualGroupEntry, seen: Set<string>): void {
  const heading = group.heading.trim();
  if (heading === "") {
    throw new InvalidManualInvoiceError("un groupe", "un groupe porte un intitulé");
  }
  if (seen.has(heading)) {
    throw new InvalidManualInvoiceError(
      `groupe « ${heading} »`,
      "deux groupes portent le même intitulé : les fusionner, ou renommer l'un d'eux",
    );
  }
  if (group.lines.length === 0) {
    throw new InvalidManualInvoiceError(`groupe « ${heading} »`, "le groupe n'a aucune ligne");
  }
  seen.add(heading);
}

/** Étape 2 : la remise du groupe, répartie au prorata du HT de chaque ligne après l'étape 1. */
function groupLines(group: ManualGroupEntry, firstPosition: number): readonly ManualDocumentLine[] {
  const heading = group.heading.trim();
  const lines = group.lines.map((line, index) => ({
    ...discountedLine(line, firstPosition + index),
    heading,
  }));
  if (group.discount === undefined) {
    return lines;
  }
  const subtotal = lines.reduce((total, line) => total + line.amountCents, 0);
  const discountCents = groupDiscountCents(group.discount, subtotal);
  if (discountCents === 0 && group.discount.value.kind === "percent") {
    throw new ManualDiscountRoundsToZeroError(
      ManualAmount.percentLabel(group.discount.value.basisPoints),
      `du groupe « ${heading} »`,
    );
  }
  if (discountCents >= subtotal) {
    throw new ManualGroupDiscountTooLargeError(heading, null);
  }
  const shares = splitByLine(
    discountCents,
    lines.map((line) => line.amountCents),
  );
  const reason = `Remise du groupe ${heading}`;
  return lines.map((line, index) => {
    const share = shares[index] ?? 0;
    if (share === 0) {
      return line;
    }
    if (share >= line.amountCents) {
      throw new ManualGroupDiscountTooLargeError(
        heading,
        lineName(firstPosition + index, line.label),
      );
    }
    return {
      ...line,
      amountCents: line.amountCents - share,
      lineAllowance: { amountCents: share, reason },
    };
  });
}

function groupDiscountCents(discount: ManualAmount, subtotalCents: number): number {
  const { value } = discount;
  return value.kind === "amount"
    ? value.value
    : roundToCents(fractionByBasisPoints(fromCents(subtotalCents), value.basisPoints));
}

/** Étape 1 : le rabais unitaire, prix brut (BT-148) et prix net (BT-146), puis le HT arrondi. */
function discountedLine(line: ManualLineInput, position: number): ManualDocumentLine {
  assertLine(line, position);
  const name = lineName(position, line.label);
  const base = {
    label: line.label.trim(),
    ...(line.itemReference === undefined ? {} : { itemReference: line.itemReference }),
    unitCode: line.unitCode ?? PIECE_UNIT,
    quantityThousandths: line.quantityThousandths,
    vatRate: line.vatRate,
  };
  if (line.discount === undefined) {
    return {
      ...base,
      unitPriceMillicents: line.unitPriceMillicents,
      amountCents: lineTotalCents(line.unitPriceMillicents, quantityOf(line)),
    };
  }
  const { rebate, reason } = unitRebate(line.discount, line.unitPriceMillicents);
  const net = line.unitPriceMillicents - rebate;
  const amountCents = net > 0 ? lineTotalCents(net, quantityOf(line)) : 0;
  if (amountCents <= 0) {
    throw new ManualLineDiscountTooLargeError(name);
  }
  return {
    ...base,
    unitPriceMillicents: net,
    grossUnitPriceMillicents: line.unitPriceMillicents,
    allowanceReasons: [reason],
    amountCents,
  };
}

/** Le rabais unitaire en millicentimes : un pourcentage du prix brut s'arrondit au millicentime. */
function unitRebate(
  discount: ManualAmount,
  grossMillicents: number,
): { readonly rebate: number; readonly reason: string } {
  const { value } = discount;
  if (value.kind === "amount") {
    return { rebate: value.value, reason: LINE_DISCOUNT_REASON };
  }
  const rebate = roundToMillicents(
    fractionByBasisPoints(fromMillicents(grossMillicents), value.basisPoints),
  );
  return {
    rebate,
    reason: `${LINE_DISCOUNT_REASON} de ${ManualAmount.percentLabel(value.basisPoints)}`,
  };
}

/**
 * La quantité de `lineTotalCents`, qui rend `arrondi(quantité × prix net)` en
 * centimes, demi vers le haut — la règle que le Factur-X rejoue. Une quantité en millièmes se compte comme un poids :
 * `lineTotalCents` divise alors par mille, une fois par ligne.
 */
function quantityOf(line: ManualLineInput): SaleQuantity {
  return saleQuantity(line.quantityThousandths, "weight");
}

function assertLine(line: ManualLineInput, position: number): void {
  const name = lineName(position, line.label);
  if (line.label.trim() === "") {
    throw new InvalidManualInvoiceError(`ligne ${String(position)}`, "la ligne n'a pas d'intitulé");
  }
  if (!Number.isSafeInteger(line.quantityThousandths) || line.quantityThousandths <= 0) {
    throw new InvalidManualInvoiceError(name, "la quantité doit être positive");
  }
  if (
    (line.unitCode ?? PIECE_UNIT) === PIECE_UNIT &&
    line.quantityThousandths % THOUSANDTHS_PER_UNIT !== 0
  ) {
    throw new InvalidManualInvoiceError(
      name,
      "une pièce se compte en entiers : arrondir la quantité, ou facturer au kilogramme",
    );
  }
  if (!Number.isSafeInteger(line.unitPriceMillicents) || line.unitPriceMillicents < 0) {
    throw new InvalidManualInvoiceError(name, "le prix unitaire HT ne peut pas être négatif");
  }
  if (!Number.isFinite(line.vatRate) || line.vatRate < 0) {
    throw new InvalidManualInvoiceError(name, "le taux de TVA est impossible");
  }
}
