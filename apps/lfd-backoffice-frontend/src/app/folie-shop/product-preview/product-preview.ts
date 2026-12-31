import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { FolieShopProductView, FolieShopVocabulariesView } from '@lfd/backoffice-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  type FoldPanelDefaults,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelHeaderComponent,
} from 'fold-ng';

import { priceLabel } from '../data/price-input';
import { previewGallery, previewSizes, productPreview } from '../data/product-preview';

/** Charge d'ouverture : le produit et les vocabulaires que la fiche a déjà lus. */
export interface ProductPreviewData {
  readonly product: FolieShopProductView;
  readonly vocabularies: FolieShopVocabulariesView;
}

/**
 * **L'aperçu d'un produit** tel que la boutique le présentera
 * (`le-catalogue.md`, § 8.0) : nom, prix « à partir de », pastilles des
 * couleurs, galerie de la couleur choisie, tailles, formats, composition,
 * entretien, coupe. Rendu à partir de la vue d'administration déjà chargée :
 * **aucun appel**. Aucun composant de la boutique du café n'est repris (§ 1) ;
 * l'aperçu dit le contenu, pas la mise en page exacte de la vitrine.
 *
 * Un brouillon ou un produit archivé s'aperçoit aussi, et l'aperçu le dit.
 */
@Component({
  selector: 'app-product-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelHeaderComponent,
    MediaWidthPipe,
  ],
  templateUrl: './product-preview.html',
  styleUrl: './product-preview.scss',
})
export class ProductPreview {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  readonly data = input.required<ProductPreviewData>();

  protected readonly preview = computed(() =>
    productPreview(this.data().product, this.data().vocabularies),
  );
  /** La couleur choisie — publique pour que la spec la change ; par défaut, la première. */
  readonly chosen = signal<string | null>(null);
  protected readonly colourId = computed(
    () => this.chosen() ?? this.preview().colours[0]?.id ?? null,
  );
  protected readonly gallery = computed(() => previewGallery(this.data().product, this.colourId()));
  protected readonly sizes = computed(() =>
    previewSizes(this.data().product, this.data().vocabularies, this.colourId()),
  );
  protected readonly price = computed(() => {
    const cents = this.preview().fromPriceCents;
    return cents === null ? null : `À partir de ${priceLabel(cents)}`;
  });
}
