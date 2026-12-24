import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { weekSession } from '../__tests__/dashboard-fixtures';
import { permissions } from '../__tests__/fixtures';
import { DoorService } from '../data/door.service';
import { WeekSessionCard } from './week-session-card';

const BEFORE = (session: FolieEventWeekSessionView) => Date.parse(session.startsAt) - 3_600_000;
const AFTER = (session: FolieEventWeekSessionView) => Date.parse(session.endsAt) + 3_600_000;

async function warning(over: Partial<FolieEventWeekSessionView>, at = BEFORE) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), permissions(), { provide: DoorService, useValue: {} }],
  });
  const session = weekSession(over);
  const fixture = TestBed.createComponent(WeekSessionCard);
  fixture.componentRef.setInput('session', session);
  fixture.componentRef.setInput('today', session.day);
  fixture.componentRef.setInput('now', at(session));
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return root.querySelector('[data-space-warning]')?.textContent?.trim() ?? null;
}

describe('WeekSessionCard', () => {
  it('dit quand les salles ne suivent pas les ventes, tant qu’on peut y faire quelque chose', async () => {
    expect(await warning({ spaceFit: 'short' })).toBe('Salle trop petite');
    expect(await warning({ spaceFit: 'unassigned' })).toBe('Espaces à attribuer');
    expect(await warning({ spaceFit: 'fits' })).toBeNull();
    expect(await warning({ spaceFit: 'unknown' })).toBeNull();
    expect(await warning({ spaceFit: 'short', status: 'draft' })).toBeNull();
    expect(await warning({ spaceFit: 'short' }, AFTER)).toBeNull();
  });
});
