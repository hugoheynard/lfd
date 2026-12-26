import { mixedSkusOf } from '@lfd/b2b-ui/order';
import type { DeliveredReviewStateLineView, OrderLineView, OrderSaleUnit } from '@lfd/contracts';
import type { AdminDeliveryNoteView } from '@lfd/backoffice-contracts';

/** Un article de la commande, ce qu'elle en porte et ce que son bon remis en dit. */
export interface HandedOverArticle {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: OrderSaleUnit;
  /** La quantité commandée, toutes lignes de l'article réunies : le plafond du livré. */
  readonly ordered: number;
  /** La quantité sur le bon remis ; la commandée faute de bon remis lu. */
  readonly handedOver: number;
  /** Un article payé ET offert : ses pièces offertes, comprises dans `ordered`. Absent sinon. */
  readonly orderedOffered?: number;
  /** Les mêmes, comprises dans `handedOver` ; absent aussi quand le serveur ne les a pas dites. */
  readonly handedOverOffered?: number;
}

/** Le bon remis d'une commande, article par article. */
export interface HandedOverNote {
  /** Le numéro du bon remis ; `null` : aucun bon remis parmi ceux de la commande. */
  readonly noteNumber: string | null;
  /** ISO — l'instant de la remise du bon ; absent ou `null` : pas de bon remis lu. */
  readonly handedOverAt?: string | null | undefined;
  readonly articles: readonly HandedOverArticle[];
}

/**
 * **Ce que « Corriger le livré » et « Un article remplacé » pré-remplissent**
 * (`le-pointage-et-les-rattrapages.md`) : chaque article de la commande une
 * fois, dans l'ordre de la commande — le livré se dit pour chacun, et le
 * serveur refuse un article oublié ou doublé — avec sa quantité sur le bon
 * remis (le premier bon `handed_over`).
 *
 * Sans bon remis, la quantité commandée est pré-remplie : l'aperçu dira alors
 * le refus du serveur, tel qu'il le rédige.
 */
export function handedOverNoteOf(
  lines: readonly Pick<OrderLineView, 'sku' | 'productName' | 'saleUnit' | 'quantity' | 'gift'>[],
  notes: readonly AdminDeliveryNoteView[],
): HandedOverNote {
  const note = notes.find((candidate) => candidate.status === 'handed_over') ?? null;
  const onNote = new Map<string, number>();
  for (const line of note?.lines ?? []) {
    onNote.set(line.sku, (onNote.get(line.sku) ?? 0) + line.quantity);
  }
  const mixed = mixedSkusOf(lines);
  const articles = new Map<string, HandedOverArticle>();
  for (const line of lines) {
    const known = articles.get(line.sku);
    articles.set(line.sku, {
      sku: line.sku,
      productName: known?.productName ?? line.productName,
      saleUnit: known?.saleUnit ?? line.saleUnit,
      ordered: (known?.ordered ?? 0) + line.quantity,
      handedOver: 0,
      ...(mixed.has(line.sku)
        ? {
            orderedOffered: (known?.orderedOffered ?? 0) + (line.gift === true ? line.quantity : 0),
          }
        : {}),
    });
  }
  return {
    noteNumber: note?.number ?? null,
    handedOverAt: note?.handedOverAt ?? null,
    articles: [...articles.values()].map((article) => ({
      ...article,
      handedOver: note === null ? article.ordered : (onNote.get(article.sku) ?? 0),
    })),
  };
}

/**
 * Les parts offertes que la revue sert (`…/delivered-review/state`), posées sur les
 * articles du bon : le bon lui-même ne dit pas lesquelles de ses pièces sont offertes.
 */
export function withOfferedShares(
  note: HandedOverNote,
  lines: readonly DeliveredReviewStateLineView[],
): HandedOverNote {
  return {
    ...note,
    articles: note.articles.map((article) => {
      const served = lines.find((line) => line.sku === article.sku);
      return {
        ...article,
        ...(served?.orderedOfferedQuantity === undefined
          ? {}
          : { orderedOffered: served.orderedOfferedQuantity }),
        ...(served?.offeredQuantity === undefined
          ? {}
          : { handedOverOffered: served.offeredQuantity }),
      };
    }),
  };
}
