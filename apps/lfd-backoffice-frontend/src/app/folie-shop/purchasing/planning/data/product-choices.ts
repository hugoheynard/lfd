import { computed, inject, signal } from '@angular/core';
import type { FolieShopProductSummaryView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { ProductsService } from '../../../data/products.service';

/**
 * **Les produits du catalogue à choisir**, lus à la création : 3 appels, un par
 * statut, et aucun sans `folie_shop_catalogue:read`, le droit de leur route.
 * À créer dans un contexte d'injection.
 */
export class ProductChoices {
  private readonly api = inject(ProductsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly read = signal<readonly FolieShopProductSummaryView[] | null>(null);
  private readonly broken = signal(false);

  readonly state = computed<'forbidden' | 'loading' | 'failed' | 'ready'>(() => {
    if (!this.permissions.can('folie_shop_catalogue:read')) {
      return 'forbidden';
    }
    if (this.broken()) {
      return 'failed';
    }
    return this.read() === null ? 'loading' : 'ready';
  });
  /** Ce qui peut entrer dans un assortiment : un produit archivé, non. */
  readonly sellable = computed(() =>
    this.optionsOf((this.read() ?? []).filter(({ status }) => status !== 'archived')),
  );
  /** Ce qui peut servir de référence : un produit archivé a vendu l'an dernier. */
  readonly all = computed(() => this.optionsOf(this.read() ?? []));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.permissions.can('folie_shop_catalogue:read')) {
      return;
    }
    this.broken.set(false);
    try {
      const lists = await Promise.all([
        this.api.list('published', null),
        this.api.list('draft', null),
        this.api.list('archived', null),
      ]);
      this.read.set(lists.flat());
    } catch {
      this.broken.set(true);
    }
  }

  private optionsOf(
    products: readonly FolieShopProductSummaryView[],
  ): readonly FoldSelectOption<string>[] {
    return products
      .map(({ id, code, name, status }) => ({
        value: id,
        label: `${name.fr} (${code})${status === 'archived' ? ', archivé' : ''}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }
}
