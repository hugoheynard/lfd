import type { OrderLineView, OrderSaleUnit } from '@lfd/contracts';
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
  lines: readonly OrderLineView[],
  notes: readonly AdminDeliveryNoteView[],
): HandedOverNote {
  const note = notes.find((candidate) => candidate.status === 'handed_over') ?? null;
  const onNote = new Map<string, number>();
  for (const line of note?.lines ?? []) {
    onNote.set(line.sku, (onNote.get(line.sku) ?? 0) + line.quantity);
  }
  const articles = new Map<string, HandedOverArticle>();
  for (const line of lines) {
    const known = articles.get(line.sku);
    articles.set(line.sku, {
      sku: line.sku,
      productName: known?.productName ?? line.productName,
      saleUnit: known?.saleUnit ?? line.saleUnit,
      ordered: (known?.ordered ?? 0) + line.quantity,
      handedOver: 0,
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
