import { computed, inject, signal } from '@angular/core';
import type { FolieShopVocabulariesView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { flattenTree, parentOptions } from '../../../data/category-tree';
import { VocabulariesService } from '../../../data/vocabularies.service';

/**
 * **Les catégories et les grilles de tailles**, lues par `load` : 1 appel, et
 * aucun sans `folie_shop_catalogue:read`, le droit de leur route. Sans elles, un
 * écran d'achat garde ce que sa propre lecture nomme. À créer dans un contexte
 * d'injection.
 */
export class CatalogueChoices {
  private readonly api = inject(VocabulariesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly read = signal<FolieShopVocabulariesView | null>(null);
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
  readonly sizeCharts = computed(() => this.read()?.sizeCharts ?? []);
  /** En service, dans l'ordre du menu. */
  readonly categories = computed(() =>
    flattenTree(this.read()?.categories ?? []).map(({ node }) => ({
      id: node.id,
      name: node.name.fr,
    })),
  );
  readonly categoryOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    parentOptions(this.read()?.categories ?? []),
  );

  async load(): Promise<void> {
    if (!this.permissions.can('folie_shop_catalogue:read')) {
      return;
    }
    this.broken.set(false);
    try {
      this.read.set(await this.api.read());
    } catch {
      this.broken.set(true);
    }
  }

  /** `null` : archivée depuis, ou la lecture manque. */
  categoryName(id: string): string | null {
    return this.categories().find((category) => category.id === id)?.name ?? null;
  }
}
