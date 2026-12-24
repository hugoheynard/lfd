import { afterNextRender, Component, inject, input } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldCheckboxComponent } from 'fold-ng';

import { TermsOfUse, type TermsOfUseTick } from '../terms-of-use';

/** **La case des conditions d'utilisation.** Rien de publié : rien à l'écran. */
@Component({
  selector: 'app-terms-of-use-box',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldCheckboxComponent],
  templateUrl: './terms-of-use-box.html',
})
export class TermsOfUseBox {
  protected readonly terms = inject(TermsOfUse);
  readonly tick = input.required<TermsOfUseTick>();

  constructor() {
    afterNextRender(() => this.terms.need());
  }
}
