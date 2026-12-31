import {
  type CdkDragDrop,
  CdkDrag,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import {
  ReorderHandle,
  type ReorderStep,
} from '../../production/workstations-page/reorder-handle/reorder-handle';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';
import {
  ProductImagePicker,
  type ProductImagePickerData,
} from '../product-image-picker/product-image-picker';

/** Au doigt, un appui long saisit l'image : un glissé court fait défiler la page. */
const DRAG_START_DELAY = { touch: 250, mouse: 0 } as const;

/** L'ordre après avoir déplacé l'image `from` en `to` ; `null` si le geste ne déplace rien. */
export function movedImages(
  images: readonly string[],
  from: number,
  to: number,
): readonly string[] | null {
  const moved = images[from];
  if (moved === undefined || from === to || to < 0 || to >= images.length) {
    return null;
  }
  const next = images.filter((_, index) => index !== from);
  next.splice(to, 0, moved);
  return next;
}

/**
 * **Une galerie du produit** (`le-catalogue.md`, § 5.8) — la générale, ou
 * celle d'une couleur, dont la première image sert de vignette dans les
 * listes. Les images viennent de la médiathèque (`ProductImagePicker`, lue au
 * geste seulement) ; l'ordre se règle en glissant une image, ou au clavier
 * par la poignée (flèches haut et bas). Chaque geste enregistre la galerie
 * entière, dans l'ordre : le domaine refuse un doublon, et sur un produit en
 * ligne la dernière image d'une couleur en vente.
 */
@Component({
  selector: 'app-product-gallery-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    CdkDropList,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    ReorderHandle,
    MediaWidthPipe,
  ],
  templateUrl: './product-gallery-card.html',
  styleUrl: './product-gallery-card.scss',
})
export class ProductGalleryCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);

  readonly productId = input.required<string>();
  /** `null` : la galerie générale. */
  readonly colourId = input<string | null>(null);
  /** « Générale », « Noir » : le nom de la galerie. */
  readonly name = input.required<string>();
  readonly images = input.required<readonly string[]>();
  readonly editable = input(false);

  readonly changed = output();

  protected readonly busy = signal(false);
  protected readonly dragDelay = DRAG_START_DELAY;
  protected readonly announcement = signal('');

  protected imageName(index: number): string {
    return `image ${String(index + 1)} de « ${this.name()} »`;
  }

  protected add(): void {
    void this.panels
      .open<ProductImagePickerData, string>(ProductImagePicker, {
        data: { galleryName: this.name() },
      })
      .closed.then((url) => {
        if (url === undefined) {
          return;
        }
        if (this.images().includes(url)) {
          this.notify.success('Cette image est déjà dans la galerie.');
          return;
        }
        void this.save([...this.images(), url], 'Image ajoutée.');
      });
  }

  async remove(index: number): Promise<void> {
    await this.save(
      this.images().filter((_, i) => i !== index),
      'Image retirée.',
    );
  }

  move(index: number, step: ReorderStep): Promise<void> {
    return this.moveTo(index, index + step);
  }

  protected dropped(event: CdkDragDrop<unknown>): Promise<void> {
    return this.moveTo(event.previousIndex, event.currentIndex);
  }

  private async moveTo(from: number, to: number): Promise<void> {
    const next = movedImages(this.images(), from, to);
    if (next === null || this.busy()) {
      return;
    }
    this.announcement.set(`Image déplacée en place ${String(to + 1)} sur ${String(next.length)}.`);
    await this.save(next, 'Ordre enregistré.');
  }

  private save(images: readonly string[], success: string): Promise<void> {
    const colourId = this.colourId();
    return playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success,
      fallback: 'La galerie n’a pas pu être enregistrée.',
      gesture: () =>
        colourId === null
          ? this.api.setGallery(this.productId(), images)
          : this.api.setColourImages(this.productId(), colourId, images),
      done: () => this.changed.emit(),
    });
  }
}
