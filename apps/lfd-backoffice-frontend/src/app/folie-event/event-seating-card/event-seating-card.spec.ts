import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { event, session } from '../__tests__/fixtures';
import { EventSeatingCard } from './event-seating-card';

describe('EventSeatingCard', () => {
  it('mène au plan de chaque séance', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EventSeatingCard);
    fixture.componentRef.setInput('event', event({ sessions: [session('s_1'), session('s_2')] }));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const links = [...root.querySelectorAll('[data-seating]')].map((link) =>
      link.getAttribute('href'),
    );
    expect(links).toEqual([
      '/folie-event/evenements/ev_1/seances/s_1/plan-de-table',
      '/folie-event/evenements/ev_1/seances/s_2/plan-de-table',
    ]);
  });
});
