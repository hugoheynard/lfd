import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';

import { recapTotalsOf } from './recap-filters';
import { cycleKey, NO_CYCLE } from './recap-wording';

/** Un choix de la sélection rapide : tout, rien, sans lot, ou un lot par son code. */
export type QuickPick = string;
export const PICK_ALL = 'all';
export const PICK_NONE = 'none';

export interface QuickPickOption {
  readonly value: QuickPick;
  readonly label: string;
}

/** Seules les pièces au PDF rangé se cochent : le zip refuserait les autres. */
export function selectableRows(
  rows: readonly InvoiceRecapRowView[],
): readonly InvoiceRecapRowView[] {
  return rows.filter((row) => row.documentAvailable);
}

/** Les lots des pièces, dans l'ordre d'apparition. */
export function lotsOf(rows: readonly InvoiceRecapRowView[]): readonly string[] {
  return [...new Set(rows.map(cycleKey))].filter((code) => code !== NO_CYCLE);
}

/** Ce que le menu propose pour les pièces affichées : un lot absent ne s'y trouve pas. */
export function quickPicksOf(rows: readonly InvoiceRecapRowView[]): readonly QuickPickOption[] {
  const pool = selectableRows(rows);
  return [
    { value: PICK_ALL, label: 'Toutes les factures affichées' },
    ...(pool.some((row) => row.cycle === null)
      ? [{ value: NO_CYCLE, label: 'Sans lot de prélèvement' }]
      : []),
    ...lotsOf(pool).map((code) => ({ value: code, label: `Lot ${code}` })),
    { value: PICK_NONE, label: 'Aucune' },
  ];
}

/** Les pièces qu'un choix coche ; il remplace la sélection, il ne s'y ajoute pas. */
export function pickedIds(
  rows: readonly InvoiceRecapRowView[],
  pick: QuickPick,
): ReadonlySet<string> {
  if (pick === PICK_NONE) return new Set();
  const pool = selectableRows(rows);
  const picked = pick === PICK_ALL ? pool : pool.filter((row) => cycleKey(row) === pick);
  return new Set(picked.map((row) => row.invoiceId));
}

/** Combien de pièces cochées, et leur net : un avoir coché se retranche. */
export function selectionTotals(
  rows: readonly InvoiceRecapRowView[],
  selected: ReadonlySet<string>,
): { readonly count: number; readonly netTtcCents: number } {
  return recapTotalsOf(rows.filter((row) => selected.has(row.invoiceId)));
}
