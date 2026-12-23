/**
 * **La colonne « Canal » de l'export comptable** (décidée par Hugo le
 * 2026-12-22) : par où l'argent d'une pièce est venu, ou doit venir.
 *
 * Une carte nomme le compte qui a REÇU l'argent ; les trois autres disent le
 * moyen PRÉVU — un prélèvement peut être rejeté — et ne citent donc aucun
 * compte. Des valeurs lues par le cabinet : elles ne se renomment pas.
 */
export const LEDGER_CHANNELS = {
  directDebit: "prelevement",
  bankTransfer: "virement",
  payLink: "lien",
  /** Rien à payer, ou aucun moyen connu. */
  none: "",
} as const;

/** Entre deux comptes qui ont encaissé la même pièce. */
const ACCOUNT_SEPARATOR = "+";

/** L'abréviation de chaque compte d'encaissement par carte. */
const CARD_ACCOUNT_CHANNELS: ReadonlyMap<string, string> = new Map([
  ["lfc-stripe", "stripe_lfc"],
  ["lfc-caisse-epargne", "ce_lfc"],
]);

/**
 * Les comptes qui ont encaissé une pièce, sans doublon, dans l'ordre reçu. Un
 * compte sans abréviation s'écrit sous son nom, jamais sous celui d'un autre ;
 * aucun compte rend une colonne vide : on n'en suppose pas.
 */
export function cardAccountsChannel(accounts: readonly string[]): string {
  return [...new Set(accounts)]
    .map((account) => CARD_ACCOUNT_CHANNELS.get(account) ?? account)
    .join(ACCOUNT_SEPARATOR);
}
