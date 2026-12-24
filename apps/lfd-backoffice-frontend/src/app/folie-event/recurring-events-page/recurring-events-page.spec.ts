import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventCompanyView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { company, permissions, recurring, settle } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { RecurringEventsService } from '../data/recurring-events.service';
import { RecurringEventsPage } from './recurring-events-page';

async function render(
  companies: readonly FolieEventCompanyView[],
  granted: readonly StaffPermission[] = ['folie_event_programme:write'],
) {
  const list = vi.fn(async () => [recurring()]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      permissions(...granted),
      { provide: RecurringEventsService, useValue: { list } },
      { provide: ProgrammeService, useValue: { companies: async () => companies } },
    ],
  });
  const fixture = TestBed.createComponent(RecurringEventsPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list };
}

describe('RecurringEventsPage', () => {
  it('liste les rendez-vous, et propose d’en créer avec le droit et une société en service', async () => {
    const { root } = await render([company('le_1')]);
    expect(root.textContent).toContain('Jeudis');
    expect(root.querySelector('[data-create]')).not.toBeNull();
  });

  it('sans société en service ou sans droit d’écrire, pas de création', async () => {
    expect((await render([company('le_1', true)])).root.querySelector('[data-create]')).toBeNull();
    TestBed.resetTestingModule();
    expect(
      (await render([company('le_1')], ['folie_event_programme:read'])).root.querySelector(
        '[data-create]',
      ),
    ).toBeNull();
  });

  it('un échec de chargement se réessaie', async () => {
    const { fixture, page, root, list } = await render([company('le_1')]);
    list.mockRejectedValueOnce(new Error('réseau'));
    await page.reload();
    await fixture.whenStable();
    expect(root.textContent).toContain('Impossible de charger les événements récurrents');
    await page.reload();
    await fixture.whenStable();
    expect(root.textContent).toContain('Jeudis');
  });
});
