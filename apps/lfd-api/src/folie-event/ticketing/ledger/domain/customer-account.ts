import type { JournalPiece } from "./journal-piece.js";

/** Ce qui décide du compte client d'une pièce. */
export interface CustomerAccountFacts {
  readonly personAccount: string;
  readonly businessAccount: string;
  /** Les comptes individuels de la société, par SIREN. */
  readonly businessCodes: ReadonlyMap<string, string>;
  /** Les comptes déjà figés, par commande. */
  readonly purchaseAccounts: ReadonlyMap<string, string>;
}

/**
 * **Le compte client d'une pièce, décidé au moment du fichier** : celui que
 * la commande a déjà reçu (l'avoir suit sa facture, même si la société a reçu
 * son compte entre-temps) ; sinon le compte des particuliers pour une
 * personne, le compte de la société si l'équipe lui en a ouvert un, le compte
 * commun des sociétés sinon.
 */
export function customerAccountOf(piece: JournalPiece, facts: CustomerAccountFacts): string {
  const fixed = facts.purchaseAccounts.get(piece.purchaseId);
  if (fixed !== undefined) {
    return fixed;
  }
  if (piece.buyerKind === "person") {
    return facts.personAccount;
  }
  const own = piece.buyerSiren === null ? undefined : facts.businessCodes.get(piece.buyerSiren);
  return own ?? facts.businessAccount;
}
