import { computed, inject, signal } from '@angular/core';
import type { FolieShopCurrencyView } from '@lfd/backoffice-contracts';

import { PurchasingReferencesService } from './purchasing-references.service';

/**
 * **Les devises acceptées**, lues à la création : 1 appel. À créer dans un
 * contexte d'injection ; `CurrencyField` la montre.
 */
export class CurrencyList {
  private readonly references = inject(PurchasingReferencesService);
  private readonly read = signal<readonly FolieShopCurrencyView[] | null>(null);
  private readonly broken = signal(false);

  readonly currencies = computed(() => this.read() ?? []);
  readonly state = computed<'loading' | 'failed' | 'ready'>(() => {
    if (this.broken()) {
      return 'failed';
    }
    return this.read() === null ? 'loading' : 'ready';
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.broken.set(false);
    try {
      this.read.set(await this.references.currencies());
    } catch {
      this.broken.set(true);
    }
  }

  /** Les décimales de l'unité mineure ; `null` : devise pas lue, ou pas acceptée. */
  exponentOf(code: string | null): number | null {
    return this.currencies().find((currency) => currency.code === code)?.exponent ?? null;
  }
}
