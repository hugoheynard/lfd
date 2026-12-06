import type { ClientOrderingFactsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { clientFacts } from './ordering-client-words';

/** L'encadré « Ce qui vaut pour ce client » : chaque fait que le serveur rend, en mots. */

const COMPANY: ClientOrderingFactsView = {
  client: {
    kind: 'company',
    audience: 'b2b',
    ordersOpen: true,
    canOrder: true,
    firstServiceDay: null,
    publicPayer: false,
  },
  companyStatus: 'active',
  accountSettlement: 'granted',
  inHouse: false,
  siteMenu: 'none',
};

const PARTICULAR: ClientOrderingFactsView = {
  client: { ...COMPANY.client, kind: 'particular', audience: 'b2c' },
  companyStatus: null,
  accountSettlement: null,
  inHouse: false,
  siteMenu: null,
};

const textOf = (view: ClientOrderingFactsView, key: string): string | undefined =>
  clientFacts(view).find((fact) => fact.key === key)?.text;

describe('clientFacts', () => {
  it('dit la clientèle : pro, particulier, et pourquoi une société est servie en particulier', () => {
    expect(textOf(COMPANY, 'audience')).toBe('Pro.');
    expect(textOf(PARTICULAR, 'audience')).toBe('Particulier.');
    const closed = {
      ...COMPANY,
      companyStatus: 'terminated',
      client: { ...COMPANY.client, audience: 'b2c' },
    } as const;
    expect(textOf(closed, 'audience')).toBe(
      'Particulier : une société close est servie en particulier.',
    );
    const counter = { ...closed, companyStatus: 'counter_opened' } as const;
    expect(textOf(counter, 'audience')).toBe(
      'Particulier : une société ouverte au comptoir est servie en particulier.',
    );
  });

  it('dit l’ouverture pour lui : ouverte, exemption, fermée, premier jour', () => {
    expect(textOf(COMPANY, 'opening')).toBe('La boutique est ouverte à sa clientèle (①).');
    const exempt = { ...COMPANY, client: { ...COMPANY.client, ordersOpen: false } };
    expect(textOf(exempt, 'opening')).toBe(
      'La boutique est fermée à sa clientèle, mais une exemption le couvre (③).',
    );
    const closed = {
      ...COMPANY,
      client: { ...COMPANY.client, ordersOpen: false, canOrder: false },
    };
    expect(textOf(closed, 'opening')).toContain('ne lui est pas ouverte (①)');
    const later = { ...COMPANY, client: { ...COMPANY.client, firstServiceDay: '2026-12-03' } };
    expect(textOf(later, 'opening')).toContain(
      'Pas de retrait ni de livraison avant le jeudi 3 décembre (②).',
    );
  });

  it('dit le règlement au compte : accordé, bloqué, jamais accordé ; rien pour un particulier', () => {
    expect(textOf(COMPANY, 'settlement')).toBe('Accordé.');
    expect(textOf({ ...COMPANY, accountSettlement: 'blocked' }, 'settlement')).toBe('Bloqué.');
    expect(textOf({ ...COMPANY, accountSettlement: 'none' }, 'settlement')).toBe('Jamais accordé.');
    expect(textOf(PARTICULAR, 'settlement')).toBeUndefined();
  });

  it('dit le payeur public et la maison, seulement quand ils valent', () => {
    expect(textOf(COMPANY, 'public-payer')).toBeUndefined();
    expect(textOf(COMPANY, 'in-house')).toBeUndefined();
    const both = { ...COMPANY, inHouse: true, client: { ...COMPANY.client, publicPayer: true } };
    expect(textOf(both, 'public-payer')).toBe('Pas de panier récurrent.');
    expect(textOf(both, 'in-house')).toBe('Chaque commande naît offerte.');
  });

  it('dit la carte du site, et qu’elle dit quoi, pas sous quelle forme', () => {
    expect(textOf({ ...COMPANY, siteMenu: 'own' }, 'site-menu')).toBe(
      'La sienne — elle dit quoi commander, pas sous quelle forme.',
    );
    expect(textOf({ ...COMPANY, siteMenu: 'common' }, 'site-menu')).toContain(
      'Celle de son principal',
    );
    expect(textOf(COMPANY, 'site-menu')).toContain('Aucune');
    expect(textOf(PARTICULAR, 'site-menu')).toBeUndefined();
  });
});
