import type { EventNotice } from "../../../programme/channels/index.js";

/** Ce que l'événement impose à l'entrée, tel que l'acheteur l'a lu avant de payer. */
export type EntryTerms = Pick<EventNotice, "minimumAge" | "entryConditions">;

/** **Ce qu'un acheteur a accepté** avant de payer. Figé : l'événement peut changer ensuite. */
export interface AcceptedTerms {
  /** La version des CGV du vendeur. */
  readonly versionId: string;
  readonly acceptedAt: Date;
  readonly entry: EntryTerms;
}

/**
 * Les conditions d'utilisation acceptées par qui prend un billet sans payer, ou en revend un.
 * Nulles ensemble : rien n'était publié, ou la ligne est d'avant la case.
 */
export interface AcceptedTermsOfUse {
  readonly termsVersionId: string | null;
  readonly termsAcceptedAt: Date | null;
}

export const NO_TERMS_OF_USE: AcceptedTermsOfUse = { termsVersionId: null, termsAcceptedAt: null };
