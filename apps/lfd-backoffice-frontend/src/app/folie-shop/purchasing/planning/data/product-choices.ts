import { computed, inject, signal } from '@angular/core';
import type { FolieShopDirectoryProductView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { PurchasingReferencesService } from '../../data/purchasing-references.service';

/**
 * **Les produits à choisir**, lus à la création : 1 appel par 200 produits, sous
 * le seul droit des achats, archivés compris si on les demande. À créer dans un
 * contexte d'injection.
 */
export class ProductChoices {
  private readonly references = inject(PurchasingReferencesService);
  private readonly read = signal<readonly FolieShopDirectoryProductView[] | null>(null);
  private readonly broken = signal(false);

  readonly state = computed<'loading' | 'failed' | 'ready'>(() => {
    if (this.broken()) {
      return 'failed';
    }
    return this.read() === null ? 'loading' : 'ready';
  });
  readonly products = computed(() => this.read() ?? []);

  constructor(private readonly withArchived = false) {
    void this.load();
  }

  async load(): Promise<void> {
    this.broken.set(false);
    try {
      this.read.set(await this.references.products(this.withArchived));
    } catch {
      this.broken.set(true);
    }
  }
}

/**
 * « Mug Noël (Mugs) », « Mug Noël (Mugs), FS-K7M3QT, archivé ». Le code ne se
 * montre que quand deux produits de la liste portent le même nom.
 */
export function productOptions(
  products: readonly FolieShopDirectoryProductView[],
): readonly FoldSelectOption<string>[] {
  const named = ({ name }: FolieShopDirectoryProductView): string => name.fr.trim().toLowerCase();
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const name of products.map(named)) {
    (seen.has(name) ? shared : seen).add(name);
  }
  return products.map((product) => ({
    value: product.id,
    label: [
      `${product.name.fr} (${product.category.name.fr})`,
      ...(shared.has(named(product)) ? [product.code] : []),
      ...(product.archived ? ['archivé'] : []),
    ].join(', '),
  }));
}

/** Des tailles d'où partir, et un produit qui les porte. */
export interface SizeSet {
  readonly key: string;
  readonly label: string;
  readonly sizes: readonly string[];
}

/** Les jeux de tailles des produits d'une catégorie, une fois chacun. */
export function sizeSets(
  products: readonly FolieShopDirectoryProductView[],
  categoryId: string,
): readonly SizeSet[] {
  const sets = new Map<string, SizeSet>();
  for (const { name, category, sizes } of products) {
    const key = sizes.join(', ');
    if (category.id === categoryId && sizes.length > 0 && !sets.has(key)) {
      sets.set(key, { key, label: `${key} (comme ${name.fr})`, sizes });
    }
  }
  return [...sets.values()];
}
