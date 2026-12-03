import type { InvoiceLineInput } from "../../../../../invoicing/invoice/domain/entities/invoice.types.js";
import type { IssueInvoiceInput } from "../../../../../invoicing/invoice/domain/entities/invoice.js";
import {
  BUYER,
  issueInput,
  type IssueInputOverrides,
  line,
  SELLER,
  SELLER_FACTS,
} from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { billedUnitPriceMillicents } from "../invoice-net-price.js";

/**
 * Les parties telles que la production les fige, et non telles que les
 * fixtures partagées les abrègent : le vendeur relu de `LegalAddress.lines()`
 * (pays en code, obligatoire) et portant son numéro de TVA, l'acheteur relu
 * de `prisma-statement-buyer.reader.ts` (pays en clair). Sans eux, le
 * Schematron refuse BR-09, BR-11 et BR-S-02 — à raison, mais sur une pièce
 * que l'émission ne produit pas (vérifié le 2026-10-09).
 */
export function realisticInput(overrides: IssueInputOverrides): IssueInvoiceInput {
  return issueInput({
    seller: {
      ...SELLER,
      vatNumber: SELLER_FACTS.vatNumber,
      addressLines: ["Route de la Balme", "73000 Chambéry", "FR"],
    },
    buyer: BUYER,
    ...overrides,
  });
}

/**
 * Une ligne au prix que l'émission écrirait. La fixture partagée `line()`
 * porte un prix fixe de 5,00 € quel que soit son montant ; en production,
 * `invoiceFromDossier` le rattrape par `billedUnitPriceMillicents`, mais un
 * témoin qui appelle `Invoice.issue` directement le sautait — et deux pièces
 * portaient BT-129 × BT-146 ≠ BT-131, refusées par Mustang (2026-11-01,
 * `facturx-line-recomposition.spec.ts`).
 */
export function billedLine(
  sku: string,
  vatRate: number,
  amountCents: number,
  pieces = 1,
): InvoiceLineInput {
  const raw = line(sku, vatRate, amountCents, pieces);
  return { ...raw, unitPriceMillicents: billedUnitPriceMillicents(raw) };
}
