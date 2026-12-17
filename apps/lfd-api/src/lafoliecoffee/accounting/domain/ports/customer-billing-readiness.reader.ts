import type { InvoiceIssuanceBlocker } from "../services/invoice-issuance-blockers.js";
import type { CompanyDebitPapers } from "./mandate-standings.reader.js";

/** Ce qu'il faut pour facturer une société, et pour encaisser sa facture. */
export interface CustomerBillingReadiness {
  readonly companyId: string;
  /** Qui reçoit la facture : elle-même, ou le principal dont elle suit la facturation. */
  readonly payerCompanyId: string;
  /** Un de nos restaurants : un récapitulatif, jamais de facture. */
  readonly inHouse: boolean;
  /** Ce qui empêcherait d'émettre la facture du payeur ; vide = facturable. */
  readonly blockers: readonly InvoiceIssuanceBlocker[];
  /** Le payeur règle par virement chez toutes nos entités : ni RIB ni mandat à demander. */
  readonly paysByTransfer: boolean;
  /** Les papiers de la société, ceux de son payeur quand elle n'a pas les siens. */
  readonly papers: CompanyDebitPapers;
}

/**
 * **« Ce client est-il facturable ? »**, pour tout le portefeuille — la lecture
 * que la comptabilité publie pour l'export des comptes clients. Le verdict est
 * celui de l'émission (`payerIssuanceBlockers`), pas une seconde liste.
 */
export abstract class CustomerBillingReadinessReader {
  abstract all(): Promise<readonly CustomerBillingReadiness[]>;
}
