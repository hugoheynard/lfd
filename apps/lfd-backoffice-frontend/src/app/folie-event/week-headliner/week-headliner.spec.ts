import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventWeekSessionView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { weekSession } from '../__tests__/dashboard-fixtures';
import { refusal } from '../__tests__/fixtures';
import { PermissionsStore } from '../../auth/permissions.store';
import { DoorApp, FOLIE_EVENT_DOOR_URL } from '../data/door-app';
import { DoorService } from '../data/door.service';
import { WeekHeadliner } from './week-headliner';

const TODAY = '2027-01-05';
const AFTERNOON = Date.parse('2027-01-05T14:00:00Z');
const WRITE: readonly StaffPermission[] = ['folie_event_door:write'];

async function render({
  session = weekSession(),
  now = AFTERNOON,
  granted = WRITE,
  url = 'https://porte.test',
}: {
  session?: FolieEventWeekSessionView;
  now?: number;
  granted?: readonly StaffPermission[];
  url?: string;
} = {}) {
  const issue = vi.fn(async () => ({
    id: 'acc_1',
    openingCode: 'un-code',
    openingExpiresAt: '2027-01-05T14:15:00.000Z',
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DoorService, useValue: { issue } },
      { provide: FOLIE_EVENT_DOOR_URL, useValue: url },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: StaffPermission) => granted.includes(permission),
          identity: signal({ firstName: 'Camille' }),
        },
      },
    ],
  });
  const open = vi.spyOn(TestBed.inject(DoorApp), 'open').mockReturnValue(undefined);
  const fixture = TestBed.createComponent(WeekHeadliner);
  fixture.componentRef.setInput('session', session);
  fixture.componentRef.setInput('today', TODAY);
  fixture.componentRef.setInput('now', now);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = () => root.querySelector<HTMLButtonElement>('[data-scan]');
  return { fixture, root, button, issue, open };
}

const shown = async (options: Parameters<typeof render>[0]) => {
  TestBed.resetTestingModule();
  return (await render(options)).button() !== null;
};

describe('WeekHeadliner', () => {
  it('« Scanner » ouvre un accès au nom de la personne, puis la porte de cette soirée', async () => {
    const { fixture, button, issue, open } = await render();
    button()?.click();
    await fixture.whenStable();
    expect(issue).toHaveBeenCalledExactlyOnceWith(
      's_1',
      { label: 'Téléphone de Camille' },
      expect.any(String),
    );
    await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith('un-code', 's_1'));
  });

  it('un refus se dit, et on ne part pas', async () => {
    const { fixture, root, button, issue, open } = await render();
    issue.mockRejectedValueOnce(refusal('Cette soirée est finie.'));
    button()?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('[data-scan-refusal]')?.textContent).toContain('finie');
    });
    expect(open).not.toHaveBeenCalled();
  });

  it('paraît le jour même et jusqu’à la fin, avec le droit et une application de scan', async () => {
    expect(await shown({})).toBe(true);
    // Après minuit, la soirée d'hier court encore.
    const late = weekSession({ day: '2027-01-04', endsAt: '2027-01-05T15:00:00.000Z' });
    const started = { ...late, startsAt: '2027-01-04T20:00:00.000Z' };
    expect(await shown({ session: started })).toBe(true);
    expect(await shown({ now: Date.parse('2027-01-05T22:30:00Z') })).toBe(false);
    const thursday = weekSession({
      day: '2027-01-07',
      startsAt: '2027-01-07T20:00:00.000Z',
      endsAt: '2027-01-08T01:00:00.000Z',
    });
    expect(await shown({ session: thursday })).toBe(false);
    expect(await shown({ granted: ['folie_event_door:read'] })).toBe(false);
    expect(await shown({ url: '' })).toBe(false);
  });

  it('le titre mène à l’événement', async () => {
    const { root } = await render();
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/folie-event/evenements/ev_1');
  });
});
