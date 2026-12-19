import type { ProductionBatchSheet } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { isPublicPickup, publicPickupTableOf, sheetsOfBons } from './public-pickup-table';

/** Une commande de particulier en retrait ; ses dates ne sont comparées à aucune horloge. */
function particular(
  reference: string,
  name: string,
  where: { label: string; siteId: string | null },
  window: { start: string | null; end: string } | null,
): ProductionBatchSheet {
  return {
    orderId: `ord-${reference}`,
    reference,
    audience: 'atelier',
    customer: { tradeName: '', legalName: name },
    placedAt: '2026-12-18T08:00:00.000Z',
    requestedFor: '2026-12-19',
    fulfillment: {
      method: 'pickup',
      address: null,
      pickupLabel: where.label,
      window,
      contact: null,
      signatureRequired: false,
    },
    note: '',
    origin: 'self_service',
    issuedAt: '2026-12-18T08:00:00.000Z',
    revision: 0,
    externalOrderNumber: null,
    lines: [{ sku: 'BUC', productName: 'Bûche chocolat', quantity: 1 }],
    clientele: 'public',
    pickupSiteId: where.siteId,
    customerPhone: '',
    settlement: null,
  };
}

const CENTRE = { label: 'Boutique Centre', siteId: 'site-centre' };
const LABO = { label: 'Le Labo', siteId: 'site-labo' };
const at = (start: string) => ({ start, end: start });

describe('publicPickupTableOf — le classement du papier', () => {
  it('range par point de retrait, puis par heure (sans heure en dernier), client, référence', () => {
    const sites = publicPickupTableOf([
      particular('ORD-5', 'Zoé', LABO, at('09:00')),
      particular('ORD-4', 'Martin', CENTRE, null),
      particular('ORD-3', 'Durand', CENTRE, at('16:00')),
      particular('ORD-2', 'Bernard', CENTRE, at('09:30')),
      particular('ORD-1', 'Bernard', CENTRE, at('09:30')),
    ]);

    expect(sites.map((site) => site.label)).toEqual(['Boutique Centre', 'Le Labo']);
    expect(sites[0]?.rows.map((row) => row.reference)).toEqual([
      'ORD-1',
      'ORD-2',
      'ORD-3',
      'ORD-4',
    ]);
  });

  it('deux points du même nom restent deux tableaux, départagés par leur site', () => {
    const sites = publicPickupTableOf([
      particular('ORD-1', 'A', { label: 'Boutique', siteId: 'site-b' }, null),
      particular('ORD-2', 'B', { label: 'Boutique', siteId: 'site-a' }, null),
    ]);
    expect(sites.map((site) => site.rows[0]?.reference)).toEqual(['ORD-2', 'ORD-1']);
  });

  it('additionne le récapitulatif par produit, au poids dans son unité', () => {
    const comte: ProductionBatchSheet = {
      ...particular('ORD-2', 'B', CENTRE, null),
      lines: [{ sku: 'COM', productName: 'Comté', quantity: 1250, saleUnit: 'weight' }],
    };
    const [site] = publicPickupTableOf([particular('ORD-1', 'A', CENTRE, null), comte]);
    expect(site?.products).toEqual([
      { sku: 'BUC', productName: 'Bûche chocolat', quantity: 1 },
      { sku: 'COM', productName: 'Comté', quantity: 1250, saleUnit: 'weight' },
    ]);
  });

  it('ne range ni un pro, ni une livraison', () => {
    const pro = { ...particular('ORD-1', 'A', CENTRE, null), clientele: 'pro' as const };
    const base = particular('ORD-2', 'B', CENTRE, null);
    const delivery = { ...base, fulfillment: { ...base.fulfillment, method: 'delivery' as const } };
    expect(isPublicPickup(pro)).toBe(false);
    expect(isPublicPickup(delivery)).toBe(false);
    expect(publicPickupTableOf([pro, delivery])).toEqual([]);
  });
});

describe('sheetsOfBons — ce que l’onglet Bons garde', () => {
  const pro = { ...particular('ORD-1', 'A', CENTRE, null), clientele: 'pro' as const };
  const one = particular('ORD-2', 'B', CENTRE, null);

  it('au format tableau, retire les retraits particuliers, comme le papier', () => {
    expect(sheetsOfBons([pro, one], 'table')).toEqual([pro]);
  });

  it('au format fiches, garde tout', () => {
    expect(sheetsOfBons([pro, one], 'sheets')).toEqual([pro, one]);
  });
});
