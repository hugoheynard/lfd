import { describe, expect, it } from 'vitest';

import type { AdminCompany } from '../admin-company';
import { companyGroups } from '../company-tree';

const company = (
  id: string,
  enseigne: string,
  parent: string | null = null,
  raisonSociale = '',
): AdminCompany =>
  ({
    id,
    reference: id,
    enseigne,
    raisonSociale,
    parent: parent === null ? null : { id: parent, enseigne: 'Principal' },
  }) as AdminCompany;

const shape = (matched: readonly AdminCompany[], all = matched) =>
  companyGroups(matched, all).map((group) => [
    group.company.id,
    group.subAccounts.map((site) => site.id),
    group.contextOnly,
  ]);

describe('companyGroups', () => {
  it('ignore accents et casse, lit les nombres, et prend la raison sociale à défaut d’enseigne', () => {
    const list = [
      company('10', 'alpha 10'),
      company('f', 'Fournil'),
      company('e', 'épicerie'),
      company('2', 'Alpha 2'),
      company('d', '', null, 'Duval SAS'),
    ];
    expect(shape(list).map(([id]) => id)).toEqual(['2', '10', 'd', 'e', 'f']);
  });

  it('montre en contexte le principal que le filtre écarte', () => {
    const principal = company('p', 'Principal');
    const site = company('s', 'Site', 'p');
    expect(shape([site], [principal, site])).toEqual([['p', ['s'], true]]);
  });

  it('garde sa ligne à un sous-compte dont le principal est absent de la liste', () => {
    expect(shape([company('s', 'Site', 'ailleurs')])).toEqual([['s', [], false]]);
  });
});
