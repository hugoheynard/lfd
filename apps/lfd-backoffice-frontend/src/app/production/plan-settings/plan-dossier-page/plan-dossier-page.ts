import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { DossierContentCard } from '../../dossier-content-card/dossier-content-card';
import { DossierCopiesCard } from '../../dossier-copies-card/dossier-copies-card';
import { readProductionSettings } from '../production-settings.reading';

/**
 * **Plan de production › Dossier du jour**
 * (`documentation/fournil/dossier-prod-du-jour.md`) — les parties que la maison
 * tire, leurs exemplaires, et l'ordre des produits et des fiches.
 */
@Component({
  selector: 'app-plan-dossier-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    DossierContentCard,
    DossierCopiesCard,
  ],
  templateUrl: './plan-dossier-page.html',
  styleUrl: './plan-dossier-page.scss',
})
export class PlanDossierPage {
  protected readonly settings = readProductionSettings();
  /** Un serveur qui ne sert pas encore ce réglage vaut le défaut. */
  protected readonly display = computed(
    () => this.settings.view()?.display ?? { showSubcategories: false },
  );

  /** Un serveur qui ne les sert pas encore : pas de carte. */
  protected readonly dossierCopies = computed(() => this.settings.view()?.dossierCopies ?? null);
}
