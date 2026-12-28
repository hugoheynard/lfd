import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { SeatingPlanActions } from './seating-plan-actions';

describe('SeatingPlanActions', () => {
  it('mène à la fiche de service, et demande les réglages', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SeatingPlanActions);
    fixture.componentRef.setInput('eventId', 'ev_1');
    fixture.componentRef.setInput('sessionId', 's_1');
    const asked = vi.fn();
    fixture.componentInstance.settingsAsked.subscribe(asked);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-service-sheet]')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1/seances/s_1/fiche-de-service',
    );
    root.querySelector<HTMLButtonElement>('[data-settings]')?.click();
    expect(asked).toHaveBeenCalledOnce();
  });
});
