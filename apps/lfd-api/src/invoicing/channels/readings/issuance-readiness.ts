import type {
  InvoiceBuyer,
  InvoiceBuyerKind,
  InvoicePaymentMeans,
} from "../../invoice/domain/entities/invoice.types.js";
import type {
  InvoiceRequestRefusal,
  PayerCommitmentRequirement,
} from "../../invoice/domain/services/invoice-request-refusals.js";
import type { InvoiceBudgetCommitment } from "../../invoice/domain/value-objects/invoice-budget-commitment.js";

/** Ce qu'une demande de facture dit de ses parties : assez pour les juger, sans émettre. */
export interface IssuanceReadinessQuery {
  /** La société qui émettrait ; le bloc compose son vendeur comme à l'émission. */
  readonly legalEntityId: string;
  readonly buyer: InvoiceBuyer | null;
  /**
   * La sorte d'acheteur ; absente, une société de l'annuaire. Un particulier
   * (`one_off_person`) n'a ni SIREN ni numéro de TVA à fournir.
   */
  readonly buyerKind?: InvoiceBuyerKind;
  readonly paymentMeans: InvoicePaymentMeans | null;
  /** La facture ne doit rien (total nul) : elle n'a pas de moyen, et n'est pas un prélèvement. */
  readonly nothingDue?: boolean;
  /**
   * La facture porte un déjà-payé (BT-113) : sous le code 48, elle est
   * acquittée ; sans lui, une carte reste à payer. Absent : aucun.
   */
  readonly prepaid?: boolean;
  readonly commitmentRequirement: PayerCommitmentRequirement | null;
  readonly budgetCommitment: InvoiceBudgetCommitment | null;
  /** Les références des pièces citées, que l'engagement d'un payeur public nomme. */
  readonly references: readonly string[];
}

/**
 * **Ce qui manque aux parties d'une facture** (`le-bloc-invoicing.md`,
 * § 3.5, point 2) : les codes du vendeur et de l'acheteur que l'émission
 * opposerait, dans le même ordre, sans rien écrire ni prendre de numéro.
 * L'application la lit quand une de ses gardes de bons refuse, pour dire
 * tous les manques ensemble. Une société introuvable se dit par ses codes
 * (`no_issuer`), jamais par une panne.
 */
export abstract class IssuanceReadiness {
  abstract refusalsOf(query: IssuanceReadinessQuery): Promise<readonly InvoiceRequestRefusal[]>;
}
