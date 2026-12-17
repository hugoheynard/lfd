import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FoldPageLayoutComponent } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DossierRecipientsCard } from '../../dossier-recipients-card/dossier-recipients-card';

/**
 * **Plan de production › Envoi** — qui reçoit le dossier du jour par e-mail à
 * chaque arrêt du plan. La carte lit ses destinataires elle-même.
 */
@Component({
  selector: 'app-plan-sending-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DossierRecipientsCard, FoldPageLayoutComponent],
  templateUrl: './plan-sending-page.html',
})
export class PlanSendingPage {
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('production_settings:write'));
}
