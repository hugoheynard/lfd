import { companyDisplayName } from '@lfd/contracts';

import type { AdminCompany } from './admin-company';

/**
 * Un client de la table : un compte, et ses sous-comptes rangés dessous. C'est
 * l'unité de la pagination — un groupe n'est jamais coupé entre deux pages.
 */
export interface CompanyGroup {
  readonly company: AdminCompany;
  readonly subAccounts: readonly AdminCompany[];
  /**
   * Le principal ne répond pas lui-même au filtre : il n'est là que pour situer
   * les sous-comptes qui y répondent, et ne se compte pas.
   */
  readonly contextOnly: boolean;
}

/** « Épicerie » se range avec « epicerie », et « Alpha 2 » avant « Alpha 10 ». */
const BY_NAME = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** L'ordre de la table : l'enseigne, à défaut la raison sociale ; la référence départage. */
export function byDisplayName(a: AdminCompany, b: AdminCompany): number {
  return (
    BY_NAME.compare(companyDisplayName(a).trim(), companyDisplayName(b).trim()) ||
    BY_NAME.compare(a.reference, b.reference)
  );
}

/**
 * Range les comptes retenus par client, dans l'ordre alphabétique, les
 * sous-comptes sous leur principal.
 *
 * Un sous-compte dont le principal n'est pas dans la liste garde sa propre
 * ligne : le ranger sous un absent le ferait disparaître.
 *
 * @param matched les comptes que le filtre et la recherche ont retenus.
 * @param all la liste entière, où se trouve un principal que le filtre écarte.
 */
export function companyGroups(
  matched: readonly AdminCompany[],
  all: readonly AdminCompany[],
): readonly CompanyGroup[] {
  const known = new Map(all.map((company) => [company.id, company]));
  const kept = new Set(matched.map((company) => company.id));
  const principals = new Map<string, AdminCompany>();
  const subAccounts = new Map<string, AdminCompany[]>();

  for (const company of matched) {
    const principal = company.parent === null ? undefined : known.get(company.parent.id);
    if (principal === undefined) {
      principals.set(company.id, company);
      continue;
    }
    principals.set(principal.id, principal);
    subAccounts.set(principal.id, [...(subAccounts.get(principal.id) ?? []), company]);
  }

  return [...principals.values()].sort(byDisplayName).map((company) => ({
    company,
    subAccounts: (subAccounts.get(company.id) ?? []).sort(byDisplayName),
    contextOnly: !kept.has(company.id),
  }));
}

/** Une liste à plat, dans le même ordre : chaque compte est son propre groupe. */
export function flatGroups(matched: readonly AdminCompany[]): readonly CompanyGroup[] {
  return [...matched]
    .sort(byDisplayName)
    .map((company) => ({ company, subAccounts: [], contextOnly: false }));
}
