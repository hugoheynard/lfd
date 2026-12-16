import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopReplenishmentProposalView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { LINE, TO_SHOP, TO_WEB } from '../__tests__/replenishment-fixture';
import { ReplenishmentService } from '../data/replenishment.service';
import { ReplenishmentPage } from './replenishment-page';

const PROPOSAL: FolieShopReplenishmentProposalView = {
  routes: [TO_SHOP, TO_WEB],
  unmet: [{ location: TO_SHOP.destination, sku: 'FS-Z', missing: 4, article: LINE.article }],
  truncated: true,
};
const NOTHING: FolieShopReplenishmentProposalView = { routes: [], unmet: [], truncated: false };

async function render(
  proposal: FolieShopReplenishmentProposalView = PROPOSAL,
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  const proposals = vi.fn(async () => proposal);
  const draft = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'trf_9' }));
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: ReplenishmentService, useValue: { proposals, draft } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ReplenishmentPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, proposals, draft, refused, navigate };
}

describe('ReplenishmentPage', () => {
  it('montre les trajets, ce qui manque partout, et que tout se recalcule au clic', async () => {
    const { root } = await render();
    expect(root.querySelectorAll('app-replenishment-route-card')).toHaveLength(2);
    expect(root.querySelector('[data-unmet]')?.textContent).toContain('FS-Z');
    expect(root.querySelector('[data-recomputed]')).not.toBeNull();
    expect(root.querySelector('[data-truncated]')).not.toBeNull();
  });

  it('crée le brouillon et l’ouvre', async () => {
    const { page, draft, navigate } = await render();
    await page.draft(TO_SHOP);
    expect(draft.mock.calls[0]?.[0]).toEqual({
      originLocationId: 'loc_w',
      destinationLocationId: 'loc_s',
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/transferts', 'trf_9']);
  });

  it('refusé, montre les mots du serveur, relit, et garde la clé pour le réessai', async () => {
    const { page, draft, proposals, refused, navigate } = await render();
    const refusal = httpRefusal('Plus rien n’est proposé.');
    draft.mockRejectedValueOnce(refusal);
    await page.draft(TO_SHOP);
    expect(refused).toHaveBeenCalledWith(refusal, 'Le brouillon n’a pas pu être créé.');
    expect(proposals).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    await page.draft(TO_SHOP);
    expect(draft.mock.calls[1]?.[1]).toBe(draft.mock.calls[0]?.[1]);
  });

  it('sans rien à envoyer, rappelle qu’un article sans seuil ne se propose pas', async () => {
    const { root } = await render(NOTHING);
    expect(root.textContent).toContain('Rien à envoyer');
    expect(root.textContent).toContain('sans seuil');
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(PROPOSAL, ['folie_shop_stock:read']);
    expect(root.querySelector('[data-draft], [data-allocate]')).toBeNull();
  });
});
