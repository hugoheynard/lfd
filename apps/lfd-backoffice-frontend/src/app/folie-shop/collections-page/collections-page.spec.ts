import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  DeclareFolieShopCollectionPayload,
  FolieShopCollectionSummaryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import { CollectionsPage } from './collections-page';

function summary(): FolieShopCollectionSummaryView {
  return {
    id: 'col_new',
    name: { fr: 'Nouveautés' },
    slug: 'nouveautes',
    schedule: { startsAt: null, endsAt: null },
    coverUrl: null,
    status: 'active',
    productCount: 3,
  };
}

async function render() {
  const list = vi.fn(async () => [summary()]);
  const declare = vi.fn(async (_payload: DeclareFolieShopCollectionPayload, _key: string) => ({
    id: 'col_x',
  }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CollectionsPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), refused: vi.fn() } },
      { provide: CollectionsService, useValue: { list, declare } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CollectionsPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, list, declare, navigate };
}

describe('CollectionsPage', () => {
  it('s’ouvre en un appel et dit la fenêtre d’une collection ouverte', async () => {
    const { fixture, list } = await render();
    expect(list).toHaveBeenCalledExactlyOnceWith('active');
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Nouveautés');
    expect(text).toContain('Visible maintenant');
  });

  it('relit la liste de l’onglet archivé', async () => {
    const { page, list } = await render();
    await page.showTab('archived');
    expect(list).toHaveBeenLastCalledWith('archived');
  });

  it('déclare sous une clé d’intention et mène à la collection', async () => {
    const { page, declare, navigate } = await render();
    page.draftName.set(' Capsule été ');
    page.draftSlug.set('capsule-ete');
    await page.declare();
    expect(declare).toHaveBeenCalledWith(
      { name: { fr: 'Capsule été' }, slug: 'capsule-ete' },
      expect.any(String),
    );
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/collections', 'col_x']);
  });
});
