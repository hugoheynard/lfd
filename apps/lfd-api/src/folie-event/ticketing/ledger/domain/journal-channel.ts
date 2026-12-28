import type { JournalPiece } from "./journal-piece.js";

/**
 * **La colonne « Canal » du journal** : par où l'argent d'une pièce est venu,
 * ou doit venir. La même règle que le journal du commerce (décidé par Hugo le
 * 2026-12-23), pour que le cabinet lise un seul format. Des valeurs qu'il lit :
 * elles ne se renomment pas.
 */
const CHANNEL_BY_MEANS = {
  card_due: "lien",
  direct_debit: "prelevement",
  bank_transfer: "virement",
  /** Rien à payer, ou aucun moyen connu. */
  none: "",
} as const;

/** Entre deux comptes qui ont encaissé la même commande. */
const ACCOUNT_SEPARATOR = "+";

/** Les abréviations que le cabinet connaît déjà ; un autre compte s'écrit sous son nom. */
const CARD_ACCOUNT_CHANNELS: ReadonlyMap<string, string> = new Map([
  ["lfc-stripe", "stripe_lfc"],
  ["lfc-caisse-epargne", "ce_lfc"],
]);

/**
 * Le canal d'une pièce. Payée par carte, elle nomme le compte qui a **reçu**
 * l'argent ; aucun paiement connu laisse la colonne vide, on n'en suppose pas.
 * Un avoir a la commande et le moyen de sa facture : il a donc son canal.
 */
export function journalChannel(
  { means }: Pick<JournalPiece, "means">,
  cardAccounts: readonly string[],
): string {
  if (means !== "card_paid") {
    return CHANNEL_BY_MEANS[means];
  }
  return [...new Set(cardAccounts)]
    .map((account) => CARD_ACCOUNT_CHANNELS.get(account) ?? account)
    .join(ACCOUNT_SEPARATOR);
}
