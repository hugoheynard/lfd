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

/** Charge d'ouverture : la collection, nommée dans l'en-tête, et sa couverture actuelle. */
export interface CollectionCoverPickerData {
  readonly collectionName: string;
  readonly currentUrl: string | null;
}

/**
 * **Choisir la couverture d'une collection dans la médiathèque**
 * (`plan-catalogue.md`, § 5.11) — la recherche par étiquette, en panneau,
 * comme pour une galerie de produit. Ferme sur l'adresse choisie ; renoncer
 * ne rend rien. Le fonds n'est lu qu'ici, au geste.
 */
@Component({
  selector: 'app-collection-cover-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelBodyComponent, FoldPanelHeaderComponent, LibraryChoice],
  providers: [LibrarySearch],
  templateUrl: './collection-cover-picker.html',
})
export class CollectionCoverPicker {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);

  readonly data = input.required<CollectionCoverPickerData>();

  pick(image: Pick<LibraryMediaView, 'url'>): void {
    this.ref.close(image.url);
  }
}
