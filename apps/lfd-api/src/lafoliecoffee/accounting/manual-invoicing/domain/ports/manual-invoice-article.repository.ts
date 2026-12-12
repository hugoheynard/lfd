import type {
  ManualInvoiceArticle,
  ManualInvoiceArticleState,
} from "../entities/manual-invoice-article.js";

/** Un article de la facture libre, en écriture. */
export abstract class ManualInvoiceArticleRepository {
  /** `null` : aucun article sous cet identifiant. */
  abstract load(id: string): Promise<ManualInvoiceArticle | null>;
  /**
   * Crée l'article ou écrit son archivage.
   *
   * @throws {ManualInvoiceArticleCodeTakenError} le code est déjà celui d'un autre article.
   */
  abstract save(article: ManualInvoiceArticle): Promise<void>;
}

/** Les articles, en lecture. */
export abstract class ManualInvoiceArticlesReader {
  /** Ceux qui ne sont pas archivés, par code : ce que la saisie propose. */
  abstract active(): Promise<readonly ManualInvoiceArticleState[]>;
}

/** La liste des articles, pour leur écran — archivés compris sur demande. */
export abstract class ManualInvoiceArticleList {
  /** Par code ; `includeArchived` : les archivés aussi. */
  abstract listed(includeArchived: boolean): Promise<readonly ManualInvoiceArticleState[]>;
}
