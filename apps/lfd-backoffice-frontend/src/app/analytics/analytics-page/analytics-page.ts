import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { provideWorkspaceRail } from '../../shared/workspace-rail/workspace-rail.store';
import { WorkspaceCatalogue } from '../../shared/workspace-rail/workspaces';

/**
 * **L'hôte de l'analytics de La Folie Coffee** : il publie le rail secondaire
 * et rend la vue. Pas de `fold-page-layout` ici : chaque vue porte le sien,
 * comme sous la coquille de Finance.
 */
@Component({
  selector: 'app-analytics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  templateUrl: './analytics-page.html',
})
export class AnalyticsPage {
  private readonly catalogue = inject(WorkspaceCatalogue);

  constructor() {
    provideWorkspaceRail(this.catalogue.rail('analytics'));
  }
}
