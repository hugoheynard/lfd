import { TestBed } from '@angular/core/testing';
import type { FolieShopWebSourceView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { CLOSED_SHOP, OPEN_SHOP } from '../__tests__/online-fixture';
import { WebSourcesService } from '../data/web-sources.service';
import { WebSourcePanel } from './web-source-panel';

async function render(shop: FolieShopWebSourceView) {
  const configure = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: WebSourcesService, useValue: { configure } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(WebSourcePanel);
  fixture.componentRef.setInput('data', { shop });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, configure, close };
}

describe('WebSourcePanel', () => {
  it('ouvre le retrait et pose le réglage entier', async () => {
    const { panel, configure, close } = await render(CLOSED_SHOP);
    expect(panel.canSubmit()).toBe(false);
    panel.pickup.set(true);
    panel.safetyStock.set(4);
    await panel.submit();
    expect(configure).toHaveBeenCalledWith('loc_s', {
      pickup: true,
      shipping: false,
      priority: 1,
      safetyStock: 4,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un champ caché ne bloque pas : fermée, la boutique garde ses nombres', async () => {
    const { fixture, panel, root, configure } = await render(OPEN_SHOP);
    panel.priority.set(null);
    expect(panel.canSubmit()).toBe(false);
    panel.pickup.set(false);
    panel.shipping.set(false);
    await fixture.whenStable();
    expect(root.querySelector('[data-closing]')?.textContent).toContain('restent à servir');
    await panel.submit();
    expect(configure).toHaveBeenCalledWith('loc_t', {
      pickup: false,
      shipping: false,
      priority: 3,
      safetyStock: 5,
    });
  });

  it('un refus reste sous les yeux', async () => {
    const { fixture, panel, root, configure, close } = await render(CLOSED_SHOP);
    configure.mockRejectedValueOnce(httpRefusal('« Boutique d’Annecy » est archivée.'));
    panel.shipping.set(true);
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('archivée');
    expect(close).not.toHaveBeenCalled();
  });
});
