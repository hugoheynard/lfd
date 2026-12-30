import { Injectable, inject, signal } from '@angular/core';
import type { LibraryMediaView } from '@lfd/pim-contracts';

import { NotifyService } from '../../notify.service';

import { MediaImagesApi } from '../data/media-images-api';
import { tagsOnly } from '../rules/details-payload';
import { imagesLabel } from '../rules/media-wording';
import { ImageSelection } from '../state/image-selection';
import { MediaFeedStore } from '../state/media-feed';
import { TagPaletteStore } from '../state/tag-palette';

/** Où en est un lot : `done` images traitées sur `total`. */
export interface BatchProgress {
  readonly done: number;
  readonly total: number;
}

/**
 * **Poser des mots sur toutes les images cochées.**
 *
 * Les mots s'AJOUTENT, jamais ne remplacent. Une image à la fois, par le même
 * `PUT /media` que la tuile ; un refus n'arrête pas les autres. L'image
 * traitée se décoche, l'image refusée reste cochée : « Poser » rejoue
 * exactement ce qui manque.
 */
@Injectable()
export class BatchTagging {
  private readonly api = inject(MediaImagesApi);
  private readonly feed = inject(MediaFeedStore);
  private readonly palette = inject(TagPaletteStore);
  private readonly selection = inject(ImageSelection);
  private readonly notify = inject(NotifyService);

  /** `null` : aucun lot en cours. */
  readonly progress = signal<BatchProgress | null>(null);

  /** Rend `true` quand toutes les images portent les mots. */
  async apply(tags: readonly string[]): Promise<boolean> {
    const images = this.selection.images();
    if (this.progress() !== null || tags.length === 0 || images.length === 0) {
      return false;
    }
    const refusals: unknown[] = [];
    for (const [done, image] of images.entries()) {
      this.progress.set({ done, total: images.length });
      try {
        await this.addTo(image, tags);
        this.selection.set(image.url, false);
      } catch (caught) {
        refusals.push(caught);
      }
    }
    // Le vocabulaire se relit UNE fois, à la fin : il compte tout le fonds.
    await this.palette.refresh();
    this.progress.set(null);
    this.report(tags, images.length, refusals);
    return refusals.length === 0;
  }

  /**
   * Relue dans le fil au moment d'écrire : l'écriture est un remplacement, et
   * un mot posé à la main pendant le lot serait effacé.
   */
  private async addTo(chosen: LibraryMediaView, tags: readonly string[]): Promise<void> {
    const image = this.feed.items().find((item) => item.url === chosen.url) ?? chosen;
    const missing = tags.filter((tag) => !image.tags.includes(tag));
    if (missing.length === 0) {
      return;
    }
    const written = [...image.tags, ...missing];
    await this.api.describe(tagsOnly(image, written));
    this.feed.replace({ ...image, tags: written });
  }

  private report(tags: readonly string[], total: number, refusals: readonly unknown[]): void {
    const words = tags.map((tag) => `« ${tag} »`).join(', ');
    const written = total - refusals.length;
    if (written > 0) {
      this.notify.success(`${words} : posé sur ${imagesLabel(written)}`);
    }
    if (refusals.length > 0) {
      // La raison du serveur, puis combien d'images restent à reprendre.
      this.notify.refused(refusals[0], "Les mots-clés n'ont pas pu être posés.");
      this.notify.info(`Restées cochées, à reprendre : ${imagesLabel(refusals.length)}`);
    }
  }
}
