import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DeliveryNoteSource } from "../entities/delivery-note.js";
import type { DeliveryNoteLineState } from "../value-objects/delivery-note-line.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";
import type {
  DeliveredReviewRequest,
  DeliveredReviewSaid,
  ReviewCorrection,
  ReviewReplacement,
} from "./delivered-review-lines.js";

/**
 * **Les manquants d'un article remplacé se DÉDUISENT, ils ne se saisissent
 * pas** — en pur. Pour l'article d'origine, l'équipe dit son livré : ce qui
 * est vraiment parti et reste facturé. Les manquants valent
 * `commandé − livré` ; un remplacement repris en couvre de 1 à tous (tous
 * par défaut), et le reste est simplement non livré. La correction et le
 * remplacement partagent les MÊMES manquants : un article ne sort jamais deux
 * fois.
 *
 * Sans livré dit, le livré est celui du bon remis — moins la quantité
 * remplacée quand elle est dite, la lecture d'un ancien brouillon.
 *
 * La revue rendue est celle que le reste du juge lit : un repris retire ses
 * remplacés d'un livré « avant remplacement » égal à `livré + remplacés`, et
 * le bon finit au livré dit ; seuls les remplacés portent la cible « au prix
 * d'origine ». Un original laissé au client ne déduit rien : sans quantité
 * dite, le remplaçant accompagne son livré (dit, sinon celui du bon).
 *
 * `broughtBack` : les articles des compléments « geste » ramenés sur le bon,
 * livrés comme les siens.
 *
 * @throws {DeliveredReviewInputInvalidError} rien ne manque, plus de
 *   remplacés que de manquants, ou un laissé dont rien n'est parti.
 */
export function resolvedReviewOf(
  order: DeliveryNoteSource,
  noteLines: readonly DeliveryNoteLineState[],
  said: DeliveredReviewSaid,
  broughtBack: readonly DepartingQuantity[] = [],
): DeliveredReviewRequest {
  const ordered = sumBySku(order.lines);
  const onNote = sumBySku([...noteLines, ...broughtBack]);
  const nameOf = (sku: string) => noteLines.find((line) => line.sku === sku)?.productName ?? sku;
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) =>
    new DeliveredReviewInputInvalidError(order.orderNumber, problem);
  const lifted = new Map<string, number>();
  const replacements = said.replacements.map((line): ReviewReplacement => {
    const { sku, quantity } = line.replaced;
    const saidDelivered = said.corrections.find((one) => one.sku === sku)?.delivered;
    if (line.originalKept) {
      // Le remplaçant accompagne les originaux partis : leur livré, sauf quantité dite.
      const kept = quantity ?? saidDelivered ?? onNote.get(sku) ?? 0;
      if (kept < 1) {
        throw refuse({ kind: "kept_quantity_missing", sku: nameOf(sku) });
      }
      return { ...line, replaced: { sku, quantity: kept } };
    }
    const delivered = saidDelivered ?? (onNote.get(sku) ?? 0) - (quantity ?? 0);
    const missing = (ordered.get(sku) ?? 0) - delivered;
    if (missing < 1) {
      throw refuse({ kind: "nothing_missing", sku: nameOf(sku) });
    }
    const replaced = quantity ?? missing;
    if (replaced > missing) {
      throw refuse({ kind: "too_many_replaced", sku: nameOf(sku), said: replaced, missing });
    }
    lifted.set(sku, delivered + replaced);
    return { ...line, replaced: { sku, quantity: replaced } };
  });
  return {
    corrections: correctionsOf(said.corrections, lifted, onNote),
    replacements,
    extras: said.extras,
    replacementPricing: said.replacementPricing,
  };
}

/**
 * Le livré « avant remplacement » de chaque repris : livré + remplacés. Il ne
 * devient une correction que s'il diffère du bon remis — sinon le bon ne
 * change que par le remplacement.
 */
function correctionsOf(
  said: readonly ReviewCorrection[],
  lifted: ReadonlyMap<string, number>,
  onNote: ReadonlyMap<string, number>,
): readonly ReviewCorrection[] {
  const kept = said
    .filter((line) => !lifted.has(line.sku))
    .map(({ sku, delivered }) => ({ sku, delivered }));
  const raised = [...lifted]
    .filter(([sku, delivered]) => delivered !== (onNote.get(sku) ?? 0))
    .map(([sku, delivered]) => ({ sku, delivered }));
  return [...kept, ...raised];
}

function sumBySku(
  lines: readonly { readonly sku: string; readonly quantity: number }[],
): ReadonlyMap<string, number> {
  const sums = new Map<string, number>();
  for (const { sku, quantity } of lines) {
    sums.set(sku, (sums.get(sku) ?? 0) + quantity);
  }
  return sums;
}
