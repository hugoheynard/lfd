import {
  INVOICE_UNIT_CODES,
  type InvoiceUnitCode,
} from "../../../../../invoicing/channels/body/index.js";
import {
  InvalidManualInvoicingReferenceError,
  ManualInvoiceArticleAlreadyArchivedError,
  ManualInvoiceArticleArchivedError,
  ManualInvoiceArticleNotArchivedError,
} from "../errors/manual-invoicing-reference-errors.js";
import { ArticleCode } from "../value-objects/article-code.js";
import { VatRatePercent } from "../value-objects/vat-rate-percent.js";

/** Ce que l'article fige, et que le dépôt relit. */
export interface ManualInvoiceArticleState {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  /** `H87` (pièce) ou `KGM` (kilogramme). */
  readonly unitCode: InvoiceUnitCode;
  /** Le prix unitaire HT par défaut, en millicentimes ; 0 admis. */
  readonly defaultUnitPriceMillicents: number;
  readonly vatRatePercent: number;
  readonly activityId: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  /** `null` tant qu'il est proposé à la saisie. */
  readonly archivedAt: Date | null;
}

/** Ce que la comptabilité saisit pour un article. */
export type ManualInvoiceArticleDraft = Omit<ManualInvoiceArticleState, "archivedAt">;

/** Ce qu'une modification change : tout sauf le code, l'auteur et l'archivage. */
export type ManualInvoiceArticleRevision = Pick<
  ManualInvoiceArticleState,
  "label" | "unitCode" | "defaultUnitPriceMillicents" | "vatRatePercent" | "activityId"
>;

/**
 * **Un article de la facture libre** (`plan-facture-libre.md`, § 2.8) : un
 * bien, qui pré-remplit une ligne — code, intitulé, unité, prix HT par
 * défaut, taux et activité. La ligne reste modifiable, et la facture fige ce
 * qu'elle imprime : changer un article ne réécrit aucune pièce. Des biens
 * seulement : l'article n'a pas de nature. Il s'archive, il ne se supprime
 * pas.
 */
export class ManualInvoiceArticle {
  private constructor(private state: ManualInvoiceArticleState) {}

  /** @throws {InvalidManualInvoicingReferenceError} une donnée mal formée, nommée. */
  static create(draft: ManualInvoiceArticleDraft): ManualInvoiceArticle {
    return new ManualInvoiceArticle(validated({ ...draft, archivedAt: null }));
  }

  /** Relit un article persisté ; ses valeurs revalident leur forme. */
  static restore(state: ManualInvoiceArticleState): ManualInvoiceArticle {
    return new ManualInvoiceArticle(validated(state));
  }

  /**
   * Retire l'article de la saisie ; les pièces qui l'ont cité ne changent pas.
   *
   * @throws {ManualInvoiceArticleAlreadyArchivedError}
   */
  archive(at: Date): void {
    if (this.state.archivedAt !== null) {
      throw new ManualInvoiceArticleAlreadyArchivedError(this.state.code);
    }
    this.state = { ...this.state, archivedAt: at };
  }

  /**
   * Change ce que l'article pré-remplit ; son code, référence imprimée des
   * pièces déjà émises, ne change pas. Les pièces émises ne changent pas.
   *
   * @throws {ManualInvoiceArticleArchivedError} un article archivé se restaure d'abord.
   * @throws {InvalidManualInvoicingReferenceError} une donnée mal formée, nommée.
   */
  revise(revision: ManualInvoiceArticleRevision): void {
    if (this.state.archivedAt !== null) {
      throw new ManualInvoiceArticleArchivedError(this.state.code);
    }
    this.state = validated({ ...this.state, ...revision });
  }

  /**
   * Remet l'article à la saisie.
   *
   * @throws {ManualInvoiceArticleNotArchivedError}
   */
  reinstate(): void {
    if (this.state.archivedAt === null) {
      throw new ManualInvoiceArticleNotArchivedError(this.state.code);
    }
    this.state = { ...this.state, archivedAt: null };
  }

  get id(): string {
    return this.state.id;
  }

  get isArchived(): boolean {
    return this.state.archivedAt !== null;
  }

  toState(): ManualInvoiceArticleState {
    return this.state;
  }
}

function validated(state: ManualInvoiceArticleState): ManualInvoiceArticleState {
  const label = state.label.trim();
  if (label === "") {
    throw new InvalidManualInvoicingReferenceError(
      "article",
      "l'intitulé est vide : le saisir tel qu'il s'imprimera.",
    );
  }
  if (!INVOICE_UNIT_CODES.includes(state.unitCode)) {
    throw new InvalidManualInvoicingReferenceError(
      "article",
      `l'unité ${String(state.unitCode)} n'est pas admise : choisir la pièce (H87) ou le kilogramme (KGM).`,
    );
  }
  const price = state.defaultUnitPriceMillicents;
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new InvalidManualInvoicingReferenceError(
      "article",
      `le prix unitaire par défaut (${String(price)} millicentimes) doit être un entier positif ou nul.`,
    );
  }
  if (state.activityId.trim() === "") {
    throw new InvalidManualInvoicingReferenceError("article", "aucune activité : en choisir une.");
  }
  return {
    ...state,
    code: ArticleCode.of(state.code).value,
    label,
    vatRatePercent: VatRatePercent.of(state.vatRatePercent).value,
  };
}
