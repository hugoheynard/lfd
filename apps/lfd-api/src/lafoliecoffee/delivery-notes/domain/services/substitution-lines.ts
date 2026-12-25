import type { SaleUnit } from "@lfd/money";

import type { SupplementDraftInput } from "../../../orders/domain/entities/order-supplement.js";
import type { SupplementSubstitutionPair } from "../../../orders/supplement/domain/entities/supplement-link.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { departedOf, offeredAmong, takenFrom } from "./offered-share.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import {
  SubstitutionPairsMisalignedError,
  SubstitutionRefusedError,
} from "../errors/substitution-errors.js";

/**
 * **Les lignes d'un remplacement, en pur** : chaque ligne retire un article du
 * bon remis et le remplace par un autre. Ce que ces fonctions jugent ne
 * dépend que de la saisie et du bon — l'article cité une fois, sur le bon,
 * chaque remplaçant au taux de SON remplacé, aucun remplaçant parmi les
 * remplacés, aucun remplaçant sur deux lignes.
 */

/** L'article remplacé, tel que la saisie le dit. */
export interface ReplacedRequest {
  readonly sku: string;
  readonly quantity: number;
}

/** L'article remplacé, tel que le bon remis le porte. */
export interface ReplacedArticle {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  readonly vatRate: number;
  /**
   * Les pièces remplacées qui étaient offertes, d'un article que le bon porte payé ET
   * offert : les payées sont remplacées d'abord. Absent : aucune.
   */
  readonly offered?: number;
}

/** Une ligne saisie : l'article remplacé, et le SKU de son remplaçant. */
export interface SubstitutionLineRequest {
  readonly replaced: ReplacedRequest;
  readonly replacementSku: string;
}

/** Une ligne saisie entière : l'article remplacé, et son remplaçant dans son unité. */
export interface SubstitutionPairRequest {
  readonly replaced: ReplacedRequest;
  readonly replacement: {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: SaleUnit;
  };
}

/** Une ligne jugée : l'article remplacé tel que le bon le porte, et le SKU de son remplaçant. */
export interface SubstitutedLine {
  readonly replaced: ReplacedArticle;
  readonly replacementSku: string;
}

/**
 * **Le livré, une fois les articles remplacés retirés** : chaque article de
 * la commande à la quantité de son bon remis, chaque article remplacé moins
 * ce qui l'a été. Pur ; la saisie se juge ensuite comme toute correction
 * (`deliveredQuantitiesOf`). Rend les lignes jugées dans l'ordre de la
 * saisie.
 *
 * @throws {SubstitutionRefusedError} un article cité sur deux lignes, absent
 *   du bon, ou en quantité moindre.
 */
export function substitutionDepartingOf(
  order: Pick<DeliveryNoteSource, "orderNumber" | "lines">,
  note: DeliveryNote,
  lines: readonly SubstitutionLineRequest[],
): {
  readonly departing: readonly DepartingQuantity[];
  readonly lines: readonly SubstitutedLine[];
} {
  const noteLines = note.toState().lines;
  const departed = new Map(departedOf(noteLines).map((line) => [line.sku, line]));
  const onNote = (sku: string): DepartingQuantity => departed.get(sku) ?? { sku, quantity: 0 };
  const asked = new Map<string, number>();
  const judged = lines.map(({ replaced: request, replacementSku }): SubstitutedLine => {
    const line = noteLines.find((candidate) => candidate.sku === request.sku);
    const cited = lines.filter((other) => other.replaced.sku === request.sku).length;
    const available = onNote(request.sku).quantity;
    if (line === undefined || cited > 1 || available < request.quantity) {
      throw new SubstitutionRefusedError(order.orderNumber, {
        kind: "replaced_not_on_note",
        sku: line?.productName ?? request.sku,
        onNote: available,
        asked: request.quantity,
        cited,
      });
    }
    asked.set(request.sku, request.quantity);
    const replaced: ReplacedArticle = {
      sku: line.sku,
      productName: line.productName,
      quantity: request.quantity,
      saleUnit: line.saleUnit,
      vatRate: line.vatRate,
      ...offeredAmong(onNote(request.sku), request.quantity),
    };
    return { replaced, replacementSku };
  });
  const skus = [...new Set(order.lines.map((ordered) => ordered.sku))];
  return {
    departing: skus.map((sku) => takenFrom(onNote(sku), asked.get(sku) ?? 0)),
    lines: judged,
  };
}

/**
 * Un remplaçant n'est cité que sur une ligne : le `seen` indexe les prix par
 * SKU, et deux lignes du même remplaçant se disent en une.
 *
 * @throws {SubstitutionRefusedError} `replacement_twice`.
 */
export function ensureDistinctReplacements(
  reference: string,
  replacementSkus: readonly string[],
  nameOf: (sku: string) => string = (sku) => sku,
): void {
  const twice = replacementSkus.find((sku, index) => replacementSkus.indexOf(sku) !== index);
  if (twice !== undefined) {
    throw new SubstitutionRefusedError(reference, {
      kind: "replacement_twice",
      product: nameOf(twice),
    });
  }
}

/**
 * Chaque remplaçant a le taux de SON remplacé, et aucun n'est un article
 * remplacé. Le complément est apparié ligne à ligne par son SKU.
 *
 * @throws {SubstitutionRefusedError} `same_article`, `vat_rate_differs`, `replacement_twice`.
 */
export function ensureReplacementsFit(
  reference: string,
  lines: readonly SubstitutedLine[],
  draft: SupplementDraftInput,
): void {
  const priced = draft.pricing.context.lines;
  ensureDistinctReplacements(
    reference,
    lines.map((line) => line.replacementSku),
    (sku) => priced.find((line) => line.sku === sku)?.productName ?? sku,
  );
  for (const line of priced) {
    ensureLineFits(reference, lines, line);
  }
}

/** Une ligne du complément : pas un article remplacé, et au taux de son remplacé. */
function ensureLineFits(
  reference: string,
  lines: readonly SubstitutedLine[],
  priced: SupplementDraftInput["pricing"]["context"]["lines"][number],
): void {
  const twin = lines.find((line) => line.replaced.sku === priced.sku);
  if (twin !== undefined) {
    throw new SubstitutionRefusedError(reference, {
      kind: "same_article",
      product: twin.replaced.productName,
    });
  }
  const own = lines.find((line) => line.replacementSku === priced.sku);
  if (own !== undefined && priced.vatRate !== own.replaced.vatRate) {
    throw new SubstitutionRefusedError(reference, {
      kind: "vat_rate_differs",
      replaced: own.replaced.productName,
      replacedRate: own.replaced.vatRate,
      replacement: priced.productName,
      replacementRate: priced.vatRate,
    });
  }
}

/**
 * **Le remplaçant d'une pièce offerte ne se facture pas**
 * (`documentation/promotions/plan-une-seule-bouteille.md`). Au prix d'origine, le
 * complément est ramené à ce que les pièces PAYÉES coûtaient : rien à refuser, sauf si
 * aucune n'est remplacée. Au prix du remplaçant, chaque pièce se facturerait.
 *
 * @throws {SubstitutionRefusedError} `offered_replaced`.
 */
export function ensureOfferedNotBilled(
  reference: string,
  lines: readonly SubstitutedLine[],
  broughtBackToOrigin: boolean,
): void {
  const giving = lines.find(({ replaced }) => (replaced.offered ?? 0) > 0);
  const nothingPaid = lines.every(({ replaced }) => replaced.offered === replaced.quantity);
  if (giving === undefined || (broughtBackToOrigin && !nothingPaid)) {
    return;
  }
  throw new SubstitutionRefusedError(reference, {
    kind: "offered_replaced",
    product: giving.replaced.productName,
    offered: giving.replaced.offered ?? 0,
    nothingPaid,
  });
}

/**
 * Le taux commun des articles remplacés. Au prix d'origine, la remise de
 * plafond est UNE base HT sur UN taux (`BasketCeiling`) : des lignes à deux
 * taux ne se ramènent pas ensemble.
 *
 * @throws {SubstitutionRefusedError} `mixed_vat_rates`.
 */
export function singleReplacedRateOf(reference: string, lines: readonly SubstitutedLine[]): number {
  const rates = [...new Set(lines.map((line) => line.replaced.vatRate))];
  const [rate] = rates;
  if (rate === undefined || rates.length > 1) {
    throw new SubstitutionRefusedError(reference, { kind: "mixed_vat_rates", rates });
  }
  return rate;
}

/**
 * Les paires que le lien du complément range : chaque article remplacé tel
 * que le bon le porte (son unité), et le remplaçant de SA ligne — la saisie
 * et le jugement gardent le même ordre.
 */
export function pairsOf(
  replaced: readonly ReplacedArticle[],
  articles: { readonly lines: readonly SubstitutionPairRequest[] },
): readonly SupplementSubstitutionPair[] {
  return replaced.map((article, index) => {
    const replacement = articles.lines[index]?.replacement;
    if (replacement === undefined || articles.lines[index]?.replaced.sku !== article.sku) {
      throw new SubstitutionPairsMisalignedError(article.sku);
    }
    return {
      replaced: { sku: article.sku, quantity: article.quantity, saleUnit: article.saleUnit },
      replacement: {
        sku: replacement.sku,
        quantity: replacement.quantity,
        saleUnit: replacement.saleUnit,
      },
    };
  });
}
