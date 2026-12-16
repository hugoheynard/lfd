import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  DraftFolieShopPurchaseProposalPayload,
  FolieShopPurchaseProposalView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { grant, READ, TSHIRT, WRITE } from '../../__tests__/purchasing-fixture';
import { PROPOSED, SEASON_ROW } from '../__tests__/planning-fixture';
import { PlanningService } from '../data/planning.service';
import { SeasonsService } from '../data/seasons.service';
import { ProposalsPage } from './proposals-page';

const NOTHING: FolieShopPurchaseProposalView = {
  seasonId: null,
  orders: [],
  undeterminedArticles: [],
  undeterminedProducts: [],
  truncated: false,
};
const CHOSEN = { supplierId: 'sup_1', warehouseId: 'loc_w', skus: ['FS-A-M'] };

async function render(view: Partial<FolieShopPurchaseProposalView>, granted = WRITE) {
  const proposals = vi.fn(async (_seasonId: string | null) => ({ ...NOTHING, ...view }));
  const draft = vi.fn(async (_payload: DraftFolieShopPurchaseProposalPayload, _key: string) => ({
    id: 'po_9',
  }));
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: PlanningService, useValue: { proposals, draft } },
      { provide: SeasonsService, useValue: { list: async () => [SEASON_ROW] } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ProposalsPage);
  fixture.componentRef.setInput('saison', view.seasonId ?? undefined);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    proposals,
    draft,
    refused,
    navigate,
  };
}

describe('ProposalsPage', () => {
  it('crée le brouillon de la saison choisie, et l’ouvre', async () => {
    const { page, root, proposals, draft, navigate } = await render({
      seasonId: 'sea_1',
      orders: [PROPOSED],
    });
    expect(proposals).toHaveBeenCalledWith('sea_1');
    expect(root.querySelectorAll('app-proposed-order-card')).toHaveLength(1);
    await page.draft(PROPOSED, CHOSEN);
    expect(draft.mock.calls[0]?.[0]).toEqual({ seasonId: 'sea_1', ...CHOSEN });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/achats/commandes', 'po_9']);
  });

  it('refusé, montre les mots du serveur, relit, et garde la clé pour le réessai', async () => {
    const { page, proposals, draft, refused, navigate } = await render({ orders: [PROPOSED] });
    const refusal = httpRefusal('Il n’y a plus rien à commander.');
    draft.mockRejectedValueOnce(refusal);
    await page.draft(PROPOSED, CHOSEN);
    expect(refused).toHaveBeenCalledWith(refusal, 'Le brouillon n’a pas pu être créé.');
    expect(proposals).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    await page.draft(PROPOSED, CHOSEN);
    expect(draft.mock.calls[1]?.[1]).toBe(draft.mock.calls[0]?.[1]);
  });

  it('au début, explique pourquoi rien ne se propose encore', async () => {
    const { root } = await render({
      undeterminedArticles: [
        { sku: 'FS-A-M', article: TSHIRT, categoryId: 'cat_mugs', missing: ['history'] },
      ],
    });
    expect(root.querySelector('[data-not-yet]')?.textContent).toContain('c’est normal');
    expect(root.textContent).not.toContain('Rien à commander');
    expect(root.querySelector('app-undetermined-articles-card')).not.toBeNull();
  });

  it('tout couvert, dit qu’il n’y a rien à commander', async () => {
    expect((await render({})).root.textContent).toContain('Rien à commander');
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render({ orders: [PROPOSED] }, READ);
    expect(root.querySelector('[data-draft]')).toBeNull();
  });
});
