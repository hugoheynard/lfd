import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import type { SeparateOrder } from "../../../domain/services/separate-invoices.js";
import type { InvoicingProgress } from "../../../domain/services/pending-order-cycle.js";
import type { InvoiceBudgetCommitment } from "../../../../../invoicing/channels/body/index.js";

/** Un bon de l'assiette, et le jour de son solde — ce qui le range dans un cycle. */
export interface ClosureOrder {
  readonly order: InvoiceableOrder;
  /** `AAAA-MM-JJ` ; `null` : remis, pas soldé. */
  readonly settledOn: string | null;
  /** La commande qui donne sa facture à part au bon, nommée ; absente : la facture habituelle. */
  readonly separateOrder?: SeparateOrder;
}

/** L'issue rangée d'une facture d'une clôture (`invoice_monthly_outcome`). */
export interface ClosureOutcome {
  readonly closesAt: Date;
  readonly payerId: string;
  /** La raison sociale du payeur, figée à l'issue. */
  readonly payerName: string;
  readonly mandateId: string | null;
  readonly budgetCommitment: InvoiceBudgetCommitment | null;
  /** La commande que cette facture porte à part ; absente : la facture habituelle. */
  readonly separateOrder?: SeparateOrder;
  readonly outcome: "issued" | "blocked";
  /** Le refus en clair, pour `blocked`. */
  readonly message: string | null;
  readonly recordedAt: Date;
}

/**
 * **Ce que la vue par clôture lit**, une passe pour toute la fenêtre
 * (`le-pointage-et-les-rattrapages.md`) — jamais une lecture
 * par payeur ni par clôture.
 */
export abstract class ClosureBoardReader {
  /**
   * L'assiette de l'émission sur `[from, to[` — la même lecture que la
   * facture (`readInvoicingBase`) : soldés et remis non soldés, sites
   * compris, comptes du comptoir écartés, déjà facturés et rangés en devis
   * retirés.
   */
  abstract ordersBetween(from: Date, to: Date): Promise<readonly ClosureOrder[]>;

  /** Où en est la facture : son plancher, et la dernière clôture passée. */
  abstract progress(): Promise<InvoicingProgress>;

  /** Les issues rangées de l'entité depuis `from` (clôture comprise). */
  abstract outcomesSince(legalEntityId: string, from: Date): Promise<readonly ClosureOutcome[]>;
}
