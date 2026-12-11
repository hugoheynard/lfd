import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { ProductionDisplayPayload, ProductionDisplayView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { ProductionSettingsService } from '../production-settings.service';

/**
 * **Le contenu du dossier du jour** (Hugo, 2026-12-11) — l'ordre des produits
 * dans chaque catégorie, et les pages « par tranche horaire ».
 *
 * Chaque case s'enregistre d'un geste, comme le rangement des fiches : seul le
 * champ touché part, et un refus remet la case à l'état servi.
 */
@Component({
  selector: 'app-dossier-content-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './dossier-content-card.html',
})
export class DossierContentCard {
  private readonly api = inject(ProductionSettingsService);

  readonly display = input.required<ProductionDisplayView>();
  readonly canWrite = input.required<boolean>();
  /** Après un enregistrement accepté : le parent relit. */
  readonly saved = output();

  /** Par l'identité de la vue : un refus remet une vue neuve, et la case revient à l'état servi. */
  protected readonly shown = linkedSignal<readonly ProductionDisplayView[]>(() => [this.display()]);
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected setAlphabetical(alphabetical: boolean): Promise<void> {
    return this.save({ dossierLineOrder: alphabetical ? 'alphabetical' : 'quantity' });
  }

  protected setCalendar(dossierCalendar: boolean): Promise<void> {
    return this.save({ dossierCalendar });
  }

  private async save(change: Omit<ProductionDisplayPayload, 'showSubcategories'>): Promise<void> {
    if (!this.canWrite() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      const { showSubcategories } = this.display();
      await this.api.saveDisplay({ showSubcategories, ...change });
      this.saved.emit();
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(error, 'Le contenu du dossier n’a pas pu être enregistré.'),
      );
      this.shown.set([{ ...this.display() }]);
    } finally {
      this.busy.set(false);
    }
  }
}
