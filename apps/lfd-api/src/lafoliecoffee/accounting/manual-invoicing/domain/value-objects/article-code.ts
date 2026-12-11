import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/** Majuscules, chiffres, tiret et souligné ; 32 signes au plus. */
const ARTICLE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,31}$/u;

/**
 * **Le code d'un article de la facture libre** — la référence imprimée de la
 * ligne (`itemReference`, BT-155). Unique parmi tous les articles, archivés
 * compris (`manual_invoice_article_code_key`). Saisi en minuscules, il est
 * rangé en majuscules.
 */
export class ArticleCode {
  private constructor(readonly value: string) {}

  /** @throws {InvalidManualInvoicingReferenceError} vide, trop long, ou un signe hors de la forme. */
  static of(raw: string): ArticleCode {
    const value = raw.trim().toUpperCase();
    if (!ARTICLE_CODE_PATTERN.test(value)) {
      throw new InvalidManualInvoicingReferenceError(
        "code article",
        `« ${raw} » n'est pas un code article : lettres, chiffres, tiret ou souligné, 32 signes au plus (par exemple CAFE-1KG).`,
      );
    }
    return new ArticleCode(value);
  }
}
