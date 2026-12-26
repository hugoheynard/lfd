import type {
  SupplementDraftInput,
  SupplementOrigin,
} from "../../../orders/domain/entities/order-supplement.js";
import type { OrderGiftLine } from "../../../orders/domain/value-objects/gift-line.js";
import type { OrderLineInput } from "../../../orders/domain/value-objects/order-line.js";
import {
  OfferedReplacementUnattachedError,
  SubstitutionRefusedError,
} from "../errors/substitution-errors.js";
import type { ReplacedArticle, SubstitutedLine } from "./substitution-lines.js";

/** Le complément tel que les commandes l'ont préparé : ce qu'il recopie, et son panier chiffré. */
export interface SubstitutionSupplement {
  readonly origin: SupplementOrigin;
  readonly draft: SupplementDraftInput;
}

/**
 * **Combien de pièces du remplaçant sont offertes**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, « Le remplaçant d'une pièce
 * offerte ») : les premières remplacent les payées, les suivantes les offertes, et
 * au-delà le surplus se facture.
 */
export function offeredPiecesOf(
  replaced: Pick<ReplacedArticle, "quantity" | "offered">,
  replacementQuantity: number,
): number {
  const offered = replaced.offered ?? 0;
  const paid = replaced.quantity - offered;
  return Math.min(Math.max(replacementQuantity - paid, 0), offered);
}

/**
 * **Le complément, la part offerte de ses remplaçants mise à part** : la ligne ne
 * chiffre plus que les pièces payées, et le reste devient le cadeau du complément, sous
 * l'offre de l'origine, à la valeur du remplaçant. Un remplaçant tout offert n'a plus
 * de ligne. Pur ; un complément où rien n'est offert est rendu tel quel.
 *
 * Une commande n'a qu'un cadeau et un article ne se remplace qu'une fois par geste : au
 * plus une ligne donne quelque chose.
 *
 * Le palier reste celui du remplaçant entier : la part offerte ne fait pas payer les
 * autres pièces plus cher.
 *
 * @throws {SubstitutionRefusedError} `offered_by_weight` : une pièce offerte ne se
 *   compte pas en grammes.
 * @throws {OfferedReplacementUnattachedError} plusieurs lignes offertes, ou aucune offre.
 */
export function withOfferedReplacements(
  reference: string,
  lines: readonly SubstitutedLine[],
  supplement: SubstitutionSupplement,
): SubstitutionSupplement {
  const { origin, draft } = supplement;
  const { context } = draft.pricing;
  const given = context.lines.flatMap((line) => {
    const own = lines.find((one) => one.replacementSku === line.sku);
    const offered = own === undefined ? 0 : offeredPiecesOf(own.replaced, line.quantity);
    return own === undefined || offered === 0 ? [] : [{ line, offered, replaced: own.replaced }];
  });
  const [first] = given;
  if (first === undefined) {
    return supplement;
  }
  if (given.length > 1 || origin.giftOfferId === undefined) {
    throw new OfferedReplacementUnattachedError(reference);
  }
  if (first.line.saleUnit === "weight" || first.replaced.saleUnit === "weight") {
    throw new SubstitutionRefusedError(reference, {
      kind: "offered_by_weight",
      replaced: first.replaced.productName,
      replacement: first.line.productName,
    });
  }
  const billed = context.lines
    .map((line) =>
      line === first.line ? { ...line, quantity: line.quantity - first.offered } : line,
    )
    .filter((line) => line.quantity > 0);
  return {
    origin,
    draft: {
      ...draft,
      pricing: { ...draft.pricing, context: { ...context, lines: billed } },
      gift: giftOf(first.line, first.offered, origin.giftOfferId, draft),
    },
  };
}

/** La part offerte du remplaçant, à son prix d'entrée ; un complément n'a pas d'étiquette TTC. */
function giftOf(
  line: OrderLineInput,
  quantity: number,
  offerId: string,
  draft: SupplementDraftInput,
): OrderGiftLine {
  const known = draft.pricing.context.known.get(line.sku);
  const millicents = line.pricing?.basePriceMillicents ?? line.unitPriceMillicents;
  return {
    offerId,
    sku: line.sku,
    productName: line.productName,
    vatRate: line.vatRate,
    quantity,
    allergens: line.allergens ?? null,
    productId: known?.productId ?? null,
    categoryId: known?.categoryId ?? null,
    madeToOrder: known?.madeToOrder ?? null,
    apart: true,
    ...(millicents > 0 ? { value: { millicents, ttcCents: null } } : {}),
  };
}
