import {
  isLedgerActivity,
  type AccountingActivity,
} from "../domain/entities/accounting-activity.js";
import type { ManualInvoiceArticle } from "../domain/entities/manual-invoice-article.js";
import { ManualInvoiceActivityNotFoundError } from "../domain/errors/manual-invoice-issuance-errors.js";
import {
  ActivityWithoutAccountsError,
  ManualInvoiceArticleNotFoundError,
} from "../domain/errors/manual-invoicing-reference-errors.js";
import type { AccountingActivitiesReader } from "../domain/ports/accounting-activity.repository.js";
import type { ManualInvoiceArticleRepository } from "../domain/ports/manual-invoice-article.repository.js";

/**
 * Les gardes partagées des gestes sur un article : l'activité choisie
 * existe, l'article demandé aussi.
 */

/** @throws {ManualInvoiceActivityNotFoundError} @throws {ActivityWithoutAccountsError} */
export async function existingActivity(
  activities: AccountingActivitiesReader,
  activityId: string,
): Promise<AccountingActivity> {
  const [activity] = await activities.byIds([activityId]);
  if (activity === undefined) {
    throw new ManualInvoiceActivityNotFoundError(activityId);
  }
  if (!isLedgerActivity(activityId)) {
    throw new ActivityWithoutAccountsError(activity.name);
  }
  return activity;
}

/** @throws {ManualInvoiceArticleNotFoundError} */
export async function existingArticle(
  articles: ManualInvoiceArticleRepository,
  articleId: string,
): Promise<ManualInvoiceArticle> {
  const article = await articles.load(articleId);
  if (article === null) {
    throw new ManualInvoiceArticleNotFoundError(articleId);
  }
  return article;
}
