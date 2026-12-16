import { computed, inject, signal } from '@angular/core';
import type { FolieShopListedStatus, FolieShopSeasonSummaryView } from '@lfd/backoffice-contracts';

import { SeasonsService } from './seasons.service';

/**
 * **Les saisons à choisir**, lues à la création : 1 appel par statut demandé.
 * À créer dans un contexte d'injection ; `SeasonField` les montre.
 */
export class SeasonList {
  private readonly api = inject(SeasonsService);
  private readonly statuses: readonly FolieShopListedStatus[];
  private readonly read = signal<readonly FolieShopSeasonSummaryView[] | null>(null);
  private readonly broken = signal(false);

  readonly seasons = computed(() => this.read() ?? []);
  readonly state = computed<'loading' | 'failed' | 'ready'>(() => {
    if (this.broken()) {
      return 'failed';
    }
    return this.read() === null ? 'loading' : 'ready';
  });

  constructor(statuses: readonly FolieShopListedStatus[] = ['active']) {
    this.statuses = statuses;
    void this.load();
  }

  async load(): Promise<void> {
    this.broken.set(false);
    try {
      const lists = await Promise.all(this.statuses.map((status) => this.api.list(status)));
      this.read.set(lists.flat());
    } catch {
      this.broken.set(true);
    }
  }
}
