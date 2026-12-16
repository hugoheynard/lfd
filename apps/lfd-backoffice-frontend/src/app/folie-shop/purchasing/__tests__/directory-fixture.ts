import type {
  FolieShopDirectoryCategoryView,
  FolieShopDirectoryProductView,
} from '@lfd/backoffice-contracts';

export const MUGS: FolieShopDirectoryCategoryView = { id: 'cat_mugs', name: { fr: 'Mugs' } };

/** Un produit de la catégorie « Mugs », nommé par son identifiant. */
export function directoryProduct(
  id: string,
  sizes: readonly string[] = [],
): FolieShopDirectoryProductView {
  return { id, code: id.toUpperCase(), name: { fr: id }, archived: false, category: MUGS, sizes };
}
