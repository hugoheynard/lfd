import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieEventRecordStatus } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { company, permissions, settle, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { VenuesPage } from './venues-page';

async function render(granted = true) {
  const list = vi.fn(async (_status: FolieEventRecordStatus) => [venue('x_1')]);
  const companies = vi.fn(async () => [company('le_1')]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      granted
        ? permissions('folie_event_programme:read', 'folie_event_programme:write')
        : permissions('folie_event_programme:read'),
      { provide: ProgrammeService, useValue: { companies, venues: list } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(VenuesPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, navigate };
}

describe('VenuesPage', () => {
  it('s’ouvre sur les fiches en service, puis relit l’onglet choisi', async () => {
    const { page, root, list } = await render();
    expect(list).toHaveBeenCalledExactlyOnceWith('active');
    expect(root.textContent).toContain('x_1');
    expect(root.textContent).toContain('Espaces');
    expect(root.querySelector('fold-card')).toBeNull();
    await page.showTab('archived');
    expect(list).toHaveBeenLastCalledWith('archived');
  });

  it('un clic ouvre la page du lieu ; en créer un demande le droit d’écrire', async () => {
    const { page, root, navigate } = await render();
    await page.open(venue('x_1'));
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/folie-event/lieux', 'x_1']);
    expect(root.querySelector('[data-create]')?.getAttribute('href')).toBe(
      '/folie-event/lieux/nouveau',
    );
    TestBed.resetTestingModule();
    const reader = await render(false);
    expect(reader.root.querySelector('[data-create]')).toBeNull();
  });
});
