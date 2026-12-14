import type { FolieShopProductStatus } from '@lfd/backoffice-contracts';
import type { FoldTabItem } from 'fold-ng';

/** Les onglets de la liste des produits ; un produit supprimé ne se liste nulle part (§ 5.7). */
export const PRODUCT_STATUS_TABS: readonly FoldTabItem<FolieShopProductStatus>[] = [
  { key: 'draft', label: 'Brouillons' },
  { key: 'published', label: 'En ligne' },
  { key: 'archived', label: 'Archivés' },
];

/**
 * Des formats saisis d'une traite, séparés par des virgules (« 30 cl, 45 cl »),
 * dans l'ordre de la saisie ; les vides sont écartés.
 */
export function formatLabelsOf(raw: string): string[] {
  return raw
    .split(',')
    .map((label) => label.trim())
    .filter((label) => label !== '');
}
