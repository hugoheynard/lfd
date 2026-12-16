import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../__tests__/http-refusal';
import { ALL_PICKED, PREPARED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { ConfirmTransferPanel, type ConfirmTransferPanelData } from './confirm-transfer-panel';

async function render(
  gesture: ConfirmTransferPanelData['gesture'],
  transfer: FolieShopTransferView,
  fresh: FolieShopTransferView = transfer,
) {
  const api = {
    one: vi.fn(async () => fresh),
    ship: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
  };
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: TransfersService, useValue: api },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ConfirmTransferPanel);
  fixture.componentRef.setInput('data', { gesture, transfer });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('ConfirmTransferPanel', () => {
  it('récapitule, puis expédie', async () => {
    const { panel, root, api, close } = await render('ship', ALL_PICKED);
    expect(root.textContent).toContain('Entrepôt de Lyon → Boutique d’Annecy');
    expect(root.textContent).toContain('7 pièces');
    await panel.submit();
    expect(api.ship).toHaveBeenCalledWith('trf_1');
    expect(api.cancel).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un prélèvement changé entre-temps ne part pas : il se relit d’abord', async () => {
    const { fixture, panel, root, api } = await render('ship', ALL_PICKED, PREPARED);
    await panel.submit();
    await fixture.whenStable();
    expect(api.ship).not.toHaveBeenCalled();
    expect(root.querySelector('[data-changed]')).not.toBeNull();
  });

  it('annuler dit ce qui est à remettre en rayon', async () => {
    const { panel, root, api } = await render('cancel', PREPARED);
    expect(root.querySelector('[data-put-back]')?.textContent).toContain('5 pièces');
    await panel.submit();
    expect(api.cancel).toHaveBeenCalledWith('trf_1');
  });

  it('un refus montre les mots du serveur, et garde le panneau ouvert', async () => {
    const { fixture, panel, root, api, close } = await render('ship', ALL_PICKED);
    api.ship.mockRejectedValueOnce(httpRefusal('Aucun transit n’est ouvert.'));
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Aucun transit n’est ouvert.',
    );
    expect(close).not.toHaveBeenCalled();
  });
});
