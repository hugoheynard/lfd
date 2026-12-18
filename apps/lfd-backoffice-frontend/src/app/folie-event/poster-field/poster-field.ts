import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { FoldButtonComponent, FoldElementTitleComponent, FoldPanelHostService } from 'fold-ng';

import { PosterPicker, type PosterPickerData } from '../poster-picker/poster-picker';

/** **L'affiche** d'un thème ou d'un événement. Le fonds n'est lu qu'au clic. */
@Component({
  selector: 'app-fe-poster-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldElementTitleComponent],
  templateUrl: './poster-field.html',
  styleUrl: './poster-field.scss',
})
export class PosterField {
  private readonly panels = inject(FoldPanelHostService);

  readonly url = model.required<string | null>();
  readonly readOnly = input(false);

  async choose(): Promise<void> {
    // Empilé : le panneau d'un thème reste dessous, sa saisie avec.
    const picked = await this.panels.open<PosterPickerData, string>(PosterPicker, {
      stack: true,
      data: { currentUrl: this.url() },
    }).closed;
    if (picked !== undefined) {
      this.url.set(picked);
    }
  }
}
