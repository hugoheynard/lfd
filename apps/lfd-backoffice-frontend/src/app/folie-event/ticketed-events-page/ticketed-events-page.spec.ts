import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieEventEventStatus,
  PublishFolieEventEventsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, event, notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { EventCreatePanel } from '../event-create-panel/event-create-panel';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { ProgrammeService } from '../data/programme.service';
import { TicketedEventsPage } from './ticketed-events-page';

const ROWS = [
  event({ id: 'a', version: 1 }),
  event({ id: 'b', version: 2 }),
  event({ id: 'c', version: 3 }),
];

async function render(created?: string) {
  const list = vi.fn(
    async (_filters: {
      readonly status?: FolieEventEventStatus | undefined;
      readonly legalEntityId?: string | undefined;
    }) => ROWS,
  );
  const publishAll = vi.fn(async (_payload: PublishFolieEventEventsPayload) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(created) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions('folie_event_programme:read', 'folie_event_programme:write'),
      { provide: TicketedEventsService, useValue: { list, publishAll } },
      { provide: ProgrammeService, useValue: { companies: async () => [company('le_1')] } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TicketedEventsPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    page: fixture.componentInstance,
    root,
    list,
    publishAll,
    open,
    navigate,
    notify,
  };
}

describe('TicketedEventsPage', () => {
  it('« Tous » ne filtre ni l’état ni la société ; l’onglet et la société filtrent', async () => {
    const { page, list } = await render();
    expect(list).toHaveBeenCalledExactlyOnceWith({ status: undefined, legalEntityId: undefined });
    await page.showTab('draft');
    expect(list).toHaveBeenLastCalledWith({ status: 'draft', legalEntityId: undefined });
    await page.showCompany('le_1');
    expect(list).toHaveBeenLastCalledWith({ status: 'draft', legalEntityId: 'le_1' });
  });

  it('changer d’onglet vide la sélection', async () => {
    const { page } = await render();
    page.selected.set(new Set(['a']));
    await page.showTab('draft');
    expect(page.selected().size).toBe(0);
  });

  it('publie les seuls événements cochés, avec leur version', async () => {
    const { page, publishAll, notify } = await render();
    page.selected.set(new Set(['a', 'c']));
    await page.publishSelected();
    expect(publishAll).toHaveBeenCalledExactlyOnceWith({
      events: [
        { id: 'a', version: 1 },
        { id: 'c', version: 3 },
      ],
    });
    expect(notify.success).toHaveBeenCalledWith('2 événements publiés.');
  });

  it('rien de coché : rien ne part', async () => {
    const { page, publishAll } = await render();
    await page.publishSelected();
    expect(publishAll).not.toHaveBeenCalled();
  });

  it('un refus reste affiché, et la sélection avec', async () => {
    const { fixture, page, root, publishAll } = await render();
    publishAll.mockRejectedValueOnce(refusal('EV-0001 n’a pas de séance.'));
    page.selected.set(new Set(['a']));
    await page.publishSelected();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('n’a pas de séance');
    expect(page.selected().has('a')).toBe(true);
  });

  it('créer ouvre le panneau, et mène à l’événement créé', async () => {
    const { page, open, navigate } = await render('ev_new');
    await page.create();
    expect(open).toHaveBeenCalledExactlyOnceWith(EventCreatePanel, {
      data: { companies: [company('le_1')] },
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-event/evenements', 'ev_new']);
  });
});
