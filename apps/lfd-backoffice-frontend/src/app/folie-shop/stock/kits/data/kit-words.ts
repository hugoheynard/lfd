import type {
  FolieShopArticleLabelView,
  FolieShopKitComponentView,
  FolieShopKitMode,
  FolieShopKitOperation,
} from '@lfd/backoffice-contracts';

import { articleName } from '../../data/article-name';

/** Les deux façons de tenir un kit. « Kit virtuel » est le mot des refus du serveur. */
export const KIT_MODE_LABELS: Readonly<Record<FolieShopKitMode, string>> = {
  assembled: 'Assemblé à l’avance',
  virtual: 'Monté à la vente (kit virtuel)',
};

export const KIT_MODE_EXPLANATIONS: Readonly<Record<FolieShopKitMode, string>> = {
  assembled:
    'On prépare les kits à l’entrepôt, puis on les range. Ils ont leur propre stock, et leurs composants sortent du stock ce jour-là.',
  virtual:
    'Rien n’est préparé d’avance. On peut en vendre tant qu’il reste assez de chaque composant, et ce sont les composants qui sortent du stock à la vente.',
};

export const KIT_OPERATION_LABELS: Readonly<Record<FolieShopKitOperation, string>> = {
  assemble: 'Assemblage',
  disassemble: 'Désassemblage',
};

/** « 3 kits », « 1 kit », « aucun kit ». */
export function kitsLabel(kits: number): string {
  return kits === 0 ? 'aucun kit' : `${String(kits)} ${kits > 1 ? 'kits' : 'kit'}`;
}

/** Le nom du kit ; sa référence quand le catalogue ne le connaît pas. */
export function kitName({
  kitSku,
  article,
}: {
  readonly kitSku: string;
  readonly article: FolieShopArticleLabelView | null;
}): string {
  return article === null ? kitSku : articleName(article);
}

/** « 2 × Mug Folie ; 1 × T-shirt, M » ; une référence que le catalogue ignore se lit telle quelle. */
export function componentsLabel(components: readonly FolieShopKitComponentView[]): string {
  return components
    .map(
      ({ sku, article, quantity }) =>
        `${String(quantity)} × ${article === null ? sku : articleName(article)}`,
    )
    .join(' ; ');
}
