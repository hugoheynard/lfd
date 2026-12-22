import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { PickupTableSite } from '../public-pickup-table';
import { PickupTablePreview } from './pickup-table-preview';

const SITE: PickupTableSite = {
  key: 'Boutique Centre\u0000site-centre',
  label: 'Boutique Centre',
  rows: [
    {
      orderId: 'ord-1',
      reference: 'ORD-1042',
      audience: 'atelier',
      customer: { tradeName: '', legalName: 'Paul Durand' },
      placedAt: '2026-12-18T08:00:00.000Z',
      requestedFor: '2026-12-19',
      fulfillment: {
        method: 'pickup',
        address: null,
        pickupLabel: 'Boutique Centre',
        window: { start: '09:30', end: '10:00' },
        contact: null,
        signatureRequired: false,
      },
      note: 'Bougie 7 ans',
      origin: 'self_service',
      issuedAt: '2026-12-18T08:00:00.000Z',
      revision: 0,
      externalOrderNumber: null,
      lines: [
        { sku: 'BUC', productName: 'Bûche vanille', quantity: 1 },
        { sku: 'COM', productName: 'Comté', quantity: 1250, saleUnit: 'weight' },
      ],
      clientele: 'public',
      pickupSiteId: 'site-centre',
      customerPhone: '06 12 34 56 78',
      settlement: { kind: 'prepaid', label: 'Prépayé Weezevent n° 8841' },
    },
  ],
  products: [
    { sku: 'BUC', productName: 'Bûche vanille', quantity: 1 },
    { sku: 'COM', productName: 'Comté', quantity: 1250, saleUnit: 'weight' },
  ],
};

describe('PickupTablePreview — une feuille par point de retrait', () => {
  it('écrit la ligne du papier : heure, client et référence, téléphone, commande, règlement', () => {
    const fixture = TestBed.createComponent(PickupTablePreview);
    fixture.componentRef.setInput('sites', [SITE]);
    fixture.componentRef.setInput('dayLabel', 'samedi 19 décembre');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h2')?.textContent).toContain(
      'Boutique Centre — retraits particuliers',
    );
    const row = el.querySelector('[data-pickup-row]')?.textContent ?? '';
    expect(row).toContain('9 h 30 – 10 h 00');
    expect(row).toContain('Paul Durand');
    expect(row).toContain('ORD-1042');
    expect(row).toContain('06 12 34 56 78');
    expect(row).toContain('1,25 kg Comté');
    expect(row).toContain('Bougie 7 ans');
    expect(el.querySelector('[data-settlement]')?.textContent).toContain(
      'Prépayé Weezevent n° 8841',
    );
    expect(el.querySelector('[data-pickup-summary]')?.textContent).toContain(
      'Bûche vanille ×1 · Comté 1,25 kg',
    );
    expect(el.textContent).not.toContain('€');
  });
});
