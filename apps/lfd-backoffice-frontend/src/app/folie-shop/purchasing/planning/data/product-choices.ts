import { computed, inject, signal } from '@angular/core';
import type { FolieShopDirectoryProductView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { PurchasingReferencesService } from '../../data/purchasing-references.service';

/**
 * **Les produits à choisir**, lus à la création : 1 appel par 200 produits, sous
 * le seul droit des achats. Un produit archivé n'y est pas. À créer dans un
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
  readonly options = computed<readonly FoldSelectOption<string>[]>(() =>
    this.products().map(({ id, name, category }) => ({
      value: id,
      label: `${name.fr} (${category.name.fr})`,
    })),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.broken.set(false);
    try {
      this.read.set(await this.references.products());
    } catch {
      this.broken.set(true);
    }
  }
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
