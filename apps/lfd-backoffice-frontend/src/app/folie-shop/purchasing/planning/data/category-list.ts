import { computed, inject, signal } from '@angular/core';
import type { FoldSelectOption } from 'fold-ng';

import { PurchasingReferencesService } from '../../data/purchasing-references.service';

interface Category {
  readonly id: string;
  readonly name: string;
}

/**
 * **Les catégories où un budget, une courbe ou une couverture se pose**, par
 * nom, lues par `load` : 1 appel, sous le seul droit des achats. À créer dans
 * un contexte d'injection ; `CategoryField` les montre.
 */
export class CategoryList {
  private readonly references = inject(PurchasingReferencesService);
  private readonly read = signal<readonly Category[] | null>(null);
  private readonly broken = signal(false);

  readonly state = computed<'loading' | 'failed' | 'ready'>(() => {
    if (this.broken()) {
      return 'failed';
    }
    return this.read() === null ? 'loading' : 'ready';
  });
  /** Ni archivées ni supprimées. */
  readonly categories = computed(() => this.read() ?? []);
  readonly options = computed<readonly FoldSelectOption<string>[]>(() =>
    this.categories().map(({ id, name }) => ({ value: id, label: name })),
  );

  async load(): Promise<void> {
    this.broken.set(false);
    try {
      const categories = await this.references.categories();
      this.read.set(categories.map(({ id, name }) => ({ id, name: name.fr })));
    } catch {
      this.broken.set(true);
    }
  }
}
