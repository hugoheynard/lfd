import type {
  FolieShopArticleLabelView,
  FolieShopBinHoldingView,
  FolieShopStockBinView,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';

/** Les mots de l'écran pour chaque sorte d'emplacement. */
export const LOCATION_KIND_LABELS: Readonly<Record<FolieShopStockLocationKind, string>> = {
  warehouse: 'Entrepôt',
  shop: 'Boutique',
  online: 'Boutique en ligne',
  quarantine: 'Quarantaine (ne se vend pas)',
  transit: 'En transit',
};

/**
 * À qui sont les adresses d'un emplacement : les siennes, sauf l'en-ligne, qui
 * range sur celles de son entrepôt (`plan-stock.md`, § 5.2). `null` si
 * l'entrepôt hôte n'est pas parmi `all`.
 */
export function shelfOwner(
  location: FolieShopStockLocationView,
  all: readonly FolieShopStockLocationView[],
): FolieShopStockLocationView | null {
  return location.kind === 'online'
    ? (all.find((candidate) => candidate.id === location.hostedInId) ?? null)
    : location;
}

/** Les adresses en service où cet emplacement range ses pièces, par code. */
export function activeBins(
  location: FolieShopStockLocationView,
  all: readonly FolieShopStockLocationView[],
): readonly FolieShopStockBinView[] {
  return (shelfOwner(location, all)?.bins ?? []).filter((bin) => bin.status === 'active');
}

/** Une adresse à choisir ou à scanner. */
export type BinChoice = Pick<FolieShopStockBinView, 'id' | 'code'>;

/** L'adresse que ce code désigne ; les codes d'adresse sont écrits en majuscules. */
export function binByCode(bins: readonly BinChoice[], code: string): BinChoice | null {
  return bins.find((bin) => bin.code === code.trim().toUpperCase()) ?? null;
}

/**
 * Ceux dont les pièces peuvent dormir sur les mêmes étagères que cet
 * emplacement : le propriétaire des adresses, et l'en-ligne qu'il héberge. La
 * quarantaine a ses adresses à elle, elle n'en partage aucune.
 */
export function shelfSharers(
  location: FolieShopStockLocationView,
  all: readonly FolieShopStockLocationView[],
): readonly FolieShopStockLocationView[] {
  const owner = shelfOwner(location, all);
  if (owner === null) {
    return [location];
  }
  return [
    owner,
    ...all.filter((candidate) => candidate.kind === 'online' && candidate.hostedInId === owner.id),
  ];
}

/** Des pièces d'un article sur une étagère, et à qui elles sont. */
export interface ShelfRow {
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly quantity: number;
  readonly article?: FolieShopArticleLabelView | null | undefined;
}

/** Ce qu'une adresse porte : une ligne par article **et** par emplacement qui le tient. */
export function shelfContent(
  stock: readonly FolieShopStockWithBinsView[],
  binId: string,
): readonly ShelfRow[] {
  return stock
    .flatMap(({ sku, article, locationId, locationName, bins }) =>
      bins
        .filter((bin) => bin.binId === binId)
        .map(({ quantity }) => ({ sku, article, locationId, locationName, quantity })),
    )
    .sort(
      (a, b) =>
        a.sku.localeCompare(b.sku, 'fr') || a.locationName.localeCompare(b.locationName, 'fr'),
    );
}

/** Un physique ou un réservé ; un kit virtuel n'en a pas, et un zéro le ferait croire épuisé. */
export function heldLabel(
  { computed }: FolieShopStockWithBinsView,
  pieces: number,
): string | number {
  return computed ? '—' : pieces;
}

/** Où sont les pièces ; pour un kit virtuel, d'où vient son disponible. */
export function whereLabel({ computed, bins }: FolieShopStockWithBinsView): string {
  return computed ? 'Calculé d’après ses composants' : binsLabel(bins);
}

/** « A-03-2 (12), GENERAL (3) » ; un tiret si rien n'est posé. */
export function binsLabel(bins: readonly FolieShopBinHoldingView[]): string {
  return bins.length === 0
    ? '—'
    : bins.map(({ binCode, quantity }) => `${binCode} (${String(quantity)})`).join(', ');
}
