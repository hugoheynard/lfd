import { inject } from '@angular/core';
import { EVERY_STAFF, type GlobalVersionSubject, type VersionReaders } from '@lfd/contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { VersionWatcher } from './version-watcher';

/**
 * Les droits qui ouvrent chaque sujet global (`le-cache-du-back-office.md`,
 * § 2.3) — l'un suffit, comme au serveur : un écran ne demande pas un numéro
 * que le serveur ne lui rendrait pas. `pim` s'ouvre à qui lit une part du
 * référentiel (`le-cache-du-back-office.md`, § 5.3).
 */
const SUBJECT_PERMISSIONS: Readonly<Record<GlobalVersionSubject, VersionReaders>> = {
  companies: ['b2b_companies:read'],
  'orders-all': ['b2b_orders:read'],
  'catalog-admin': ['lfc_catalog:read'],
  pim: ['pim_catalog:read', 'pim_tax:read', 'pim_settings:read', 'allergen_matrix:read'],
  'staff-notifications': EVERY_STAFF,
};

/**
 * Branche un écran sur des sujets globaux, filtrés par les droits du poste
 * et relus à chaque tour (les droits arrivent après le premier rendu).
 *
 * ⚠️ Dans un contexte d'injection : l'arrêt suit l'écran.
 */
export function watchGlobalSubjects(
  subjects: readonly GlobalVersionSubject[],
  reload: () => Promise<void>,
  held?: (subject: GlobalVersionSubject) => number | null,
): void {
  const permissions = inject(PermissionsStore);
  inject(VersionWatcher).watch({
    subjects: () =>
      subjects.filter((subject) => {
        const readers = SUBJECT_PERMISSIONS[subject];
        return readers === EVERY_STAFF || readers.some((permission) => permissions.can(permission));
      }),
    reload,
    ...(held === undefined ? {} : { held }),
  });
}
