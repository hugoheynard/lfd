import { InvoiceAssemblyError } from "../errors/invoice-errors.js";
import { InvoiceRequestRefusedError } from "../errors/invoice-request-refused.error.js";
import {
  buyerRefusals,
  publicCommitmentRefusals,
  publicPayerMeansRefusals,
  sellerRefusals,
  type InvoiceRequestRefusal,
  type InvoiceSellerFacts,
  type InvoiceSettlementKind,
  type PayerCommitmentRequirement,
} from "../services/invoice-request-refusals.js";
import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";
import type { InvoiceNumber } from "../../../numbering/domain/value-objects/invoice-number.js";
import {
  COMPANY_BUYER_KIND,
  type InvoiceBuyer,
  type InvoiceBuyerKind,
  type InvoiceMentions,
  type InvoiceSeller,
} from "./invoice.types.js";

/** Les parties d'une facture qu'on a le droit d'émettre. */
export interface IssuableParties {
  readonly seller: InvoiceSeller;
  readonly buyer: InvoiceBuyer;
  readonly mentions: InvoiceMentions;
}

/** Ce que le payeur public exige, et l'engagement que la facture porte. */
export interface InvoiceBudget {
  readonly requirement: PayerCommitmentRequirement | null;
  readonly commitment: InvoiceBudgetCommitment | null;
}

/**
 * Les refus des parties d'une facture, sans rien écrire : le vendeur, puis
 * l'acheteur, le moyen d'un payeur public, et son engagement. Les gardes de
 * bons n'y sont pas : elles sont jugées par l'application, qui réunit les
 * deux listes, celle-ci d'abord (`le-bloc-invoicing.md`, § 2.1).
 */
export function partyRefusals(
  sellerFacts: InvoiceSellerFacts | null,
  buyer: InvoiceBuyer | null,
  settlement: InvoiceSettlementKind,
  budget: InvoiceBudget,
  references: readonly string[],
  buyerKind: InvoiceBuyerKind = COMPANY_BUYER_KIND,
): readonly InvoiceRequestRefusal[] {
  return [
    ...sellerRefusals(sellerFacts),
    ...buyerRefusals(buyer, buyerKind),
    ...publicPayerMeansRefusals(buyer, settlement),
    ...publicCommitmentRefusals(
      buyer?.name ?? "",
      budget.requirement,
      budget.commitment,
      references,
    ),
  ];
}

/**
 * Juge les parties par {@link partyRefusals} et refuse en citant TOUS les
 * manques, par codes — l'écran du dossier et l'émission disent la même chose. Rien
 * n'est comblé : un SIREN vide ou un taux absent arrêtent l'émission.
 *
 * @throws {InvoiceRequestRefusedError} au moins un manque.
 * @throws {InvoiceAssemblyError} le vendeur figé n'est pas l'entité jugée, ou
 *         le numéro ne porte pas le préfixe de l'entité.
 */
export function issuableParties(
  number: InvoiceNumber,
  sellerFacts: InvoiceSellerFacts | null,
  seller: InvoiceSeller,
  buyer: InvoiceBuyer | null,
  references: readonly string[],
  settlement: InvoiceSettlementKind,
  budget: InvoiceBudget,
  buyerKind: InvoiceBuyerKind = COMPANY_BUYER_KIND,
): IssuableParties {
  const legalEntityId = seller.legalEntityId;
  const refusals = partyRefusals(sellerFacts, buyer, settlement, budget, references, buyerKind);
  if (refusals.length > 0 || sellerFacts === null || buyer === null) {
    throw new InvoiceRequestRefusedError(refusals);
  }
  if (sellerFacts.legalEntityId !== legalEntityId) {
    throw new InvoiceAssemblyError(number.value, "le vendeur figé n'est pas l'entité émettrice");
  }
  if (sellerFacts.invoicePrefix !== number.prefix) {
    throw new InvoiceAssemblyError(
      number.value,
      `numéro pris sous un autre préfixe que celui de l'entité (${String(sellerFacts.invoicePrefix)})`,
    );
  }
  return { seller, buyer, mentions: mentionsOf(number.value, sellerFacts) };
}

function mentionsOf(number: string, facts: InvoiceSellerFacts): InvoiceMentions {
  const terms = facts.paymentTerms;
  const { latePenaltyRateBasisPoints, recoveryIndemnityCents, earlyPaymentDiscount } = terms;
  // Inatteignable : `sellerRefusals` a refusé toute mention absente.
  if (
    latePenaltyRateBasisPoints === null ||
    recoveryIndemnityCents === null ||
    earlyPaymentDiscount === null
  ) {
    throw new InvoiceAssemblyError(number, "mentions de paiement absentes après contrôle");
  }
  return {
    latePenaltyRateBasisPoints,
    recoveryIndemnityCents,
    earlyPaymentDiscount,
    operationCategory: "goods",
    vatOnDebits: false,
  };
}

/**
 * L'adresse de livraison n'apparaît que si elle DIFFÈRE de celle de
 * facturation (plan, § 5) ; identique ou absente, elle vaut `null`.
 */
export function distinctDeliveryAddress(
  buyer: InvoiceBuyer,
  delivery: readonly string[] | null,
): readonly string[] | null {
  if (delivery === null || delivery.length === 0) {
    return null;
  }
  const same =
    delivery.length === buyer.billingAddressLines.length &&
    delivery.every((line, i) => line.trim() === buyer.billingAddressLines[i]?.trim());
  return same ? null : [...delivery];
}
