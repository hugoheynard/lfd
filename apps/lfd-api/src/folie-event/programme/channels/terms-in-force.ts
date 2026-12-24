/**
 * **La version des textes qu'on accepte aujourd'hui** (`documentation/legal/les-textes-legaux.md`).
 * La billetterie garde l'identifiant de celle qui a été acceptée ; elle ne connaît ni qui
 * l'écrit, ni où elle est rangée.
 */
export abstract class TermsInForce {
  /** Les CGV de cette société ; `null` : elle n'en a jamais publié. */
  abstract salesTermsOf(legalEntityId: string): Promise<string | null>;

  /** Les conditions d'utilisation du site ; `null` : jamais publiées. */
  abstract termsOfUse(): Promise<string | null>;
}
