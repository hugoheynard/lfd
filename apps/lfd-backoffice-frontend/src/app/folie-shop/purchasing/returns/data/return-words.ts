import type {
  FolieShopSupplierReturnLineKey,
  FolieShopSupplierReturnReason,
  FolieShopSupplierReturnStatus,
  FolieShopSupplierReturnView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

export const RETURN_STATUS_LABELS: Readonly<Record<FolieShopSupplierReturnStatus, string>> = {
  draft: 'Brouillon',
  shipped: 'Expédié, en attente du fournisseur',
  settled: 'Soldé',
  cancelled: 'Brouillon abandonné',
};

export const RETURN_REASON_LABELS: Readonly<Record<FolieShopSupplierReturnReason, string>> = {
  defect: 'Défaut',
  wrong_item: 'Mauvaise taille ou couleur',
  surplus: 'Livré en trop',
};

export const RETURN_REASON_OPTIONS: readonly FoldSelectOption<FolieShopSupplierReturnReason>[] = (
  Object.keys(RETURN_REASON_LABELS) as FolieShopSupplierReturnReason[]
).map((value) => ({ value, label: RETURN_REASON_LABELS[value] }));

export const OUTCOME_LABELS: Readonly<Record<'credited' | 'refused', string>> = {
  credited: 'Avoir reçu',
  refused: 'Refusé',
};

/** Un retour n'a qu'une ligne par article et par adresse. */
export function returnLineKey({ sku, locationId, binId }: FolieShopSupplierReturnLineKey): string {
  return `${locationId}/${binId}/${sku}`;
}

/** Ce que la personne a relu avant d'expédier : le reste peut changer sans lui redemander. */
export function sameDeparture(
  shown: FolieShopSupplierReturnView,
  fresh: FolieShopSupplierReturnView,
): boolean {
  return JSON.stringify(departureOf(shown)) === JSON.stringify(departureOf(fresh));
}

function departureOf({ status, lines }: FolieShopSupplierReturnView): unknown {
  return [status, lines.map((line) => [returnLineKey(line), line.pieces, line.reason])];
}
