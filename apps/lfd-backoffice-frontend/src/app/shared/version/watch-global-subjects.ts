import { inject } from '@angular/core';
import type {
  EVERY_STAFF as EveryStaff,
  GlobalVersionSubject,
  VersionReaders,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { VersionWatcher } from './version-watcher';

/**
 * La valeur de `EVERY_STAFF`, recopiée sous son type : importer la valeur du
 * baril `@lfd/contracts` ferait entrer zod dans le paquet initial du
 * back-office. Le type importé garde les deux alignés à la compilation.
 */
const EVERY_STAFF: typeof EveryStaff = 'every-staff';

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
