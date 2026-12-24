import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieEventCalendarDateView,
  FolieEventRecurringCalendarView,
  PublishFolieEventEventsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import {
  calendarDay,
  notifyDouble,
  permissions,
  recurring,
  refusal,
  settle,
  spaceChoice,
} from '../__tests__/fixtures';
import { type Occurrence, RecurringEventsService } from '../data/recurring-events.service';
import { SpacesService } from '../data/spaces.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { CalendarDayPanel } from '../calendar-day-panel/calendar-day-panel';
import { RecurringCalendarPage } from './recurring-calendar-page';

function date(
  id: string,
  status: FolieEventCalendarDateView['status'],
): FolieEventCalendarDateView {
  return {
    id,
    number: `EV-${id}`,
    status,
    version: 3,
    handEdited: false,
    theme: null,
    movedTo: null,
  };
}

const CALENDAR: FolieEventRecurringCalendarView = {
  version: 12,
  days: [
    calendarDay({ day: '2030-01-03', date: date('a', 'draft') }),
    calendarDay({ day: '2030-01-10', date: date('b', 'published') }),
    calendarDay({ day: '2030-01-17', date: date('c', 'draft') }),
    calendarDay({ day: '2030-01-24' }),
  ],
};

async function render(closedWith?: true) {
  const calendar = vi.fn(async (_id: string) => CALENDAR);
  const prepare = vi.fn(async (_id: string, _version: number) => undefined);
  const addDay = vi.fn(async (_id: string, _at: Occurrence, _version: number) => undefined);
  const publishAll = vi.fn(async (_payload: PublishFolieEventEventsPayload) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions('folie_event_programme:read', 'folie_event_programme:write'),
      {
        provide: RecurringEventsService,
        useValue: { one: async () => recurring(), calendar, prepare, addDay },
      },
      { provide: TicketedEventsService, useValue: { publishAll } },
      { provide: SpacesService, useValue: { of: async () => spaceChoice() } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(RecurringCalendarPage);
  fixture.componentRef.setInput('id', 'rec_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    page: fixture.componentInstance,
    root,
    calendar,
    prepare,
    addDay,
    publishAll,
    open,
    notify,
  };
}

describe('RecurringCalendarPage', () => {
  it('seuls les brouillons cochés partent à la publication, avec leur version', async () => {
    const { page, publishAll } = await render();
    page.selected.set(new Set(['2030-01-03 slot_1', '2030-01-10 slot_1', '2030-01-24 slot_1']));
    expect(page.publishable()).toEqual([{ id: 'a', version: 3 }]);
    await page.publishSelected();
    expect(publishAll).toHaveBeenCalledExactlyOnceWith({ events: [{ id: 'a', version: 3 }] });
  });

  it('rien de publiable coché : rien ne part', async () => {
    const { page, publishAll } = await render();
    page.selected.set(new Set(['2030-01-10 slot_1']));
    await page.publishSelected();
    expect(publishAll).not.toHaveBeenCalled();
  });

  it('préparer part sous la version du calendrier montré, puis le relit', async () => {
    const { page, prepare, calendar } = await render();
    calendar.mockClear();
    await page.prepare();
    expect(prepare).toHaveBeenCalledExactlyOnceWith('rec_1', 12);
    expect(calendar).toHaveBeenCalledOnce();
  });

  it('un refus reste sous les yeux, le calendrier est relu et la sélection vidée', async () => {
    const { fixture, page, root, publishAll, calendar } = await render();
    publishAll.mockRejectedValueOnce(refusal('EV-a n’a pas de tarif.'));
    page.selected.set(new Set(['2030-01-03 slot_1']));
    calendar.mockClear();
    await page.publishSelected();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('EV-a n’a pas de tarif.');
    expect(calendar).toHaveBeenCalledOnce();
    expect(page.selected().size).toBe(0);
  });

  it('ajouter un jour demande le jour, et part sous la version montrée', async () => {
    const { page, addDay } = await render();
    await page.addDay();
    expect(addDay).not.toHaveBeenCalled();
    page.newDay.set('2030-02-01');
    await page.addDay();
    expect(addDay).toHaveBeenCalledExactlyOnceWith(
      'rec_1',
      { slotId: 'slot_1', day: '2030-02-01' },
      12,
    );
    expect(page.newDay()).toBe('');
  });

  it('deux créneaux le même jour se cochent l’un sans l’autre', async () => {
    const { fixture, page, publishAll } = await render();
    page.calendar.set({
      version: 12,
      days: [
        calendarDay({ day: '2030-01-03', slotId: 'matin', date: date('m', 'draft') }),
        calendarDay({ day: '2030-01-03', slotId: 'soir', date: date('s', 'draft') }),
      ],
    });
    await fixture.whenStable();
    page.selected.set(new Set(['2030-01-03 soir']));
    await page.publishSelected();
    expect(publishAll).toHaveBeenCalledExactlyOnceWith({ events: [{ id: 's', version: 3 }] });
  });

  it('un jour s’ouvre dans son panneau ; le calendrier n’est relu que s’il a changé', async () => {
    const kept = await render();
    kept.calendar.mockClear();
    const day = CALENDAR.days[3] ?? calendarDay();
    await kept.page.open(day);
    expect(kept.open).toHaveBeenCalledExactlyOnceWith(CalendarDayPanel, {
      data: { recurring: recurring(), day, version: 12, canWrite: true },
    });
    expect(kept.calendar).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const changed = await render(true);
    changed.calendar.mockClear();
    await changed.page.open(day);
    expect(changed.calendar).toHaveBeenCalledOnce();
  });
});
