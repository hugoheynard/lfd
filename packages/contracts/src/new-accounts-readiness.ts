/**
 * Ce qui manque à un compte pour commander demain. `no_mercuriale` ne bloque
 * pas la commande — le compte paie le prix pro de base — mais c'est un oubli
 * commercial au même titre.
 */
export type NewAccountGap =
  "not_activated" | "no_login" | "no_delivery" | "debit_not_ready" | "no_mercuriale";

/** Un compte entré aujourd'hui (créé ou activé), et ce qui lui manque. */
export interface NewAccountReadinessView {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  /** `created` : fiche créée aujourd'hui ; `activated` : activée aujourd'hui. */
  readonly entered: "created" | "activated";
  /** Vide : rien ne l'empêche de commander pour demain. */
  readonly gaps: readonly NewAccountGap[];
}

/** `GET /admin/daily-summary/new-accounts` — les comptes entrés aujourd'hui, à Paris. */
export interface NewAccountsReadinessView {
  readonly date: string;
  /** Les comptes à qui il manque quelque chose d'abord. */
  readonly accounts: readonly NewAccountReadinessView[];
}
