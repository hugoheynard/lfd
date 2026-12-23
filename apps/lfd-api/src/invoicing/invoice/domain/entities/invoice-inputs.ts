import type { InvoiceVatBreakdown } from "@lfd/money";

import type {
  InvoiceSellerFacts,
  PayerCommitmentRequirement,
} from "../services/invoice-request-refusals.js";
import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";
import type { InvoiceNumber } from "../../../numbering/domain/value-objects/invoice-number.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDeliveryPeriod,
  InvoiceDocumentLine,
  InvoiceDocumentLineV3,
} from "../../../documents/domain/entities/invoice-document.types.js";
import type { Invoice } from "./invoice.js";
import type {
  InvoiceBillingPeriod,
  InvoiceBuyer,
  InvoiceBuyerKind,
  InvoiceOrderReference,
  InvoicePaymentMeans,
  InvoicePrepayment,
  InvoiceSeller,
} from "./invoice.types.js";

/*
 * Ce que reçoivent les factories de `Invoice` — sortis de `invoice.ts` pour
 * qu'il reste sous 300 lignes ; `invoice.ts` les réexporte.
 */

/** Ce que l'émission d'une facture (380) reçoit — tout calculé, rien recalculé ici. */
export interface IssueInvoiceInput {
  readonly id: string;
  /** Attribué par le compteur de l'entité (E2), dans la transaction de l'émission. */
  readonly number: InvoiceNumber;
  /**
   * L'application qui vend (`IssuingApplication`, forme jugée à l'émission) ;
   * requise : une pièce ne dira jamais ce qu'elle n'a pas dit à l'émission.
   */
  readonly issuingApplication: string;
  /**
   * La sorte d'acheteur (§ 2.3 de `plan-facture-libre.md`) : une application
   * qui facture des bons passe toujours `company` — c'est sa garde, pas
   * celle du bloc.
   */
  readonly buyerKind: InvoiceBuyerKind;
  readonly issuedOn: string;
  /** `null` seulement quand la facture ne doit rien (`nothingDue`). */
  readonly dueOn: string | null;
  /**
   * **Rien à payer** (plan des commandes à zéro, § 2.4) : permis à total nul
   * seulement, sans échéance ni moyen. Absent : `false`.
   */
  readonly nothingDue?: boolean;
  /** `LegalEntity.invoiceSellerFacts()` — ce que les refus jugent ; `null` = aucune entité. */
  readonly sellerFacts: InvoiceSellerFacts | null;
  readonly seller: InvoiceSeller;
  /** Le payeur légal ; `null` = absent de l'annuaire. */
  readonly buyer: InvoiceBuyer | null;
  readonly deliveryAddressLines: readonly string[] | null;
  /** Les pièces citées ; leurs gardes ont été jugées par l'application avant la demande. */
  readonly orders: readonly InvoiceOrderReference[];
  /** La période DU PAYEUR, d'une facture périodique ; absente : aucune à dire. */
  readonly billingPeriod?: InvoiceBillingPeriod;
  /** Les lignes du corps v2, composées par l'émetteur (`invoice-document-lines.ts`). */
  readonly lines: readonly InvoiceDocumentLine[];
  readonly vat: InvoiceVatBreakdown;
  /** Le mandat effectif du payeur (BG-16) ; `null` s'il n'y en a pas un seul. */
  readonly paymentMeans: InvoicePaymentMeans | null;
  /**
   * Ce qui est déjà payé (BT-113) — la facture carte, acquittée (E5a) ;
   * `null` pour la facture du mois. Exige le moyen « carte », et lui seul.
   */
  readonly prepayment: InvoicePrepayment | null;
  /**
   * L'engagement budgétaire de la facture (P2) — celui de tous ses bons, la
   * facture étant découpée par engagement. Absent ou `null` : aucun.
   */
  readonly budgetCommitment?: InvoiceBudgetCommitment | null;
  /** Ce que la fiche Chorus du payeur exige (E7) ; absent ou `null` : rien. */
  readonly commitmentRequirement?: PayerCommitmentRequirement | null;
}

/**
 * **Ce que l'émission d'une facture SANS BON reçoit** (`plan-facture-libre.md`,
 * § 2.12) : celle d'une facture, sans pièce citée — ni référence de bon
 * (BT-13), ni bon de livraison, ni HT de bon à recomposer —, au corps v3.
 * L'adresse de livraison est celle que l'appelant a saisie.
 */
export interface IssueStandaloneInvoiceInput extends Omit<
  IssueInvoiceInput,
  "orders" | "lines" | "billingPeriod"
> {
  /** Les lignes du corps v3 : groupes titrés et remises de ligne en montant compris. */
  readonly lines: readonly InvoiceDocumentLineV3[];
  /** Les motifs des remises et frais de document (BG-20, BG-21) ; vide s'il n'y en a pas. */
  readonly allowanceChargeReasons: readonly InvoiceAllowanceChargeReason[];
  /** La date ou la période de livraison saisie : sans bon, rien d'autre ne la donne. */
  readonly deliveryPeriod: InvoiceDeliveryPeriod;
}

/** Ce que l'émission d'un avoir (381) reçoit. */
export interface IssueCreditNoteInput {
  readonly id: string;
  readonly number: InvoiceNumber;
  readonly issuedOn: string;
  readonly corrected: Invoice;
  /** Les avoirs DÉJÀ émis sur la même facture : le plafond est ce qui reste. */
  readonly priorCreditNotes: readonly Invoice[];
  /** Les bons visés, parmi ceux de la facture ; vide pour un geste global. */
  readonly orders: readonly InvoiceOrderReference[];
  readonly lines: readonly InvoiceDocumentLine[];
  readonly vat: InvoiceVatBreakdown;
}

/**
 * Ce que l'émission de l'avoir d'une facture SANS BON reçoit
 * (`plan-facture-libre.md`, § 2.6 bis) : un corps v3 ventilé par
 * `standaloneCreditNoteBodyOf`, et le motif imprimé.
 */
export interface IssueStandaloneCreditNoteInput {
  readonly id: string;
  readonly number: InvoiceNumber;
  readonly issuedOn: string;
  readonly corrected: Invoice;
  /** Les avoirs DÉJÀ émis sur la même facture : le plafond est ce qui reste. */
  readonly priorCreditNotes: readonly Invoice[];
  readonly lines: readonly InvoiceDocumentLineV3[];
  readonly allowanceChargeReasons: readonly InvoiceAllowanceChargeReason[];
  readonly vat: InvoiceVatBreakdown;
  /** Imprimé sur l'avoir (BG-1 et PDF) ; jamais vide. */
  readonly reason: string;
}
