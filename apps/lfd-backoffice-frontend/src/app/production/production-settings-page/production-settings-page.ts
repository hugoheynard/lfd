import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { ProductionDisplayCard } from '../production-display-card/production-display-card';
import { ProductionTranchesCard } from '../production-tranches-card/production-tranches-card';
import { ResupplySwitchCard } from '../resupply-switch-card/resupply-switch-card';
import { readProductionSettings } from '../plan-settings/production-settings.reading';

/**
 * **Réglages › Production › Fournil** — comment l'atelier travaille : le
 * réassort des boutiques, les tranches horaires, et le rangement des fiches.
 *
 * L'arrêt du plan, le dossier du jour, son envoi, les postes et la simulation
 * sont les onglets de « Plan de production » (Hugo, 2026-12-17).
 */
@Component({
  selector: 'app-production-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ProductionDisplayCard,
    ProductionTranchesCard,
    ResupplySwitchCard,
  ],
  templateUrl: './production-settings-page.html',
  styleUrl: './production-settings-page.scss',
})
export class ProductionSettingsPage {
  protected readonly settings = readProductionSettings();

  protected readonly tranches = computed(() => this.settings.view()?.tranches ?? null);
  /** Un serveur qui ne sert pas encore ce réglage vaut le défaut. */
  protected readonly display = computed(
    () => this.settings.view()?.display ?? { showSubcategories: false },
  );
}
