import { InvoiceAssemblyError, InvoiceIssuanceBlockedError } from "../errors/invoice-errors.js";
import {
  invoiceIssuanceBlockers,
  type InvoiceSellerFacts,
} from "../services/invoice-issuance-blockers.js";
import {
  publicPayerMeansBlockers,
  type InvoiceSettlementKind,
} from "../services/public-payer-means-blocker.js";
import {
  publicCommitmentBlockers,
  type PayerCommitmentRequirement,
} from "../services/public-commitment-blocker.js";
import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";
import type { InvoiceNumber } from "../value-objects/invoice-number.js";
import type { InvoiceIssuanceBlocker } from "../services/invoice-issuance-blockers.js";
import type { InvoiceBuyer, InvoiceMentions, InvoiceSeller } from "./invoice.types.js";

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
 * Les manques des parties d'une facture, sans rien écrire : le vendeur et
 * l'acheteur par `invoiceIssuanceBlockers` (E0), le moyen d'un payeur public
 * par `publicPayerMeansBlockers`, son engagement exigé par
 * `publicCommitmentBlockers` (E7). Les gardes de bons n'y sont pas : elles
 * sont jugées par l'application, qui réunit les deux listes, celle-ci
 * d'abord (`plan-bloc-invoicing.md`, § 3.5).
 */
export function partyBlockers(
  sellerFacts: InvoiceSellerFacts | null,
  buyer: InvoiceBuyer | null,
  settlement: InvoiceSettlementKind,
  budget: InvoiceBudget,
  references: readonly string[],
): readonly InvoiceIssuanceBlocker[] {
  return [
    ...invoiceIssuanceBlockers(sellerFacts, buyer),
    ...publicPayerMeansBlockers(buyer, settlement),
    ...publicCommitmentBlockers(
      buyer?.name ?? "",
      budget.requirement,
      budget.commitment,
      references,
    ),
  ];
}

/**
 * Juge les parties par {@link partyBlockers} et refuse en citant TOUS les
 * manques — l'écran du dossier et l'émission disent la même chose. Rien
 * n'est comblé : un SIREN vide ou un taux absent arrêtent l'émission.
 *
 * @throws {InvoiceIssuanceBlockedError} au moins un manque.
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
): IssuableParties {
  const legalEntityId = seller.legalEntityId;
  const blockers = partyBlockers(sellerFacts, buyer, settlement, budget, references);
  if (blockers.length > 0 || sellerFacts === null || buyer === null) {
    throw new InvoiceIssuanceBlockedError(blockers);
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
  // Inatteignable : `invoiceIssuanceBlockers` a refusé toute mention absente.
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
