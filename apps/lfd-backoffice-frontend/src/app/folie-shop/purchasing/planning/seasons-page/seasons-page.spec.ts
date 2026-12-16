import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopListedStatus } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import { SEASON_ROW } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonsPage } from './seasons-page';

async function render(
  granted = READ,
  list = vi.fn(async (_status: FolieShopListedStatus) => [SEASON_ROW]),
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), grant(granted), { provide: SeasonsService, useValue: { list } }],
  });
  const fixture = TestBed.createComponent(SeasonsPage);
  await settled(fixture);
  return { fixture, page: fixture.componentInstance, root: fixture.nativeElement, list };
}

describe('SeasonsPage', () => {
  it('liste les saisons en service, puis les archivées', async () => {
    const { fixture, page, root, list } = await render();
    expect(root.textContent).toContain('PE27');
    page.tab.set('archived');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['active'], ['archived']]);
  });

  it('ne propose d’en créer une qu’à qui peut écrire', async () => {
    expect((await render(READ)).root.querySelector('[data-new-season]')).toBeNull();
    expect((await render(WRITE)).root.querySelector('[data-new-season]')).not.toBeNull();
  });

  it('dit l’échec, jamais « aucune saison »', async () => {
    const { root } = await render(
      READ,
      vi.fn(() => Promise.reject(new Error('hors ligne'))),
    );
    expect(root.textContent).toContain('Impossible de charger les saisons');
    expect(root.textContent).not.toContain('Aucune saison');
  });
});
