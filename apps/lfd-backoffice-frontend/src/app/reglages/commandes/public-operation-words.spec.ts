import { describe, expect, it } from 'vitest';

import { commerceOperation } from '../../operations/commerce-operation.testing';
import {
  emptyShopWarning,
  operationAloneEffect,
  publicOperationsOf,
  wholeCatalogueEffect,
} from './public-operation-words';

const GALETTE = commerceOperation({
  key: 'galette-2027',
  name: { fr: 'Galette des rois' },
  state: 'open',
  audience: 'both',
});

const UNSHOWABLE = [
  { patch: { archivedAt: '2027-02-01T10:00:00.000Z' }, reason: 'est archivée' },
  { patch: { hidden: true }, reason: 'est masquée' },
  { patch: { audience: 'pro' }, reason: 'est réservée aux professionnels' },
  { patch: { state: 'ended' }, reason: 'est terminée' },
] as const;

describe('publicOperationsOf', () => {
  it('garde celles des particuliers et des deux clientèles, en préparation comprises', () => {
    const forPublic = { ...GALETTE, key: 'a', audience: 'public' } as const;
    const early = { ...GALETTE, key: 'b', state: 'preparing' } as const;
    expect(publicOperationsOf([GALETTE, forPublic, early])).toEqual([GALETTE, forPublic, early]);
  });

  it.each(UNSHOWABLE)('écarte celle qui $reason', ({ patch }) => {
    expect(publicOperationsOf([{ ...GALETTE, ...patch }])).toEqual([]);
  });
});

describe('emptyShopWarning', () => {
  it('ne dit rien d’une opération montrée', () => {
    expect(emptyShopWarning('galette-2027', [GALETTE])).toBeNull();
  });

  it.each(UNSHOWABLE)('dit que celle qui $reason ne montre plus rien', ({ patch, reason }) => {
    const said = emptyShopWarning('galette-2027', [{ ...GALETTE, ...patch }]);
    expect(said).toContain(`« Galette des rois » ${reason}`);
    expect(said).toContain('les particuliers ne voient plus rien');
  });

  it('dit une opération inconnue par sa clé', () => {
    expect(emptyShopWarning('galette-2027', [])).toContain('(« galette-2027 ») n’existe plus');
  });

  it('dit que rien ne se voit avant l’annonce', () => {
    expect(emptyShopWarning('galette-2027', [{ ...GALETTE, state: 'preparing' }])).toContain(
      'n’est pas encore annoncée : les particuliers ne voient rien avant le',
    );
  });
});

describe('les confirmations', () => {
  it('une opération seule : ce qui se cache, et ce qui se commande', () => {
    expect(operationAloneEffect(GALETTE, true)).toContain('Leurs commandes sont ouvertes');
    const closed = operationAloneEffect(GALETTE, false);
    expect(closed).toContain('le reste du catalogue leur sera caché');
    expect(closed).toContain('Leurs commandes restent fermées');
    expect(closed).not.toContain('annoncée');
    expect(operationAloneEffect({ ...GALETTE, state: 'preparing' }, false)).toContain(
      'Elle n’est pas encore annoncée',
    );
  });

  it('tout le catalogue, commandes ouvertes : tout se vend, fermer d’abord', () => {
    const open = wholeCatalogueEffect(true);
    expect(open).toContain('Tout le catalogue sera aussitôt en vente');
    expect(open).toContain('fermez d’abord leurs commandes');
    expect(wholeCatalogueEffect(false)).not.toContain('en vente');
  });
});
