import type {
  IssueManualInvoicePayload,
  ManualAmountPayload,
  ManualLinePayload,
} from "@lfd/backoffice-contracts";

import {
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivity,
} from "../domain/entities/accounting-activity.js";
import type { ManualInvoiceArticleState } from "../domain/entities/manual-invoice-article.js";
import {
  ManualInvoiceArticleUnavailableError,
  ManualInvoiceMixedActivitiesError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import type {
  ManualInvoiceInput,
  ManualLineInput,
} from "../domain/services/manual-invoice-input.js";
import { ManualAmount } from "../domain/value-objects/manual-amount.js";

/** Ce que le calcul lit de la saisie — l'émission comme l'aperçu. */
export type ManualCalculationPayload = Pick<
  IssueManualInvoicePayload,
  "entries" | "documentDiscount" | "deliveryCents" | "fees"
>;

/**
 * **La saisie reçue, traduite pour le calcul** (`plan-facture-libre.md`,
 * § 2.8, § 2.9). Un article choisi sur une ligne donne sa référence (BT-155)
 * et doit relever de l'activité de la facture, quand elle en a une : une
 * facture libre n'a qu'une activité. Un article de catalogue donne la
 * référence que porte la ligne, sans relire le catalogue. La ligne, elle, fait foi — l'article ne la réécrit pas.
 *
 * @param articles les articles proposés à la saisie (non archivés).
 * @throws {ManualInvoiceArticleUnavailableError} un article inconnu ou archivé.
 * @throws {ManualInvoiceMixedActivitiesError} un article d'une autre activité.
 * @throws {InvalidManualAmountError} une remise nulle ou négative.
 */
export function manualInvoiceInputOf(
  payload: ManualCalculationPayload,
  activity: AccountingActivity,
  articles: readonly ManualInvoiceArticleState[],
): ManualInvoiceInput {
  const byId = new Map(articles.map((article) => [article.id, article]));
  const lineOf = (line: ManualLinePayload): ManualLineInput =>
    manualLineOf(line, articleOf(line.articleId, byId, activity));
  return {
    entries: payload.entries.map((entry) =>
      entry.kind === "line"
        ? { kind: "line", line: lineOf(entry.line) }
        : {
            kind: "group",
            heading: entry.heading,
            lines: entry.lines.map(lineOf),
            ...(entry.discount === undefined ? {} : { discount: amountOf(entry.discount) }),
          },
    ),
    ...(payload.documentDiscount === undefined
      ? {}
      : { documentDiscount: amountOf(payload.documentDiscount) }),
    ...(payload.deliveryCents === undefined ? {} : { deliveryCents: payload.deliveryCents }),
    ...(payload.fees === undefined
      ? {}
      : {
          fees: payload.fees.map((fee) => ({
            label: fee.label,
            amountCents: fee.amountCents,
            ...(fee.vatRate === undefined ? {} : { vatRate: fee.vatRate }),
          })),
        }),
  };
}

function articleOf(
  articleId: string | undefined,
  byId: ReadonlyMap<string, ManualInvoiceArticleState>,
  activity: AccountingActivity,
): ManualInvoiceArticleState | null {
  if (articleId === undefined) {
    return null;
  }
  const article = byId.get(articleId);
  if (article === undefined) {
    throw new ManualInvoiceArticleUnavailableError(articleId);
  }
  if (activity.id !== UNCLASSIFIED_ACTIVITY_ID && article.activityId !== activity.id) {
    throw new ManualInvoiceMixedActivitiesError(article.code, activity.name);
  }
  return article;
}

function manualLineOf(
  line: ManualLinePayload,
  article: ManualInvoiceArticleState | null,
): ManualLineInput {
  const itemReference = line.catalogue?.reference ?? article?.code;
  return {
    label: line.label,
    ...(itemReference === undefined ? {} : { itemReference }),
    ...(line.unitCode === undefined ? {} : { unitCode: line.unitCode }),
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    ...(line.discount === undefined ? {} : { discount: amountOf(line.discount) }),
  };
}

function amountOf(amount: ManualAmountPayload): ManualAmount {
  return amount.kind === "percent"
    ? ManualAmount.percent(amount.basisPoints)
    : ManualAmount.amount(amount.value);
}
