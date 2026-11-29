import type { AccountingAdjustment } from "../entities/accounting-adjustment.js";

/**
 * **La trace des rattrapages, en écriture** — une seule méthode : une ligne
 * s'ajoute, elle ne se met jamais à jour (la base le refuse). La lecture du
 * taux (P10) aura son propre port.
 */
export abstract class AccountingAdjustmentLedger {
  /** Ajoute la ligne, dans l'unité de travail de l'appelant. */
  abstract record(adjustment: AccountingAdjustment): Promise<void>;
}
