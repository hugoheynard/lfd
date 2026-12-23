import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { refusal } from '../__tests__/fixtures';
import { celebration, panelRef } from '../__tests__/seating-fixtures';
import { SeatingApi, sessionSubject } from '../data/seating-api';
import { SeatingCelebrationPanel } from './seating-celebration-panel';

const SESSION = sessionSubject('s_1');
const WEDDING = { kind: 'wedding', note: '', guestRef: null, surprise: false } as const;

async function render(bookingRef: string | null) {
  const api = {
    recordCelebration: vi.fn(async () => undefined),
    eraseCelebration: vi.fn(async () => undefined),
  };
  const { close, provider } = panelRef();
  TestBed.configureTestingModule({ providers: [provider, { provide: SeatingApi, useValue: api }] });
  const fixture = TestBed.createComponent(SeatingCelebrationPanel);
  fixture.componentRef.setInput('data', {
    subject: SESSION,
    bookings: [
      { ref: 'A', name: 'Dupont', guests: [], celebration: celebration() },
      { ref: 'B', name: 'Martin', guests: [], celebration: null },
    ],
    bookingRef,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('SeatingCelebrationPanel', () => {
  it('demande d’abord la réservation, puis enregistre à son adresse', async () => {
    const { fixture, panel, root, api, close } = await render(null);
    expect(root.querySelector('lfd-celebration-form')).toBeNull();
    await panel.record(WEDDING);
    expect(api.recordCelebration).not.toHaveBeenCalled();
    panel.chosen.set('B');
    await fixture.whenStable();
    expect(root.querySelector('[data-erase]')).toBeNull();
    await panel.record(WEDDING);
    expect(api.recordCelebration).toHaveBeenCalledExactlyOnceWith(SESSION, 'B', WEDDING);
    expect(close).toHaveBeenCalledExactlyOnceWith('Célébration enregistrée.');
  });

  it('modifie ou efface celle qui existe', async () => {
    const { panel, root, api } = await render('A');
    expect(root.querySelector('[data-booking-choice]')).toBeNull();
    expect(panel.canSubmit()).toBe(true);
    await panel.erase();
    expect(api.eraseCelebration).toHaveBeenCalledExactlyOnceWith(SESSION, 'A');
  });

  it('un refus reste dans le panneau', async () => {
    const { fixture, panel, root, api, close } = await render('A');
    api.recordCelebration.mockRejectedValueOnce(refusal('Réservation annulée.'));
    await panel.record(WEDDING);
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Réservation annulée.');
    expect(close).not.toHaveBeenCalled();
  });
});
