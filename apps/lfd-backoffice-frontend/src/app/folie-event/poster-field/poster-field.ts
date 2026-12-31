import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import { FoldButtonComponent, FoldElementTitleComponent, FoldPanelHostService } from 'fold-ng';

import { PosterPicker, type PosterPickerData } from '../poster-picker/poster-picker';

/** Une image de la médiathèque : **l'affiche** d'un thème ou d'un événement, ou le logo d'un partenaire. Le fonds n'est lu qu'au clic. */
@Component({
  selector: 'app-fe-poster-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldElementTitleComponent, MediaWidthPipe],
  templateUrl: './poster-field.html',
  styleUrl: './poster-field.scss',
})
export class PosterField {
  private readonly panels = inject(FoldPanelHostService);

  readonly url = model.required<string | null>();
  readonly readOnly = input(false);
  /** Ce que l'image montre, en un mot : « Affiche », « Logo ». */
  readonly title = input('Affiche');
  readonly none = input('Aucune affiche. Il en faut une pour publier.');
  readonly chooseLabel = input('Choisir une affiche');
  readonly changeLabel = input('Changer l’affiche');
  readonly removeLabel = input('Retirer');
  readonly alt = input('L’affiche choisie');

  async choose(): Promise<void> {
    // Empilé : le panneau d'un thème reste dessous, sa saisie avec.
    const picked = await this.panels.open<PosterPickerData, string>(PosterPicker, {
      stack: true,
      data: { currentUrl: this.url(), title: this.chooseLabel() },
    }).closed;
    if (picked !== undefined) {
      this.url.set(picked);
    }
  }
}
