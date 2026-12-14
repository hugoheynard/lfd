import type { FolieShopListedStatus } from '@lfd/backoffice-contracts';
import type { FoldTabItem } from 'fold-ng';

/**
 * Les deux onglets d'une liste du référentiel : en service, ou archivés. Les
 * éléments supprimés ne se listent nulle part (plan-catalogue.md, § 5.7).
 */
export function statusTabs(archivedLabel: string): readonly FoldTabItem<FolieShopListedStatus>[] {
  return [
    { key: 'active', label: 'En service' },
    { key: 'archived', label: archivedLabel },
  ];
}

/** Le paramètre de requête de la liste d'un onglet. */
export function statusParams(status: FolieShopListedStatus): { readonly status: string } {
  return { status };
}
