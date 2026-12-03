import type { InvoiceDocumentLine } from "../entities/invoice-document.types.js";
import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";
import { centsAmount, millicentsPrice, ratePercent } from "./facturx-format.js";
import { frenchDate } from "./facturx-mentions.js";
import { PRINTED_UNIT_SYMBOLS, printedQuantity } from "./invoice-printed-quantity.js";

/**
 * Les **mises en forme françaises** du PDF de la facture (E3b), toutes tirées
 * des écritures du XML (`facturx-format.ts`) : un montant imprimé et le
 * montant structuré viennent du même entier, par le même chemin.
 *
 * Le séparateur de milliers est l'espace insécable U+00A0, pas l'espace fine
 * U+202F qu'écrit `Intl` : la police embarquée doit porter chaque glyphe
 * imprimé, et un glyphe absent sort en carré vide sur une pièce immuable.
 */

const NBSP = " ";

/** `"1234567.89"` → `"1 234 567,89"`. */
function frenchDecimal(dotted: string): string {
  const negative = dotted.startsWith("-");
  const [whole = "0", fraction] = (negative ? dotted.slice(1) : dotted).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, NBSP);
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `,${fraction}`}`;
}

/** `123456` → « 1 234,56 € ». */
export function euros(cents: number): string {
  return `${frenchDecimal(centsAmount(cents))}${NBSP}€`;
}

/** Le prix unitaire HT, jusqu'à cinq décimales : `123456` → « 1,23456 € ». */
export function unitPrice(millicents: number): string {
  return `${frenchDecimal(millicentsPrice(millicents))}${NBSP}€`;
}

/** `5.5` → « 5,50 % ». */
export function vatRateLabel(rate: number): string {
  return `${frenchDecimal(ratePercent(rate))}${NBSP}%`;
}

/**
 * La quantité et son unité : « 12 pièce(s) », « 1,250 kg », « 2,000 kg » —
 * toujours trois décimales au kilo (plan vente au poids, § 3 bis). Propre au
 * PDF : BT-129 garde sa forme sans zéro superflu (`thousandthsQuantity`).
 */
export function quantityLabel(
  line: Pick<InvoiceDocumentLine, "quantityThousandths" | "unitCode">,
): string {
  const figure = frenchDecimal(printedQuantity(line.quantityThousandths, line.unitCode));
  return `${figure} ${PRINTED_UNIT_SYMBOLS[line.unitCode]}`;
}

/** `FR7630006000011234567890189` → « FR76 3000 6000 0112 3456 7890 189 », comme un RIB. */
export function printedIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/gu, "$1 ");
}

/** `AAAA-MM-JJ` → `JJ/MM/AAAA`. */
export function day(isoDate: string): string {
  return frenchDate(isoDate);
}

/** « FACTURE » ou « AVOIR » — le mot en tête de la pièce. */
export function documentTitle(state: InvoiceHead): string {
  return state.correctedInvoiceId === null ? "FACTURE" : "AVOIR";
}

/** Le nom du fichier remis : `FA-LFD-2026-000001.pdf`. */
export function invoiceDocumentFileName(state: Pick<InvoiceHead, "number">): string {
  return `${state.number}.pdf`;
}

/**
 * La clé de rangement du PDF : dérivée de l'entité et du numéro, et de rien
 * d'autre. Un numéro n'est attribué qu'une fois dans une entité (E2) : la
 * clé ne désigne jamais deux pièces, et n'est jamais réécrite.
 */
export function invoiceDocumentKey(state: Pick<InvoiceHead, "legalEntityId" | "number">): string {
  return `invoices/${state.legalEntityId}/${state.number}.pdf`;
}
