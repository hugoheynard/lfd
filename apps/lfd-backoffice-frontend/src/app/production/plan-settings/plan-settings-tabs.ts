import { inject } from '@angular/core';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { FoldViewNavItem } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';

/** Un onglet du Plan de production, et le droit de sa route. */
export interface PlanSettingsTab extends FoldViewNavItem {
  readonly link: string;
  readonly needs: StaffPermission;
}

const ROOT = '/reglages/production/plan';

/**
 * Les onglets du Plan de production (Hugo, 2026-12-17). Chacun est une ROUTE :
 * un lien se partage, et les postes gardent leur droit à part. Les segments ne
 * s'emboîtent pas : `fold-view-nav` allume un lien par préfixe.
 */
export const PLAN_SETTINGS_TABS: readonly PlanSettingsTab[] = [
  {
    key: 'close',
    label: 'Arrêt du plan',
    icon: 'clock',
    link: `${ROOT}/arret`,
    needs: 'production_settings:read',
  },
  {
    key: 'dossier',
    label: 'Dossier du jour',
    icon: 'folder',
    link: `${ROOT}/dossier`,
    needs: 'production_settings:read',
  },
  {
    key: 'sending',
    label: 'Envoi',
    icon: 'mail',
    link: `${ROOT}/envoi`,
    needs: 'production_settings:read',
  },
  {
    key: 'workstations',
    label: 'Postes du fournil',
    icon: 'production',
    link: `${ROOT}/postes`,
    needs: 'production_workstations:read',
  },
  {
    key: 'simulation',
    label: 'Simulation du dossier',
    icon: 'play',
    link: `${ROOT}/simulation`,
    needs: 'production_workstations:read',
  },
];

/** `/reglages/production/plan` mène au premier onglet que ces droits ouvrent. */
export function firstPlanSettingsTab(): string {
  const permissions = inject(PermissionsStore);
  const open = PLAN_SETTINGS_TABS.find((tab) => permissions.can(tab.needs));
  return open?.link ?? `${ROOT}/arret`;
}
