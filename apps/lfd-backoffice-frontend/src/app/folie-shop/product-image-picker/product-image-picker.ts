import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { LibraryMediaView } from '@lfd/pim-contracts';
import {
  type FoldPanelDefaults,
  FoldPanelBodyComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { LibrarySearch } from '../../mediatheque/state/library-search';
import { LibraryChoice } from '../../mediatheque/ui/library-choice/library-choice';

/** Charge d'ouverture : la galerie qui reçoit l'image, nommée dans l'en-tête. */
export interface ProductImagePickerData {
  readonly galleryName: string;
}

/**
 * **Choisir une image de la médiathèque pour une galerie du produit**
 * (`plan-catalogue.md`, § 5.8) — la recherche par étiquette de la
 * médiathèque, en panneau, comme pour l'image d'une opération. Ferme sur
 * l'adresse choisie ; renoncer ne rend rien. Le fonds n'est lu qu'ici, au
 * geste « Ajouter une image » : la fiche n'en paie rien à l'ouverture.
 */
@Component({
  selector: 'app-product-image-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelBodyComponent, FoldPanelHeaderComponent, LibraryChoice],
  providers: [LibrarySearch],
  templateUrl: './product-image-picker.html',
})
export class ProductImagePicker {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);

  readonly data = input.required<ProductImagePickerData>();

  protected pick(image: Pick<LibraryMediaView, 'url'>): void {
    this.ref.close(image.url);
  }
}
