import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FoldViewNavComponent } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import { PLAN_SETTINGS_TABS } from '../plan-settings-tabs';

/**
 * **Réglages › Production › Plan de production** — la bande d'onglets au-dessus
 * de ses pages : elle reste quand on change d'onglet. Sur écran étroit, elle se
 * réduit aux icônes ; l'onglet ouvert garde son nom.
 */
@Component({
  selector: 'app-plan-settings-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldViewNavComponent, RouterOutlet],
  templateUrl: './plan-settings-shell.html',
})
export class PlanSettingsShell {
  private readonly permissions = inject(PermissionsStore);

  protected readonly narrow = narrowViewport();
  protected readonly tabs = computed(() =>
    PLAN_SETTINGS_TABS.filter((tab) => this.permissions.can(tab.needs)),
  );
}
