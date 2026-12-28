import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { LibraryMediaView } from '@lfd/pim-contracts';
import {
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { LibrarySearch } from '../../mediatheque/state/library-search';
import { LibraryChoice } from '../../mediatheque/ui/library-choice/library-choice';

export interface PosterPickerData {
  readonly currentUrl: string | null;
  readonly title: string;
}

/** **Choisir une affiche ou un logo dans la médiathèque.** Ferme sur l'adresse de l'image ; renoncer ne rend rien. */
@Component({
  selector: 'app-fe-poster-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelBodyComponent, FoldPanelHeaderComponent, LibraryChoice],
  providers: [LibrarySearch],
  templateUrl: './poster-picker.html',
})
export class PosterPicker {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);

  readonly data = input.required<PosterPickerData>();

  pick(image: Pick<LibraryMediaView, 'url'>): void {
    this.ref.close(image.url);
  }
}
