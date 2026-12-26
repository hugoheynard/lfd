import type { SubstitutionPricing } from "@lfd/contracts";
import { lineTotalCents, saleQuantity, type SaleUnit } from "@lfd/money";

import type { SupplementLine } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveryNoteLineState } from "../value-objects/delivery-note-line.js";
import { lineGesturesOf, type FiguredGestures } from "./review-gesture-figures.js";
import { DeliveredReviewUnpricedLineError } from "../errors/delivered-review-errors.js";
import {
  pricingOfReplacement,
  type DeliveredReviewRequest,
  type ReviewReplacement,
} from "./delivered-review-lines.js";
import type { ArticleShare } from "./offered-share.js";
import { deliveredShareOf, paidAfter, shareOnNote } from "./review-offered-share.js";
import { reviewNoteArticlesOf, type ReviewNoteArticle } from "./review-note-articles.js";
import type {
  DeliveredReviewFigures,
  ReviewChange,
  ReviewExtraFigures,
  ReviewLedgerEntry,
  ReviewNoteLineFigures,
  ReviewReplacementPrices,
} from "./delivered-review-figures.types.js";

export type * from "./delivered-review-figures.types.js";

/** La part de l'écart que portent les remises du client, dite par le serveur. */
export const CUSTOMER_DISCOUNT_LABEL = "Remise du client, recalculée sur le nouveau montant";

/** Ce que les chiffres lisent : la saisie, le bon remis, le complément composé, la facture. */
export interface DeliveredReviewFiguresInput {
  readonly reference: string;
  /** La revue résolue : les manquants de chaque repris déjà déduits. */
  readonly request: DeliveredReviewRequest;
  /** Le commandé de chaque article, toutes lignes sommées. */
  readonly ordered: ReadonlyMap<string, number>;
  /** Le partage commandé des articles payés ET offerts (`mixedSharesOf`) ; absent : aucun. */
  readonly orderedShares?: ReadonlyMap<string, ArticleShare>;
  /** Les lignes du bon remis avant la revue, dans son ordre. */
  readonly noteLines: readonly DeliveryNoteLineState[];
  /** Les lignes des compléments composés, à leur prix de la passation. */
  readonly supplementLines: readonly SupplementLine[];
  /** Les gestes du bon, et les lignes des compléments ramenés ; absent : ni l'un ni l'autre. */
  readonly gestures?: FiguredGestures;
  /** Ce que la facture du mois compte, HT : avant, et après (bon et compléments). */
  readonly invoiced: { readonly beforeCents: number; readonly afterCents: number };
}

/**
 * **Les chiffres HT d'une revue du bon remis, ligne par ligne** — pur.
 *
 * Avant, après et l'écart viennent de la facture (`invoiced`, calculé par
 * `simulateInvoiceDossier` sur le bon, plus le HT des compléments que `seen`
 * compare déjà). Une ligne porte ce que SES prix font, par l'arrondi même du
 * bon (`lineTotalCents`) : l'écart de quantité, les originaux repris, les
 * remplaçants au prix du complément — ou, « au prix d'origine », ce que
 * coûtaient les repris. Les remises de panier ne se répartissent pas par
 * ligne dans la facture : elles restent dans `remainderCents`. Les gestes du bon
 * et les compléments ramenés s'y ajoutent ({@link lineGesturesOf}).
 *
 * Un article fait UNE ligne de chiffres, toutes ses lignes du bon sommées
 * ({@link reviewNoteArticlesOf}) : un geste commercial découpe la sienne.
 *
 * @throws {DeliveredReviewUnpricedLineError} un remplaçant ou un article en
 *   plus absent du complément.
 */
export function deliveredReviewFiguresOf(
  input: DeliveredReviewFiguresInput,
): DeliveredReviewFigures {
  const lines = noteLinesOf(input);
  const extras = input.request.extras.map((extra) => extraOf(input, extra.sku));
  const carried = [...lines, ...extras].reduce((sum, line) => sum + line.effectCents, 0);
  const diffCents = input.invoiced.afterCents - input.invoiced.beforeCents;
  return {
    beforeCents: input.invoiced.beforeCents,
    afterCents: input.invoiced.afterCents,
    diffCents,
    remainderCents: diffCents - carried,
    gestureCents: lines.reduce((sum, line) => sum + line.gestureCents, 0),
    lines,
    extras,
    changes: [
      ...lines.flatMap(changesOf),
      ...extras.map(extraChangeOf),
      ...(diffCents === carried
        ? []
        : [
            {
              kind: "customer_discount" as const,
              label: CUSTOMER_DISCOUNT_LABEL,
              amountCents: diffCents - carried,
            },
          ]),
    ],
  };
}

function noteLinesOf(input: DeliveredReviewFiguresInput): readonly ReviewNoteLineFigures[] {
  return reviewNoteArticlesOf(input.noteLines).map((article) => noteLineOf(input, article));
}

function identityOf(article: ReviewNoteArticle) {
  return {
    sku: article.sku,
    productName: article.productName,
    saleUnit: article.saleUnit,
    quantity: article.quantity,
    unitPriceMillicents: article.unitPriceMillicents,
  };
}

/**
 * Un article du bon : l'écart de quantité, puis son remplacement s'il en a un.
 * Les articles sous un geste que la revue ne change pas gardent leur prix
 * figé : l'écart ne se compte que sur les autres. Quand les gestes changent,
 * l'écart se compte au prix de la commande, et le geste porte le reste.
 *
 * Les quantités dites sont celles de l'article ; les montants ne comptent que ses
 * pièces PAYÉES ({@link deliveredShareOf}).
 */
function noteLineOf(
  input: DeliveredReviewFiguresInput,
  line: ReviewNoteArticle,
): ReviewNoteLineFigures {
  const onNote = shareOnNote(line);
  // Les gestes ne portent que sur le payé.
  const gestures = lineGesturesOf(input.gestures, { ...line, quantity: onNote.paid });
  const totalOf = (paid: number) =>
    priced(line.unitPriceMillicents, paid - gestures.steadyQuantity, line.saleUnit);
  const delivered =
    input.request.corrections.find((one) => one.sku === line.sku)?.delivered ??
    line.quantity + gestures.broughtBack;
  const left = deliveredShareOf(line, input.orderedShares, delivered);
  const ledger: ReviewLedgerEntry[] = [];
  if (delivered !== line.quantity) {
    ledger.push({
      kind: "quantity",
      quantityBefore: line.quantity,
      quantityAfter: delivered,
      amountCents:
        totalOf(left.paid) - (gestures.changed ? totalOf(onNote.paid) : line.atOrderPriceCents),
    });
  }
  const replacement = input.request.replacements.find((one) => one.replaced.sku === line.sku);
  const prices =
    replacement === undefined
      ? null
      : replacementPricesOf(
          input,
          replacement,
          totalOf(left.paid) - totalOf(paidAfter(left, replacement.replaced.quantity)),
        );
  if (replacement !== undefined && prices !== null) {
    const pricing = pricingOfReplacement(replacement, input.request.replacementPricing);
    ledger.push(
      ...replacementLedgerOf(
        pricing === "as_ordered" ? "as_ordered" : "replacement",
        replacement,
        prices,
      ),
    );
  }
  // `delivered` est le livré « avant remplacement » : livré final + remplacés repris.
  const replaced = prices?.missingQuantity ?? 0;
  const ordered = input.ordered.get(line.sku) ?? line.quantity;
  const missing = Math.max(ordered - (delivered - replaced), 0);
  // Ce que le bon gagne ou perd au prix de la commande, remplaçants exclus.
  const paid = paidAfter(left, replaced);
  const atOrderPriceCents = totalOf(paid) - totalOf(onNote.paid);
  const gestured = gestures.figuresOn(paid, atOrderPriceCents);
  return {
    ...identityOf(line),
    orderedQuantity: ordered,
    deliveredQuantity: delivered - replaced,
    ...(line.offeredQuantity === undefined ? {} : { offeredQuantity: delivered - replaced - paid }),
    missingQuantity: missing,
    replacedQuantity: replaced,
    unreplacedQuantity: missing - replaced,
    effectCents:
      ledger.reduce((sum, entry) => sum + entry.amountCents, 0) +
      gestured.gestureCents +
      gestured.movedGestureCents,
    ledger,
    replacement: prices,
    ...gestured,
  };
}

/** Les cartes de prix : `originalsCents`, ce que les repris coûtaient sur le bon. */
function replacementPricesOf(
  input: DeliveredReviewFiguresInput,
  replacement: ReviewReplacement,
  originalsCents: number,
): ReviewReplacementPrices {
  const priced = supplementLineOf(input, replacement.replacement.sku);
  const kept = replacement.originalKept;
  return {
    sku: priced.sku,
    productName: priced.productName,
    saleUnit: priced.saleUnit,
    quantity: priced.quantity,
    unitPriceMillicents: priced.unitPriceMillicents,
    originalKept: kept,
    missingQuantity: kept ? 0 : replacement.replaced.quantity,
    asOrderedCents: kept ? 0 : originalsCents,
    atReplacementPriceCents: priced.lineTotalCents,
  };
}

function replacementLedgerOf(
  pricing: SubstitutionPricing | null,
  replacement: ReviewReplacement,
  prices: ReviewReplacementPrices,
): readonly ReviewLedgerEntry[] {
  const entry = {
    kind: "replacement" as const,
    sku: prices.sku,
    productName: prices.productName,
    saleUnit: prices.saleUnit,
    quantity: prices.quantity,
    unitPriceMillicents: prices.unitPriceMillicents,
    originalKept: prices.originalKept,
  };
  if (prices.originalKept) {
    return [{ ...entry, pricing: null, amountCents: prices.atReplacementPriceCents }];
  }
  return [
    {
      kind: "not_invoiced",
      quantity: replacement.replaced.quantity,
      amountCents: -prices.asOrderedCents,
    },
    {
      ...entry,
      pricing,
      amountCents:
        pricing === "as_ordered" ? prices.asOrderedCents : prices.atReplacementPriceCents,
    },
  ];
}

function extraOf(input: DeliveredReviewFiguresInput, sku: string): ReviewExtraFigures {
  const line = supplementLineOf(input, sku);
  return {
    sku: line.sku,
    productName: line.productName,
    saleUnit: line.saleUnit,
    quantity: line.quantity,
    unitPriceMillicents: line.unitPriceMillicents,
    effectCents: line.lineTotalCents,
  };
}

/** L'article sur le complément : sa part payée et sa part offerte en une, au prix de la payée. */
function supplementLineOf(input: DeliveredReviewFiguresInput, sku: string): SupplementLine {
  const own = input.supplementLines.filter((one) => one.sku === sku);
  const line = own.find((one) => one.gift !== true) ?? own[0];
  if (line === undefined) {
    throw new DeliveredReviewUnpricedLineError(input.reference, sku);
  }
  return { ...line, quantity: own.reduce((sum, one) => sum + one.quantity, 0) };
}

/**
 * La synthèse d'une ligne : un article remplacé tient en UNE entrée, livré
 * compris, qui dit le même effet que sa ligne ; sinon l'écart de quantité.
 */
function changesOf(line: ReviewNoteLineFigures): readonly ReviewChange[] {
  const { replacement } = line;
  if (replacement === null) {
    return line.ledger.flatMap((entry) =>
      entry.kind === "quantity" ? [{ ...entry, sku: line.sku, productName: line.productName }] : [],
    );
  }
  return [
    {
      kind: "replacement",
      sku: line.sku,
      productName: line.productName,
      orderedQuantity: line.orderedQuantity,
      deliveredQuantity: line.deliveredQuantity,
      missingQuantity: line.missingQuantity,
      replacedQuantity: line.replacedQuantity,
      unreplacedQuantity: line.unreplacedQuantity,
      originalKept: replacement.originalKept,
      replacementSku: replacement.sku,
      replacementName: replacement.productName,
      replacementQuantity: replacement.quantity,
      amountCents: line.effectCents,
    },
  ];
}

function extraChangeOf(extra: ReviewExtraFigures): ReviewChange {
  return {
    kind: "extra",
    sku: extra.sku,
    productName: extra.productName,
    quantity: extra.quantity,
    amountCents: extra.effectCents,
  };
}

function priced(unitPriceMillicents: number, quantity: number, unit: SaleUnit): number {
  return lineTotalCents(unitPriceMillicents, saleQuantity(quantity, unit));
}
