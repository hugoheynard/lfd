import type {
  FolieShopPackingListCorrection,
  FolieShopPackingListReductionView,
  FolieShopPackingListRowView,
} from '@lfd/backoffice-contracts';

/** Ce qu'on saisit pour corriger une ligne ; vide : ce que le fichier dit. */
export interface RowDraft {
  readonly discarded: boolean;
  readonly sku: string;
  readonly pieces: number | null;
  readonly carton: string;
}

export const EMPTY_ROW_DRAFT: RowDraft = { discarded: false, sku: '', pieces: null, carton: '' };

/**
 * Les corrections à envoyer, par numéro de ligne : une ligne remise à vide
 * n'en est plus une. L'ordre est stable, pour que deux saisies égales donnent
 * la même demande.
 */
export function correctionsOf(
  drafts: ReadonlyMap<number, RowDraft>,
): readonly FolieShopPackingListCorrection[] {
  return [...drafts]
    .sort(([a], [b]) => a - b)
    .map(([line, { discarded, sku, pieces, carton }]) => ({
      line,
      discarded,
      sku: sku.trim().toUpperCase() || null,
      pieces,
      carton: carton.trim() || null,
    }))
    .filter(
      ({ discarded, sku, pieces, carton }) =>
        discarded || sku !== null || pieces !== null || carton !== null,
    );
}

/** Ce qu'il faut regarder d'abord : les lignes en problème, et celles qu'on a corrigées. */
export function rowsToReview(
  rows: readonly FolieShopPackingListRowView[],
  drafts: ReadonlyMap<number, RowDraft>,
): readonly FolieShopPackingListRowView[] {
  return rows.filter((row) => row.outcome !== 'matched' || drafts.has(row.line));
}

/** Les articles de commande que l'aperçu montre partir du conteneur : ce que la confirmation dit avoir vu. */
export function removedItems(
  reductions: readonly FolieShopPackingListReductionView[],
): readonly string[] {
  return reductions.filter(({ after }) => after === 0).map(({ orderItemId }) => orderItemId);
}
