import type { AccountingActivity } from "../entities/accounting-activity.js";

/** Une activité et ses comptes datés, en écriture. */
export abstract class AccountingActivityRepository {
  /** `null` : aucune activité sous cet identifiant. */
  abstract load(id: string): Promise<AccountingActivity | null>;
  /**
   * Écrit une activité ouverte, puis les comptes datés que ce chargement a
   * ajoutés ; rien d'autre ne s'écrit — un compte daté est figé.
   *
   * @param by le membre du staff qui les a saisis.
   */
  abstract save(activity: AccountingActivity, by: { readonly staffId: string }): Promise<void>;
}

/** Les activités, en lecture — l'export y lit le compte de produit d'une pièce. */
export abstract class AccountingActivitiesReader {
  /** Toutes, par nom. */
  abstract all(): Promise<readonly AccountingActivity[]>;
  /** Celles demandées qui existent ; une absente n'est pas rendue. */
  abstract byIds(ids: readonly string[]): Promise<readonly AccountingActivity[]>;
}
