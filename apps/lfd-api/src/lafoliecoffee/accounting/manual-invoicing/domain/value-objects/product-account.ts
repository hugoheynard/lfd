import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/** Un compte de ventes du plan comptable : `70` puis quatre chiffres (`701400`). */
const PRODUCT_ACCOUNT_PATTERN = /^70[0-9]{4}$/u;

/**
 * **Un compte de produit** (classe 70) où l'export VE3 passe le HT d'une
 * activité à un taux. La même forme que `CHECK
 * accounting_activity_accounts_account_shape`.
 */
export class ProductAccount {
  private constructor(readonly value: string) {}

  /** @throws {InvalidManualInvoicingReferenceError} hors de la forme `70xxxx`. */
  static of(raw: string): ProductAccount {
    const value = raw.trim();
    if (!PRODUCT_ACCOUNT_PATTERN.test(value)) {
      throw new InvalidManualInvoicingReferenceError(
        "compte de produit",
        `« ${raw} » n'est pas un compte de ventes : saisir six chiffres commençant par 70, par exemple 701400.`,
      );
    }
    return new ProductAccount(value);
  }
}
