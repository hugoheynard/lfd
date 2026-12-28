import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieEventEventPageView,
  FolieEventEventRowView,
  PublishFolieEventEventsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import {
  company,
  eventRow,
  notifyDouble,
  permissions,
  refusal,
  settle,
} from '../__tests__/fixtures';
import { EventCreatePanel } from '../event-create-panel/event-create-panel';
import { type EventListCriteria, TicketedEventsService } from '../data/ticketed-events.service';
import { ProgrammeService } from '../data/programme.service';
import { RecurringEventsService } from '../data/recurring-events.service';
import { TicketedEventsPage } from './ticketed-events-page';

const ROWS = [
  eventRow({ id: 'a', version: 1 }),
  eventRow({ id: 'b', version: 2 }),
  eventRow({ id: 'c', version: 3 }),
];
const page = (
  items: readonly FolieEventEventRowView[],
  nextCursor: string | null = null,
): FolieEventEventPageView => ({ items, nextCursor });

async function render(created?: string) {
  const search = vi.fn(async (_criteria: EventListCriteria, _after?: string) => page(ROWS));
  const publishAll = vi.fn(async (_payload: PublishFolieEventEventsPayload) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(created) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions('folie_event_programme:read', 'folie_event_programme:write'),
      { provide: TicketedEventsService, useValue: { search, publishAll } },
      { provide: ProgrammeService, useValue: { companies: async () => [company('le_1')] } },
      { provide: RecurringEventsService, useValue: { list: async () => [] } },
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
    search,
    publishAll,
    open,
    navigate,
    notify,
  };
}

describe('TicketedEventsPage', () => {
  it('l’adresse dit l’onglet, la recherche et les filtres ; en changer relit et vide la sélection', async () => {
    const { fixture, page: shown, search } = await render();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.lastCall?.[0]).toMatchObject({ view: 'upcoming', text: undefined });
    shown.selected.set(new Set(['a']));
    fixture.componentRef.setInput('onglet', 'draft');
    fixture.componentRef.setInput('cherche', 'jeudi');
    fixture.componentRef.setInput('societe', 'le_1');
    await fixture.whenStable();
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.lastCall?.[0]).toEqual({
      view: 'draft',
      text: 'jeudi',
      recurringEventId: undefined,
      legalEntityId: 'le_1',
    });
    expect(shown.selected().size).toBe(0);
  });

  it('la suite s’ajoute sans doublon, et un échec se réessaie', async () => {
    const { fixture, page: shown, root, search } = await render();
    search.mockResolvedValueOnce(page(ROWS, 'curseur'));
    await shown.reload();
    search.mockRejectedValueOnce(new Error('réseau'));
    await shown.follow();
    await fixture.whenStable();
    expect(root.querySelector('[data-follow-failed]')).not.toBeNull();
    search.mockResolvedValueOnce(page([eventRow({ id: 'c' }), eventRow({ id: 'd' })]));
    await shown.follow();
    await fixture.whenStable();
    expect(search.mock.lastCall?.[1]).toBe('curseur');
    expect(root.querySelector('[data-follow-failed]')).toBeNull();
    const ids = [...root.querySelectorAll('[data-event]')].map((row) =>
      row.getAttribute('data-event'),
    );
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
    // Tout est lu : rien ne repart.
    const calls = search.mock.calls.length;
    await shown.follow();
    expect(search).toHaveBeenCalledTimes(calls);
  });

  it('une réponse en retard ne remplace pas la recherche suivante', async () => {
    const { fixture, page: shown, root, search } = await render();
    let late: (view: FolieEventEventPageView) => void = () => undefined;
    search.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const slow = shown.reload();
    search.mockResolvedValueOnce(page([eventRow({ id: 'bon' })]));
    await shown.reload();
    late(page([eventRow({ id: 'retard' })]));
    await slow;
    await fixture.whenStable();
    expect(root.querySelector('[data-event="bon"]')).not.toBeNull();
    expect(root.querySelector('[data-event="retard"]')).toBeNull();
  });

  it('une ligne dit son remplissage et ses états', async () => {
    const { fixture, page: shown, root, search } = await render();
    search.mockResolvedValueOnce(page([eventRow({ soldOut: true, featured: true })]));
    await shown.reload();
    await fixture.whenStable();
    const text = root.querySelector('app-fe-event-week-list')?.textContent ?? '';
    expect(text).toContain('30 / 120 places');
    expect(text).toContain('Complet');
    expect(text).toContain('Mis en avant');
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
