import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSourceDocumentView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { VALUE_READ } from '../__tests__/value-fixture';
import { SourceLink } from './source-link';

const SHIPMENT: FolieShopSourceDocumentView = { kind: 'shipment', id: 'shp 1', reference: 'CT-12' };

async function render(
  document: FolieShopSourceDocumentView | null,
  granted: readonly StaffPermission[],
) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), grantReceiving(granted)] });
  const fixture = TestBed.createComponent(SourceLink);
  fixture.componentRef.setInput('source', { type: 'late_cost', id: 'lc_1', document });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('SourceLink', () => {
  it('ouvre le document à qui en a le droit', async () => {
    const root = await render(SHIPMENT, [...VALUE_READ, 'folie_shop_purchasing:read']);
    expect(root.querySelector('a')?.getAttribute('href')).toBe(
      '/folie-shop/achats/conteneurs/shp%201',
    );
  });

  it('sans ce droit, dit son numéro sans lien', async () => {
    const root = await render(SHIPMENT, VALUE_READ);
    expect(root.querySelector('a')).toBeNull();
    expect(root.textContent).toContain('Conteneur CT-12');
  });

  it('dit un document introuvable', async () => {
    expect((await render(null, VALUE_READ)).textContent).toContain('Document introuvable');
  });
});
