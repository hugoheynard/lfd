import { TestBed } from '@angular/core/testing';
import type { FolieEventDoorCounterView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { doorCounter, settle } from '../__tests__/fixtures';
import { DoorService, type FlaggedPage } from '../data/door.service';
import { DoorCounter, flaggedRowOf, toneOf } from './door-counter';

async function render(held: FolieEventDoorCounterView = doorCounter()) {
  const counter = vi.fn(async (_id: string, _page: FlaggedPage) => held);
  TestBed.configureTestingModule({ providers: [{ provide: DoorService, useValue: { counter } }] });
  const fixture = TestBed.createComponent(DoorCounter);
  fixture.componentRef.setInput('sessionId', 's_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    counter,
  };
}

describe('DoorCounter', () => {
  it('montre les billets entrés sur les attendus, sans alerte quand tout va bien', async () => {
    const { root, counter } = await render();
    expect(counter).toHaveBeenCalledWith('s_1', { offset: 0, limit: 20 });
    expect(root.querySelector('[data-entered]')?.textContent).toContain('40 sur 100 attendus');
    expect(root.querySelector('fold-meter')).not.toBeNull();
    expect(root.querySelector('[data-over-maximum]')).toBeNull();
    expect(root.querySelector('[data-negative]')).toBeNull();
  });

  it('nomme le dépassement et le compte négatif', async () => {
    const { root } = await render(doorCounter({ present: 210, overMaximum: true, negative: true }));
    expect(root.querySelector('[data-over-maximum]')?.textContent).toContain(
      '210 présents pour 200',
    );
    expect(root.querySelector('[data-negative]')).not.toBeNull();
  });

  it('sans maximum du lieu, pas de jauge', async () => {
    const { root } = await render(doorCounter({ maxAttendance: null }));
    expect(root.querySelector('fold-meter')).toBeNull();
  });

  it('change de page, puis repart de la première sur une autre séance', async () => {
    const { fixture, card, counter } = await render();
    card.page.set(3);
    await fixture.whenStable();
    expect(counter).toHaveBeenLastCalledWith('s_1', { offset: 40, limit: 20 });
    fixture.componentRef.setInput('sessionId', 's_2');
    await fixture.whenStable();
    expect(card.page()).toBe(1);
    expect(counter).toHaveBeenLastCalledWith('s_2', { offset: 0, limit: 20 });
  });

  it('un échec de lecture se dit, avec « Réessayer »', async () => {
    const counter = vi.fn(async () => Promise.reject(new Error('réseau')));
    TestBed.configureTestingModule({
      providers: [{ provide: DoorService, useValue: { counter } }],
    });
    const fixture = TestBed.createComponent(DoorCounter);
    fixture.componentRef.setInput('sessionId', 's_1');
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-retry]')).not.toBeNull();
  });
});

describe('toneOf', () => {
  it('orange près du maximum, rouge au-delà', () => {
    expect(toneOf(doorCounter({ present: 100 }))).toBe('accent');
    expect(toneOf(doorCounter({ present: 185 }))).toBe('warning');
    expect(toneOf(doorCounter({ present: 210, overMaximum: true }))).toBe('alert');
  });
});

describe('flaggedRowOf', () => {
  it('dit la porte, le motif, et le billet quand il y en a un', () => {
    const row = flaggedRowOf(
      {
        accessId: 'da_1',
        accessLabel: 'Porte B',
        kind: 'ticket_entry',
        outcome: 'duplicate',
        afterService: false,
        deviceAt: '2030-01-10T21:00:00.000Z',
        receivedAt: '2030-01-10T21:02:00.000Z',
        ticket: { id: 'tk_1', code: 'ABC123', holderName: 'Ada' },
      },
      0,
    );
    expect(row.reasons).toBe('Doublon');
    expect(row.door).toBe('Porte B');
    expect(row.ticket).toBe('ABC123 · Ada');
    expect(row.deviceAt).toContain('22:00:00');
  });
});
