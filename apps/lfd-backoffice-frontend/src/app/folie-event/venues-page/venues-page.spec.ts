import { TestBed } from '@angular/core/testing';
import type { FolieEventRecordStatus } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, permissions, settle, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { VenuePanel } from '../venue-panel/venue-panel';
import { VenuesPage } from './venues-page';

async function render(closedWith?: true, granted = true) {
  const list = vi.fn(async (_status: FolieEventRecordStatus) => [venue('x_1')]);
  const companies = vi.fn(async () => [company('le_1')]);
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  TestBed.configureTestingModule({
    providers: [
      granted
        ? permissions('folie_event_programme:read', 'folie_event_programme:write')
        : permissions('folie_event_programme:read'),
      { provide: ProgrammeService, useValue: { companies, venues: list } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(VenuesPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, open };
}

describe('VenuesPage', () => {
  it('s’ouvre sur les fiches en service, puis relit l’onglet choisi', async () => {
    const { page, root, list } = await render();
    expect(list).toHaveBeenCalledExactlyOnceWith('active');
    expect(root.textContent).toContain('x_1');
    await page.showTab('archived');
    expect(list).toHaveBeenLastCalledWith('archived');
  });

  it('une fiche s’ouvre avec le droit d’écrire ; la liste n’est relue que si elle a changé', async () => {
    const kept = await render(undefined, false);
    kept.list.mockClear();
    await kept.page.open(null);
    expect(kept.open).toHaveBeenCalledExactlyOnceWith(VenuePanel, {
      data: { held: null, companies: [company('le_1')], canWrite: false },
    });
    expect(kept.list).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const changed = await render(true);
    changed.list.mockClear();
    await changed.page.open(venue('x_1'));
    expect(changed.list).toHaveBeenCalledOnce();
  });
});
