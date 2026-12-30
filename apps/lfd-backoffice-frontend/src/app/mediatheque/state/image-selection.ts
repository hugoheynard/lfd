import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import type { LibraryMediaView } from '@lfd/pim-contracts';

import { MediaFeedStore } from './media-feed';

/**
 * **Les images cochées** dans la grille.
 *
 * 🔴 On n'agit que sur ce qu'on voit : la sélection tombe quand le fil repart
 * (autre filtre, autre tri, relecture), et une image retirée du fonds n'en
 * fait plus partie. Une image cochée sous un filtre oublié recevrait sinon un
 * mot que personne n'a voulu lui poser.
 */
@Injectable()
export class ImageSelection {
  private readonly feed = inject(MediaFeedStore);

  private readonly urls = linkedSignal<number, ReadonlySet<string>>({
    source: this.feed.generation,
    computation: () => new Set(),
  });

  /** Les images cochées, dans l'ordre de la grille et telles qu'elle les tient. */
  readonly images = computed<readonly LibraryMediaView[]>(() =>
    this.feed.items().filter((item) => this.urls().has(item.url)),
  );
  readonly count = computed(() => this.images().length);
  /** Toutes les images AFFICHÉES — la suite du fil n'est pas encore lue. */
  readonly complete = computed(() => this.count() > 0 && this.count() === this.feed.items().length);

  has(url: string): boolean {
    return this.urls().has(url);
  }

  set(url: string, chosen: boolean): void {
    const next = new Set(this.urls());
    if (chosen) {
      next.add(url);
    } else {
      next.delete(url);
    }
    this.urls.set(next);
  }

  /** Coche toutes les images affichées. */
  all(): void {
    this.urls.set(new Set(this.feed.items().map((item) => item.url)));
  }

  clear(): void {
    this.urls.set(new Set());
  }
}
